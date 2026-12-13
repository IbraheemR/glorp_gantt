"""Regression tests for glorp_gantt.

Runs tests/scenario.js against a build of the app in headless Edge (with tests/prelude.js loaded
first) and compares every step's snapshot with tests/golden.json.gz, recorded from a known-good build.
The snapshots include font measurements and pixel hashes, so a golden file only matches on the
machine and Edge version that recorded it: re-record after updating Edge.

  python tests/run.py index.html --record          record the golden file from index.html
  python tests/run.py index2.html                  compare a build with the golden file
  python tests/run.py index2.html --ref index.html also reload, in index2.html, browser storage
                                                   that index.html wrote (upgrade compatibility)

Phases: p1 is the main scenario; p2 reloads p1's browser profile; p3 starts from corrupt storage;
p4 starts from a stored document that has no undo history.
"""
import argparse, base64, gzip, hashlib, json, os, shutil, socket, struct, subprocess, sys, tempfile, time, urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
GOLDEN = os.path.join(HERE, 'golden.json.gz')
EDGE = next((p for p in (r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe',
                         r'C:\Program Files\Microsoft\Edge\Application\msedge.exe') if os.path.exists(p)), None)


def read(p):
    with open(p, encoding='utf-8') as f:
        return f.read()


def build(target, phase, tmp):
    page = read(target)
    ex = read(os.path.join(ROOT, 'examples', 'rover.gantt.json'))
    head = ('<base href="file:///%s/">' % ROOT.replace('\\', '/') +
            '<script>window.__EX=%s</script><script>%s</script>' % (json.dumps(ex), read(os.path.join(HERE, 'prelude.js'))))
    assert page.count('<head>') == 1 and page.count('</body>') == 1, 'unexpected page structure'
    page = page.replace('<head>', '<head>' + head).replace('</body>', '<script>%s</script></body>' % read(os.path.join(HERE, 'scenario.js')))
    out = os.path.join(tmp, '%s-%s.html' % (os.path.basename(target), phase))
    with open(out, 'w', encoding='utf-8') as f:
        f.write(page)
    return 'file:///' + out.replace('\\', '/') + '#' + phase


class DevTools:
    """Just enough of a WebSocket client (stdlib only) to send DevTools protocol commands."""

    def __init__(self, url):
        hostport, path = url[len('ws://'):].split('/', 1)
        host, port = hostport.split(':')
        self.sock = socket.create_connection((host, int(port)))
        key = base64.b64encode(os.urandom(16)).decode()
        self.sock.sendall(('GET /%s HTTP/1.1\r\nHost: %s\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n'
                           'Sec-WebSocket-Key: %s\r\nSec-WebSocket-Version: 13\r\n\r\n' % (path, hostport, key)).encode())
        self.buf = bytearray()
        while b'\r\n\r\n' not in self.buf:
            self._fill()
        del self.buf[:self.buf.index(b'\r\n\r\n') + 4]
        self.id = 0

    def _fill(self):
        d = self.sock.recv(1 << 20)
        if not d:
            raise EOFError('DevTools connection closed')
        self.buf += d

    def _take(self, n):
        while len(self.buf) < n:
            self._fill()
        r = bytes(self.buf[:n])
        del self.buf[:n]
        return r

    def _send(self, obj):
        data, mask = json.dumps(obj).encode(), os.urandom(4)
        n = len(data)
        hdr = bytes([0x81, 0x80 | n]) if n < 126 else bytes([0x81, 0xfe]) + struct.pack('>H', n) if n < 65536 else bytes([0x81, 0xff]) + struct.pack('>Q', n)
        self.sock.sendall(hdr + mask + bytes(b ^ mask[i % 4] for i, b in enumerate(data)))

    def _recv(self):
        msg = bytearray()
        while True:
            b0, b1 = self._take(2)
            n = b1 & 0x7f
            if n == 126:
                n = struct.unpack('>H', self._take(2))[0]
            elif n == 127:
                n = struct.unpack('>Q', self._take(8))[0]
            if b1 & 0x80:
                self._take(4)
            payload = self._take(n)
            if b0 & 0x0f == 8:
                raise EOFError('DevTools connection closed')
            if b0 & 0x0f in (9, 10):
                continue
            msg += payload
            if b0 & 0x80:
                return json.loads(msg)

    def call(self, method, **params):
        self.id += 1
        self._send({'id': self.id, 'method': method, 'params': params})
        while True:
            m = self._recv()
            if m.get('id') == self.id:
                if 'error' in m:
                    raise RuntimeError('%s: %s' % (method, m['error']))
                return m['result']


def run(target, phase, profile, tmp):
    """Open the page in headless Edge and wait (in real time) until the scenario publishes its results."""
    url = build(target, phase, tmp)
    os.makedirs(profile, exist_ok=True)
    port_file = os.path.join(profile, 'DevToolsActivePort')
    if os.path.exists(port_file):
        os.remove(port_file)
    proc = subprocess.Popen([EDGE, '--headless', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
                             '--disable-extensions', '--remote-debugging-port=0', '--user-data-dir=' + profile,
                             '--window-size=1400,900', url], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        deadline = time.time() + 60
        while not os.path.exists(port_file) or not open(port_file).read().strip():
            if time.time() > deadline:
                sys.exit('Edge did not start')
            time.sleep(0.1)
        port = int(open(port_file).read().split()[0])
        targets = json.load(urllib.request.urlopen('http://127.0.0.1:%d/json' % port))
        page = DevTools(next(t for t in targets if t['type'] == 'page')['webSocketDebuggerUrl'])
        deadline = time.time() + 600
        while True:
            r = page.call('Runtime.evaluate', expression='window.__RESULT||null', returnByValue=True)
            v = r['result'].get('value')
            if v:
                break
            if time.time() > deadline:
                sys.exit('%s %s: scenario did not finish' % (target, phase))
            time.sleep(0.5)
        version = json.load(urllib.request.urlopen('http://127.0.0.1:%d/json/version' % port))
        try:
            DevTools(version['webSocketDebuggerUrl']).call('Browser.close')
        except EOFError:
            pass
        proc.wait(timeout=60)
        return json.loads(v)
    finally:
        if proc.poll() is None:
            proc.kill()


def run_all(target, ref=None):
    tmp = tempfile.mkdtemp(prefix='gantt-test-')
    try:
        res = {}
        for phase, prof in (('p1', 'a'), ('p2', 'a'), ('p3', 'b'), ('p4', 'c')):
            res[phase] = run(target, phase, os.path.join(tmp, 'prof-' + prof), tmp)
        if ref:
            run(ref, 'p1', os.path.join(tmp, 'prof-x'), tmp)
            res['p2-upgrade'] = run(target, 'p2', os.path.join(tmp, 'prof-x'), tmp)
        return res
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


def first_diff(a, b, ctx=160):
    i = next((k for k in range(min(len(a), len(b))) if a[k] != b[k]), min(len(a), len(b)))
    s = max(0, i - ctx)
    return 'at char %d\n      golden: ...%s...\n      actual: ...%s...' % (i, a[s:i + ctx], b[s:i + ctx])


def check_asserts(res):
    bad = 0
    for phase, r in res.items():
        for a in r['asserts']:
            if not a['pass']:
                bad += 1
                print('ASSERT FAILED %s step %d: %s' % (phase, a['step'], a['msg']))
    return bad


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('target')
    ap.add_argument('--record', action='store_true')
    ap.add_argument('--ref')
    ap.add_argument('--max', type=int, default=8, help='differences to print')
    a = ap.parse_args()
    sys.stdout.reconfigure(encoding='utf-8')
    if not EDGE:
        sys.exit('Microsoft Edge not found')
    res = run_all(os.path.abspath(a.target), a.ref and os.path.abspath(a.ref))
    bad = check_asserts(res)
    errs = [(p, s['label'], e) for p, r in res.items() for s in r['steps'] for e in json.loads(s['events'])
            if isinstance(e, str) and (e.startswith('page error') or e.startswith('unhandled') or e.startswith('scenario exception'))]
    for e in errs:
        print('ERROR %s / %s: %s' % e)

    if a.record:
        blobs, phases = {}, {}
        for phase, r in res.items():
            steps = []
            for s in r['steps']:
                parts = {}
                for k, v in s.items():
                    if k == 'label':
                        continue
                    v = v if isinstance(v, str) else json.dumps(v)
                    h = hashlib.sha1(v.encode('utf-8')).hexdigest()[:16]
                    blobs[h] = v
                    parts[k] = h
                steps.append({'label': s['label'], 'parts': parts})
            phases[phase] = steps
        with gzip.open(GOLDEN, 'wt', encoding='utf-8') as f:
            json.dump({'recorded_from': os.path.basename(a.target), 'phases': phases, 'blobs': blobs}, f, indent=0, ensure_ascii=False)
        n = sum(len(v) for v in phases.values())
        print('recorded %d steps in %d phases to %s (%d asserts failed, %d errors)' % (n, len(phases), GOLDEN, bad, len(errs)))
        sys.exit(1 if bad or errs else 0)

    with gzip.open(GOLDEN, 'rt', encoding='utf-8') as f:
        g = json.load(f)
    diffs, total = 0, 0
    for phase, r in res.items():
        gsteps = g['phases']['p2' if phase == 'p2-upgrade' else phase]
        if len(gsteps) != len(r['steps']):
            print('%s: %d steps, golden has %d' % (phase, len(r['steps']), len(gsteps)))
            diffs += 1
        for gs, s in zip(gsteps, r['steps']):
            total += 1
            if gs['label'] != s['label']:
                print('%s: step "%s" but golden has "%s"' % (phase, s['label'], gs['label']))
                diffs += 1
                continue
            for k, h in gs['parts'].items():
                v = s.get(k)
                v = v if isinstance(v, str) else json.dumps(v)
                gv = g['blobs'][h]
                if v != gv:
                    diffs += 1
                    if diffs <= a.max:
                        print('DIFF %s / %s / %s %s' % (phase, s['label'], k, first_diff(gv, v or '')))
    print('%d steps compared, %d differences, %d asserts failed, %d errors' % (total, diffs, bad, len(errs)))
    sys.exit(1 if diffs or bad or errs else 0)


if __name__ == '__main__':
    main()

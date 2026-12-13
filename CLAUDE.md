# CLAUDE.md

Notes for Claude when working on glorp_gantt. See README.md for the user-facing feature list and file format.

## What this is

A single-file Gantt chart editor (`index.html`, about 1000 lines of HTML, CSS and vanilla JS). It started on 2026-11-07 in `C:\Users\ibraheem\Desktop\gantt_claude` as `index.html`. It was briefly `gantt_chart.html` and went back to `index.html` for GitHub Pages, which serves it from the root of `main`. The live URL is https://www.ibraheemrodrigues.com/glorp_gantt/: the user-site repo `ibraheemr.github.io` has that custom domain, so `ibraheemr.github.io/glorp_gantt/` redirects there. Every push to `main` redeploys it. `.nojekyll` makes Pages serve the files as they are. `manifest.webmanifest` and `icon.svg` (with `icon-192.png` / `icon-512.png` rendered from it by pymupdf) make it installable as a PWA in Edge/Chrome; the icon is drawn in the chart's own style and colours. The git history from that folder was imported, so `git log` covers every feature since the first build.

It is used to plan the TBRe Formula Student 2027 car build, converted from a ProjectLibre `.pod`. That project file (`2026_10_25 WIP Detailed Gantt Chart.json`) is the user's data and is **not** in this repo.

## Standing rules from the user

- **Power-user tool: build only what is asked.** Don't add extra features, options or polish. If something nearby looks useful, offer it in one line instead of building it.
- **Compact UI:** at most a 1px line and 3px padding between things. Rows are 20px tall.
- **Serverless, single HTML file, no dependencies, no build step.** Files open from and save to the user's disk. (The original 2000-line cap was lifted.)
- **Commit after every feature**, one commit per feature, with a descriptive message.
- **The user runs Live Server themselves.** Don't start a server.
- **The user uses Firefox.** It has no File System Access API, so Save falls back to a download. A PWA can't fix this. The only real fixes are a small local save helper (which breaks "serverless"), a desktop wrapper, or Chrome/Edge. This was explained and nothing was built; don't re-propose it unprompted.
- When the user asks for changes to their project data (bulk edits, imports), edit the `.json` on disk, back it up first, and tell them to File → Open it again. The app's localStorage copy otherwise hides the change.

## Dev workflow

1. Make the change in `index.html`. For multi-part edits, write a Python patch script to the scratchpad that asserts each `old` string occurs exactly once before replacing, then run it with `python -I`. Large inline heredocs have failed in the past.
2. Syntax-check the script block:
   ```sh
   sed -n '/<script>/,/<\/script>/p' index.html | sed '1d;$d' > "$TEMP/g.js" && node --check "$TEMP/g.js"
   ```
3. Test logic headlessly in node where possible: slice the code between `// ---- dates` and the table/DOM section out of the HTML, `eval` it with a stub `T`/`proj`, and run `schedule()`, `moveSel`, `flowSort`, `layout()` and so on against a real project JSON. Past harnesses checked scheduling against ProjectLibre dates, the arrow router (route-shape counts), move and flow semantics, and goal paths.
   For anything that needs the real DOM or canvas (e.g. export), copy the HTML to the scratchpad, append a `<script>` that calls `load(...)` and the function under test, and write the results into the DOM with `textContent` (`.value` isn't serialised). Then run headless Edge with `--dump-dom` through PowerShell `Start-Process -RedirectStandardOutput -Wait`; Git Bash gets no stdout from msedge. Use a fresh `--user-data-dir`. PDFs can be rendered with `pymupdf` (user site-packages, so not under `python -I`).
4. Run the browser regression suite: `python -I tests/run.py index.html` (about 30 s). It drives every feature in headless Edge through the DOM and compares each step's snapshot (DOM, focus, canvas pixel hash, localStorage, downloads, layout) with `tests/golden.json.gz`. After an intended behaviour change, re-record with `--record` and check the scenario still exercises the change. `--ref <old build>` also reloads storage written by the old build. The golden file is specific to this machine's Edge and fonts.
5. Say plainly whether something was tested in a browser. Usually it wasn't; the user checks in Firefox.
6. Commit.

## Architecture notes

- **Dates** are integer UTC day numbers (`MS=864e5`), with `toDay(iso)` / `iso(day)` helpers. Durations are working days.
- **Outline model:** tasks are a flat array `T` in display order, each with a `lvl`. Parents and children are derived with a stack. `subEnd(i)` gives the end of a subtree. `fixLevels()` keeps levels valid.
- **Scheduler** (`schedule()` returns `{s,f,cs,push,grp,par,idx,cyc,off,crit,critLinks,work}`):
  - Links are finish-to-start only. A group's predecessors also constrain its children.
  - `start` means start-no-earlier-than. A blank start is driven only by links, or by the project start if there are none.
  - The project start is a floor for every task.
  - `nextWork` / `addWork` skip non-working days (`proj.hol` ranges). `h24` tasks ignore them.
  - Groups span their children. Cycles are detected and rejected on edit.
- **Critical paths:** only ticked Goal tasks get a path; there is no default project-finish path. The walk goes back through the predecessors that set each start. `CRIT` holds the colour pairs. Where paths merge, the goal higher in the table wins.
- **View:** `V` holds the visible task indices and `RW` maps a task index to its row. Filters combine with AND and show matching rows plus their ancestors. Collapsed groups hide their descendants.
- **Rendering:** a canvas `#cv` sits under a scroll overlay (`#sc` with spacer `#sp`), and table scroll is synced to it. `draw()` paints shading (holidays grey, today light red, filter range green), then bars, then arrows, then labels. Labels go on top with a white backing; parent names are bold, sit over the left end of their group bar, and are pinned so they stay visible.
- **Arrow router** (`layout()`): vertical and horizontal channel registries keep arrows from overlapping. Each link takes the first route that fits:
  1. One bend into the top or bottom of the successor.
  2. Two bends into its end face.
  3. A row-gap route for links that run backwards.
  4. A four-bend fallback.

  `l.dir` sets the arrowhead direction.
- **State and persistence** (refresh pipeline: `schedule → computeView → renderTable → updateExtent → draw → record → persist`):
  - localStorage `gantt` holds the doc, file name and dirty flag.
  - `ganttHist` holds undo snapshots: 200 max, trimmed if storage fills, never written to the file.
  - `ganttView` holds collapsed groups and filters.
  - IndexedDB `gantt` holds the File System Access handle.
- **Export:** `draw(vp)` takes an optional viewport. While exporting, the global `ctx` is swapped for a `Rec` recorder (a subset of the canvas 2D API), and `draw` runs unscrolled at full size. `toSVG` and `toPDF` serialise the recorded ops. The PDF writer is hand-rolled: one page, Helvetica/Helvetica-Bold with WinAnsi encoding, ExtGState for alpha, and `/UserUnit` when a side exceeds 14400pt.
- **Menus:** actions are listed in the `ACT` map, keyed by `data-a`. Alt+letter opens a menu. Access keys are the first letter unless `data-k` overrides it, and must be unique within each menu.

## ProjectLibre `.pod` import (one-off, done)

The `.pod` is Java serialization followed by an embedded MS Project XML. **The user said not to use the XML (it's outdated).** It was decoded with `javaobj-py3`, using the ProjectLibre source (github.com/smartqubit/projectlibre) as the reference.

- Task snapshot layout: `id int, pct double, rawDuration long, start long, finish long, …`.
- Mask the duration flag bits with `rd &= ~(0x3f<<57)`, or durations come out as billions of days.
- Tasks on the "24 Hours" calendar map to `h24`. Calendar exceptions map to `proj.hol`.

The converter scripts lived in `%TEMP%\pod` and are gone; only the venv and the Java source remain. All 479 finish dates matched ProjectLibre.

## Project data history (for context)

- Competition deadlines were added as 24h milestones under "Comp Deadlines". They are provisional: FSUK and FSG 2026 dates moved forward 52 weeks.
- 2027 competitions were added as bars. Unconfirmed ones are marked "(est.)".
- Start dates were cleared on all tasks that have predecessors.
- All procurement tasks are marked 24h.

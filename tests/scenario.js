// Regression scenario, injected by run.py after the app's script. It drives the page only through
// the DOM (mouse, keyboard, form edits), storage, dialogs and downloads, and takes a snapshot after
// every step: the DOM with live input state, title, focus, scroll, a hash of the canvas pixels,
// localStorage, downloads/alerts/errors, and at some steps the computed layout. Two builds that
// behave the same produce the same snapshots.
(async()=>{
const G=window.__T, out={phase:G.phase,steps:[],asserts:[]}
const byId=id=>document.getElementById(id)
const sleep=ms=>new Promise(r=>setTimeout(r,ms))
// A File whose text() resolves at once, so a load finishes within a step's fixed wait.
const memFile=(txt,name)=>Object.assign(new File([txt],name,{type:'application/json'}),{text:async()=>txt})
const rows=()=>[...byId('tbody').children]
const rowN=n=>{const r=rows().find(r=>r.querySelector('[data-c="name"]').value===n);if(!r)throw Error('no row '+n);return r}
const cellN=(n,c)=>rowN(n).querySelector(`[data-c="${c}"]`)
const cellR=(i,c)=>rows()[i].querySelector(`[data-c="${c}"]`)
const idc=n=>rowN(n).querySelector('.id')
const tg=n=>rowN(n).querySelector('.tg')
const ud=(n,d)=>rowN(n).querySelector(`[data-d="${d}"]`)
const span=m=>[...document.querySelectorAll('.menu>span')].find(s=>s.textContent===m)
const item=a=>document.querySelector(`.dd [data-a="${a}"]`)

// ---- input helpers ----
function key(k,o={},t=document.activeElement||document.body){
  const code=o.code||(k.length===1&&/[a-z]/i.test(k)?'Key'+k.toUpperCase():k)
  t.dispatchEvent(new KeyboardEvent('keydown',{key:k,bubbles:true,cancelable:true,...o,code}))
}
function mouse(el,type,o={}){
  const b=el.getBoundingClientRect()
  el.dispatchEvent(new MouseEvent(type,{bubbles:true,cancelable:true,clientX:b.left+b.width/2,clientY:b.top+b.height/2,...o}))
}
const docMouse=(type,y)=>document.dispatchEvent(new MouseEvent(type,{bubbles:true,cancelable:true,clientX:60,clientY:y}))
// Like a browser, fire 'change' when a text field loses focus with a value that differs from the
// one it had when it gained focus. edit() types a value; Enter, Escape or a command then blurs it.
const atFocus=new WeakMap()
document.addEventListener('focusin',e=>atFocus.set(e.target,e.target.value),true)
document.addEventListener('focusout',e=>{const el=e.target;if(el.tagName==='INPUT'&&el.type!=='checkbox'&&atFocus.get(el)!==el.value)el.dispatchEvent(new Event('change',{bubbles:true}))},true)
function edit(el,v){el.focus();el.value=v}
const enter=()=>key('Enter')
function menu(m,a){mouse(span(m),'mousedown');const d=item(a);mouse(d,'mousedown');d.click()}
function chartClick(n,o={}){
  const s=byId('sc'), b=s.getBoundingClientRect(), r=rows().indexOf(rowN(n))
  s.dispatchEvent(new MouseEvent('mousedown',{bubbles:true,cancelable:true,clientX:b.left+120,clientY:b.top+40+r*20+10-s.scrollTop,...o}))
}
function scrollTo(l,t){const s=byId('sc');s.scrollLeft=l;s.scrollTop=t;s.dispatchEvent(new Event('scroll'))}
async function openVia(txt,name){
  const f=byId('fin')
  Object.defineProperty(f,'files',{value:[memFile(txt,name)],configurable:true})
  f.dispatchEvent(new Event('change'));await sleep(30)
}
function drag(n,slot,o={}){
  mouse(rowN(n).querySelector('.dh'),'mousedown',o)
  const b=byId('tbody').getBoundingClientRect()
  docMouse('mousemove',slot===null?b.bottom-2:b.top+slot*20-byId('tbody').scrollTop+3)
}
// File System Access mocks (class instances, so a handle can be stored in IndexedDB)
class Handle{
  constructor(name,text){this.name=name;this.text=text;this.perm='granted'}
  async queryPermission(){G.ev.push('queryPermission '+this.name);return this.perm}
  async requestPermission(){G.ev.push('requestPermission '+this.name);this.perm='granted';return 'granted'}
  async createWritable(){const n=this.name;return {write:async t=>G.ev.push({write:n,text:t}),close:async()=>G.ev.push('close '+n)}}
  async getFile(){return memFile(this.text,this.name)}
}

// ---- snapshots ----
const fnv=s=>{let h=2166136261;for(let i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,16777619)}return (h>>>0).toString(16)}
function dom(el){
  if(el.nodeType===3){const t=el.data.replace(/\s+/g,' ');return t.trim()?JSON.stringify(t):''}
  if(el.nodeType!==1||el.tagName==='SCRIPT')return ''
  const a=[...el.attributes].map(x=>x.name+'='+JSON.stringify(x.name==='style'?x.value.split(';').map(s=>s.trim()).filter(Boolean).sort().join(';'):x.value)).sort()
  if(el.tagName==='INPUT')a.push('value='+JSON.stringify(el.value),'checked='+el.checked,'disabled='+el.disabled,'readOnly='+el.readOnly)
  if(el.tagName==='DIALOG')a.push('open='+el.open)
  return '<'+el.tagName.toLowerCase()+' '+a.join(' ')+'>'+[...el.childNodes].map(dom).join('')+'</'+el.tagName.toLowerCase()+'>'
}
function canvasHash(){
  const c=byId('cv');if(!c.width||!c.height)return 'empty'
  const d=new Uint32Array(c.getContext('2d').getImageData(0,0,c.width,c.height).data.buffer)
  let h=2166136261;for(let i=0;i<d.length;i++){h^=d[i];h=Math.imul(h,16777619)}
  return c.width+'x'+c.height+' '+c.style.width+'x'+c.style.height+' '+(h>>>0).toString(16)
}
function active(){
  const a=document.activeElement;if(!a||a===document.body)return 'body'
  const r=a.closest('#tbody .row');if(r)return 'row '+rows().indexOf(r)+' '+(a.dataset.c||a.className)+' sel['+a.selectionStart+','+a.selectionEnd+']'
  return a.tagName+(a.id?'#'+a.id:'')
}
const PROPS=['display','visibility','position','color','backgroundColor','fontFamily','fontWeight','fontSize','fontStyle','textDecorationLine','textAlign','lineHeight','borderTopWidth','borderRightWidth','borderBottomWidth','borderLeftWidth','borderTopColor','borderRightColor','borderBottomColor','borderLeftColor','borderTopStyle','paddingTop','paddingRight','paddingBottom','paddingLeft','marginTop','marginLeft','cursor','boxShadow','accentColor','opacity','zIndex','overflow','whiteSpace','userSelect']
function layout(){
  const o=[]
  for(const el of document.body.querySelectorAll('*')){
    if(el.tagName==='SCRIPT')continue
    const b=el.getBoundingClientRect(), cs=getComputedStyle(el)
    o.push(el.tagName+(el.id?'#'+el.id:'')+'.'+el.className+' '+[b.x,b.y,b.width,b.height].map(v=>Math.round(v*10)/10).join(',')+' '+PROPS.map(p=>cs[p]).join('|'))
  }
  return o.join('\n')
}
async function events(){
  const o=[]
  for(const e of G.ev.splice(0)){
    if(e&&typeof e==='object'&&'blob' in e){
      const b=e.blob
      o.push({download:e.download,type:b&&b.type,content:b?b.__s:'(no blob)'})
    }else o.push(e)
  }
  return o
}
async function step(label,fn,lay){
  let err=null
  try{await fn()}catch(e){err='scenario exception: '+e.message}
  // let timers run, then wait until the ResizeObserver has fitted the canvas to its viewport
  await sleep(50)
  const c=byId('cv'), v=byId('sc')
  for(let t=0;t<400&&!(c.style.width===v.clientWidth+'px'&&c.style.height===v.clientHeight+'px');t++)await sleep(5)
  const s=byId('sc'), sp=byId('sp'), h=localStorage.getItem('ganttHist')
  let histLen=null;try{histLen=JSON.parse(h).hist.length}catch{}
  const snap={label,
    bar:dom(byId('bar')),main:dom(byId('main')),fbar:dom(byId('fbar')),dlg:dom(byId('dlg')),other:dom(byId('drop'))+dom(byId('fin')),
    view:JSON.stringify({title:document.title,active:active(),body:document.body.className,scroll:[s.scrollLeft,s.scrollTop,byId('tbody').scrollTop],sp:[sp.style.width,sp.style.height]}),
    canvas:canvasHash(),
    gantt:localStorage.getItem('gantt'),ganttView:localStorage.getItem('ganttView'),
    ganttHist:h===null?'null':histLen+' steps '+fnv(h),
    events:JSON.stringify(err?[err,...await events()]:await events())}
  if(lay)snap.layout=layout()
  out.steps.push(snap)
}
function ok(c,msg){out.asserts.push({step:out.steps.length,msg,pass:!!c})}
const lastEvents=()=>JSON.parse(out.steps[out.steps.length-1].events)

const CRAFT=JSON.stringify({version:1,project:{start:'2026/11/23',hol:[{name:'B',from:'2026-12-10',to:'2026-12-08'},{from:'bad',to:'2026-12-01'},{name:'A',from:'2026-12-01',to:'2026-12-01'}]},tasks:[
  {id:5,name:'Top – “quotes” € ü 日本 <&>',start:'2026-11-30',dur:'2.6',preds:[],lvl:3,wip:1,h24:0,goal:true},
  {id:7,name:null,start:'garbage',dur:-4,preds:'x',lvl:-2},
  {id:9,name:'Child',dur:2,preds:[5,42],lvl:1,goal:true},
  {id:12,name:'Deep',dur:1,preds:[9],lvl:1.5,h24:true},{id:13,name:'Deeper',dur:1,preds:[],lvl:5}]})

if(G.phase==='p1'){
  await step('empty start',()=>{},true)
  ok(rows().length===1,'one blank row')
  await step('type name in blank row',()=>{edit(cellR(0,'name'),'Alpha');enter()})
  ok(rows().length===2&&cellR(0,'name').value==='Alpha','task added from the blank row')
  ok(cellR(0,'start').value==='2026-11-20'&&!cellR(0,'snet').checked,'new task has a blank start shown as the project start')
  await step('type dur in blank row',()=>{edit(cellR(1,'dur'),'3');enter()})
  await step('blank value in blank row is ignored',()=>{edit(cellR(2,'name'),'   ');key('Escape')})
  ok(rows().length===3,'whitespace does not add a task')
  await step('resize',async()=>{document.body.style.width='1100px';await sleep(30)})
  await step('resize back',async()=>{document.body.style.width='';await sleep(30)})
  G.confirm=false
  await step('ctrl+o declined',()=>key('o',{ctrlKey:true}))
  ok(lastEvents().some(e=>String(e).startsWith('confirm')),'unsaved changes prompt')
  G.confirm=true
  await step('ctrl+o opens the example',async()=>{key('o',{ctrlKey:true});await openVia(G.ex,'rover.gantt.json')},true)
  ok(rows().length===22,'21 tasks plus the blank row')
  ok(cellN('Chassis CAD','start').value==='2026-11-19','Chassis CAD scheduled after Requirements review')
  await step('scroll chart',()=>scrollTo(400,60))
  await step('wheel over table',()=>byId('tbody').dispatchEvent(new WheelEvent('wheel',{deltaY:40,bubbles:true,cancelable:true})))
  await step('scroll home',()=>scrollTo(0,0))

  // selection
  await step('click id',()=>mouse(idc('Chassis CAD'),'mousedown'))
  await step('shift click id range',()=>mouse(idc('Order PCBs'),'mousedown',{shiftKey:true}))
  await step('ctrl click id removes',()=>mouse(idc('Design freeze'),'mousedown',{ctrlKey:true}))
  await step('ctrl click id adds',()=>mouse(idc('Wiring loom'),'mousedown',{ctrlKey:true}))
  await step('chart click',()=>chartClick('Bench tests'))
  await step('chart shift click',()=>chartClick('Demo day',{shiftKey:true}))
  await step('chart ctrl click',()=>chartClick('Test',{ctrlKey:true}))
  await step('chart click below rows',()=>{const s=byId('sc'),b=s.getBoundingClientRect();s.dispatchEvent(new MouseEvent('mousedown',{bubbles:true,cancelable:true,clientX:b.left+50,clientY:b.top+40+30*20}))})
  await step('focus a cell selects its row',()=>cellN('Order PCBs','dur').focus())

  // cell edits
  await step('edit name',()=>{edit(cellN('Chassis CAD','name'),'Chassis CAD v2');enter()})
  await step('edit start',()=>{edit(cellN('Electronics schematic','start'),'2026-11-25');enter()})
  ok(cellN('Electronics schematic','snet').checked,'typing a start ticks SNET')
  await step('start in another format',()=>{edit(cellN('Electronics schematic','start'),'Dec 1 2026');enter()})
  await step('invalid start flashes',()=>{edit(cellN('Electronics schematic','start'),'nope');enter()})
  ok(cellN('Electronics schematic','start').classList.contains('err'),'invalid start is flagged')
  await step('flash clears',()=>sleep(900))
  await step('clear start',()=>{edit(cellN('Electronics schematic','start'),'');enter()})
  ok(!cellN('Electronics schematic','snet').checked,'clearing the start unticks SNET')
  await step('edit dur',()=>{edit(cellN('Bench tests','dur'),'7.4');enter()})
  await step('negative dur rejected',()=>{edit(cellN('Bench tests','dur'),'-2');enter()})
  await step('flash clears',()=>sleep(900))
  await step('empty dur rejected',()=>{edit(cellN('Bench tests','dur'),' ');enter()})
  await step('flash clears',()=>sleep(900))
  await step('zero dur makes a milestone',()=>{edit(cellN('Bench tests','dur'),'0');enter()})
  await step('preds with junk and self',()=>{edit(cellN('Bench tests','pred'),'4, 99 x;4 18');enter()})
  await step('pred cycle rejected',()=>{edit(cellN('Requirements review','pred'),'4');enter()})
  ok(cellN('Requirements review','pred').value==='','cycle rejected')
  await step('flash clears',()=>sleep(900))
  await step('group as predecessor',()=>{edit(cellN('Bench tests','pred'),'7');enter()})
  await step('dur back',()=>{edit(cellN('Bench tests','dur'),'4');enter()})
  await step('tick wip',()=>cellN('Machine chassis','wip').click())
  await step('tick h24',()=>cellN('Machine chassis','h24').click())
  await step('tick goal',()=>cellN('Wiring loom','goal').click())
  await step('tick snet',()=>cellN('Wiring loom','snet').click())
  await step('untick snet',()=>cellN('Wiring loom','snet').click())
  await step('untick goal on first goal',()=>cellN('First power-on','goal').click())
  await step('escape reverts',()=>{const e=cellN('Machine chassis','name');e.focus();e.value='zzz';key('Escape')})
  await step('arrow down moves',()=>{cellN('Machine chassis','dur').focus();key('ArrowDown')})
  await step('arrow up moves',()=>key('ArrowUp'))
  await step('shift arrow does not move',()=>key('ArrowDown',{shiftKey:true}))
  await step('enter moves',()=>key('Enter'))

  // start stepper
  await step('step later',()=>mouse(ud('Machine chassis',1),'mousedown'))
  await step('step earlier twice',()=>{mouse(ud('Machine chassis',-1),'mousedown');mouse(ud('Machine chassis',-1),'mousedown')})
  await step('step 24h task',()=>{for(let k=0;k<4;k++)mouse(ud('Order motors & drivers',1),'mousedown')})
  await step('step over holiday',()=>{for(let k=0;k<4;k++)mouse(ud('Integrate drivetrain',1),'mousedown')})
  await step('step back over holiday',()=>mouse(ud('Integrate drivetrain',-1),'mousedown'))
  await step('step a task its group holds back',()=>{for(let k=0;k<9;k++)mouse(ud('Software tuning',-1),'mousedown')})
  await step('and forward',()=>mouse(ud('Software tuning',1),'mousedown'))
  await step('step before project start',()=>{for(let k=0;k<3;k++)mouse(ud('Requirements review',-1),'mousedown')})
  await step('start just after the holiday',()=>{edit(cellN('Requirements review','start'),'2027-01-06');enter()})
  await step('step a free task back over the holiday',()=>{for(let k=0;k<3;k++)mouse(ud('Requirements review',-1),'mousedown')})
  await step('and forward over it',()=>mouse(ud('Requirements review',1),'mousedown'))
  await step('back to the project start',()=>{edit(cellN('Requirements review','start'),'');enter()})
  await step('step while editing',()=>{cellN('Field trial','name').focus();mouse(ud('Field trial',1),'mousedown')})

  // edit commands from the keyboard
  await step('ctrl+i inserts above selection',()=>{mouse(idc('Wiring loom'),'mousedown');key('i',{ctrlKey:true})})
  await step('name the inserted task',()=>{edit(document.activeElement,'Inserted');enter()})
  await step('ctrl+i while editing',()=>{cellN('Bench tests','dur').focus();key('i',{ctrlKey:true})})
  await step('ctrl+shift+i ignored',()=>{mouse(idc('Bench tests'),'mousedown');key('I',{ctrlKey:true,shiftKey:true})})
  await step('ctrl+] indents',()=>{mouse(idc('Inserted'),'mousedown');key(']',{ctrlKey:true,code:'BracketRight'})})
  await step('ctrl+] again',()=>key(']',{ctrlKey:true,code:'BracketRight'}))
  await step('ctrl+[ outdents',()=>key('[',{ctrlKey:true,code:'BracketLeft'}))
  await step('indent a range',()=>{mouse(idc('Machine chassis'),'mousedown');mouse(idc('Assemble PCBs'),'mousedown',{shiftKey:true});key(']',{ctrlKey:true,code:'BracketRight'})})
  await step('outdent a range',()=>key('[',{ctrlKey:true,code:'BracketLeft'}))
  await step('indent first row is a no-op',()=>{mouse(idc('Rover Mk2'),'mousedown');key(']',{ctrlKey:true,code:'BracketRight'})})
  await step('outdent top level is a no-op',()=>key('[',{ctrlKey:true,code:'BracketLeft'}))
  await step('indent while editing',()=>{cellN('Wiring loom','pred').focus();key(']',{ctrlKey:true,code:'BracketRight'})})
  await step('outdent while editing',()=>key('[',{ctrlKey:true,code:'BracketLeft'}))
  await step('nudge group up',()=>{mouse(idc('Test'),'mousedown');key('ArrowUp',{ctrlKey:true})})
  await step('nudge group down',()=>key('ArrowDown',{ctrlKey:true}))
  await step('nudge last down is a no-op',()=>{mouse(idc('Demo day'),'mousedown');key('ArrowDown',{ctrlKey:true})})
  await step('nudge two siblings',()=>{mouse(idc('Chassis CAD v2'),'mousedown');mouse(idc('Electronics schematic'),'mousedown',{ctrlKey:true});key('ArrowDown',{ctrlKey:true})})
  await step('nudge two siblings up',()=>{key('ArrowUp',{ctrlKey:true});key('ArrowUp',{ctrlKey:true})})
  await step('nudge while editing',()=>{cellN('Order PCBs','dur').focus();key('ArrowUp',{ctrlKey:true})})
  await step('delete group',()=>{mouse(idc('Procurement'),'mousedown');key('Delete',{ctrlKey:true})})
  ok(!rows().some(r=>r.querySelector('[data-c="name"]').value==='Order PCBs'),'group deleted with its children')
  await step('delete while editing',()=>{cellN('Bench tests','dur').focus();key('Delete',{ctrlKey:true})})
  await step('delete last task',()=>{const r=rows();mouse(r[r.length-2].querySelector('.id'),'mousedown');key('Delete',{ctrlKey:true})})
  await step('undo',()=>key('z',{ctrlKey:true}))
  await step('undo x3',()=>{key('z',{ctrlKey:true});key('z',{ctrlKey:true});key('z',{ctrlKey:true})})
  ok(rows().some(r=>r.querySelector('[data-c="name"]').value==='Bench tests'),'undo goes back more than one step')
  ok(rows().some(r=>r.querySelector('[data-c="name"]').value==='Order PCBs'),'undo brings the group back')
  await step('ctrl+z mid-edit is left to the field',()=>{const e=cellN('Wiring loom','name');e.focus();e.value='typing';key('z',{ctrlKey:true})})
  await step('escape that edit',()=>key('Escape'))
  await step('ctrl+shift+z ignored',()=>key('Z',{ctrlKey:true,shiftKey:true}))

  // collapse / expand
  await step('collapse a group',()=>mouse(tg('Design'),'mousedown'))
  await step('toggle on a leaf does nothing',()=>mouse(tg('Bench tests'),'mousedown'))
  await step('collapse all button',()=>byId('cAll').click())
  await step('expand top group',()=>mouse(tg('Rover Mk2'),'mousedown'))
  await step('expand all button',()=>byId('xAll').click())
  await step('collapsing hides the selection',()=>{mouse(idc('Chassis CAD v2'),'mousedown');mouse(tg('Design'),'mousedown')})
  await step('collapse all from menu',()=>menu('View','cAll'))
  await step('expand all from menu',()=>menu('View','xAll'))

  // drag and drop
  await step('drag starts',()=>drag('Wiring loom',3),true)
  await step('drag drops',()=>docMouse('mouseup',0))
  await step('drag a group to the end',()=>{drag('Test',rows().length-1);docMouse('mouseup',0)})
  await step('drag into own subtree is a no-op',()=>{drag('Build',rows().indexOf(rowN('Machine chassis'))+1);docMouse('mouseup',0)})
  await step('drag a multi-selection',()=>{mouse(idc('Bench tests'),'mousedown');mouse(idc('Field trial'),'mousedown',{ctrlKey:true});drag('Field trial',1);docMouse('mouseup',0)})
  await step('drag near the bottom edge scrolls',()=>{drag('Rover Mk2',null);docMouse('mouseup',0)})
  await step('drag while editing',()=>{cellN('Demo day','dur').focus();drag('Demo day',2);docMouse('mouseup',0)})
  await step('sort by start from menu',()=>menu('Edit','flow'))
  await step('sort again is a no-op',()=>menu('Edit','flow'))

  // menus with the mouse
  await step('open view menu',()=>mouse(span('View'),'mousedown'),true)
  await step('hover switches menu',()=>mouse(span('Edit'),'mouseenter'))
  await step('click outside closes',()=>mouse(byId('right'),'mousedown'))
  await step('hover with no menu open',()=>mouse(span('File'),'mouseenter'))
  await step('click menu twice closes',()=>{mouse(span('View'),'mousedown');mouse(span('View'),'mousedown')})

  // filters
  await step('filter critical from menu',()=>menu('View','fCrit'),true)
  await step('filter wip from bar',()=>byId('fWip').click())
  await step('critical off',()=>byId('fCrit').click())
  await step('filter h24 from menu',()=>menu('View','fH24'))
  await step('wip off',()=>byId('fWip').click())
  await step('filter goal from menu',()=>menu('View','fGoal'))
  await step('h24 off',()=>menu('View','fH24'))
  await step('collapse while filtered',()=>mouse(tg('Rover Mk2'),'mousedown'))
  await step('expand while filtered',()=>mouse(tg('Rover Mk2'),'mousedown'))
  await step('clear from menu',()=>menu('View','fClear'))
  await step('date range from menu',()=>menu('View','fRange'))
  await step('range from',()=>{const f=byId('fFrom');f.value='2026-12-01';f.dispatchEvent(new Event('change'))})
  await step('range to',()=>{const f=byId('fTo');f.value=' 2026-12-20 ';f.dispatchEvent(new Event('change'))})
  await step('range invalid to',()=>{const f=byId('fTo');f.value='bogus';f.dispatchEvent(new Event('change'))})
  await step('range reversed',()=>{const f=byId('fTo');f.value='2026-11-25';f.dispatchEvent(new Event('change'))})
  await step('range plus wip',()=>byId('fWip').click())
  await step('range unticked keeps dates',()=>byId('fRange').click())
  await step('selection hidden by filter moves',()=>{byId('fWip').click();mouse(idc('Machine chassis'),'mousedown');menu('View','fGoal')})
  await step('clear button',()=>byId('fClear').click())
  await step('clear with nothing set',()=>byId('fClear').click())

  // project settings dialog
  await step('settings open',()=>menu('File','settings'),true)
  await step('settings invalid stays open',()=>{
    byId('pStart').value='junk';byId('hAdd').click()
    const r=byId('hols').lastChild.children;r[0].value='Feb';r[1].value='2027-02-03';r[2].value='zz'
    byId('dlg').querySelector('button[value=ok]').click()
  },true)
  ok(byId('dlg').open,'invalid settings keep the dialog open')
  await step('flash clears',()=>sleep(900))
  await step('settings fixed and saved',()=>{
    byId('pStart').value='2026-11-09'
    let r=byId('hols').lastChild.children;r[2].value=''
    byId('hAdd').click();r=byId('hols').lastChild.children;r[0].value='Rev';r[1].value='2027-03-10';r[2].value='2027-03-02'
    byId('hAdd').click()
    byId('hAdd').click();r=byId('hols').lastChild.children;r[0].value='Late';r[1].value='Apr 5 2027';r[2].value='2027-04-09'
    byId('dlg').querySelector('button[value=ok]').click()
  })
  ok(!byId('dlg').open,'valid settings close the dialog')
  await step('settings remove a period',()=>{menu('File','settings');byId('hols').firstChild.querySelector('button').click();byId('dlg').querySelector('button[value=ok]').click()})
  await step('settings cancel',()=>{menu('File','settings');byId('pStart').value='2020-01-01';byId('dlg').querySelector('button[value=cancel]').click()})
  await step('settings unchanged ok',()=>{menu('File','settings');byId('dlg').querySelector('button[value=ok]').click()})
  await step('settings from keyboard while editing',()=>{cellN('Wiring loom','dur').focus();key('f',{altKey:true});key('p')})
  await step('settings closed restores focus',()=>byId('dlg').querySelector('button[value=cancel]').click())

  // menus from the keyboard
  await step('alt+e opens edit',()=>key('e',{altKey:true}),true)
  await step('menu down',()=>key('ArrowDown'))
  await step('menu down again',()=>key('ArrowDown'))
  await step('menu up wraps',()=>{key('ArrowUp');key('ArrowUp');key('ArrowUp')})
  await step('menu right',()=>key('ArrowRight'))
  await step('menu right wraps',()=>{key('ArrowRight');key('ArrowRight')})
  await step('menu left wraps',()=>key('ArrowLeft'))
  await step('enter with nothing highlighted',()=>key('Enter'))
  await step('down then enter runs it',()=>{key('ArrowDown');key('ArrowDown');key('Enter')})
  await step('alt+v then w toggles wip filter',()=>{key('v',{altKey:true});key('w')})
  await step('alt+v then l clears',()=>{key('v',{altKey:true});key('l')})
  await step('alt+e then n indents',()=>{mouse(idc('Wiring loom'),'mousedown');key('e',{altKey:true});key('n')})
  await step('alt+e then o outdents',()=>{key('e',{altKey:true});key('o')})
  await step('alt+f twice toggles',()=>{key('f',{altKey:true});key('f',{altKey:true})})
  await step('unknown alt key',()=>key('q',{altKey:true}))
  await step('unknown letter in menu',()=>{key('f',{altKey:true});key('q')})
  await step('other key in menu passes',()=>key('Tab'))
  await step('ctrl key in menu passes',()=>key('i',{ctrlKey:true}))
  await step('escape closes menu',()=>key('Escape'))
  await step('escape with no menu',()=>key('Escape'))
  await step('alt+shift is not a menu key',()=>key('e',{altKey:true,shiftKey:true}))

  // saving
  await step('ctrl+s downloads',()=>key('s',{ctrlKey:true}))
  ok(lastEvents().some(e=>e.download==='rover.gantt.json'&&JSON.parse(e.content).tasks.length>0),'save downloads the project')
  ok(!document.title.startsWith('*'),'saved clears the dirty mark')
  await step('ctrl+shift+s downloads',()=>key('S',{ctrlKey:true,shiftKey:true}))
  await step('save from menu',()=>{edit(cellN('Wiring loom','name'),'Wiring loom 2');enter();menu('File','save')})
  await step('save as from menu',()=>menu('File','saveAs'))
  await step('undo after save marks dirty',()=>key('z',{ctrlKey:true}))
  await step('fsa save as',async()=>{window.showSaveFilePicker=async o=>{G.ev.push('save picker '+o.suggestedName+' '+JSON.stringify(o.types));return new Handle('picked.gantt.json','')};key('S',{ctrlKey:true,shiftKey:true});await sleep(30)})
  await step('fsa save to the same handle',async()=>{edit(cellN('Wiring loom','dur'),'5');enter();key('s',{ctrlKey:true});await sleep(30)})
  await step('fsa save asks permission',async()=>{window.showSaveFilePicker=async()=>{throw Error('unused')};key('S',{ctrlKey:true,shiftKey:true});await sleep(30)})
  await step('fsa picker cancelled',async()=>{window.showSaveFilePicker=async()=>{throw new DOMException('cancel','AbortError')};key('S',{ctrlKey:true,shiftKey:true});await sleep(30)})
  await step('fsa open',async()=>{window.showOpenFilePicker=async o=>{G.ev.push('open picker '+JSON.stringify(o));return [new Handle('opened.gantt.json',G.ex)]};key('o',{ctrlKey:true});await sleep(30)})
  await step('fsa open fails',async()=>{window.showOpenFilePicker=async()=>{throw Error('disk on fire')};key('o',{ctrlKey:true});await sleep(30)})
  await step('fsa open cancelled',async()=>{window.showOpenFilePicker=async()=>{throw new DOMException('cancel','AbortError')};key('o',{ctrlKey:true});await sleep(30)})
  window.showSaveFilePicker=undefined;window.showOpenFilePicker=undefined

  // exports
  await step('export svg',()=>menu('File','expSvg'))
  ok(lastEvents().some(e=>e.download==='opened.svg'&&e.content.startsWith('<svg')),'svg export')
  await step('export pdf',()=>menu('File','expPdf'))
  ok(lastEvents().some(e=>e.download==='opened.pdf'&&e.content.startsWith('%PDF-1.6')&&e.content.endsWith('%%EOF')),'pdf export')
  await step('export filtered',async()=>{menu('View','fGoal');menu('View','fRange');menu('File','expSvg');menu('File','expPdf');await sleep(1100)})
  await step('export collapsed',async()=>{menu('View','fClear');mouse(tg('Build'),'mousedown');mouse(tg('Design'),'mousedown');menu('File','expSvg');menu('File','expPdf');await sleep(1100)})
  await step('expand after export',()=>byId('xAll').click())

  // loading odd files
  await step('open invalid json',()=>openVia('{bad','bad.json'))
  ok(lastEvents().some(e=>String(e).startsWith('alert')),'invalid file alerts')
  await step('open json that is not a project',()=>openVia('{"tasks":5}','x.json'))
  await step('open a messy project',()=>openVia(CRAFT,'messy.gantt.json'),true)
  await step('export the messy project',async()=>{menu('File','expSvg');menu('File','expPdf');await sleep(1100)})
  await step('wide zoomed scroll',()=>scrollTo(5000,0))
  await step('scroll back',()=>scrollTo(0,0))

  // new file
  await step('edit before new',()=>{edit(cellR(0,'name'),'Messy top');enter()})
  G.confirm=false
  await step('new declined',()=>menu('File','new'))
  G.confirm=true
  await step('new accepted',()=>menu('File','new'),true)
  await step('new when clean has no prompt',()=>menu('File','new'))
  await step('insert into an empty project',()=>{menu('Edit','insert')})
  await step('delete it',()=>menu('Edit','del'))
  await step('undo from menu',()=>menu('Edit','undo'))

  // leave a state for the reload phase: example open, edited, a group collapsed, a filter on
  await step('reopen example',async()=>{key('o',{ctrlKey:true});await openVia(G.ex,'rover.gantt.json')})
  await step('edits before reload',()=>{edit(cellN('Bench tests','dur'),'9');enter();edit(cellN('Wiring loom','start'),'2026-12-14');enter();mouse(tg('Procurement'),'mousedown');menu('View','fWip')})
}

if(G.phase==='p2'){
  await step('restored after reload',()=>{},true)
  ok(document.title.startsWith('*'),'dirty mark restored')
  await step('undo restored history',()=>key('z',{ctrlKey:true}))
  await step('undo again',()=>key('z',{ctrlKey:true}))
  await step('undo to the opened file',()=>{for(let k=0;k<5;k++)key('z',{ctrlKey:true})})
}

if(G.phase==='p3'){
  await step('corrupt storage starts empty',()=>{},true)
  await step('works after corrupt storage',()=>{edit(cellR(0,'name'),'X');enter()})
}

if(G.phase==='p4'){
  await step('seeded doc without history',()=>{},true)
  await step('undo with no history',()=>key('z',{ctrlKey:true}))
  await step('edit then undo',()=>{edit(cellN('Design','name'),'Design 2');enter();key('z',{ctrlKey:true})})
  await step('save clears dirty',()=>key('s',{ctrlKey:true}))
}

window.__RESULT=JSON.stringify(out) // run.py polls for this
})()

// Injected by run.py before the app's own script. Freezes the clock, stubs confirm/alert, file
// pickers and downloads so the scenario can observe them, records page errors, and seeds
// localStorage for the start-up phases. window.__EX (the example project text) is set just before.
(()=>{
  const T=window.__T={phase:location.hash.slice(1)||'p1',ex:window.__EX,ev:[],blobs:new Map(),confirm:true}
  const RD=Date, FIX=RD.UTC(2026,10,20,10,0,0)
  window.Date=class extends RD{constructor(...a){a.length?super(...a):super(FIX)}static now(){return FIX}}
  window.confirm=m=>{T.ev.push('confirm: '+m);return T.confirm}
  window.alert=m=>T.ev.push('alert: '+m)
  // Firefox has no File System Access API; the scenario installs mock pickers where it tests them.
  window.showOpenFilePicker=undefined;window.showSaveFilePicker=undefined
  // keep each Blob's content so downloads can be read synchronously (latin-1 for bytes)
  const OB=Blob
  window.Blob=class extends OB{constructor(p=[],o){super(p,o);this.__s=p.map(x=>{if(typeof x==='string')return x;let s='';for(const b of new Uint8Array(x.buffer||x))s+=String.fromCharCode(b);return s}).join('')}}
  const oc=URL.createObjectURL
  URL.createObjectURL=b=>{const u=oc.call(URL,b);T.blobs.set(u,b);return u}
  HTMLAnchorElement.prototype.click=function(){T.ev.push({download:this.download,blob:T.blobs.get(this.href)})}
  const ic=HTMLInputElement.prototype.click
  HTMLInputElement.prototype.click=function(){if(this.type==='file')T.ev.push('file picker: #'+this.id);else ic.call(this)}
  addEventListener('error',e=>T.ev.push('page error: '+e.message))
  addEventListener('unhandledrejection',e=>T.ev.push('unhandled rejection: '+(e.reason&&e.reason.message||e.reason)))
  if(T.phase==='p3')localStorage.setItem('gantt','{not json')
  if(T.phase==='p4'){
    localStorage.setItem('gantt',JSON.stringify({fname:'seed.gantt.json',dirty:true,doc:window.__EX}))
    localStorage.setItem('ganttView',JSON.stringify({col:[2],filt:{wip:true}}))
  }
})()

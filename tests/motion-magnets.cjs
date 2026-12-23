// Real pointer capture and rendered panes, with timed events for repeatable
// slow approaches and fast crossings independent of the test machine's load.
const assert=require('node:assert/strict')
const path=require('node:path')
const {pathToFileURL}=require('node:url')
const {chromium}=require('playwright')
const catalog=require('../runtime/MS-MCP/src/official.json')
const url=pathToFileURL(path.resolve(__dirname,'../ui/index.html')).href
const near=(a,b,label)=>assert(Math.abs(a-b)<.05,label+': '+a+' vs '+b)

async function exercise(p,definitions){
 const errors=[]
 p.on('pageerror',e=>errors.push(e.message))
 p.setDefaultTimeout(6000)
 await p.addInitScript(({catalog,definitions})=>{
  window.__TAURI_INTERNALS__={}
  window.rejected=[]
  window.__TAURI__={core:{invoke:async(cmd,{method}={})=>{
   if(cmd==='window_action')return false
   if(cmd==='rpc'){
    if(method==='init')return {keys:[],definitions,prefs:{recent:[],library:'C:/fixture/library'}}
    if(method==='officialCatalog')return catalog
    if(method==='environment'||method==='chemStatus')return {available:false}
   }
   rejected.push([cmd,method])
   throw Error('Unexpected bridge request '+cmd+' '+method)
  }}}
 },{catalog,definitions})
 await p.goto(url)
 await p.waitForFunction(()=>!busy)
 await p.evaluate(()=>mnPulse.update([{id:'fixture',kind:'workflow',status:'running',totalSteps:4,
  steps:[{step:1,status:'completed'},{step:2,status:'running'}]}]))
 const width=selector=>p.locator(selector).evaluate(el=>el.getBoundingClientRect().width)
 async function miniFits(){
  const fit=await p.locator('aside .mnMini').evaluate(el=>{
   const aside=el.closest('aside'),box=el.getBoundingClientRect()
   const active=aside.querySelector('.nav.active').getBoundingClientRect()
   const plate=aside.querySelector('.plate').getBoundingClientRect()
   return aside.scrollWidth===aside.clientWidth&&el.scrollWidth===el.clientWidth&&
    box.right<aside.getBoundingClientRect().right&&box.bottom<=aside.querySelector('.nav.end').getBoundingClientRect().top&&
    Math.abs(plate.width-active.width)<1
  })
  assert(fit,'mini task, divider and active navigation remain aligned')
 }
 const saved=()=>p.evaluate(()=>JSON.parse(localStorage.getItem('molnest.paneWidths.v1')))
 async function gesture(id,dx,mode='slow'){
  const handle=p.locator('[data-divider='+id+']')
  const box=await handle.boundingBox()
  await handle.evaluate(el=>el.addEventListener('pointerdown',start=>{
   window.sampleDrag=(type,x,dt,altKey=false)=>{
    const event=new PointerEvent(type,{isPrimary:true,bubbles:true,altKey,
     clientX:start.clientX+x,pointerId:start.pointerId})
    Object.defineProperty(event,'timeStamp',{value:start.timeStamp+dt})
    el.dispatchEvent(event)
   }
  },{once:true}))
  await p.mouse.move(box.x+box.width/2,box.y+box.height/2)
  await p.mouse.down()
  const result=await handle.evaluate(async(el,{id,dx,mode})=>{
   const frame=()=>new Promise(requestAnimationFrame)
   const pane=document.querySelector(id==='nav'?'aside':id==='steps'?'.wfRail':'.wfInspector,.prop:not(.wfSplit)')
   const size=()=>pane.getBoundingClientRect().width
   const raw=size()+dx*(id==='nav'?1:-1)
   sampleDrag('pointermove',dx-Math.sign(dx)*3,5)
   sampleDrag('pointermove',dx,mode==='fast'?6:35)
   await frame()
   const preview=size()
   if(mode==='alt'){
    window.dispatchEvent(new KeyboardEvent('keydown',{key:'Alt',altKey:true}))
    await frame()
   }
   const tracking=size()
   sampleDrag(mode==='cancel'?'pointercancel':'pointerup',dx,70,mode==='alt')
   const shell=document.querySelector('.shell')
   const easing=shell.getAnimations().some(a=>a.transitionProperty?.startsWith('--pane-'))
   return {raw,preview,tracking,easing}
  },{id,dx,mode})
  await p.mouse.up()
  await p.waitForFunction(()=>!document.querySelector('.paneLanding'))
  if(mode==='fast')near(result.preview,result.raw,'no delay on quick crossing')
  else {
   const pull=Math.abs(result.raw-result.preview)
   assert(pull>0&&pull<2,'soft pull for '+id+' '+JSON.stringify(result))
  }
  if(mode==='alt')near(result.tracking,result.raw,'Alt releases a live magnet')
  if(mode!=='slow')assert(!result.easing,'no landing during '+mode)
  return result
 }
 assert((await gesture('nav',26)).easing,'release eases the last few pixels')
 near(await width('aside'),250,'one sixth of 1500')
 near(await width('.glassTitle'),250,'window controls')
 near((await saved()).nav,250,'saved settled size')
 await miniFits()
 await gesture('nav',-34,'fast')
 near(await width('aside'),216,'quick crossing past the default')
 await gesture('nav',30,'alt')
 near(await width('aside'),246,'Alt saves exact pointer position')
 await gesture('nav',-22,'cancel')
 near((await saved()).nav,246,'cancel keeps saved width')
 await p.emulateMedia({reducedMotion:'reduce'})
 await gesture('nav',-22,'reduce')
 near(await width('aside'),220,'default restored immediately')
 assert.equal(await saved(),null)
 await gesture('inspector',-91,'reduce')
 near(await width('.prop'),427,'two to one editor and overview')
 await p.locator('[data-divider=inspector]').dblclick()
 await p.evaluate(()=>{
  m.workflow.steps=[{id:'fixture',module:'Forcite',task:'Dynamics',settings:{},source:null,guests:[]}]
 })
 await p.locator('aside [data-op="goto:4"]').click()
 await p.waitForFunction(()=>!busy&&document.querySelector('.wfRail'))
 await p.emulateMedia({reducedMotion:'no-preference'})
 await gesture('steps',-74)
 near(await width('.wfRail'),316,'two to one editor and steps')
 const editor=await width('.work')
 assert((await gesture('inspector',-53)).easing)
 near(await width('.wfInspector'),389,'three fifths of shared right side')
 near(await width('.wfRail'),259,'companion column follows the landing')
 near(await width('.work'),editor,'shared divider preserves editor')
 await p.setViewportSize({width:940,height:620})
 await p.locator('[data-divider=nav]').press('Home')
 near(await width('aside'),180,'minimum width')
 await miniFits()
 assert.deepEqual(await p.evaluate(()=>[dirty,rejected]),[false,[]])
 assert.deepEqual(errors,[])
 console.log('PASS pane magnets: three and four columns, default, reading ratios, fast crossing, Alt, cancel, reduced motion, persisted landing')
}

;(async()=>{
 const {definitions}=await import('../runtime/research.mjs')
 const browser=await chromium.launch({headless:true,...(process.env.EDGE_PATH?{executablePath:process.env.EDGE_PATH}:{channel:'msedge'})})
 try{
  await exercise(await browser.newPage({viewport:{width:1500,height:890},offline:true,reducedMotion:'no-preference'}),definitions)
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})

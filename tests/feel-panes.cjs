// Headless, offline desktop fixture. The existing pane-resize test covers
// keyboard controls, constraints and reopening. Exercise sub-frame input here.
const assert=require('node:assert/strict')
const path=require('node:path')
const {pathToFileURL}=require('node:url')
const {chromium}=require('playwright')
const catalog=require('../runtime/MS-MCP/src/official.json')
const url=pathToFileURL(path.resolve(__dirname,'../ui/index.html')).href

async function check(p,definitions){
 const errors=[]
 p.on('pageerror',e=>errors.push(e.message))
 p.setDefaultTimeout(6000)
 await p.addInitScript(({catalog,definitions})=>{
  window.__TAURI_INTERNALS__={}
  window.__TAURI__={core:{invoke:async(cmd,{method}={})=>{
   if(cmd==='window_action')return false
   if(cmd==='rpc'){
    if(method==='init')return {keys:[],definitions,prefs:{recent:[],library:'C:/fixture/library'}}
    if(method==='officialCatalog')return catalog
    if(method==='environment'||method==='chemStatus')return {available:false}
   }
   throw Error('Unexpected bridge request '+cmd+' '+method)
  }}}
 },{catalog,definitions})
 await p.goto(url)
 await p.waitForFunction(()=>!busy)
 await p.evaluate(()=>{
  m.workflow.steps=[{id:'fixture',module:'CASTEP',task:'GeometryOptimization',settings:{},source:null,guests:[]}]
 })
 await p.locator('aside [data-op="goto:4"]').click()
 await p.waitForFunction(()=>!busy&&document.querySelector('[data-flow-setting]'))
 const fields=await p.evaluate(()=>{
  for(const group of document.querySelectorAll('.fpGroup'))group.open=true
  document.querySelector('#flowSearch').focus()
  return document.querySelectorAll('[data-flow-setting]').length
 })
 assert.equal(fields,Object.keys(catalog.CASTEP.GeometryOptimization.settings).length)
 const handle=p.locator('[data-divider=nav]')
 const width=()=>p.locator('aside').evaluate(el=>el.getBoundingClientRect().width)
 const saved=()=>p.evaluate(()=>localStorage.getItem('molnest.paneWidths.v1'))
 const settle=()=>p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))))
 // Unedited widths follow the viewport until their original limits. Check
 // both sides of the compact breakpoint and return to the starting width.
 for(const [w,expected] of [[940,[184,158,244]],[1140,[184,181,244]],[1141,[220,181,262]],[1620,[220,250,332]],[1500,[220,239,332]]]){
  await p.setViewportSize({width:w,height:890})
  await settle()
  const actual=await p.evaluate(()=>['aside','.wfRail','.wfInspector'].map(s=>
   Math.round(document.querySelector(s).getBoundingClientRect().width)))
  assert.deepEqual(actual,expected,'automatic widths at '+w+'px')
 }
 const original=await width()
 const start=async()=>{
  const box=await handle.boundingBox()
  await handle.evaluate(el=>el.addEventListener('pointerdown',e=>{
   window.sendPointer=(type,dx)=>el.dispatchEvent(new PointerEvent(type,{
    clientX:e.clientX+dx,pointerId:e.pointerId,isPrimary:true,bubbles:true
   }))
  },{once:true}))
  await p.mouse.move(box.x+box.width/2,box.y+box.height/2)
  await p.mouse.down()
 }
 // Start with real pointer capture, then replay multiple samples in one
 // task. The DOM and accessibility value must both track the latest sample.
 await start()
 const result=await handle.evaluate(async(el,original)=>{
  const nav=document.querySelector('aside')
  const offsets=[12,24,36,48,60,52,44,36,28,20]
  const errors=[]
  let changes=0
  const observer=new MutationObserver(records=>changes+=records.length)
  observer.observe(el,{attributeFilter:['aria-valuenow']})
  const t=performance.now()
  for(const dx of offsets){
   for(let i=3;i>=0;i--)sendPointer('pointermove',dx-i)
   await new Promise(requestAnimationFrame)
   const w=nav.getBoundingClientRect().width
   if(w!==original+dx||Number(el.getAttribute('aria-valuenow'))!==w)errors.push({dx,w})
  }
  observer.disconnect()
  return {changes,frames:offsets.length,errors,ms:Math.round(performance.now()-t)}
 },original)
 assert.deepEqual(result.errors,[])
 assert.equal(result.changes,result.frames,'redundant intermediate divider positions')
 assert.equal(await saved(),null)
 await p.evaluate(()=>{sendPointer('pointermove',70);sendPointer('pointerup',47)})
 assert.equal(await width(),original+47)
 await p.mouse.up()
 await settle()
 assert.deepEqual(await p.evaluate(()=>[
  document.querySelector('.glassTitle').getBoundingClientRect().width,
  parseFloat(getComputedStyle(document.querySelector('.shell'),'::before').width)
 ]),[original+47,original+47],'desktop title and sidebar backdrop follow the divider')
 const stored=await saved()
 assert.equal(JSON.parse(stored).nav,original+47)
 for(const stop of ['pointercancel','lostpointercapture','Escape','blur']){
  await start()
  await p.evaluate(async stop=>{
   sendPointer('pointermove',35)
   await new Promise(requestAnimationFrame)
   sendPointer('pointermove',55)
   if(stop==='Escape')window.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}))
   else if(stop==='blur')window.dispatchEvent(new Event('blur'))
   else sendPointer(stop,55)
  },stop)
  await p.mouse.up()
  await settle()
  assert.equal(await width(),original+47,stop)
  assert.equal(await saved(),stored,stop)
 }
 await start()
 await p.evaluate(()=>sendPointer('pointermove',30))
 await p.setViewportSize({width:940,height:620})
 await settle()
 await p.mouse.up()
 assert.equal(await handle.evaluate(el=>el.matches('.dragging')),false)
 await p.setViewportSize({width:1500,height:890})
 await settle()
 assert.equal(await width(),original+47)
 assert.equal(await saved(),stored)
 assert.deepEqual(await p.evaluate(()=>[document.activeElement.id,dirty]),['flowSearch',false])
 assert.deepEqual(errors,[])
 console.log('PASS pane tracking, release, cancellation and resize with',fields,'expanded fields',result)
}

;(async()=>{
 const {definitions}=await import('../runtime/research.mjs')
 const browser=await chromium.launch({headless:true,...(process.env.EDGE_PATH?{executablePath:process.env.EDGE_PATH}:{channel:'msedge'})})
 try{
  const p=await browser.newPage({viewport:{width:1500,height:890},offline:true})
  await check(p,definitions)
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})

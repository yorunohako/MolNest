// Offline desktop shell with in-memory queue records only.
const assert=require('node:assert/strict')
const {chromium}=require('playwright')
const {pathToFileURL}=require('node:url')
const path=require('node:path')

async function run(browser){
 const p=await browser.newPage({offline:true,viewport:{width:1360,height:840},reducedMotion:'no-preference'})
 p.setDefaultTimeout(4500)
 const errors=[]
 p.on('pageerror',e=>errors.push(e.message))
 await p.addInitScript(()=>{
  const schedule=window.setInterval
  window.setInterval=(fn,ms,...rest)=>ms===6000?(window.tick=fn,1):schedule(fn,ms,...rest)
  window.__TAURI_INTERNALS__={}
  window.unexpected=[]
  window.calls=[]
  window.rows=[]
  window.snapshot=()=>structuredClone({jobs:rows,info:{availableCores:8,maxCores:2,waiting:0}})
  window.__TAURI__={core:{invoke:async(cmd,{method,params}={})=>{
   if(cmd==='window_action')return false
   if(cmd==='rpc'){
    calls.push(method)
    if(method==='init')return {prefs:{recent:[]},queueSnapshot:true,liveProgress:true,items:[],keys:[],definitions:{catalog:{trajectory:{items:{RDF:['径向分布']}}},groupModes:{All:['全体系']}}}
    if(method==='activeJobs')return snapshot().jobs.filter(j=>j.status==='running')
    if(method==='liveProgress')return {id:params.id,step:current.step,series:[]}
    if(method==='environment'||method==='chemStatus')return {available:false}
    if(method==='queueSnapshot'){if(window.readGate)await readGate;return snapshot()}
    if(method==='recent')return []
    if(method==='officialCatalog')return {}
   }
   unexpected.push([cmd,method])
   throw Error('Unexpected '+cmd+'/'+method)
  }}}
 })
 await p.goto(pathToFileURL(path.resolve(__dirname,'../ui/index.html')).href)
 const idle=()=>p.waitForFunction(()=>!busy)
 await idle()
 const mini=p.locator('aside .mnMini')
 assert.equal(await mini.count(),0)
 await p.evaluate(()=>{
  window.current={id:'b'.repeat(16),kind:'workflow',name:'队列预览',jobDir:'012_work',status:'running',stage:'2/4 Forcite Dynamics',
   totalSteps:4,step:2,elapsedSeconds:121,steps:[1,2].map(step=>({step,module:'Forcite',task:'Dynamics',status:step===1?'completed':'running'}))}
  rows=[current]
  return Promise.all([tick(),tick()])
 })
 assert.equal(await p.evaluate(()=>calls.filter(m=>m==='activeJobs').length),1)
 assert.match(await mini.innerText(),/已完成 1 \/ 4 步/)
 assert.equal(await mini.evaluate(el=>el.getAnimations({subtree:true}).some(a=>a.animationName==='mnBreathe')),true)
 const fit=async()=>{
  const dims=await p.evaluate(()=>{
   const aside=document.querySelector('aside')
   const nodes=[...aside.querySelectorAll('button')]
   const boxes=nodes.map(el=>el.getBoundingClientRect())
   const plate=aside.querySelector('.plate').getBoundingClientRect()
   const nav=aside.querySelector('.nav.active').getBoundingClientRect()
   const meta=aside.querySelector('.mnMiniMeta>span:last-child')
   return {fit:aside.clientWidth===aside.scrollWidth&&aside.clientHeight===aside.scrollHeight,
    aligned:Math.abs(plate.top-nav.top)<1,overlap:boxes.some((r,i)=>i&&r.top<boxes[i-1].bottom-.5),
    clipped:meta.scrollWidth>meta.clientWidth}
  })
  assert.deepEqual(dims,{fit:true,aligned:true,overlap:false,clipped:false},JSON.stringify([p.viewportSize(),dims]))
 }
 await p.emulateMedia({reducedMotion:'reduce'})
 await p.click('aside [data-op="goto:7"]')
 await idle()
 for(const [width,height] of [[1360,840],[1260,799],[1200,761],[1100,721],[1040,681],[940,620]]){
  await p.setViewportSize({width,height})
  await p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))))
  await fit()
 }
 assert.equal(await mini.evaluate(el=>el.getAnimations({subtree:true}).length),0)
 await mini.click()
 await idle()
 const card=p.locator('[data-job="'+'b'.repeat(16)+'"]')
 const meter=card.getByRole('progressbar')
 assert.equal(await meter.getAttribute('aria-valuenow'),'1')
 assert.equal(await meter.getAttribute('aria-valuemax'),'4')
 assert.equal(await card.locator('[data-mn-step][data-mn-state=completed]').count(),1)
 assert.equal(await card.locator('[data-mn-step][data-mn-state=running]').count(),1)
 assert.equal(await card.evaluate(el=>el===document.activeElement),true)
 await p.emulateMedia({reducedMotion:'no-preference'})
 assert(await p.evaluate(async()=>{
  current.steps[1].status='completed'
  current.steps.push({...current.steps[1],step:3,status:'running'})
  current.step=3
  await tick()
  return document.querySelectorAll('.mnChecked').length===1&&document.querySelector('.mnChecked').dataset.mnStep==='2'
 }))
 assert.equal(await p.evaluate(()=>calls.filter(m=>m==='activeJobs').length),1)
 assert.equal(await meter.getAttribute('aria-valuenow'),'2')
 await p.emulateMedia({reducedMotion:'reduce'})
 await p.click('[data-op="center:filter:attention"]')
 await idle()
 assert.equal(await card.count(),0)
 await p.evaluate(()=>{window.readGate=new Promise(r=>window.release=r)})
 await mini.click()
 await p.waitForFunction(()=>busy)
 await p.evaluate(()=>{
  current.status='failed';current.steps[2].status='failed'
  rows.unshift({...current,id:'a'.repeat(16),kind:'pack',status:'running',totalSteps:1,step:1,steps:[],stage:'初始化'})
  release()
 })
 await idle()
 assert.equal(await card.evaluate(el=>el===document.activeElement),true)
 assert.equal(await card.locator('[data-mn-state=failed][data-mn-step]').count(),1)
 assert.equal(await meter.count(),0)
 assert.doesNotMatch(await mini.innerText(),/已完成|%/)
 assert.equal(await mini.locator('.mnMiniTrack>i').count(),0)
 await p.evaluate(()=>{rows[0].alert='超过 30 分钟';return tick()})
 assert.match(await mini.innerText(),/待核实/)
 await p.evaluate(()=>{
  rows[0].status='unknown'
  rows[0].steps=[{step:1,task:'AmorphousCell',status:'running'}]
  rows.push({id:'batch',name:'批量',jobDir:'batch',kind:'research',batch:true,status:'running',
   batchTasks:[1,2,3].map(()=>({task:'RDF',parameters:{}})),
   steps:[{step:1,status:'failed'},{step:2,status:'completed'},{step:3,status:'running'}]})
  return tick()
 })
 assert.match(await p.locator('.jobDetails [data-mn-state=unknown]').textContent(),/待核实/)
 assert.match(await mini.innerText(),/已完成 1 \/ 3 项/)
 assert.equal(await p.locator('.jobAnalysis[data-mn-state=completed]').count(),1)
 assert.equal(await p.locator('.jobAnalysis[data-mn-state=failed]').count(),1)
 await p.evaluate(()=>{rows.at(-1).status='failed';return tick()})
 assert.equal(await mini.count(),0)
 await p.click('aside [data-op="goto:7"]')
 await idle()
 assert.equal(await p.evaluate(async()=>{
  const before=calls.length
  await tick()
  await tick()
  return calls.slice(before).filter(m=>m==='activeJobs').length
 }),1)
 assert.deepEqual(await p.evaluate(()=>unexpected),[])
 assert.deepEqual(errors,[])
 console.log('PASS offline queue, completed-step counts, partial failures, focus by ID, alert and reduced motion, 940 × 620 to 1360 × 840')
}
;(async()=>{
 const browser=await chromium.launch({headless:true,...(process.env.EDGE_PATH?{executablePath:process.env.EDGE_PATH}:{channel:'msedge'})})
 try{await run(browser)}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})

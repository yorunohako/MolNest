// Exercise the task center and its existing timer, without starting a worker.
const assert=require('node:assert/strict')
const {chromium}=require('playwright')
const path=require('node:path')
const {pathToFileURL}=require('node:url')

async function run(browser){
 const p=await browser.newPage({offline:true,reducedMotion:'reduce',viewport:{width:1150,height:700}})
 const errors=[]
 p.on('pageerror',e=>errors.push(e.message))
 p.setDefaultTimeout(5000)
 await p.addInitScript(()=>{
  window.timers=[]
  const schedule=window.setInterval
  window.setInterval=(fn,ms,...args)=>ms===6000?timers.push(fn):schedule(fn,ms,...args)
  window.tick=async()=>{await timers[0]();await new Promise(requestAnimationFrame)}
  window.calls=[]
  window.unexpected=[]
  const step={step:1,module:'Forcite',task:'GeometryOptimization',status:'running'}
  window.job={id:'live',kind:'workflow',jobDir:'001',status:'running',name:'模拟任务',step:1,totalSteps:2,steps:[step]}
  window.rows=[job,{...job,id:'waiting',status:'queued'},{...job,id:'done',status:'completed'},
   {...job,id:'pack',kind:'pack'},{...job,id:'energy',kind:'compute',steps:[],module:'Forcite',task:'Energy'}]
  window.result={id:job.id,step:1,status:'running',converged:null,series:[],note:'等待原生报告'}
  window.__TAURI__={core:{invoke:async(cmd,{method,params}={})=>{
   if(cmd==='rpc'){
    if(method==='init')return {liveProgress:true,queueSnapshot:true,prefs:{recent:[]},keys:[],definitions:{catalog:{}}}
    if(method==='environment'||method==='chemStatus')return {available:false}
    if(method==='officialCatalog')return {}
    if(method==='queueSnapshot')return structuredClone({jobs:rows,info:{waiting:1,maxCores:2,availableCores:8}})
    if(method==='activeJobs')return []
    if(method==='liveProgress'){
     calls.push(params)
     const snapshot=structuredClone(result)
     if(window.delay){window.delay=false;await new Promise(r=>window.resume=r)}
     if(window.fail)throw Error('failed mock read')
     return snapshot
    }
   }
   unexpected.push([cmd,method])
   throw Error('unexpected '+cmd+' '+method)
  }}}
 })
 await p.goto(pathToFileURL(path.resolve(__dirname,'../ui/index.html')).href)
 await p.waitForFunction(()=>!busy)
 await p.click('[data-op="goto:5"]')
 await p.waitForFunction(()=>!busy&&document.querySelector('mn-live-chart')?.innerText.includes('等待原生报告'))
 const chart=p.locator('mn-live-chart')
 const text=()=>chart.innerText()
 const poll=()=>p.evaluate(()=>tick())
 const n=()=>p.evaluate(()=>calls.length)
 assert.equal(await chart.count(),1)
 assert.equal(await chart.locator('svg').count(),0)
 assert.equal(await p.evaluate(()=>timers.length),1)
 assert.deepEqual(await p.evaluate(()=>calls),[{id:'live'}])
 // Only the native output changes. The queue snapshot remains identical.
 await p.evaluate(()=>{
  window.energy={key:'e',label:'总能量',unit:'kcal/mol',xLabel:'迭代序号',points:[[0,-370.01]],source:'MS 原生图表'}
  window.force={key:'f',label:'最大力',unit:'eV/Å',xLabel:'迭代序号',points:[[1,1],[2,.2],[3,null],[4,.002],[5,.000002]],source:'CASTEP'}
  Object.assign(result,{iteration:6,updatedAt:'2026-01-01T09:01:23Z',series:[energy,force],note:''})
 })
 await poll()
 assert.equal(await n(),2)
 assert.match(await text(),/当前迭代 6（Status\.txt）/)
 assert.match(await text(),/仅 1 个数据点/)
 assert.match(await text(),/MS 原生图表/)
 assert.doesNotMatch(await text(),/已收敛|未收敛|阈值|%|NaN|undefined/)
 assert.match(await chart.locator('svg').getAttribute('aria-label'),/总能量.*-370.01.*kcal\/mol/)
 await chart.getByRole('button',{name:'最大力'}).focus()
 await p.keyboard.press('Enter')
 assert.match(await text(),/0.000002 eV\/Å/)
 assert.equal((await chart.locator('.mnLiveStroke').getAttribute('d')).match(/M/g).length,2)
 const before=await chart.locator('svg').boundingBox()
 await p.evaluate(()=>{
  job.elapsedSeconds=123
  force.threshold=0.0000004
  force.points.push([6,.02])
  result.truncated=true
 })
 await poll()
 assert.match(await text(),/部分数据/)
 assert.match(await text(),/阈值 4e-7/)
 assert.equal(await chart.locator('.mnLiveLimit').count(),1)
 assert.equal(await chart.locator('button:focus').innerText(),'最大力')
 assert.equal(await chart.locator('button:focus').getAttribute('aria-pressed'),'true')
 assert.equal((await chart.locator('svg').boundingBox()).height,before.height)
 // Updating a different queue entry must leave this active card and its
 // focused metric button mounted, even with a chart inside the card.
 assert.deepEqual(await p.evaluate(async()=>{
  const target=document.activeElement,card=target.closest('[data-job]')
  rows[2].summary='另一个任务更新'
  await tick()
  return [card.isConnected,target===document.activeElement,document.querySelector('[data-job=done]').innerText.includes(rows[2].summary)]
 }),[true,true,true])
 // Partial writes can omit the selected metric. Never show another metric
 // under the user's selection, even if it is the only one available.
 await p.evaluate(()=>{result.series=[energy]})
 await poll()
 assert.match(await text(),/等待「最大力」/)
 assert.equal(await chart.locator('svg').count(),0)
 assert.equal(await chart.locator('button:focus').innerText(),'最大力')
 assert.equal(await chart.locator('button[aria-pressed=true]').innerText(),'最大力')
 await p.evaluate(()=>{result.series=[]})
 await poll()
 assert.match(await text(),/等待「最大力」/)
 await p.evaluate(()=>{result.series=[{...force,key:'other',source:'另一张原生图表'}]})
 await poll()
 assert.equal(await chart.locator('svg').count(),0)
 assert.match(await chart.locator('button[aria-pressed=false]').innerText(),/另一张原生图表/)
 await p.evaluate(()=>{result.series=[energy,force]})
 await poll()
 assert.equal(await chart.locator('button:focus').innerText(),'最大力')
 assert.match(await chart.locator('svg').getAttribute('aria-label'),/最大力/)
 await p.evaluate(()=>{result.series=[force,energy]})
 await poll()
 assert.match(await chart.locator('svg').getAttribute('aria-label'),/最大力/)
 await p.evaluate(()=>{result.series=[energy]})
 await poll()
 await chart.getByRole('button',{name:'总能量'}).click()
 await p.evaluate(()=>{result.series=[force,energy]})
 await poll()
 assert.match(await chart.locator('svg').getAttribute('aria-label'),/总能量/)
 await chart.getByRole('button',{name:'最大力'}).click()
 await p.evaluate(()=>{window.fail=true})
 await poll()
 assert.match(await text(),/上次读取.*刷新失败/)
 assert.match(await text(),/0.02 eV\/Å/)
 await p.evaluate(()=>{
  fail=false
  delete force.threshold
  force.points=[[0,125],[1,.21],[0,1.000000000001],[2,1.000000000002]]
  force.source='<img src=x onerror=alert(1)>'
 })
 await poll()
 assert.doesNotMatch(await text(),/125|阈值|刷新失败/)
 assert.match(await text(),/1.000000000001/)
 assert.equal(await chart.locator('img').count(),0)
 await p.setViewportSize({width:940,height:620})
 assert(await chart.evaluate(el=>el.scrollWidth<=el.clientWidth+1&&!el.getAnimations({subtree:true}).length))
 // A slow response cannot overwrite another step, or trigger overlapping reads.
 await p.evaluate(()=>{window.delay=true;result.note='旧步骤'})
 await poll()
 const pending=await n()
 await poll()
 assert.equal(await n(),pending)
 await p.evaluate(()=>{
  job.steps[0].status='completed'
  job.steps.push({step:2,module:'CASTEP',task:'GeometryOptimization',status:'running'})
  job.step=2
  result={id:job.id,step:2,status:'running',converged:false,series:[{...energy,label:'焓',unit:'eV',points:[[0,0],[1,0]]}],note:'第二步'}
 })
 await poll()
 await p.evaluate(async()=>{resume();await new Promise(requestAnimationFrame)})
 assert.match(await text(),/第二步/)
 assert.match(await text(),/未收敛（\.pl\.out）/)
 assert.doesNotMatch(await text(),/旧步骤|最大力|NaN|Infinity/)
 const count=await n()
 await p.evaluate(()=>{job.steps[1].status=job.status='completed'})
 await poll()
 await poll()
 assert.equal(await n(),count)
 assert.match(await text(),/上次读取/)
 assert.match(await text(),/第二步/)
 // Queue filters and older helpers must not schedule background file reads.
 await p.evaluate(()=>{
  job.steps[1].status=job.status='running'
  liveProgressSupported=false
 })
 await poll()
 assert.equal(await chart.count(),0)
 assert.equal(await n(),count)
 assert.deepEqual(await p.evaluate(()=>unexpected),[])
 assert.deepEqual(errors,[])
 console.log('PASS offline live charts',browser.version(),count,'reads')
}
;(async()=>{
 const browser=await chromium.launch({headless:true,...(process.env.EDGE_PATH?{executablePath:process.env.EDGE_PATH}:{channel:'msedge'})})
 try{await run(browser)}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})

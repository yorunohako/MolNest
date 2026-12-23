const {chromium}=require('playwright')
const path=require('path'),assert=require('node:assert/strict')
;(async()=>{
 const browser=await chromium.launch({...(process.env.EDGE_PATH?{executablePath:process.env.EDGE_PATH}:{channel:'msedge'}),headless:true})
 try{
 const p=await browser.newPage({viewport:{width:1120,height:720}})
 const errors=[]
 p.on('pageerror',e=>errors.push(e.message))
 await p.addInitScript(catalog=>window.__TAURI__={core:{invoke:async(cmd,{method})=>{
  if(method==='init')return {prefs:{recent:[],library:'Library'},keys:[]}
  if(method==='officialCatalog')return catalog
  if(method==='inspect')return []
  if(method==='environment'||method==='chemStatus')return {available:true}
  throw Error(method)
 }}},require('../runtime/MS-MCP/src/official.json'))
 await p.goto(require('url').pathToFileURL(path.resolve('ui/index.html')).href)
 const wait=ms=>p.waitForTimeout(ms)
 const goto=async i=>{await p.evaluate(i=>document.querySelector('aside [data-op="goto:'+i+'"]').click(),i);await p.waitForFunction(()=>!busy)}
 const match=async selector=>assert(await p.evaluate(s=>{
  const b=document.querySelector(s),r=b.getBoundingClientRect(),q=b.parentNode.querySelector('.plate').getBoundingClientRect()
  return Math.abs(r.top-q.top)<1&&Math.abs(r.left-q.left)<1&&Math.abs(r.width-q.width)<1
 },selector),selector)
 await wait(350)
 await match('.nav.active')
 // The project workspace is now collapsed initially. Reverse an open section.
 const f=p.locator('.prop [data-op=fold]').filter({hasText:'MS 输出位置'})
 await f.click()
 await wait(70)
 const reverse=await f.evaluate(el=>{
  const panel=el.nextElementSibling
  const before=springs.get(el).axes[0],y=panel.getBoundingClientRect().height
  if(!panel.inert||before.v>=0||!y)return false
  el.click()
  const after=springs.get(el).axes[0]
  return after.v===before.v&&after.x===before.x&&panel.getBoundingClientRect().height===y
 })
 assert(reverse,'fold lost position or velocity')
 await wait(425)
 assert(await f.evaluate(el=>!el.nextElementSibling.inert && el.nextElementSibling.offsetHeight>0))
 await goto(7);await wait(55)
 const delta=await p.evaluate(async()=>{
  const y=()=>document.querySelector('aside .plate').getBoundingClientRect().y
  const prev=y(),a=springs.get(document.querySelector('aside .plate')).axes[1]
  document.querySelector('aside [data-op="goto:1"]').click()
  // The new selection must inherit velocity even if it mounts synchronously.
  for(let n=0;busy&&n<32;n++)await Promise.resolve()
  const b=springs.get(document.querySelector('aside .plate')).axes[1]
  if(!(a.v>0&&a.v===b.v&&b.goal<a.goal))throw Error('navigation velocity lost')
  return Math.abs(y()-prev)
 })
 assert(delta<2,'jump '+delta)
 await wait(420);await match('.nav.active')
 await goto(3);await wait(370)
 await p.click('[data-op="box:1"]');await wait(60)
 assert(await p.evaluate(()=>{
  const plate=()=>document.querySelector('.group .plate')
  const x=plate().getBoundingClientRect().x,v=springs.get(plate()).axes[0].v
  document.querySelector('[data-op="box:0"]').click()
  return v>0&&springs.get(plate()).axes[0].v===v&&Math.abs(x-plate().getBoundingClientRect().x)<.1
 }),'packing selection lost momentum')
 await wait(440);await match('.group .sel')
 await goto(4);await wait(350)
 await p.locator('[data-op="wf:add"]').first().click()
 await p.focus('[data-wf-task="Forcite.GeometryOptimization"]')
 assert.equal(await p.evaluate(()=>document.activeElement.dataset.wfTask),'Forcite.GeometryOptimization')
 await p.keyboard.press('Space')
 await p.waitForFunction(()=>!busy)
 assert.equal(await p.locator('.wfStep').count(),1)
 await p.screenshot({path:require('path').join(require('os').tmpdir(),'MolNest-'+process.pid+'-motion.png')})
 await p.focus('[data-op="wf:remove"]')
 await p.keyboard.press('Space');await p.waitForFunction(()=>!busy)
 assert.equal(await p.locator('.wfStep').count(),0)
 await p.keyboard.press('Control+z');await p.waitForFunction(()=>!busy)
 assert.equal(await p.locator('.wfStep').count(),1)
 await p.click('[data-op=ask]')
 await wait(260)
 assert(await p.locator('dialog').isVisible())
 await p.keyboard.press('Escape');await wait(250)
 assert(!await p.locator('dialog').isVisible())
 await p.locator('aside [data-op="goto:3"]').click();await p.waitForFunction(()=>!busy)
 await wait(440)
 await p.setViewportSize({width:1360,height:840});await wait(150)
 await match('.nav.active');await match('.group .sel')
 const samples=await p.evaluate(()=>[30,60,120,144].map(hz=>{
  const a={x:0,v:0,goal:600}
  let peak=0,mid
  for(let i=1;i<=hz;i++){
   advanceSpring(a,1/hz,27,.93)
   if(i===hz/6)mid=a.x
   peak=Math.max(peak,a.x)
  }
  return {hz,mid,peak}
 }))
 console.log(samples)
 for(const s of samples){assert(Math.abs(samples[0].mid-s.mid)<.001);assert(s.peak<600.5)}
 assert.equal(await p.evaluate(()=>moving.size),0)
 await goto(7)
 await p.emulateMedia({reducedMotion:'reduce'})
 await wait(60);await match('.nav.active')
 assert.equal(await p.evaluate(()=>moving.size),0)
 await goto(2);await wait(40)
 await match('.nav.active')
 assert.equal(await p.evaluate(()=>document.getAnimations().length),0)
 assert.deepEqual(errors,[])
 console.log('PASS fold reversal, selection continuity, segments, dialog, resize, reduced motion')
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})

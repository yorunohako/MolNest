// Offline Edge. All project data and RPC replies live in this page.
const assert=require('node:assert/strict')
const path=require('node:path')
const {pathToFileURL}=require('node:url')
const {chromium}=require('playwright')
const catalog=require('../runtime/MS-MCP/src/official.json')

async function fixture(browser,ui){
 const p=await browser.newPage({viewport:{width:1360,height:840},reducedMotion:'reduce',offline:true})
 p.setDefaultTimeout(6000)
 const errors=[]
 p.on('pageerror',e=>{errors.push(e.message);console.error(e.message)})
 await p.addInitScript(specs=>{
  window.blocked=[]
  window.__TAURI__={core:{invoke:async(cmd,{method,params}={})=>{
   if(cmd==='rpc'){
    if(method==='init')return {prefs:{recent:[],library:''},keys:[],definitions:{}}
    if(method==='environment'||method==='chemStatus')return {available:false}
    if(method==='history'||method==='jobs')return []
    if(method==='officialCatalog')return specs
    if(method==='queue'&&params.action==='info')return {maxCores:2}
   }
   blocked.push([cmd,method])
   throw Error('Unexpected call '+cmd+' '+method)
  }}}
 },catalog)
 await p.goto(pathToFileURL(path.join(ui,'index.html')).href)
 await p.click('[data-op="goto:4"]')
 await p.waitForFunction(()=>!busy&&!!document.querySelector('.wfIntro'))
 await p.evaluate(()=>{
  m.input={key:'fixture.xsd'}
  m.workflow={auto:true,steps:Array.from({length:12},(_,i)=>({
   id:'sample-'+i,module:'Forcite',task:'Dynamics',guests:[],source:null,
   settings:{NumberOfSteps:5000,TimeStep:1,TrajectoryFrequency:100,Ensemble3D:i%2?'NVT':'NPT'}
  }))}
  draw(false)
 })
 assert.equal(await p.locator('.fpEntry').count(),164)
 return {p,async finish(){
  assert.deepEqual(await p.evaluate(()=>blocked),[])
  assert.deepEqual(errors,[])
  await p.close()
 }}
}

// Compare the same input events through synchronous layout. These timings
// exclude paint and automation overhead. Report actual values, no timing gates.
async function measure(p){
 return p.evaluate(async()=>{
  const root=document.querySelector('.flowParams'),work=root.closest('.work')
  const search=root.querySelector('#flowSearch'),out=root.querySelector('output')
  const temperature=root.querySelector('#flowField-Temperature'),steps=root.querySelector('#flowField-NumberOfSteps')
  const group=root.querySelector('#flowField-3DPeriodicvdWSummationMethod').closest('.fpGroup')
  const watch=new MutationObserver(()=>{})
  watch.observe(root,{subtree:true,attributes:true,childList:true})
  const samples={}
  function time(tag,act){
   watch.takeRecords()
   const start=performance.now()
   act()
   void work.scrollHeight
   const elapsed=performance.now()-start
   ;(samples[tag]??=[]).push([elapsed,watch.takeRecords().length])
  }
  function write(t,v){t.value=v;t.dispatchEvent(new Event('input',{bubbles:true}))}
  const round=()=>{
   search.focus()
   time('broad',()=>write(search,'e'))
   time('clearBroad',()=>write(search,''))
   for(const word of ['3DPeriodicvdW','静电','kcal/mol']){
    for(let i=1;i<=word.length;i++)time(i===1?'first':'refine',()=>write(search,word.slice(0,i)))
    if(out.textContent.startsWith('0 /'))throw Error(word)
    time('clear',()=>write(search,''))
   }
   for(const action of ['expand','collapse'])time(action,()=>group.querySelector('summary').click())
   for(const [el,str,tag] of [[temperature,'3031','temperature'],[steps,'163840','steps']]){
    el.focus()
    for(let i=1;i<=str.length;i++)time(tag,()=>write(el,str.slice(0,i)))
   }
  }
  round()
  for(const v of Object.values(samples))v.length=0
  for(let n=0;n<10;n++){
   await new Promise(requestAnimationFrame)
   round()
  }
  watch.disconnect()
  const stats={}
  for(const [tag,s] of Object.entries(samples)){
   const times=s.map(([ms])=>ms).sort((a,b)=>a-b)
   const quantile=q=>+times[Math.ceil(times.length*q)-1].toFixed(2)
   stats[tag]={n:s.length,medianMs:quantile(.5),p95Ms:quantile(.95),meanMs:+(times.reduce((a,b)=>a+b,0)/s.length).toFixed(3),
    panelMutationsPerEvent:+(s.reduce((n,a)=>n+a[1],0)/s.length).toFixed(2)}
  }
  return stats
 })
}

async function check(p){
 const work=p.locator('.work'),search=p.locator('#flowSearch')
 const field=k=>p.locator('[data-flow-setting="'+k+'"]')
 const foldState=()=>p.locator('.flowParams details').evaluateAll(a=>a.map(el=>el.open))
 const scroll=()=>work.evaluate(el=>el.scrollTop)
 const settings=()=>p.evaluate(()=>m.workflow.steps[0].settings)
 const focused=t=>t.evaluate(el=>el===document.activeElement)
 const initial=await settings()
 // The summary is still a keyboard-operated disclosure. Keep the user's
 // nested help open while filtering several screens lower in the editor.
 const vdW=p.locator('.fpGroup').filter({has:field('3DPeriodicvdWSummationMethod')})
 const title=vdW.locator(':scope>summary')
 await title.press('Enter')
 assert(await field('3DPeriodicvdWSummationMethod').isVisible())
 await title.press('Space')
 assert(!await field('3DPeriodicvdWSummationMethod').isVisible())
 await title.press('Enter')
 await vdW.locator('.fpHelp summary').first().click()
 await work.evaluate(el=>{el.scrollTop=el.scrollHeight*.68})
 const originalTop=await scroll(),folds=await foldState()
 assert(originalTop>500)
 await search.click()
 assert.equal(await scroll(),originalTop)
 const searchY=(await search.boundingBox()).y
 for(const phrase of ['静','静电','静电 三维','3dPeriodic','3dPeriodicVdW','3DPeriodicvdWSummationMethod','3DPeriodic','kcal/mol','Å','fs','xyz未匹配','温度']){
  await search.fill(phrase)
  const result=await p.evaluate(()=>{
   const terms=document.querySelector('#flowSearch').value.toLowerCase().split(' ')
   const entries=[...document.querySelectorAll('.fpEntry')]
   const count=entries.filter(el=>terms.every(t=>el.dataset.fpFind.includes(t))).length
   return {count,visible:entries.filter(el=>el.getClientRects().length).length,
    wrong:entries.some(el=>!!el.getClientRects().length!==terms.every(t=>el.dataset.fpFind.includes(t))),
    empty:!document.querySelector('.fpEmpty').hidden,text:document.querySelector('.fpSearch output').textContent}
  })
  assert.deepEqual(result,{count:result.count,visible:result.count,wrong:false,empty:result.count===0,text:result.count+' / 164'},phrase)
  assert(await focused(search))
  assert(Math.abs((await search.boundingBox()).y-searchY)<=1,'search moved for '+phrase)
 }
 await search.press('Escape')
 assert.equal(await search.inputValue(),'')
 assert.equal(await scroll(),originalTop)
 assert.deepEqual(await foldState(),folds)
 assert.deepEqual(await settings(),initial)
 assert(await focused(search))
 await search.pressSequentially('TimeStep')
 await field('TimeStep').fill('')
 await field('TimeStep').pressSequentially('1e-')
 assert.equal(await field('TimeStep').getAttribute('aria-invalid'),'true')
 assert.equal((await settings()).TimeStep,'')
 await field('TimeStep').press('1')
 assert.equal(await field('TimeStep').getAttribute('aria-invalid'),'false')
 assert.equal((await settings()).TimeStep,.1)
 assert.equal(await p.locator('[data-wf-duration]').inputValue(),'0.5')
 assert(await focused(field('TimeStep')))
 await search.fill('NumberOfSteps')
 const steps=field('NumberOfSteps')
 await steps.fill('')
 const y=await scroll()
 await steps.pressSequentially('163840')
 assert.equal((await settings()).NumberOfSteps,163840)
 assert.equal(await p.locator('[data-wf-duration]').inputValue(),'16.384')
 assert(await focused(steps))
 assert.equal(await scroll(),y)
 const act=async op=>{
  await p.locator('[data-op="wf:'+op+'"]').first().click()
  await p.waitForFunction(()=>!busy)
 }
 await act('undo')
 assert.equal(await steps.inputValue(),'5000')
 assert.equal(await search.inputValue(),'NumberOfSteps')
 await act('redo')
 assert.equal(await steps.inputValue(),'163840')
 await search.fill('3DPeriodic')
 assert(!await steps.isVisible())
 await work.evaluate(el=>{el.scrollTop=280})
 const filtered=await scroll()
 // Visit enough steps to force reconstruction instead of relying on the
 // same DOM nodes. The original view still belongs to the first step.
 for(const next of [1,2,3,4,0])await act('pick:'+next)
 assert.equal(await search.inputValue(),'3DPeriodic')
 assert.equal(await scroll(),filtered)
 await search.fill('')
 assert.equal(await scroll(),originalTop)
 assert.deepEqual(await foldState(),folds)
 assert.equal(await steps.inputValue(),'163840')
 // The last field must be reachable even when all groups are open. Layout
 // must not shift as initially offscreen controls become visible.
 await p.evaluate(()=>document.querySelectorAll('.fpGroup').forEach(el=>el.open=true))
 const before=await work.evaluate(el=>el.scrollHeight)
 const last=p.locator('[data-flow-setting]').last()
 await last.focus()
 await p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))))
 assert(await focused(last))
 assert.equal(await work.evaluate(el=>el.scrollHeight),before)
 const box=await last.boundingBox(),area=await work.boundingBox()
 assert(box.y>=area.y+47&&box.y+box.height<=area.y+area.height)
}

async function main(){
 const browser=await chromium.launch({headless:true,...(process.env.EDGE_PATH?{executablePath:process.env.EDGE_PATH}:{channel:'msedge'})})
 try{
  console.log('Edge',browser.version(),'1360x840, 12 steps, 164 fields')
  if(process.env.MOLNEST_BASE_UI){
   const base=await fixture(browser,path.resolve(process.env.MOLNEST_BASE_UI))
   console.log('Before',JSON.stringify(await measure(base.p)))
   await base.finish()
  }
  const ui=path.resolve(__dirname,'../ui')
  const current=await fixture(browser,ui)
  console.log('Current',JSON.stringify(await measure(current.p)))
  await current.finish()
  for(const [width,height] of [[1360,840],[940,620]]){
   const session=await fixture(browser,ui)
   await session.p.setViewportSize({width,height})
   await check(session.p)
   await session.finish()
  }
  console.log('PASS instant field filtering, keyboard, scroll, disclosures, draft validity and duration')
 }finally{await browser.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1})

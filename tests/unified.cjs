// UI-only test. A closed RPC allowlist keeps the real solver and user data out of reach.
const {chromium}=require('playwright')
const assert=require('node:assert/strict'),path=require('node:path')
const catalog=require('../runtime/MS-MCP/src/official.json')
;(async()=>{
 const b=await chromium.launch({...(process.env.EDGE_PATH?{executablePath:process.env.EDGE_PATH}:{channel:'msedge'}),headless:true})
 const p=await b.newPage({viewport:{width:960,height:640},reducedMotion:'reduce'})
 p.setDefaultTimeout(5000)
 const errors=[]
 p.on('pageerror',e=>errors.push(String(e)))
 try{
 await p.addInitScript(catalog=>{
  window.__TAURI__={core:{invoke:async(cmd,{method,params})=>{
   if(cmd!=='rpc')throw Error('Forbidden '+cmd)
   if(method==='init')return {prefs:{recent:[],library:'C:/mock'},keys:[],definitions:{}}
   if(method==='environment'||method==='chemStatus')return {available:false}
   if(method==='officialCatalog')return catalog
   if(method==='flowFile'&&params.path==='C:/mock/legacy.xtd')return {trajectoryStamp:[{size:10,mtimeMs:1},{size:20,mtimeMs:1}]}
   if(method==='inspect')return params.keys.map(key=>({key,hash:'fixture',atoms:192,charge:0,cell3d:true}))
   throw Error('Forbidden RPC '+method)
  }}}
 },catalog)
 await p.goto(require('url').pathToFileURL(path.resolve('ui/index.html')).href)
 const idle=()=>p.waitForFunction(()=>!busy)
 const click=async op=>{await p.locator('[data-op="'+op+'"]:visible').first().click();await idle()}
 const field=k=>p.locator('[data-flow-setting="'+k+'"]')
 const value=k=>field(k).inputValue()
 const step=()=>p.evaluate(()=>m.workflow.steps[0])
 const legacy=async (which='list',confirm=true)=>{
  await p.click('[data-op="wf:legacy"]')
  await p.selectOption('dialog[open] [data-key="set"]',which)
  await p.click(confirm?'#yes':'#no');await idle()
 }
 const duration=p.locator('[data-wf-duration]')
 const setDuration=async v=>{await duration.fill(v);await duration.blur()}
 await idle()
 await p.evaluate(async()=>{
  m=blank()
  m.input={key:'personal/packed.xsd',hash:'fixture'}
  m.choices.Forcite=['Dynamics']
  m.settings['Forcite.Dynamics']={NumberOfSteps:10000,TimeStep:0.5,Ensemble3D:'NVT',Temperature:298,TrajectoryFrequency:100}
  await go(4)
 })
 assert.equal(await p.locator('.wfStep').count(),0)
 assert.equal(await p.evaluate(()=>dirty),false)
 await legacy()
 assert.equal((await step()).task,'Dynamics')
 assert.equal(await value('Temperature'),'298')
 assert.equal(await duration.inputValue(),'5')
 assert.match(await p.innerText('.wfSource'),/packed/)
 assert.equal(await p.evaluate(()=>dirty),true)
 await setDuration('10')
 assert.equal(await value('NumberOfSteps'),'20000')
 await field('TimeStep').fill('1')
 assert.equal(await duration.inputValue(),'20')
 await setDuration('0.0001')
 assert.match(await p.innerText('.toast'),/步数/)
 assert.equal(await duration.inputValue(),'20')
 assert.equal(await value('NumberOfSteps'),'20000')
 await p.selectOption('[data-wf-unit]','1000')
 assert.equal(await duration.inputValue(),'0.02')
 await setDuration('0.005')
 assert.equal(await value('NumberOfSteps'),'5000')
 await p.selectOption('[data-wf-unit]','1')
 assert.equal(await duration.inputValue(),'5')
 await p.fill('#flowSearch','temperature')
 assert(await field('Temperature').isVisible())
 await p.evaluate(()=>openFlowTask('Forcite','Dynamics','3DPeriodicElectrostaticSummationMethod'))
 assert.equal(await p.evaluate(()=>document.activeElement.dataset.flowSetting),'3DPeriodicElectrostaticSummationMethod')
 await field('3DPeriodicElectrostaticSummationMethod').selectOption('Ewald')
 assert.equal((await step()).settings['3DPeriodicElectrostaticSummationMethod'],'Ewald')
 await p.evaluate(()=>openFlowTask('Forcite','Energy'))
 assert.deepEqual(await p.evaluate(()=>m.workflow.steps.map(s=>s.task)),['Dynamics','Energy'])
 assert.deepEqual(await p.evaluate(()=>m.choices.Forcite),['Dynamics'])
 await click('wf:pick:0')
 assert.equal(await value('NumberOfSteps'),'5000')
 assert.equal((await step()).settings.TimeStep,1)
 assert.equal(await p.evaluate(()=>m.settings['Forcite.Dynamics'].TimeStep),.5)
 await p.evaluate(async()=>{
  m=blank();m.module='Sorption'
  m.input={key:'personal/host.xsd',hash:'fixture'}
  m.adsorption.guest={key:'personal/guest.xsd',hash:'guest'}
  await go(4)
 })
 await legacy()
 assert.equal((await step()).task,'AdsorptionIsotherm')
 assert.equal(await value('UseFugacityLogScale'),'Yes')
 await p.fill('#flowSearch','Temperature')
 await field('Temperature').fill('315')
 await p.fill('[data-wg="0"][data-field="startKPa"]','2')
 const iso=await step()
 assert.deepEqual([iso.settings.Temperature,iso.guests[0].startKPa,iso.guests[0].inputDocument],[315,2,'personal/guest.xsd'])
 assert.deepEqual(await p.evaluate(()=>[m.adsorption.temperatureK,m.adsorption.startKPa]),[298,.1])
 await p.evaluate(()=>openFlowTask('Sorption','AdsorptionIsotherm','CurrentForcefield'))
 await field('CurrentForcefield').fill('Universal')
 assert.equal((await step()).settings.CurrentForcefield,'Universal')
 assert.equal(await p.evaluate(()=>m.forcefield),'COMPASSIII')
 await p.evaluate(async()=>{
  m=blank()
  m.choices.Forcite=['Dynamics']
  m.settings['Forcite.Dynamics']={Temperature:300}
  m.official={module:'Forcite',task:'Dynamics',inputDocument:'C:/mock/legacy.xtd',settings:{Temperature:351},components:[]}
  dirty=false
  await go(4)
 })
 await legacy('one',false)
 assert.equal(await p.evaluate(()=>dirty),false)
 assert.equal(await p.locator('.wfStep').count(),0)
 await legacy('list')
 assert.equal((await step()).settings.Temperature,300)
 await click('wf:remove')
 await legacy('one')
 assert.equal((await step()).settings.Temperature,351)
 assert.equal((await step()).source.path,'C:/mock/legacy.xtd')
 assert.equal((await step()).source.trajectoryStamp.length,2)
 assert.equal(await p.evaluate(()=>m.settings['Forcite.Dynamics'].Temperature),300)
 await p.evaluate(()=>{m.module='Sorption'})
 await p.click('[data-op="wf:json"]')
 const json=p.locator('dialog textarea')
 const raw=JSON.parse(await json.inputValue())
 assert.equal(raw.Temperature,351)
 raw['3DPeriodicElectrostaticSummationMethod']='Ewald'
 await json.fill(JSON.stringify(raw))
 await p.click('#yes');await idle()
 assert.equal((await step()).settings['3DPeriodicElectrostaticSummationMethod'],'Ewald')
 assert.equal(await p.evaluate(()=>m.module),'Sorption')
 assert.deepEqual(await p.evaluate(()=>m.official.settings),{Temperature:351})
 await p.evaluate(async()=>{
  m=blank()
  m.choices.Forcite=['GeometryOptimization','Dynamics']
  m.input={key:'personal/packed.xsd',hash:'fixture'}
  await go(4)
 })
 await legacy()
 assert.deepEqual(await p.evaluate(()=>m.workflow.steps.map(s=>s.task)),['GeometryOptimization','Dynamics'])
 assert.match(await p.innerText('.wfSource'),/packed/)
 const overflow=[]
 let count=0
 for(const [module,group] of Object.entries(catalog))for(const [task,spec] of Object.entries(group)){
  await p.evaluate(async ([module,task])=>{m=blank();await openFlowTask(module,task)},[module,task])
  const keys=await p.locator('[data-flow-setting]').evaluateAll(fields=>fields.map(t=>t.dataset.flowSetting))
  assert.deepEqual(keys.sort(),Object.keys(spec.settings).sort(),module+'.'+task)
  const issues=await p.evaluate(()=>[...document.querySelectorAll('.work,.prop,.wfRail,.wfList,.wfInspector,.wfEditor,footer')].filter(e=>e.scrollWidth>e.clientWidth+2).map(e=>[e.className,e.scrollWidth,e.clientWidth]))
  if(issues.length)overflow.push([module+'.'+task,issues])
  count++
 }
 assert.deepEqual(overflow,[])
 assert.deepEqual(errors,[])
 console.log('PASS workflow UI: legacy imports, dynamics duration, settings, isotherms, JSON, '+count+' tasks at 960px')
 }catch(e){console.error(errors,await p.locator('body').innerText().then(t=>t.slice(0,460)));throw e}
 finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})

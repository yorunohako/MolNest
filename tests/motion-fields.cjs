// Offline workbench with a synthetic project. No filesystem or compute RPC.
const assert=require('node:assert/strict')
const path=require('node:path')
const {pathToFileURL}=require('node:url')
const {chromium}=require('playwright')
const catalog=require('../runtime/MS-MCP/src/official.json')

async function main(){
 const browser=await chromium.launch({headless:true,...(process.env.EDGE_PATH?{executablePath:process.env.EDGE_PATH}:{channel:'msedge'})})
 try{
  const p=await browser.newPage({offline:true,viewport:{width:1120,height:730}})
  p.setDefaultTimeout(5000)
  const errors=[]
  p.on('pageerror',e=>errors.push(e.message))
  await p.addInitScript(specs=>{
   window.unexpected=[]
   window.__TAURI__={core:{invoke:async(cmd,{method,params}={})=>{
    if(cmd==='rpc'){
     if(method==='init')return {prefs:{recent:[],library:''},keys:[],definitions:{},items:[]}
     if(method==='environment'||method==='chemStatus')return {available:false}
     if(method==='history'||method==='jobs')return []
     if(method==='officialCatalog')return specs
     if(method==='queue'&&params.action==='info')return {maxCores:2}
    }
    unexpected.push([cmd,method])
    throw Error('Unexpected bridge action')
   }}}
  },catalog)
  const act=async key=>{
   await p.locator('[data-op="wf:'+key+'"]').first().click()
   await p.waitForFunction(()=>!busy)
  }
  const field=k=>p.locator('#flowField-'+k)
  const hint=k=>p.locator('#flowField-'+k+'-hint').textContent()
  const reset=k=>p.locator('.fpEntry').filter({has:field(k)}).locator('.fpReset')
  const search=p.locator('#flowSearch'),toggle=p.locator('.fpModified')
  const visible=()=>p.locator('[data-flow-setting]:visible').evaluateAll(els=>els.map(el=>el.dataset.flowSetting).sort())
  const settings=(index=0)=>p.evaluate(i=>m.workflow.steps[i].settings,index)
  const original={Ensemble3D:'NVE',Temperature:298,Pressure:0,AppendTrajectory:false,CurrentForcefield:'COMPASSIII'}
  await p.goto(pathToFileURL(path.resolve(__dirname,'../ui/index.html')).href)
  await p.click('[data-op="goto:4"]')
  await p.waitForFunction(()=>!busy&&!!document.querySelector('.wfIntro'))
  await p.evaluate(settings=>{
   m.input={key:'fixture.xsd'}
   m.workflow={auto:true,steps:[
    ['Forcite','Dynamics',settings],
    ['Forcite','GeometryOptimization',{UseMaxForce:false,MaxForce:0.002}],
    ['CASTEP','BandStructureAndDOS',{CalculateDOS:'Partial'}],
    ['Forcite','Dynamics',{}]
   ].map(([module,task,settings],i)=>({id:'case-'+i,module,task,settings,guests:[],source:null}))}
   draw(false)
  },original)
  assert.equal(await reset('TimeStep').isVisible(),false)
  assert.match(await hint('Temperature'),/NVE.*初速度/)
  assert.match(await hint('Pressure'),/NVE.*不控压/)
  assert.equal(await field('Pressure').isEnabled(),true)
  const folded=()=>p.locator('.flowParams details').evaluateAll(els=>els.map(el=>el.open))
  await p.locator('#flowField-Temperature-help').locator('..').locator('summary').click()
  const initial=await folded()
  await toggle.press('Space')
  assert.deepEqual(await visible(),Object.keys(original).sort())
  assert.equal(await toggle.locator('span').textContent(),'5')
  await toggle.click()
  assert.deepEqual(await folded(),initial)
  await toggle.click()
  await search.fill('Pressure')
  assert.deepEqual(await visible(),['Pressure'])
  await toggle.click()
  assert((await visible()).includes('WritePressureData'))
  await toggle.click()
  assert.deepEqual(await visible(),['Pressure'])
  assert.deepEqual(await p.evaluate(()=>[dirty,$('[data-op="wf:undo"]').disabled]),[false,true])

  // Even explicitly selected defaults, false and zero count. A single reset
  // removes exactly that key. Undo restores the original types from the draft.
  for(const key of ['Pressure','AppendTrajectory','Temperature','CurrentForcefield','Ensemble3D']){
   await search.fill(key)
   await reset(key).click()
   const next={...original}
   delete next[key]
   assert.deepEqual(await settings(),next)
   assert(await p.locator('.fpEmpty').isVisible())
   assert.equal(await toggle.locator('span').textContent(),'4')
   await act('undo')
   assert.deepEqual(await settings(),original)
   assert.deepEqual(await visible(),[key])
   await act('redo')
   assert.deepEqual(await settings(),next)
   assert(await p.locator('.fpEmpty').isVisible())
   await act('undo')
  }
  await search.fill('')
  await field('Ensemble3D').selectOption('NVT')
  assert.equal(await hint('Temperature'),'')
  assert.match(await hint('Pressure'),/NVT/)
  await field('Ensemble3D').selectOption('NPT')
  assert.equal(await hint('Pressure'),'')
  assert.deepEqual(await settings(),{...original,Ensemble3D:'NPT'})
  await reset('Ensemble3D').click()
  assert.equal(await hint('Pressure'),'')
  await act('undo')
  assert.equal(await field('Ensemble3D').inputValue(),'NPT')
  await act('undo')
  assert.match(await hint('Thermostat'),/NVE/)
  await field('Temperature').fill('')
  await field('Temperature').pressSequentially('312')
  assert.equal((await settings()).Temperature,312)
  await field('Temperature').fill('')
  await field('Temperature').press('Tab')
  assert(!await field('Temperature').isVisible())
  await act('undo')
  assert.equal((await settings()).Temperature,298)
  await field('Temperature').fill('')
  await reset('Pressure').click()
  assert(!Object.hasOwn(await settings(),'Pressure'),'clearing one field must not move the next button under a click')
  await p.keyboard.press('Control+z')
  await p.waitForFunction(()=>!busy)
  assert.equal((await settings()).Pressure,0)
  await act('undo')
  assert.deepEqual(await settings(),original)

  await search.fill('Pressure')
  await act('pick:1')
  assert.equal(await toggle.getAttribute('aria-pressed'),'false')
  await search.fill('MaxForce')
  assert.match(await hint('MaxForce'),/已关闭/)
  await reset('UseMaxForce').click()
  assert.equal(await hint('MaxForce'),'')
  assert.deepEqual(await settings(1),{MaxForce:0.002})
  await act('undo')
  assert.match(await hint('MaxForce'),/已关闭/)
  await act('pick:2')
  await reset('CalculateDOS').click()
  assert.deepEqual(await settings(2),{})
  assert.match(await field('CalculateDOS').locator('option:checked').innerText(),/预设.*Full/)
  await act('pick:3')
  await toggle.click()
  assert(await p.locator('.fpEmpty').isVisible())
  assert.equal(await hint('Pressure'),'')
  await act('pick:0')
  assert.equal(await toggle.getAttribute('aria-pressed'),'true')
  assert.equal(await search.inputValue(),'Pressure')
  assert.deepEqual(await visible(),['Pressure'])
  await p.evaluate(()=>openFlowTask('Forcite','Dynamics','TimeStep'))
  assert.equal(await toggle.getAttribute('aria-pressed'),'false')
  assert.equal(await field('TimeStep').evaluate(el=>el===document.activeElement),true)
  await search.fill('Temperature')
  await reset('Temperature').click()
  await p.keyboard.press('Control+z')
  await p.waitForFunction(()=>!busy)
  assert.equal((await settings()).Temperature,298)
  await search.fill('TimeStep')
  await field('UseMultipleTimeSteps').selectOption('No')
  assert.match(await hint('ElectrostaticKSpaceTimeStep'),/已关闭多重时间步/)
  await reset('UseMultipleTimeSteps').click()
  assert.equal(await hint('ElectrostaticKSpaceTimeStep'),'')
  assert.deepEqual(await settings(),original)
  await p.setViewportSize({width:940,height:620})
  assert(await p.locator('.fpToolbar').evaluate(el=>el.scrollWidth<=el.clientWidth+1))
  assert.deepEqual(await p.evaluate(()=>unexpected),[])
  assert.deepEqual(errors,[])
  console.log('PASS single-setting reset, defaults, modified search, linked hints, undo/redo, draft rebuild and direct focus')
 }finally{await browser.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1})

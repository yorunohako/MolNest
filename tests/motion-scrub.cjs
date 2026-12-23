// Offline UI fixture. All data, edits, RPCs and undo records stay in this page.
const assert=require('node:assert/strict')
const path=require('node:path')
const {pathToFileURL}=require('node:url')
const {chromium}=require('playwright')
const catalog=require('../runtime/MS-MCP/src/official.json')
const ui=file=>path.resolve(__dirname,'../ui',file)
async function main(){
 const browser=await chromium.launch({headless:true,...(process.env.EDGE_PATH?{executablePath:process.env.EDGE_PATH}:{channel:'msedge'}),args:['--disable-background-networking']})
 try{
  const p=await browser.newPage({viewport:{width:1280,height:860},offline:true,reducedMotion:'no-preference'})
  p.setDefaultTimeout(5000)
  const errors=[]
  p.on('pageerror',e=>errors.push(e.message))
  await p.addInitScript(specs=>{
   window.blocked=[]
   window.__TAURI__={core:{invoke:async(cmd,{method}={})=>{
    if(cmd==='rpc'){
     if(method==='init')return {prefs:{recent:[],library:''},keys:[],items:[],definitions:{}}
     if(method==='environment'||method==='chemStatus')return {available:false}
     if(method==='history'||method==='jobs')return []
     if(method==='officialCatalog')return specs
    }
    blocked.push([cmd,method])
    throw Error('Unexpected RPC '+cmd+' '+method)
   }}}
  },catalog)
  await p.goto(pathToFileURL(ui('index.html')).href)
  await p.waitForFunction(()=>!busy)
  assert.equal(await p.locator('script[src="scrub.js"]').count(),1)
  await p.evaluate(()=>{
   window.changes=[]
   for(const name of ['input','change'])document.addEventListener(name,e=>{if(e.target.type==='number')changes.push(name)})
   window.metrics=[]
   document.addEventListener('animationstart',e=>{
    if(e.animationName==='mnMetricArrive')metrics.push([e.target.tagName,e.target.textContent])
   })
  })
  const act=async op=>{
   await p.locator('[data-op="'+op+'"]').first().click()
   await p.waitForFunction(()=>!busy)
  }
  const state=()=>p.evaluate(()=>({version:editVersion,settings:m.workflow.steps[0]?.settings,events:changes,count:m.components[0]?.count}))
  const grip=sel=>p.locator(sel+' + .mnScrub')
  async function drag(sel,dx,modifier,inspect){
   const el=grip(sel)
   await el.scrollIntoViewIfNeeded()
   await el.hover()
   const r=await el.boundingBox()
   const x=Math.round(r.x+r.width/2),y=Math.round(r.y+r.height/2)
   await p.mouse.move(x,y)
   if(modifier)await p.keyboard.down(modifier)
   await p.mouse.down()
   await p.mouse.move(x+dx,y,{steps:4})
   if(inspect)await inspect()
   await p.mouse.up()
   if(modifier)await p.keyboard.up(modifier)
   assert.equal(await p.locator('.mnScrubbing,.mnScrubReadout').count(),0)
  }
  const field=k=>'#flowField-'+k
  const temp=field('Temperature'),pressure=field('Pressure'),steps=field('NumberOfSteps')
  await act('goto:4')
  // Project-wide cores stay directly editable. Outside a focused input,
  // keyboard and toolbar undo must both operate on the workflow.
  const cores='.wfCores [data-key="cores"]'
  assert.equal(await grip(cores).count(),0)
  await act('wf:quick:Forcite:Dynamics')
  await drag(temp,18)
  await p.fill(cores,'4')
  await p.locator(cores).blur()
  assert.equal(await p.locator('input[type=number]:not([data-flow-setting]) + .mnScrub').count(),0)
  const coreAndTemperature=()=>p.evaluate(()=>[m.cores,m.workflow.steps[0].settings.Temperature??null])
  assert.deepEqual(await coreAndTemperature(),[4,301])
  await p.keyboard.press('Control+z')
  await p.waitForFunction(()=>!busy)
  assert.deepEqual(await coreAndTemperature(),[4,null])
  await act('wf:redo')
  assert.deepEqual(await coreAndTemperature(),[4,301])
  await act('wf:undo')
  assert.deepEqual(await coreAndTemperature(),[4,null])
  assert.equal(await p.inputValue(cores),'4')
  // Use real catalog entries. Counts have no unit in several modules, and
  // continuous quantities may have integer-looking defaults and endpoints.
  const discrete=[
   ['Sorption','FixedPressure','NumberBiasedTorsionSteps NumberBiasedHeadSegmentSteps NumberChemicalPotentialSteps'],
   ['DMol3','GeometryOptimization','OptimizeCellSteps'],
   ['DMol3','TSSearch','NumberQSTCycles MaximumCGSteps'],
   ['DMol3','TSConfirmation','PathPoints'],
   ['DMol3','MinimumEnergyPath','MEPNEBNumImages MEPPathCycles MEPPathImageMax MEPNEBNumCycles MEPBFGSSteps MEPBFGSMinSteps MEPLBFGSMemory'],
   ['DMol3','ElectronTransport','TransmissionSteps PotentialSteps NumberOfElectrodeKpoints'],
   ['DMol3','Energy','OpticalLevels OptimizeExcitedState ParameterA ParameterB ParameterC'],
   ['DMol3','Dynamics','NoseChainLength'],
   ['CASTEP','Energy','EmptyBands DIISHistory NumBasisPoints NMRMaxSteps NumTDDFTExcitations ElectronicConvergenceWindow TotalSpinOptimizationDelay'],
   ['CASTEP','TSConfirmation','TSPathPoints'],
   ['CASTEP','GeometryOptimization','DampingRecalculationFrequency']
  ]
  const draft=async(module,task)=>p.evaluate(([module,task])=>{
   m=blank()
   changes=[]
   if(module)m.workflow.steps=[{id:module+task,module,task,settings:{},guests:[],source:null}]
   draw(false)
  },[module,task])
  for(const [module,task,keys] of discrete){
   await draft(module,task)
   for(const k of keys.split(' ')){
    const sel=field(k),initial=Number(catalog[module][task].settings[k].default)
    await p.fill('#flowSearch',k)
    await drag(sel,6)
    assert.equal((await state()).settings[k],initial+1,module+'.'+task+'.'+k)
    await drag(sel,-24,'Shift')
    assert.equal((await state()).settings[k],initial,k+' fine')
   }
   if(task==='GeometryOptimization'){
    const key=keys.split(' ')[0],sel=field(key)
    await drag(sel,-30,'Control')
    assert.equal((await state()).settings[key],module==='DMol3'?1:2)
    if(module==='DMol3'){
     await drag(sel,30,'Control')
     assert.equal((await state()).settings[key],9)
    }
    await p.fill(sel,'2.5')
    assert.equal(await p.getAttribute(sel,'aria-invalid'),'true')
    assert(!await grip(sel).isVisible())
   }
  }
  await draft('DMol3','MinimumEnergyPath')
  for(const k of ['MEPPathImageDensity','MEPPathIterDensity']){
   await p.fill('#flowSearch',k)
   await drag(field(k),6,'Shift')
   assert.equal((await state()).settings[k],5.001)
  }
  await draft()
  await act('wf:quick:Forcite:Dynamics')
  assert.equal(await p.inputValue(temp),'')
  const before=await state()
  await drag(temp,18,null,async()=>{
   assert.deepEqual(await state(),before)
   assert.equal(await p.locator('.mnScrubReadout span').textContent(),'301 K')
   await p.keyboard.press('Escape')
  })
  assert.deepEqual(await state(),before)
  await drag(temp,18,null,()=>p.evaluate(()=>window.dispatchEvent(new Event('blur'))))
  assert.deepEqual(await state(),before)
  await drag(temp,18,null,()=>p.evaluate(()=>document.querySelector('.mnScrub.active').dispatchEvent(new PointerEvent('pointercancel',{pointerId:1,bubbles:true}))))
  assert.deepEqual(await state(),before)
  await drag(temp,18)
  assert.equal((await state()).settings.Temperature,301)
  assert.deepEqual((await state()).events,['input'])
  assert.equal((await state()).version,before.version+1)
  await p.click('[data-op="wf:history"]')
  assert.equal(await p.locator('[data-wf-undo-count]').count(),2) // Add task + one scrub
  assert.match(await p.locator('[data-wf-undo-count="1"]').innerText(),/301 K/)
  await p.keyboard.press('Escape')
  await p.waitForFunction(()=>!busy)
  await act('wf:undo')
  assert.deepEqual(await p.inputValue(temp),'')
  assert.deepEqual((await state()).settings,before.settings)
  await act('wf:redo')
  await drag(temp,12,'Shift')
  assert.equal((await state()).settings.Temperature,301.2)
  await drag(temp,-12,'Control')
  assert.equal((await state()).settings.Temperature,281.2)
  await p.keyboard.press('Control+z')
  await p.waitForFunction(()=>!busy)
  assert.equal((await state()).settings.Temperature,301.2)
  await drag(pressure,6)
  assert.equal((await state()).settings.Pressure,.0001)
  await drag(pressure,-6,'Shift')
  assert.equal((await state()).settings.Pressure,.00009)
  await drag(steps,12)
  assert.equal((await state()).settings.NumberOfSteps,5200)
  assert.equal(await p.inputValue('[data-wf-duration]'),'5.2')
  await p.waitForFunction(()=>metrics.some(([tag,t])=>tag==='B'&&t==='5.2'))
  await drag(steps,-6,'Shift')
  assert.equal((await state()).settings.NumberOfSteps,5199)
  await drag(steps,6,'Control')
  assert.equal((await state()).settings.NumberOfSteps,6199)
  await p.fill(steps,'1999999999')
  await drag(steps,12)
  assert.equal((await state()).settings.NumberOfSteps,2e9)
  await p.fill(steps,'2')
  await drag(steps,-12)
  assert.equal((await state()).settings.NumberOfSteps,1)
  await grip(temp).dblclick()
  assert.equal(await p.evaluate(()=>document.activeElement.id),'flowField-Temperature')
  await p.keyboard.type('304.5')
  assert.equal((await state()).settings.Temperature,304.5)
  await p.locator(temp).dblclick()
  await p.keyboard.type('316')
  assert.equal((await state()).settings.Temperature,316)
  await p.fill(temp,'')
  await p.locator(temp).pressSequentially('1e-')
  assert.equal(await grip(temp).isVisible(),false)
  await p.locator(temp).press('1')
  await p.fill(temp,'300')
  assert(await grip(temp).isVisible())
  await p.setViewportSize({width:940,height:620})
  assert(await p.locator('.fpGroup[open] .fpControl').evaluateAll(list=>list.every(el=>el.scrollWidth<=el.clientWidth+1)))
  await p.setViewportSize({width:1280,height:860})
  await act('goto:3')
  const length='[data-key="box.0"]',density='[data-key="density"]'
  await drag(length,12)
  assert.equal(await p.evaluate(()=>m.box[0]),30.2)
  await p.keyboard.press('Control+z')
  assert.equal(await p.evaluate(()=>m.box[0]),30)
  await p.keyboard.press('Control+y')
  assert.equal(await p.evaluate(()=>m.box[0]),30.2)
  await act('box:1')
  await drag(density,12,'Shift')
  assert.equal(await p.evaluate(()=>m.density),1.002)
  await act('goto:2')
  await p.evaluate(()=>{
   m.components=[{key:'test',hash:'sample',count:10}]
   info.test={hash:'sample',atoms:3,charge:-1}
   draw(false)
   changes=[];metrics=[]
  })
  const count='[data-count="0"]'
  await drag(count,18,null,async()=>{
   assert.equal((await state()).count,10)
   assert.equal(await p.locator('.prop .stat b').nth(1).textContent(),'30')
  })
  assert.equal((await state()).count,13)
  assert.deepEqual((await state()).events,['change'])
  assert.equal(await p.locator('.prop .stat b').nth(1).textContent(),'39')
  assert.equal(await p.locator('.prop .stat b').nth(2).textContent(),'-13 e')
  await p.waitForFunction(()=>metrics.some(([tag,t])=>tag==='B'&&t==='39'))
  assert(await p.evaluate(()=>metrics.some(([tag,t])=>tag==='B'&&t==='-13 e')&&!metrics.some(([tag])=>tag==='INPUT')))
  await p.keyboard.press('Control+z')
  assert.equal((await state()).count,10)
  await drag(count,-60,'Control')
  assert.equal((await state()).count,1)
  await p.emulateMedia({reducedMotion:'reduce'})
  await p.evaluate(()=>{metrics=[]})
  await drag(count,24,'Shift')
  assert.equal((await state()).count,2)
  await act('plus:0')
  assert.equal((await state()).count,3)
  assert.equal(await p.locator('.prop .stat b').nth(1).textContent(),'9')
  assert.deepEqual(await p.evaluate(()=>metrics),[])
  assert.equal(await p.locator('.mnMetricChange').count(),0)
  await p.setViewportSize({width:940,height:620})
  await drag(count,6)
  assert.equal((await state()).count,4)
  await p.fill(count,'0')
  await p.locator(count).blur()
  assert.equal(await p.inputValue(count),'4')
  assert(await grip(count).isVisible())
  const previous=await state()
  await drag(count,18,null,()=>p.evaluate(()=>draw(false)))
  assert.deepEqual(await state(),previous)
  assert.deepEqual(await p.evaluate(()=>blocked),[])
  assert.deepEqual(errors,[])
  console.log('PASS offline Edge',browser.version(),discrete.reduce((n,[,,keys])=>n+keys.split(' ').length,0),'integer parameters, fractional controls, cancellation, fine/coarse, limits, default/undo, editing, summary motion, reduced motion')
 }finally{await browser.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1})

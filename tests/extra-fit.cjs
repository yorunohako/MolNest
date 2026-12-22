// Real page rendering with a closed Tauri bridge and simulated local help.
// This test cannot launch MS or access a user's MolNest library.
const assert=require('node:assert/strict')
const path=require('node:path')
const {pathToFileURL}=require('node:url')
const {definitions}=require('../runtime/research.mjs')
const {scanInstalledHelp}=require('../runtime/msHelpCheck.mjs')
const catalog=require('../runtime/MS-MCP/src/official.json')
const actual=process.argv[2]?scanInstalledHelp(process.argv[2],catalog):null
const {chromium}=require('playwright')

async function run(){
 const browser=await chromium.launch({headless:true,executablePath:process.env.EDGE_PATH||'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'})
 try{
  const p=await browser.newPage({viewport:{width:940,height:620},reducedMotion:'reduce'})
  const errors=[]
  p.on('pageerror',e=>errors.push(e.message))
  p.setDefaultTimeout(4500)
  await p.addInitScript(defs=>{
   window.illegal=[]
   window.__TAURI__={core:{invoke:async(cmd,{method,params})=>{
    if(cmd==='rpc'){
     if(method==='init')return {prefs:{recent:[],library:'test'},keys:['builtin/HOH.xsd'],definitions:defs}
     if(method==='environment'||method==='chemStatus')return {available:false}
     if(method==='inspect')return params.keys.map(key=>({key,hash:'h',atoms:3,charge:0}))
    }
    illegal.push(method)
    throw Error('unexpected '+method)
   }}}
  },definitions)
  await p.goto(pathToFileURL(path.resolve(__dirname,'../ui/index.html')).href)
  const layout=async tag=>{
   const overflow=await p.evaluate(()=>[...document.querySelectorAll('.work,.prop,footer,.analysisTabs,.group')].filter(x=>x.scrollWidth>x.clientWidth+3).map(x=>[x.className,x.clientWidth,x.scrollWidth]))
   assert.deepEqual(overflow,[],tag)
  }
  const byOp=o=>p.locator('[data-op="'+o+'"]').first()
  const field=k=>p.locator('[data-key="'+k+'"]').first()
  const idle=()=>p.waitForFunction(()=>!busy)
  const click=async op=>{await byOp(op).click();await idle()}
  const disabled=async (el,reason)=>{
   assert(await el.evaluate(node=>node.disabled),String(el))
   assert((await el.getAttribute('data-ms-reason'))?.includes(reason),reason)
  }
  const fit=async (...blocked)=>p.evaluate(items=>{window.fakeHelp(...items);draw(false)},blocked)
  await byOp('goto:3').waitFor()
  await idle()
  await p.evaluate(()=>{
   if(!window.renderExtraFit)throw Error('missing isolated screen integration')
   window.fakeHelp=(...keys)=>{
    function task(name){
     if(keys.includes('?'))return {state:'unknown',reason:'缺少本机帮助'}
     if(keys.includes(name))return {state:'unsupported',reason:'本机帮助不包含 '+name}
     const defaults={OptimizeGeometry:'No'},choices=keys.includes('CurrentForcefield=COMPASSIII')?{CurrentForcefield:['Universal']}:{}
     return {state:'available',reason:'',defaults,choices,missing:keys}
    }
    env={available:true,compatibility:{version:'20.1'},support:{tasks:{
     AmorphousCell:{Construction:task('Construction')},AdsorptionLocator:{SimulatedAnnealing:task('SimulatedAnnealing')},
     Sorption:{AdsorptionIsotherm:task('AdsorptionIsotherm')},Forcite:{Energy:task('Energy')},
     Analysis:{RadialDistributionFunction:task('RadialDistributionFunction'),MeanSquareDisplacement:task('MeanSquareDisplacement')},
    }}}
   }
   m.components=[{key:'builtin/HOH.xsd',hash:'h',count:1}]
   m.packOptions={CheckEnergies:'Yes',OptimizeGeometry:'No'}
   fakeHelp('CheckEnergies','CloseContactvdWScale')
  })
  await click('goto:3')
  await disabled(field('packOptions.CheckEnergies'),'CheckEnergies')
  assert.equal(await field('packOptions.CheckEnergies').inputValue(),'Yes')
  await disabled(byOp('pack'),'CheckEnergies')
  const hover=field('packOptions.CheckEnergies').locator('..')
  await hover.hover()
  assert((await hover.getAttribute('data-ms-reason')).includes('CheckEnergies'))
  await layout('packing')
  await disabled(byOp('packPreset:recommended'),'CloseContactvdWScale')
  assert.equal(await field('packOptions.OptimizeGeometry').locator('option').first().textContent(),'MS 默认（关）')
  await click('packPreset:clearInvalid')
  assert.deepEqual(await p.evaluate(()=>m.packOptions),{OptimizeGeometry:'No'})
  assert(await byOp('pack').isEnabled())
  await field('packOptions.CheckCloseContacts').selectOption('Yes')
  await disabled(field('packOptions.CloseContactvdWScale'),'CloseContactvdWScale')
  await fit('LengthB')
  await layout('disabled box')
  await disabled(byOp('box:0'),'LengthB')
  await disabled(byOp('pack'),'LengthB')
  await click('box:1')
  assert(await byOp('pack').isEnabled())
  await fit('CurrentForcefield=COMPASSIII')
  await disabled(field('forcefield').locator('[value="COMPASSIII"]'),'COMPASSIII')
  await disabled(byOp('pack'),'COMPASSIII')
  await field('forcefield').selectOption('Universal')
  await p.waitForSelector('[data-op="pack"]:enabled')
  await fit('Construction')
  await disabled(byOp('pack'),'Construction')
  await fit('?')
  assert(await byOp('pack').isEnabled())
  assert((await p.locator('.work').innerText()).includes('缺少本机帮助'))
  await fit('RadialDistributionFunction','MSDSetA')
  await click('goto:8')
  await layout('disabled RDF')
  await disabled(byOp('analysis:RDF'),'RadialDistributionFunction')
  await disabled(byOp('analysis:Coordination'),'RadialDistributionFunction')
  assert(await byOp('analysis:HydrogenBonds').isEnabled())
  await click('analysis:MSD')
  await disabled(field('research.trajectory.groupA'),'MSDSetA')
  await p.evaluate(()=>{
   m.research.trajectory={analysis:'MSD',source:'mock.xtd',groupA:'WaterO'}
   draw(false)
  })
  await disabled(byOp('runAnalysis'),'MSDSetA')
  await field('research.trajectory.groupA').selectOption('All')
  await p.waitForSelector('[data-op="runAnalysis"]:enabled')
  await fit('Energy')
  await click('goto:9')
  await layout('force checks')
  await disabled(byOp('analysis:Scan'),'Energy')
  await disabled(byOp('runAnalysis'),'Energy')
  await click('goto:10')
  assert(await byOp('analysis:Droplet').isEnabled())
  await p.evaluate(()=>{
   page=4
   flowUI.isLocator=()=>true
   flowUI.view=()=>adsorptionView(3)
   m.module='AdsorptionLocator'
   fakeHelp('NumberCycles')
   draw(false)
  })
  await layout('adsorption')
  await disabled(field('adsorption.cycles'),'NumberCycles')
  await disabled(byOp('compute'),'NumberCycles')
  await fit()
  assert(await field('adsorption.cycles').isEnabled())
  assert(await byOp('compute').isDisabled(),'missing input stays disabled')
  await p.evaluate(()=>{
   flowUI.view=()=>adsorptionView(4)
   m.module='Sorption'
   fakeHelp('Temperature')
   draw(false)
  })
  await disabled(field('adsorption.temperatureK'),'Temperature')
  assert(await field('adsorption.intervals').isEnabled())
  if(actual){
   const result=await p.evaluate(support=>{
    env={available:true,compatibility:{version:'23.1'},support}
    const issues=[]
    function check(kind,module){
     draw(false)
     const block=extraFitProblem(kind,module)
     if(block)issues.push([page,kind,module,block])
     for(const el of document.querySelectorAll('.work [data-ms-reason]:disabled,.prop [data-ms-reason]:disabled')){
      issues.push([module,el.dataset.key,el.dataset.msReason])
     }
    }
    m.module='Sorption'; check('compute','Sorption')
    flowUI.view=()=>adsorptionView(3)
    m.module='AdsorptionLocator'; check('compute','AdsorptionLocator')
    m.boxMode='length'
    m.packOptions={...packingRecommended}
    page=3; check('pack')
    page=8
    for(const name of ['RDF','MSD','Coordination','Diffusion','HydrogenBonds']){
     m.research.trajectory={analysis:name,groupA:'WaterO',groupB:'Water'}
     check('research','trajectory')
    }
    page=9; check('research','force')
    return [issues,packingDefault('CheckCloseContacts'),packingDefault('OptimizeGeometry'),packingDefault('CloseContactvdWScale')]
   },actual)
   assert.deepEqual(result,[[],'MS 默认（关）','MS 默认（开）','MS 默认（0.25）'])
   console.log('PASS local 23.1 help settings and defaults')
  }
  assert.deepEqual(await p.evaluate(()=>illegal),[])
  assert.deepEqual(errors,[])
  console.log('PASS packing, local defaults, recovery, trajectory, force validation, independent scripts and adsorption')
 }finally{await browser.close()}
}
run().catch(err=>{console.error(err);process.exitCode=1})

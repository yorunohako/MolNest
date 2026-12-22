// Local fixture only. Render the real workbench field controls without a Tauri
// bridge, installed project, or calculation backend.
const assert=require('node:assert/strict')
const fs=require('node:fs')
const path=require('node:path')
const {chromium}=require('playwright')
const app=path.resolve(__dirname,'..')
const catalog=require('../runtime/MS-MCP/src/official.json')
const ui=file=>path.join(app,'ui',file)

async function check(){
 const browser=await chromium.launch({headless:true,executablePath:process.env.EDGE_PATH||'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'})
 try{
  const p=await browser.newPage({viewport:{width:930,height:880}})
  p.setDefaultTimeout(5000)
  const errors=[]
  p.on('pageerror',e=>errors.push(e.message))
  await p.setContent('<!doctype html><html lang="zh-CN"><body style="background:white;overflow:auto;padding:20px"><div id="editor" style="width:420px"></div></body></html>')
  for(const file of ['style.css','workspace.css','official.css','flowParams.css'])await p.addStyleTag({path:ui(file)})
  for(const file of ['views.js','official.js','unified.js','flowParams.js'])await p.addScriptTag({path:ui(file)})
  await p.evaluate(c=>{
   window.specs=c
   window.render=(module,task,settings={})=>{
    window.currentStep={id:'test-step',module,task,settings}
    document.getElementById('editor').innerHTML=flowParams(currentStep,specs)
   }
   document.addEventListener('input',e=>flowParamInput(e.target,currentStep,specs))
  },catalog)
  const render=(module,task,settings={})=>p.evaluate(args=>render(...args),[module,task,settings])
  const getSettings=()=>p.evaluate(()=>currentStep.settings)
  const problem=()=>p.evaluate(()=>flowParamError(currentStep,specs))
  const field=k=>p.locator('[data-flow-setting="'+k+'"]')
  const filter=term=>p.locator('#flowSearch').fill(term)
  const audit=await p.evaluate(()=>{
   let taskCount=0,fieldCount=0
   const issues=[]
   for(const [module,group] of Object.entries(specs))for(const [task,spec] of Object.entries(group)){
    render(module,task)
    taskCount++
    const keys=Object.keys(spec.settings),labels=new Set()
    const inputs=[...document.querySelectorAll('[data-flow-setting]')]
    fieldCount+=inputs.length
    if(inputs.length!==keys.length || new Set(inputs.map(el=>el.dataset.flowSetting)).size!==keys.length)issues.push([module,task,'count'])
    if(flowParamError(currentStep,specs))issues.push([module,task,'default'])
    for(const el of inputs){
     const key=el.dataset.flowSetting,d=spec.settings[key]
     const label=el.labels?.[0]?.textContent
     if(!d||!label||!/[一-龥]/.test(label)||labels.has(label))issues.push([module,task,key,label])
     labels.add(label)
     if((el.tagName==='SELECT')!==['enum','boolean'].includes(d.kind))issues.push([module,task,key,'enum'])
     if((el.type==='number')!==(d.kind==='number'))issues.push([module,task,key,'number'])
     if(el.value!==''||!document.getElementById(el.id+'-help')?.textContent.includes(key))issues.push([module,task,key,'help'])
    }
   }
   return {issues,taskCount,fieldCount}
  })
  assert.deepEqual(audit.issues,[])
  assert.equal(audit.taskCount,65)
  assert.equal(audit.fieldCount,5193)
  const common=['Ensemble3D','Temperature','Pressure','TimeStep','NumberOfSteps','TrajectoryFrequency','CurrentForcefield']
  await render('Forcite','Dynamics',{CurrentForcefield:'COMPASSIII',Quality:'Medium',Ensemble3D:'NPT'})
  for(const k of common)assert(await field(k).isVisible(),k)
  assert.equal(await p.locator('.fpGroup[open]').count(),1)
  const checkWidth=async(width,suffix)=>{
   const excess=await p.evaluate(w=>{
    const root=document.getElementById('editor')
    root.style.width=w+'px'
    return [...root.querySelectorAll('.fpGrid,.fpEntry,.fpControl,.fpSearch,.fpHelp>div'),root].filter(e=>e.clientWidth&&e.scrollWidth-e.clientWidth>1).map(e=>e.className)
   },width)
   assert.deepEqual(excess,[],width+'px '+suffix)
   if(process.env.MOLNEST_PARAMS_SCREENSHOTS){
    const dir=path.resolve(process.env.MOLNEST_PARAMS_SCREENSHOTS)
    fs.mkdirSync(dir,{recursive:true})
    await p.screenshot({path:path.join(dir,'params-'+width+'-'+suffix+'.png'),clip:{x:14,y:12,width:width+12,height:840}})
   }
  }
  for(const width of [420,820])await checkWidth(width,'common')
  await field('Temperature').fill('310.5')
  await field('Pressure').fill('-0.04')
  await field('Ensemble3D').selectOption('NVT')
  assert.deepEqual(await getSettings(),{CurrentForcefield:'COMPASSIII',Quality:'Medium',Ensemble3D:'NVT',Temperature:310.5,Pressure:-0.04})
  await field('NumberOfSteps').fill('4.5')
  assert.match(await problem(),/整数/)
  await field('NumberOfSteps').fill('4e4')
  assert.equal((await getSettings()).NumberOfSteps,40000)
  await field('TrajectoryFrequency').fill('0')
  assert.match(await problem(),/范围/)
  await field('TrajectoryFrequency').fill('500')
  await field('TimeStep').pressSequentially('1e-')
  assert.match(await problem(),/有效数字/)
  await field('TimeStep').fill('0.5')
  assert.equal(await problem(),'')
  await field('CurrentForcefield').fill('')
  await field('Quality').selectOption('')
  const before=await getSettings()
  assert(!Object.hasOwn(before,'CurrentForcefield')&&!Object.hasOwn(before,'Quality'))
  await filter('3DPeriodicvdWSummationMethod')
  assert(await field('3DPeriodicvdWSummationMethod').isVisible())
  await filter('三维 范德华 求和')
  assert(await field('3DPeriodicvdWSummationMethod').isVisible())
  await filter('没有此参数')
  assert(await p.locator('.fpEmpty').isVisible())
  await filter('')
  assert.deepEqual(await getSettings(),before)
  assert.equal(await p.locator('.fpGroup[open]').count(),1)
  await render('Forcite','GeometryOptimization')
  await filter('收敛阈值')
  assert.equal(await field('MaxForce').getAttribute('placeholder'),'随精度调整')
  await field('UseMaxForce').selectOption('Yes')
  await field('MaxForce').fill('0.005')
  assert.deepEqual(await getSettings(),{UseMaxForce:'Yes',MaxForce:0.005})
  await p.locator('#flowField-MaxForce-help').locator('..').locator('summary').click()
  assert.match(await p.locator('#flowField-MaxForce-help').innerText(),/kcal\/mol\/Å/)
  assert.match(await p.locator('#flowField-MaxForce-help').innerText(),/UseMaxForce/)
  for(const width of [420,820])await checkWidth(width,'thresholds')
  await render('CASTEP','BandStructureAndDOS')
  assert.match(await field('CalculateDOS').locator('option:checked').innerText(),/预设.*Full/)
  await field('CalculateDOS').selectOption('Partial')
  assert.deepEqual(await getSettings(),{CalculateDOS:'Partial'})
  await field('CalculateDOS').selectOption('')
  assert.deepEqual(await getSettings(),{})
  await filter('FFTFineGrid')
  await field('FFTFineGrid').fill('4.1')
  assert.match(await problem(),/≤4/)
  await render('CASTEP','GeometryOptimization',{MaxIterations:2})
  assert.match(await problem(),/>2/)
  await render('DMol3','GeometryOptimization',{Quality:'Other'})
  assert.match(await problem(),/选择/)
  await render('DMol3','GeometryOptimization',{BadSetting:5})
  assert.match(await problem(),/BadSetting/)
  await render('Forcite','Energy',{CurrentForcefield:'"><svg onload=alert(1)>'})
  assert.equal(await p.locator('.fpControl svg').count(),0)
  await render('CASTEP','GeometryOptimization')
  await p.evaluate(()=>document.querySelectorAll('details').forEach(item=>item.open=true))
  await checkWidth(420,'expanded')
  assert.deepEqual(errors,[])
  console.log('PASS',audit.taskCount,'tasks,',audit.fieldCount,'fields, Chinese names, search, help, presets, strict bounds, partial numbers, 420/820px')
 }finally{await browser.close()}
}
check().catch(e=>{console.error(e);process.exitCode=1})

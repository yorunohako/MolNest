// Exercise the complete UI with a closed, in-memory Tauri bridge. Forbidden
// methods never leave this page. No disk projects, clipboard or solver access.
const assert=require('node:assert/strict')
const path=require('node:path')
const os=require('node:os')
const fs=require('node:fs')
const {pathToFileURL}=require('node:url')
const {chromium}=require('playwright')
const catalog=require('../runtime/MS-MCP/src/official.json')
const shots=fs.mkdtempSync(path.join(os.tmpdir(),'MN-workbench-'))

async function test(){
 console.log('Preview folder',shots)
 const browser=await chromium.launch({headless:true,...(process.env.EDGE_PATH?{executablePath:process.env.EDGE_PATH}:{channel:'msedge'})})
 const p=await browser.newPage({viewport:{width:1360,height:840},reducedMotion:'reduce'})
 p.setDefaultTimeout(6500)
 const errors=[]
 p.on('pageerror',e=>errors.push(e.message))
 p.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
 const snap=name=>p.screenshot({path:path.join(shots,name+'.png')})
 const idle=()=>p.waitForFunction(()=>!busy)
 const action=op=>p.locator('[data-op="'+op+'"]').first()
 const click=async op=>{await action(op).click();await idle()}
 const control=key=>p.locator('[data-flow-setting="'+key+'"]')
 const steps=()=>p.evaluate(()=>m.workflow.steps)
 const finish=async()=>{
  await p.waitForFunction(()=>!busy||!!document.querySelector('dialog[open] #yes'))
  if(await p.locator('dialog[open] #yes').isVisible())await p.click('dialog[open] #yes')
  await idle()
 }
 async function layout(name,width,height){
  await p.setViewportSize({width,height})
  // Let the app finish its own resize and layout pass.
  await p.waitForTimeout(380)
  await snap(name)
  const issues=await p.evaluate(()=>{
   const bad=[]
   for(const item of document.querySelectorAll('.shell,.panel,.work,.prop,.wfRail,.wfList,.wfInspector,footer,.flowParams,.fpGrid,.fpToolbar,.fpControl')){
    const r=item.getBoundingClientRect()
    if(!r.width)continue
    if(item.scrollWidth>item.clientWidth+2||r.left < -2 || r.right>innerWidth+2)bad.push([item.className,r.left,r.right,item.scrollWidth,item.clientWidth])
   }
   for(const row of document.querySelectorAll('.wfStep')){
    const pick=row.querySelector('[data-op^="wf:pick:"]'),remove=row.querySelector('[data-op^="wf:remove:"]')
    const up=row.querySelector('[data-op^="wf:up:"]').getBoundingClientRect(),down=row.querySelector('[data-op^="wf:down:"]').getBoundingClientRect()
    const box=remove?.getBoundingClientRect()
    if(!box||box.width<22||box.width!==box.height||box.left<pick.getBoundingClientRect().right||box.right>up.left||
     up.left!==down.left||up.bottom>down.top||down.right>row.getBoundingClientRect().right||!pick.title.includes(pick.querySelector('b').textContent))
     bad.push(['step controls',row.textContent])
   }
   const grid=document.querySelector('.fpGroup[open] .fpGrid')
   const cells=[...grid.querySelectorAll('.fpControl')].map(e=>e.getBoundingClientRect())
   if(cells.length<2)bad.push(['too few visible fields'])
   if(cells.length>=2&&cells[1].left>cells[0].left+5){
    for(let i=0;i<cells.length;i++){
     if(Math.abs(cells[i].left-cells[i%2].left)>2||Math.abs(cells[i].width-cells[0].width)>2)bad.push(['columns',i])
     if(i%2&&Math.abs(cells[i].top-cells[i-1].top)>2)bad.push(['row',i])
    }
   }
   return bad
  })
  assert.deepEqual(issues,[],name+' alignment: '+JSON.stringify(issues))
 }
 async function question(module,task,explicit){
  await action('ask').click()
  const dialog=p.locator('dialog[open] textarea')
  const text=await dialog.inputValue()
  for(const key of Object.keys(catalog[module][task].settings))assert(text.includes(key+'='),'missing '+module+'.'+task+'.'+key)
  for(const item of explicit)assert(text.includes(item),'missing '+item)
  assert.doesNotMatch(text,/C:[\\/]|D:[\\/]|personal\/|private-input|\.molp\b/i)
  await snap('question-'+module)
  await p.click('dialog[open] #no')
  await idle()
 }
 async function add(module){
  await action('wf:add').click()
  await p.fill('#wfFind',module)
  const task=module+'.GeometryOptimization'
  const pick=p.locator('[data-wf-task="'+task+'"]')
  await pick.waitFor({state:'visible'})
  await snap('picker-'+module)
  const count=(await steps()).length
  await pick.click()
  await finish()
  const next=await steps()
  assert.equal(next.length,count+1)
  assert(next.some(s=>s.module===module&&s.task==='GeometryOptimization'))
  const visible=await p.locator('[data-flow-setting]').evaluateAll(all=>all.map(el=>el.dataset.flowSetting))
  assert.deepEqual(visible.sort(),Object.keys(catalog[module].GeometryOptimization.settings).sort())
  await layout('geometry-'+module,1360,840)
  await p.fill('#flowSearch','ForceConvergence')
  await control('ForceConvergence').fill(module==='DMol3'?'0.004':'0.05')
  assert.equal(typeof (await steps()).find(s=>s.module===module).settings.ForceConvergence,'number')
  await question(module,'GeometryOptimization',[module,'ForceConvergence='+(module==='DMol3'?'0.004':'0.05'),module==='DMol3'?'Ha/Å':'eV/Å'])
 }
 async function removeSteps(){
  // A submitted step stays in the model but has no editable row.
  await p.evaluate(()=>{
   const step=(id,module,task)=>({id,module,task,settings:{},source:null,guests:[]})
   const done=step('done','Forcite','GeometryOptimization')
   const profile=step('profile','Analysis','VelocityProfile'),dynamics=step('dyn','Forcite','Dynamics')
   const rdf=step('rdf','Analysis','RadialDistributionFunction')
   rdf.source={step:dynamics.id}
   m={...blank(),input:{key:'fixture.xsd'},workflow:{auto:true,steps:[done,profile,dynamics,rdf]}}
   projectRuns=[{id:'completed',kind:'workflow',status:'completed',parameters:{tasks:[structuredClone(done)]}}]
   draw(false)
  })
  const initial=await steps(),[done,profile,dynamics,rdf]=initial
  const title=()=>p.locator('.wfHead h1').textContent()
  assert.equal(await title(),'速度剖面')
  assert.equal(await p.locator('.wfStep [data-op^="wf:remove:"]').count(),3)
  assert.equal(await p.locator('.wfPast [data-op^="wf:remove:"]').count(),0)
  const glyphs=await p.locator('.wfStep').first().evaluate(row=>{
   const button=row.querySelector('.wfRemove'),icon=button.querySelector('svg')
   const arrow=row.querySelector('[data-op^="wf:up:"] svg'),path=arrow.querySelector('path')
   const stroke=parseFloat(getComputedStyle(path).strokeWidth)*arrow.getBoundingClientRect().width/arrow.viewBox.baseVal.width
   return {symbol:icon.getBoundingClientRect().width,hit:button.getBoundingClientRect().width,
    arrow:path.getBoundingClientRect().width+stroke}
  })
  assert(glyphs.symbol>=glyphs.arrow&&glyphs.symbol<=glyphs.arrow*1.1,JSON.stringify(glyphs))
  assert(glyphs.hit>=24)
  console.log('Step controls in CSS pixels',glyphs)
  await snap('remove-steps')
  await p.locator('[data-divider="steps"]').press('End')
  await layout('remove-min',1360,840)
  assert.equal((await p.locator('.wfRail').boundingBox()).width,156)
  assert.deepEqual(await p.locator('.wfCurrent b,.wfCurrent small').evaluateAll(labels=>labels.filter(el=>el.scrollWidth>el.clientWidth).map(el=>el.textContent)),[])
  const label='删除第 2 步 · 分子动力学',remove=p.getByRole('button',{name:label,exact:true})
  assert.equal(await remove.getAttribute('title'),label)
  assert.equal(await remove.getAttribute('aria-label'),label)
  assert(await remove.isEnabled())
  // Check every row, step label and move button at the narrowest rail width.
  const neighbors=()=>p.locator('.wfStep,.wfStep button:not([data-op^="wf:remove:"])')
   .evaluateAll(items=>items.map(el=>el.getBoundingClientRect().toJSON()))
  await p.mouse.move(0,0)
  const before=await neighbors()
  await remove.hover()
  assert.deepEqual(await neighbors(),before,'Hovering over delete moved a step or arrow')
  await p.mouse.move(0,0)
  await action('wf:pick:1').press('Tab')
  assert(await p.locator('.wfHelp:focus-visible').count(),'Tab must reach step help before delete')
  await p.keyboard.press('Tab')
  assert(await remove.evaluate(el=>el.matches(':focus-visible')),'Tab must reach the delete button')
  assert.deepEqual(await neighbors(),before,'Focusing delete moved a step or arrow')
  await remove.click()
  assert.match(await p.locator('dialog[open]').innerText(),/径向分布函数/)
  await p.click('dialog[open] #no')
  await idle()
  assert.deepEqual(await steps(),initial)
  assert.equal(await title(),'速度剖面')
  await action('wf:remove:1').press('Enter')
  await p.click('dialog[open] #yes')
  await idle()
  assert.deepEqual(await steps(),[done,profile,rdf])
  assert.equal(await title(),'速度剖面')
  await click('wf:undo')
  assert.deepEqual(await steps(),initial)
  await click('wf:redo')
  assert.deepEqual(await steps(),[done,profile,rdf])
  await click('wf:undo')
  await click('wf:pick:1')
  await click('wf:remove:0')
  assert.deepEqual(await steps(),[done,dynamics,rdf])
  assert.match(await title(),/动力学/)
  await click('wf:undo')
  await click('wf:remove:2')
  assert.deepEqual(await steps(),[done,profile,dynamics])
  await click('wf:pick:0')
  await click('wf:remove:0')
  assert.deepEqual(await steps(),[done,dynamics])
  assert.match(await title(),/动力学/)
  await click('wf:remove:0')
  assert.deepEqual(await steps(),[done])
  assert.equal(await p.locator('.wfStep').count(),0)
  assert.equal(await p.locator('.wfPast .wfHistory').count(),1)
  await click('wf:undo')
  assert.deepEqual(await steps(),[done,dynamics])
 }
 async function legacy(){
  // Verify against the original compute path, including its implicit overrides.
  const {effectiveSettings}=await import('../runtime/history.mjs')
  const input={key:'personal/示例周期模型甲.xsd',hash:'fixture'}
  const cases=[
   ['DMol3','GeometryOptimization',{}],
   ['DMol3','GeometryOptimization',{Quality:'Fine',Charge:-1,UseSymmetry:'Yes'}],
   ['CASTEP','Frequency',{}],
   ['CASTEP','GeometryOptimization',{Quality:'Medium'}],
   ['Forcite','GeometryOptimization',{}],
   ['Forcite','GeometryOptimization',{},true]
  ]
  for(const [module,task,settings,single=false] of cases){
   const project={module,quality:'Coarse',forcefield:'COMPASSIII',input,
    choices:{Forcite:[],DMol3:[],CASTEP:[],[module]:[task]},
    settings:{[module+'.'+task]:single?{Quality:'Fine'}:settings},
    official:single?{module,task,settings,components:[],libraryInput:true}:{}}
   await p.evaluate(project=>{m={...blank(),...project};draw(false)},project)
   await action('wf:legacy').click()
   await p.selectOption('dialog[open] select[data-key="set"]',single?'one':'list')
   await p.click('dialog[open] #yes')
   await idle()
   const next=await steps()
   assert.equal(next.length,1)
   const expected=single?settings:effectiveSettings(project,settings)
   assert.equal(next[0].module,module)
   assert.equal(next[0].task,task)
   assert.deepEqual(next[0].source,input)
   assert.deepEqual(next[0].settings,expected)
   assert.equal(await control('Quality').inputValue(),expected.Quality??'')
   if(module==='Forcite')assert.equal(await control('CurrentForcefield').inputValue(),expected.CurrentForcefield??'')
   if(module==='DMol3'){
    for(const k of ['TheoryLevel','GeometryOptimizationQuality','UseSymmetry','Charge'])assert.equal(await control(k).inputValue(),String(expected[k]))
   }
   assert.deepEqual(await p.evaluate(()=>m.settings),project.settings)
   assert.deepEqual(await p.evaluate(()=>m.official),project.official)
  }
 }
 try{
  await p.addInitScript(data=>{
   const file='C:/fixture/private-input.molp'
   let saved
   window.rejectedCalls=[]
   window.__TAURI__={core:{invoke:async(cmd,{method,params}={})=>{
    if(cmd==='save_file'||cmd==='pick_file'&&saved)return file
    if(cmd==='rpc'){
     if(method==='init')return {prefs:{recent:[],library:'C:/fixture/library'},keys:['personal/示例周期模型甲.xsd'],definitions:{}}
     if(method==='environment'||method==='chemStatus')return {available:false}
     if(method==='officialCatalog')return data
     if(method==='inspect')return params.keys.map(key=>({key,hash:'fixture',atoms:240,cell3d:true,periodic:true,charge:0}))
     if(method==='history'||method==='jobs')return []
     if(method==='queue'&&params.action==='info')return {maxCores:2}
     if(method==='save'&&params.file===file){
      saved=structuredClone({file,revision:'fixture-revision',project:{...params.project,projectId:'fixture-test'}})
      return structuredClone(saved)
     }
     if(method==='open'&&params.file===file&&saved)return structuredClone(saved)
    }
    rejectedCalls.push([cmd,method])
    throw Error('Forbidden test bridge call '+cmd+' '+method)
   }}}
  },catalog)
  await p.goto(pathToFileURL(path.resolve(__dirname,'../ui/index.html')).href)
  await action('goto:4').waitFor()
  await idle()
  await p.evaluate(()=>{m.input={key:'personal/示例周期模型甲.xsd',hash:'fixture'}})
  await click('goto:4')
  await snap('empty')
  await action('wf:combo').click()
  await p.waitForSelector('dialog[open] #yes')
  await snap('combo')
  await p.click('dialog[open] #yes')
  await idle()
  const initial=await steps()
  assert.deepEqual(initial.map(s=>s.task),['Dynamics','Dynamics','RadialDistributionFunction'])
  assert.deepEqual(initial.slice(0,2).map(s=>s.settings.Ensemble3D),['NPT','NVT'])
  await click('wf:pick:0')
  await control('NumberOfSteps').fill('16384')
  await control('Temperature').fill('303.15')
  await layout('npt',1360,840)
  await layout('npt-small',960,640)
  await layout('npt-wide',1600,980)
  await layout('npt-medium',1180,760)
  await question('Forcite','Dynamics',['Ensemble3D=NPT','NumberOfSteps=16384','Temperature=303.15','RadialDistributionFunction'])
  await click('wf:pick:1')
  await control('NumberOfSteps').fill('8192')
  await click('wf:dup')
  const copied=await steps()
  assert.equal(copied.length,4)
  assert.equal(new Set(copied.map(s=>s.id)).size,4)
  assert.equal(copied.filter(s=>s.settings.NumberOfSteps===8192).length,2)
  await control('NumberOfSteps').fill('4096')
  assert.equal((await steps()).filter(s=>s.settings.NumberOfSteps===8192).length,1)
  await action('wf:remove').click()
  await finish()
  const cleaned=await steps()
  assert.equal(cleaned.length,3)
  assert.deepEqual(cleaned.slice(0,2).map(s=>s.settings.NumberOfSteps),[16384,8192])
  await click('wf:undo')
  assert.equal((await steps()).length,4)
  await click('wf:redo')
  assert.deepEqual(await steps(),cleaned)
  await action('wf:up:2').click()
  await p.waitForSelector('dialog[open] #no')
  await snap('move')
  await p.click('dialog[open] #no')
  await idle()
  assert.deepEqual(await steps(),cleaned)
  await action('wf:up:2').click()
  await finish()
  assert.equal((await steps())[1].task,'RadialDistributionFunction')
  await click('wf:undo')
  assert.deepEqual(await steps(),cleaned)
  await click('wf:manual')
  const manual=await steps()
  assert.equal(manual[2].source.step,manual[1].id)
  await click('wf:undo')
  assert.deepEqual(await steps(),cleaned)
  await click('wf:pick:2')
  await layout('rdf',1360,840)
  await add('DMol3')
  await add('CASTEP')
  const prepared=await steps()
  await click('save')
  await click('open')
  await click('goto:4')
  assert.deepEqual(await steps(),prepared)
  await click('wf:pick:0')
  assert.equal(await control('NumberOfSteps').inputValue(),'16384')
  await click('wf:pick:1')
  assert.equal(await control('NumberOfSteps').inputValue(),'8192')
  await legacy()
  await removeSteps()
  assert.deepEqual(await p.evaluate(()=>rejectedCalls),[])
  assert.deepEqual(errors,[])
  console.log('PASS NPT + NVT + RDF, independent edits, row removal/guards/undo/history, copy/remove, full guidance, DMol3 and CASTEP search, in-memory save/reopen, 6 legacy settings cases, 960–1600px')
 }catch(e){
  await snap('failed')
  console.error(errors,await p.locator('body').innerText().then(s=>s.slice(0,850)))
  throw e
 }finally{await browser.close()}
}
test().catch(e=>{console.error(e);process.exitCode=1})

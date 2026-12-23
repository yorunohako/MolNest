// Offline UI + actual workflow resolution. The in-memory bridge rejects every job request.
const assert=require('node:assert/strict')
const fs=require('node:fs')
const path=require('node:path')
const os=require('node:os')
const {pathToFileURL}=require('node:url')
const {chromium}=require('playwright')
const catalog=require('../runtime/MS-MCP/src/official.json')
const cases={
 full:['NPT','NVT','Analysis.RadialDistributionFunction'],
 double:['NPT','NVT'],
 geo:['Forcite.GeometryOptimization','NPT'],
 rdf:['NVT','Analysis.RadialDistributionFunction'],
 liquid:['NPT','Analysis.Density','Analysis.CellParameters'],
 ions:['NVT','Analysis.MeanSquareDisplacement'],
 polymer:['NVT','Analysis.RadiusOfGyrationEvolution'],
 molecule:['DMol3.GeometryOptimization','DMol3.Energy'],
 crystal:['CASTEP.GeometryOptimization','CASTEP.BandStructureAndDOS'],
 mechanics:['Forcite.GeometryOptimization','Forcite.MechanicalProperties']
}

async function main(){
 const {flowRequest}=await import('../runtime/flowRequest.mjs')
 const {workflowArgs}=await import('../runtime/flowEngine.mjs')
 const repo=path.resolve(__dirname,'../runtime/MS-MCP')
 const req=require('node:module').createRequire(path.join(repo,'package.json'))
 const {Client}=req('@modelcontextprotocol/sdk/client/index.js')
 const {StdioClientTransport}=req('@modelcontextprotocol/sdk/client/stdio.js')
 const client=new Client({name:'combo-preview',version:'1'})
 const browser=await chromium.launch({headless:true,...(process.env.EDGE_PATH?{executablePath:process.env.EDGE_PATH}:{channel:'msedge'})})
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'MN-combos-'))
 try{
  await client.connect(new StdioClientTransport({command:process.execPath,args:[path.join(repo,'src/index.js')],cwd:repo,
   env:{...process.env,LOCALAPPDATA:dir,MS_INSTALL_ROOT:dir,MS_MCP_WORK_ROOT:dir,MS_MCP_PROJECT_ROOT:path.join(dir,'ms'),
    MS_MCP_DASHBOARD_AUTOSTART:'0',MS_MCP_DASHBOARD_AUTO_OPEN:'0'}}))
  const source=path.join(dir,'start.xsd')
  for(const name of ['start','1','2']){
   fs.writeFileSync(path.join(dir,name+'.xsd'),'<XSD><Atom3d ID="1" Components="C" Name="'+name+'"/></XSD>')
   fs.writeFileSync(path.join(dir,name+'.xtd'),'trajectory '+name)
   fs.writeFileSync(path.join(dir,name+'.trj'),'frames '+name)
  }
  const p=await browser.newPage({viewport:{width:960,height:640},offline:true,reducedMotion:'reduce'})
  p.setDefaultTimeout(5000)
  const errors=[]
  p.on('pageerror',e=>errors.push(e.message))
  await p.addInitScript(data=>{
   window.unexpected=[]
   window.__TAURI__={core:{invoke:async(cmd,{method}={})=>{
    if(cmd==='rpc'){
     if(method==='init')return {prefs:{recent:[],library:'fixture'},keys:[],definitions:{}}
     if(method==='environment'||method==='chemStatus')return {available:false}
     if(method==='officialCatalog')return data
     if(['recent','history','jobs'].includes(method))return []
     if(method==='queue')return {maxCores:1}
    }
    unexpected.push([cmd,method])
    throw Error('Unexpected bridge request')
   }}}
  },catalog)
  const idle=()=>p.waitForFunction(()=>!busy)
  const op=key=>p.locator('[data-op="'+key+'"]').first()
  const open=async()=>{await op('wf:combo').click();await p.locator('dialog[open]').waitFor()}
  const choice=p.locator('dialog[open] [data-key="chain"]')
  const rows=p.locator('dialog[open] ol li')
  const state=()=>p.evaluate(()=>({workflow:m.workflow,dirty}))
  await p.goto(pathToFileURL(path.resolve(__dirname,'../ui/index.html')).href)
  await op('goto:4').waitFor();await idle()
  await op('goto:4').click();await idle()
  const original=await state()
  await open()
  assert.equal(await choice.inputValue(),'full')
  assert.equal(await rows.count(),3,'preview the three steps before adding')
  for(const key in cases)assert.equal(await choice.locator('option[value="'+key+'"]').count(),1,key)
  await choice.selectOption('liquid')
  const help=rows.nth(1).locator('button.wfHelp')
  await help.press('Enter')
  await p.locator('.wfHelpPanel').waitFor()
  await p.setViewportSize({width:1360,height:840})
  await p.waitForFunction(()=>{
   const panel=document.querySelector('.wfHelpPanel').getBoundingClientRect()
   const dialog=document.querySelector('dialog').getBoundingClientRect()
   return panel.right<=dialog.left||panel.left>=dialog.right
  })
  await p.setViewportSize({width:960,height:640})
  await p.keyboard.press('Escape')
  await p.locator('.wfHelpPanel').waitFor({state:'hidden'})
  assert(await help.evaluate(el=>el===document.activeElement))
  assert.equal(await choice.inputValue(),'liquid')
  await p.keyboard.press('Escape');await idle()
  assert.deepEqual(await state(),original)
  const setField=p.getByRole('textbox',{name:/已有 MS 集合名/})
  await open()
  await choice.selectOption('ions')
  assert.equal(await setField.count(),1,'let the user select an existing set before adding')
  await setField.fill('A "quoted" set')
  await choice.selectOption('polymer')
  assert.equal(await setField.inputValue(),'')
  await choice.selectOption('ions')
  assert.equal(await setField.inputValue(),'A "quoted" set')
  await p.click('dialog[open] #no');await idle()
  assert.deepEqual(await state(),original)
  for(const auto of [true,false])for(const [key,expected] of Object.entries(cases)){
   await p.evaluate(auto=>{
    m=blank();m.workflow.auto=auto;m.input={key:'personal/sample.xsd'}
    draw(false)
    if(!auto)flowUI.attach(m.input)
   },auto)
   await open()
   await choice.selectOption(key)
   assert.equal(await rows.count(),expected.length)
   assert.equal(await rows.locator('button.wfHelp').count(),expected.length)
   assert.equal((await state()).workflow.steps.length,0)
   if(key==='liquid'){
    for(const i of [1,2])assert.match(await rows.nth(i).innerText(),/1.*轨迹/)
    assert(await p.locator('dialog').evaluate(el=>el.scrollWidth<=el.clientWidth))
   }
   const setKey={ions:'MSDSetA',polymer:'RadiusOfGyrationEvolutionSetA'}[key]
   const setName=key==='ions'?'ions A':'Chain 3'
   if(setKey){
    const title=await choice.locator('option:checked').innerText()
    assert.doesNotMatch(title,/离子|聚合物/)
    assert.equal(await setField.inputValue(),'')
    assert.match(await p.locator('dialog').innerText(),/未限定组分/)
    await setField.fill(setName)
    assert.match(await p.locator('dialog').innerText(),/轨迹.*存在/)
    if(!auto)await setField.fill('   ')
   }else assert.equal(await setField.count(),0)
   await p.click('dialog[open] #yes');await idle()
   const {workflow}=await state()
   assert.deepEqual(workflow.steps.map(s=>s.settings.Ensemble3D||s.module+'.'+s.task),expected)
   const [first,second,third]=workflow.steps
   if(key==='liquid'){
    assert.deepEqual(second.source,{step:first.id})
    assert.deepEqual(third.source,{step:first.id})
   }
   if(setKey)assert.deepEqual(second.settings,auto?{[setKey]:setName}:{})
   if(key==='mechanics')assert.equal(second.settings.OptimizeStructure,'No')
   if(key==='full'){
    assert.equal(first.settings.Pressure,.0001)
    for(const s of [first,second]){
     assert.deepEqual([s.settings.NumberOfSteps,s.settings.TimeStep,s.settings.TrajectoryFrequency,s.settings.Temperature],[50000,1,1000,298])
    }
   }
   const resolved=await p.evaluate(()=>flowUI.fork().workflow.steps)
   const ids=resolved.map(s=>s.id),sources=Object.fromEntries(resolved.map(s=>[s.id,s.source]))
   const request=await flowRequest({workflow},{ids,sources},{resolve:async()=>source})
   const history={steps:[]}
   for(const [i,s] of request.tasks.entries()){
    const args=await workflowArgs(request,s,history,dir,{})
    const index=key==='liquid'?1:i
    assert.equal(args.inputDocument,i?path.join(dir,index+(s.module==='Analysis'?'.xtd':'.xsd')):source,key)
    const reply=await client.callTool({name:'ms_official_run',arguments:{...args,execute:false}})
    const preview=JSON.parse(reply.content[0].text)
    assert(preview.ok,preview.error)
    assert.equal(preview.execute,false)
    assert.deepEqual(preview.settings,{...catalog[s.module][s.task].preset,...s.settings})
    if(setKey&&s.module==='Analysis'){
     if(auto)assert(preview.script.includes('"'+setKey+'" => "'+setName+'"'))
     else assert(!preview.script.includes(setKey))
    }
    const target=s.module==='Analysis'?'Forcite->Analysis->'+s.task:s.module+'->'+(s.task==='BandStructureAndDOS'?'Energy':s.task)+'->Run'
    assert(preview.script.includes('Modules->'+target+'('),target)
    history.steps.push({id:s.id,status:'completed',structureDocument:path.join(dir,(i+1)+'.xsd'),
     trajectory:s.task==='Dynamics'?path.join(dir,(i+1)+'.xtd'):null})
   }
   if(key==='liquid'){
    third.source={step:second.id};sources[third.id]=third.source
    await assert.rejects(flowRequest({workflow},{ids,sources},{resolve:async()=>source}),/需要 XTD/)
    await op('wf:undo').click();await idle()
    assert.equal((await state()).workflow.steps.length,0)
   }
  }
  await p.evaluate(()=>{env={available:true,support:{tasks:{Analysis:{MeanSquareDisplacement:{state:'available',missing:['MSDSetA']}}}}}})
  await open()
  await choice.selectOption('ions')
  assert(await setField.isDisabled())
  assert.match(await p.locator('dialog').innerText(),/MSDSetA/)
  await p.click('dialog[open] #no');await idle()
  assert.deepEqual(await p.evaluate(()=>unexpected),[])
  assert.deepEqual(errors,[])
  console.log('PASS 10 combinations × auto/manual, actual flowRequest + workflowArgs + offline MCP script previews, shared trajectory, rejection, optional sets and unavailable parameter, help, cancel, undo, no jobs')
 }finally{
  await client.close()
  await browser.close()
  if(path.dirname(dir)===path.resolve(os.tmpdir())&&path.basename(dir).startsWith('MN-combos-'))fs.rmSync(dir,{recursive:true,force:true})
 }
}
main().catch(e=>{console.error(e);process.exitCode=1})

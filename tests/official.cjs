const fs=require('fs'),path=require('path'),assert=require('node:assert/strict')
const root=fs.mkdtempSync(path.join(require('os').tmpdir(),'MN-study-')),file=path.join(root,'测试.molp')
const bin=path.join(root,'etc/Scripting/bin')
fs.mkdirSync(bin,{recursive:true})
const catalog=require('../runtime/MS-MCP/src/official.json')
for(const n of ['test.xsd','water.xsd'])fs.copyFileSync('runtime/builtin/HOH.xsd',path.join(root,n))
for(const n of ['test.xtd','test.trj'])fs.writeFileSync(path.join(root,n),'fixture')
fs.writeFileSync(path.join(bin,'RunMatScript.bat'),[
 '@echo off','if not "%1 %2 %3"=="-project -np 2" exit /b 3','if not exist "%4.pl" exit /b 4',
 'if not "%4"=="official" exit /b 5','>official.pl.out echo MOLNEST_CONVERGED=1',
 'mkdir official_Files\\Documents','>official.stp echo fixture',
 'findstr /C:"MN_STRUCTURE=" official.pl >nul && (',
 ' copy /y "%MS_INSTALL_ROOT%\\test.xsd" official_Files\\Documents\\result.xsd >nul',
 ' >>official.pl.out echo MN_STRUCTURE=result.xsd',' >>official.pl.out echo MOLNEST_SAVED=1',')',
 'findstr /C:"MN_TRAJECTORY=" official.pl >nul && (',
 ' >official_Files\\Documents\\source.xtd echo fixture',' >official_Files\\Documents\\source.trj echo frames',
 ' >>official.pl.out echo MN_TRAJECTORY=source.xtd',' >>official.pl.out echo MN_FRAMES=3',')',
 '>>official.pl.out echo OFFICIAL_OK=1','exit /b 0',''
].join('\r\n'))
function rpc(method,params={}){
 const r=JSON.parse(require('child_process').execFileSync(process.execPath,['runtime/server.mjs'],{input:JSON.stringify({method,params}),env:{...process.env,LOCALAPPDATA:root,MS_INSTALL_ROOT:root},windowsHide:true}))
 if(!r.ok)throw Error(r.error)
 return r.data
}
fs.writeFileSync(path.join(root,'frame.xsd'),'<XSD><SymmetrySystem><SpaceGroup AVector="10,0,0" BVector="0,10,0" CVector="0,0,10"/><Atom3d Components="C"/></SymmetrySystem></XSD>')
const opts={xsd:'test.xsd',trajectory:'test.xtd'}
async function bridge(cmd,{method,params,kind}={}){
 if(cmd==='save_file'||cmd==='pick_file'&&kind==='project')return file
 if(cmd==='pick_file')return path.join(root,opts[kind])
 assert.equal(cmd,'rpc')
 assert.notEqual(method,'openResult')
 if(method==='submit')assert.equal(rpc('environment').installRoot,root)
 return rpc(method,params)
}
async function standalone(repo){
 const req=require('module').createRequire(path.join(repo,'package.json'))
 const {Client}=req('@modelcontextprotocol/sdk/client/index.js')
 const {StdioClientTransport}=req('@modelcontextprotocol/sdk/client/stdio.js')
 const client=new Client({name:'interface-test',version:'1'})
 try{
  await client.connect(new StdioClientTransport({command:process.execPath,args:[path.join(repo,'src/index.js')],cwd:repo,
   env:{...process.env,MS_INSTALL_ROOT:root,MS_MCP_WORK_ROOT:root,MS_MCP_PROJECT_ROOT:path.join(root,'ms'),MS_MCP_DASHBOARD_AUTOSTART:'0',MS_MCP_DASHBOARD_AUTO_OPEN:'0'}}))
  const call=async(name,args)=>JSON.parse((await client.callTool({name,arguments:args})).content[0].text)
  let total=0,n=0
  for(const [module,group] of Object.entries(catalog))for(const [task,spec] of Object.entries(group)){
   const info=await call('ms_official_catalog',{module,task})
   assert.deepEqual(info.settings,spec.settings)
   const settings=Object.fromEntries(Object.keys(info.settings).map(k=>[k,1]))
   const components=module==='Sorption'?['water.xsd','other.xsd'].map(inputDocument=>({inputDocument,...Object.fromEntries(info.componentFields.map((k,i)=>[k,i+1]))})):[]
   const args={module,task,components,settings,cores:2,inputDocument:spec.input==='trajectory'?'test.xtd':'test.xsd'}
   const preview=await call('ms_official_run',args)
   assert(preview.ok,preview.error)
   for(const k of Object.keys(settings)){assert(preview.script.includes('"'+k+'" => 1'),k);total++}
   const target=module==='Analysis'?'Forcite->Analysis->'+task:module+'->'+(spec.runTask||task)
   assert(preview.script.includes('Modules->'+target))
   if(components.length)assert.equal(preview.script.match(/AddComponent/g).length,2)
   const run=await call('ms_official_run',{...args,execute:true})
   assert(run.ok,run.error);assert(run.outputDocument.endsWith('.stp'));n++
   assert.equal(Boolean(run.structureDocument),spec.structure)
   assert.equal(Boolean(run.trajectoryDocument),spec.trajectory)
  }
  assert.equal((await call('ms_official_run',{module:'Forcite',task:'Energy',settings:{BadKey:1},inputDocument:'test.xsd'})).ok,false)
  console.log(repo,n,total)
 }finally{await client.close()}
}
;(async()=>{
 fs.copyFileSync(path.join(root,'water.xsd'),path.join(root,'other.xsd'))
 await standalone(path.resolve('runtime/MS-MCP'))
 for(const repo of process.argv.slice(2).filter(arg=>arg!=='--mcp-only'))await standalone(path.resolve(repo))
 if(process.argv.includes('--mcp-only'))return
 const {chromium}=require('playwright')
 const b=await chromium.launch({...(process.env.EDGE_PATH?{executablePath:process.env.EDGE_PATH}:{channel:'msedge'}),headless:true})
 const p=await b.newPage({viewport:{width:1160,height:760}})
 const errors=[]
 p.on('pageerror',e=>errors.push(e.message))
 p.on('console',m=>{if(m.type()==='error')console.error(m.text())})
 try{
 await p.exposeFunction('callRpc',bridge)
 await p.addInitScript(()=>window.__TAURI__={core:{invoke:window.callRpc}})
 await p.goto(require('url').pathToFileURL(path.resolve('ui/index.html')).href)
 p.setDefaultTimeout(7000)
 const wait=()=>p.waitForFunction(()=>!busy)
 const click=n=>p.locator('[data-op="'+n+'"]').first().click()
 const choose=async (action,value)=>{
  await click(action)
  await p.selectOption('dialog[open] select[data-key="source"]',value)
  await p.click('#yes');await wait()
 }
 const examples={Forcite:'Dynamics',Analysis:'MeanSquareDisplacement',Sorption:'FixedLoading',DMol3:'Energy',CASTEP:'Energy'}
 await wait()
 for(const [module,group] of Object.entries(catalog)){
  const task=examples[module],spec=group[task]
  await click('goto:4');await wait()
  await click('wf:add')
  const picker=p.locator('dialog[open] [data-wf-task^="'+module+'."]')
  await picker.first().waitFor()
  assert.deepEqual(await picker.evaluateAll(buttons=>buttons.map(b=>b.dataset.wfTask.split('.')[1])),Object.keys(group))
  await p.click('[data-wf-task="'+module+'.'+task+'"]');await wait()
  assert.equal(await p.locator('[data-flow-setting]').count(),Object.keys(spec.settings).length)
  assert.doesNotMatch(await p.innerText('.wfHead h1'),/undefined/)
  opts.xsd=module==='Sorption'?'frame.xsd':'test.xsd'
  await choose('wf:source',module==='Analysis'?'trajectory':'xsd')
  if(module==='Sorption'){
   opts.xsd='water.xsd'
   await choose('wf:guest','xsd')
   await p.fill('[data-wg="0"][data-field="loading"]','4')
  }
  if(module==='Forcite')await p.fill('[data-flow-setting="Temperature"]','311')
  await p.fill('[data-key="cores"]','2')
  await p.setViewportSize({width:960,height:640});await p.waitForTimeout(350)
  assert.deepEqual(await p.evaluate(()=>[...document.querySelectorAll('.work,.prop,.wfEditor,footer')].filter(e=>e.scrollWidth>e.clientWidth+2).map(e=>e.className)),[],task)
  await click('wf:single');await p.waitForSelector('dialog[open]')
  assert.match(await p.innerText('dialog'),new RegExp(module+' '+task))
  await p.click('#yes');await wait()
  let j
  for(let n=0;n<40;n++){
   j=rpc('jobs').find(j=>j.steps?.[0]?.module===module)
   if(j?.finishedAt)break
   await p.waitForTimeout(250)
  }
  assert.equal(j?.status,'completed',JSON.stringify(j))
  assert.equal(j.kind,'workflow');assert.equal(j.steps.length,1)
  const [step]=j.steps
  assert.equal(step.task,task);assert.equal(j.projects.length,1)
  const pl=fs.readFileSync(path.join(step.nativeDir,'official.pl'),'utf8')
  if(module==='Forcite')assert(pl.includes('"Temperature" => 311'))
  if(module==='Analysis')assert(fs.existsSync(step.inputDocument.slice(0,-4)+'.trj'))
  if(module==='Sorption')assert(pl.includes('Loading($component0) = 4'))
  const saved=JSON.parse(fs.readFileSync(file)).workflow.steps.find(s=>s.id===step.id)
  assert.equal(saved.task,task);assert.equal(saved.module,module)
  assert.equal(Boolean(j.modelKey),spec.structure)
  assert.equal(Boolean(j.trajectoryKey),spec.trajectory)
  console.log('PASS UI',module,task)
 }
 // A stored single-task project still submits through the official RPC and records an STP.
 // Reopen the source from an untitled window and verify which structure reaches the new draft.
 const previous=path.join(root,'single.molp'),project=await p.evaluate(()=>blank())
 project.official={module:'Forcite',task:'GeometryOptimization',settings:{MaxIterations:12500},inputDocument:path.join(root,'test.xsd'),components:[]}
 project.cores=2
 const saved=rpc('save',{file:previous,project})
 const final=fs.readFileSync(path.join(root,'water.xsd'),'utf8').replace('<Atom3d ','<Properties PotentialEnergy="-10"/><Atom3d ')
 fs.writeFileSync(path.join(root,'final.xsd'),final)
 fs.writeFileSync(path.join(root,'single.stp'),'<Project><DocumentManager><Document><URL>.\\result.xsd</URL></Document></DocumentManager></Project>')
 fs.writeFileSync(path.join(bin,'RunMatScript.bat'),[
  '@echo off','if not "%1 %2 %3 %4"=="-project -np 2 official" exit /b 6',
  'mkdir official_Files\\Documents','copy "%MS_INSTALL_ROOT%\\single.stp" official.stp >nul',
  'copy "%MS_INSTALL_ROOT%\\final.xsd" official_Files\\Documents\\result.xsd >nul',
  '>official.pl.out echo MOLNEST_CONVERGED=1','>>official.pl.out echo MN_POTENTIAL=-10',
  '>>official.pl.out echo MN_STRUCTURE=result.xsd','>>official.pl.out echo MOLNEST_SAVED=1',
  '>>official.pl.out echo OFFICIAL_OK=1','exit /b 0',''
 ].join('\r\n'))
 assert.equal(rpc('environment').installRoot,root)
 const {id}=rpc('submit',{kind:'official',file:previous,revision:saved.revision})
 let legacy
 for(let n=0;n<40;n++){
  legacy=rpc('jobs').find(j=>j.id===id)
  if(legacy?.finishedAt)break
  await p.waitForTimeout(250)
 }
 assert.equal(legacy?.status,'completed',JSON.stringify(legacy))
 assert.equal(legacy.kind,'official')
 assert.equal(legacy.outputDocument,path.join(legacy.nativeDir,'official.stp'))
 assert.equal(legacy.modelDocument,path.join(legacy.nativeDir,'official_Files','Documents','result.xsd'))
 await p.reload();await wait();await click('goto:5');await wait()
 await click('outputSave:'+id+':0')
 await p.fill('dialog[open] [data-key="name"]','SavedFinal')
 await p.click('#yes');await wait()
 assert.equal(fs.readFileSync(path.join(rpc('init').prefs.library,'SavedFinal.xsd'),'utf8'),final)
 await click('goto:5');await wait()
 await click('outputUse:'+id+':0')
 await p.selectOption('dialog[open] [data-key="target"]','original')
 await p.click('#yes')
 await p.click('dialog[open] [data-wf-task="Forcite.Dynamics"]');await wait()
 assert.equal(await p.evaluate(()=>file),previous)
 const source=await p.evaluate(()=>m.workflow.steps[0].source)
 assert.equal(source.key,legacy.modelKey)
 assert.equal(rpc('inputPath',source),legacy.modelDocument)
 assert.notEqual(fs.readFileSync(path.join(legacy.workDir,'input1.xsd'),'utf8'),final)
 assert.equal(rpc('open',{file:previous}).project.workflow.steps.length,0)
 console.log('PASS legacy official project, verified import and continuation from an untitled window')
 assert.deepEqual(errors,[])
 }catch(e){console.log(root,await p.locator('dialog').textContent());throw e}finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})



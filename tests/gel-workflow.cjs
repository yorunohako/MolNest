// End-to-end: real project, queue & stdio MCP. Only the isolated stub can launch.
const {chromium}=require('playwright')
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path')
const root=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'MN-Workflow-'))
const bin=path.join(root,'etc/Scripting/bin'),file=path.join(root,'example.molp')
const xsd=path.join(root,'water.xsd'),xtd=path.join(root,'test.xtd')
console.log(root)
fs.mkdirSync(bin,{recursive:true})
const water=fs.readFileSync('runtime/builtin/HOH.xsd','utf8')
fs.writeFileSync(xsd,water)
fs.writeFileSync(xtd,'test')
fs.writeFileSync(path.join(root,'test.trj'),'test')
const pair=(n,b)=>'<DistanceStretcher ID="'+n+'" RestrictedBy="'+(n+1)+'" RestrictedProperties="Distance"><HarmonicRestraint ID="'+(n+1)+'" RestrictsObjects="'+n+'" RestrictsProperties="Distance"><Properties HarmonicMinimum="1" HarmonicForceConstant="100"/></HarmonicRestraint><RestrictableMonitorTriggerSet Objects="2,'+b+'" Properties="XYZ,XYZ"/></DistanceStretcher>'
fs.writeFileSync(path.join(bin,'prepared.xsd'),water.replace('</AtomisticTreeRoot>',pair(101,3)+pair(201,4)+'</AtomisticTreeRoot>'))
fs.writeFileSync(path.join(bin,'RunMatScript.bat'),[
 '@echo off','if not "%1 %2 %3"=="-project -np 1" exit /b 10','mkdir "%4_Files\\Documents"','goto %4',
 ':pack','>pack.pl.out echo PACKED_ATOMS=3','>pack_Files\\Documents\\packed.xsd echo AVector="30,0,0" BVector="0,30,0" CVector="0,0,30"','exit /b 0',
 ':restraints','copy "%~dp0prepared.xsd" "restraints_Files\\Documents\\input.xsd" >nul','>restraints.pl.out echo RESTRAINTS_SAVED=1','exit /b 0',
 ':official','>official.stp echo fixture',
 'if exist host.xsd (copy host.xsd "official_Files\\Documents\\result.xsd" >nul) else (copy ..\\..\\input1.xsd "official_Files\\Documents\\result.xsd" >nul)',
 'if errorlevel 1 exit /b 11',
 'if exist "%~dp0drop.txt" copy /y "%MS_INSTALL_ROOT%\\water.xsd" "official_Files\\Documents\\result.xsd" >nul',
 '>official.pl.out echo MOLNEST_SAVED=1','>>official.pl.out echo MOLNEST_CONVERGED=1',
 '>>official.pl.out echo MN_STRUCTURE=result.xsd','>>official.pl.out echo OFFICIAL_OK=1','exit /b 0',
 ':trajectory','>trajectory.pl.out echo TRAJECTORY_SAVED=1','>>trajectory.pl.out echo MOLNEST_GROUP_A=2','>>trajectory.pl.out echo MOLNEST_GROUP_B=3','>trajectory_Files\\Documents\\result.std echo fixture','exit /b 0',''
].join('\r\n'))
function rpc(method,params={}){
 const r=JSON.parse(require('node:child_process').execFileSync(process.execPath,['runtime/server.mjs'],{input:JSON.stringify({method,params}),env:{...process.env,LOCALAPPDATA:root,MS_INSTALL_ROOT:root},windowsHide:true}))
 if(!r.ok)throw Error(r.error)
 return r.data
}
async function bridge(cmd,{method,params,kind}={}){
 if(cmd==='save_file'||cmd==='pick_file'&&kind==='project')return file
 if(cmd==='pick_file')return kind==='trajectory'?xtd:xsd
 assert.equal(cmd,'rpc')
 assert.notEqual(method,'openResult')
 if(method==='submit'||method==='preflight')assert.equal(rpc('environment').installRoot,root)
 return rpc(method,params)
}
;(async()=>{
const b=await chromium.launch({...(process.env.EDGE_PATH?{executablePath:process.env.EDGE_PATH}:{channel:'msedge'}),headless:true})
const p=await b.newPage({viewport:{width:1360,height:840},reducedMotion:'reduce'})
const errors=[]
p.on('pageerror',e=>errors.push(e.message));p.setDefaultTimeout(7000)
const idle=()=>p.waitForFunction(()=>!busy)
const click=k=>p.locator('[data-op="'+k+'"]').first().click()
const op=async k=>{await click(k);await idle()}
const snap=async name=>{await p.waitForTimeout(320);await p.screenshot({path:path.join(root,name+'.png')})}
const confirm=async pattern=>{
 await p.waitForSelector('dialog[open]')
 assert.match(await p.locator('dialog').innerText(),pattern)
 await p.click('#yes');await idle()
}
const submit=async(key,pattern,status='completed')=>{
 await click(key);await confirm(pattern)
 let j
 for(let i=0;i<40;i++){
  j=rpc('jobs')[0]
  if(j?.finishedAt)break
  await p.waitForTimeout(275)
 }
 assert.equal(j.status,status,JSON.stringify(j))
 await op('jobs')
 return j
}
try{
 await p.exposeFunction('callRpc',bridge)
 await p.addInitScript(()=>window.__TAURI__={core:{invoke:window.callRpc}})
 await p.goto(require('url').pathToFileURL(path.resolve('ui/index.html')).href)
 await idle()
 await p.evaluate(async()=>{await use('builtin/HOH.xsd',false)})
 await op('goto:3')
 await p.locator('.section button').filter({hasText:'高级装填'}).click()
 assert.equal(await p.locator('[data-op="packPreset:recommended"]').innerText(),'MolNest默认推荐方案')
 await op('packPreset:recommended')
 await snap('pack')
 assert.equal(await p.inputValue('[data-key="packOptions.CloseContactvdWScale"]'),'0.55')
 const packed=await submit('pack',/缩放系数 0.55/)
 const packScript=fs.readFileSync(path.join(packed.nativeDir,'pack.pl'),'utf8')
 for(const key of ['CheckEnergies','CheckCloseContacts','OptimizeGeometry','CloseContactvdWScale','0.55'])assert(packScript.includes(key),key)
 await op('goto:12')
 await op('restraint:file')
 await p.fill('#atomQuery','H');await op('restraint:find')
 assert.equal(await p.locator('.atomResults .row').count(),2)
 await op('restraint:b:2')
 await p.fill('[data-key="restraints.pairs.0.a"]','1')
 await p.fill('[data-key="restraints.pairs.0.distance"]','1')
 await p.fill('[data-key="restraints.pairs.0.force"]','100')
 await click('restraint:paste');await p.fill('[data-key="pairs"]','1,3,1,100');await confirm(/批量添加/)
 await snap('pairs')
 await p.setViewportSize({width:940,height:620})
 await snap('small')
 assert.deepEqual(await p.evaluate(()=>[...document.querySelectorAll('.work,.prop,footer,.rpRow')].filter(n=>n.scrollWidth>n.clientWidth+2).map(n=>n.className)),[])
 await p.setViewportSize({width:1360,height:840})
 await op('save')
 const saved=rpc('open',{file})
 assert.equal(saved.project.restraints.pairs.length,2)
 assert.equal(saved.project.packOptions.CloseContactvdWScale,0.55)
 const review=project=>rpc('preflight',{file,project,kind:'research',module:'restraints'})
 const dup=structuredClone(saved.project)
 dup.restraints.pairs[1].b=2
 assert.throws(()=>review(dup),/重复/)
 fs.appendFileSync(xsd,'\n')
 assert.throws(()=>review(saved.project),/更改/)
 fs.writeFileSync(xsd,water)
 await op('open');await op('goto:12')
 let job=await submit('restraint:run',/新增 2 条/)
 assert.match(job.summary,/全部 2 条/)
 assert.equal(fs.readFileSync(xsd,'utf8'),water)
 const prepared=job
 const chain=async()=>{
  await click('outputUse:'+prepared.id+':0')
  await p.waitForSelector('dialog[open]')
  assert.match(await p.innerText('dialog'),/结构/)
  await p.click('#yes')
  await p.click('dialog[open] [data-wf-task="Forcite.GeometryOptimization"]');await idle()
  assert.equal(await p.evaluate(()=>m.workflow.steps.at(-1).source.key),prepared.modelKey)
  await p.fill('[data-flow-setting="MaxIterations"]','12500')
  await click('wf:add');await p.click('dialog[open] [data-wf-task="Forcite.Energy"]');await idle()
  assert.match(await p.innerText('.wfSource'),/几何优化.*末态/)
  await op('wf:pick:0')
  assert.equal(await p.inputValue('[data-flow-setting="MaxIterations"]'),'12500')
 }
 await chain()
 await snap('limit')
 job=await submit('wf:run',/谐和约束/)
 assert.match(job.summary,/已核对 2 条/)
 assert.equal(job.steps.length,2)
 assert.equal(job.steps[0].outputHash,job.steps[1].inputHash)
 for(const step of job.steps)assert.match(step.restraintCheck,/已核对 2 条/)
 const script=fs.readFileSync(path.join(job.steps[0].nativeDir,'official.pl'),'utf8')
 assert.match(script,/MaxIterations.{0,8}12500/)
 fs.writeFileSync(path.join(bin,'drop.txt'),'test')
 await chain()
 job=await submit('wf:run',/谐和约束/,'failed')
 assert.equal(job.steps.length,1)
 assert.match(job.error,/约束条数不符/)
 assert.deepEqual(job.outputs,[])
 await p.evaluate(async()=>{await use('builtin/CAL.xsd',false)})
 await op('goto:8');await op('analysisFile:source');await op('analysis:HydrogenBonds')
 const setGroup=(side,value)=>p.selectOption('[data-key="research.trajectory.group'+side+'"]',value)
 await setGroup('A',{label:'更多结构筛选…'})
 await setGroup('A','Water')
 await setGroup('B','Formula')
 await p.fill('[data-key="research.trajectory.selectionB"]','Ca')
 assert.equal(await p.inputValue('[data-key="research.trajectory.selectionB"]'),'Ca')
 assert.equal(await p.inputValue('[data-key="research.trajectory.groupB"]'),'Formula')
 await setGroup('B',{label:'更多结构筛选…'})
 await setGroup('B','NonWater')
 await snap('groups')
 job=await submit('runAnalysis',/水与非水|非水原子/)
 assert.match(job.summary,/2 个原子.*3 个原子/)
 assert.equal(rpc('open',{file}).project.research.trajectory.groupB,'NonWater')
 assert.deepEqual(errors,[])
 console.log('PASS saved & restored constraints, stale input, duplicate pairs, 12500 steps, chain and lost-pair stop, grouped HB')
}catch(e){
 console.log('ERRORS',errors,await p.locator('dialog').textContent())
 await snap('error');throw e
}finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
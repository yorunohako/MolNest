// Run with the bundled Node on Windows. Only the native file dialogs and RunMatScript are simulated.
const assert=require('node:assert/strict')
const fs=require('node:fs')
const os=require('node:os')
const path=require('node:path')
const {pathToFileURL}=require('node:url')
const {execFileSync}=require('node:child_process')
const {chromium}=require('playwright')

const app=path.resolve(__dirname,'..'),join=path.join
const root=fs.mkdtempSync(join(os.tmpdir(),'mn-flow-ui-'))
const project=join(root,'工作台验证.molp'),input=join(root,'source.xsd'),install=join(root,'fake')
const bin=join(install,'etc','Scripting','bin')
const calls=[],submissions=[],errors=[]
const blocker='def0123456789abc'
const record=id=>join(root,'MolNest','compute',id)
const status=id=>json(join(record(id),'status.json'))
const read=f=>fs.readFileSync(f,'utf8')
const json=f=>JSON.parse(read(f))
function prepare(){
  fs.mkdirSync(bin,{recursive:true})
  const model=name=>'<XSD><SymmetrySystem><Atom3d Components="O" FormalCharge="0" Name="'+name+'"/>'+
    '<SpaceGroup AVector="8,0,0" BVector="0,8,0" CVector="0,0,8"/></SymmetrySystem></XSD>'
  fs.writeFileSync(input,model('initial'))
  for(const name of ['relaxed','NPT','NVT'])fs.writeFileSync(join(bin,name+'.xsd'),model(name))
  fs.writeFileSync(join(bin,'RunMatScript.bat'),[
    '@echo off','if not "%1 %2 %3 %4"=="-project -np 1 official" exit /b 8',
    'mkdir "official_Files\\Documents"','>official.stp echo project','>official.pl.out echo OFFICIAL_OK=1',
    'findstr /L /C:"RadialDistributionFunction" official.pl >nul && exit /b 0',
    'set phase=relaxed',
    'findstr /L /C:"NPT" official.pl >nul && set phase=NPT',
    'findstr /L /C:"NVT" official.pl >nul && set phase=NVT',
    'if "%phase%"=="NVT" if exist "%~dp0fail-nvt" exit /b 9',
    'copy "%~dp0%phase%.xsd" "official_Files\\Documents\\result.xsd" >nul',
    '>>official.pl.out echo MN_STRUCTURE=result.xsd','>>official.pl.out echo MOLNEST_SAVED=1',
    '>>official.pl.out echo MOLNEST_CONVERGED=1','>report.txt echo Forcefield: COMPASSIII',
    'if "%phase%"=="relaxed" exit /b 0',
    '>official_Files\\Documents\\movie.xtd echo %phase% trajectory',
    '>official_Files\\Documents\\movie.trj echo %phase% frames',
    '>>official.pl.out echo MN_TRAJECTORY=movie.xtd','>>official.pl.out echo MN_FRAMES=51',
    '>>report.txt echo Ensemble: %phase%','>>report.txt echo Steps completed: 50000','exit /b 0',''
  ].join('\r\n'),'ascii')
}
function bridge(cmd,{method,params={},kind}={}){
  if(cmd==='save_file')return project
  if(cmd==='pick_file'){
    assert.ok(['xsd','project'].includes(kind),kind)
    return kind==='project'?project:input
  }
  assert.equal(cmd,'rpc')
  assert.ok(['init','environment','chemStatus','officialCatalog','flowFile','preflight','save','open',
    'submit','jobs','queue','history','inspect'].includes(method),method)
  if(method==='submit'){
    assert.equal(params.file,project)
    assert.equal(params.kind,'workflow')
    assert.ok(submissions.length<5,'duplicate submission')
  }
  if(method==='queue'&&params.action!=='info')assert.deepEqual(params,{action:'release',id:blocker,confirmed:true})
  const raw=execFileSync(process.execPath,[join(app,'runtime','server.mjs')],{
    input:JSON.stringify({method,params}),encoding:'utf8',timeout:25000,windowsHide:true,maxBuffer:16*1024*1024,
    env:{...process.env,LOCALAPPDATA:root,MS_INSTALL_ROOT:install,MOLNEST_PYTHON:join(root,'unused-python.exe')}
  })
  const reply=JSON.parse(raw)
  calls.push(method)
  if(!reply.ok)throw Error(method+' · '+reply.error)
  if(method==='submit')submissions.push({id:reply.data.id,ids:params.ids,sources:params.sources})
  return reply.data
}

async function test(){
  prepare()
  const browser=await chromium.launch({headless:true,executablePath:process.env.EDGE_PATH||
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'})
  const p=await browser.newPage({viewport:{width:1360,height:900}})
  p.setDefaultTimeout(14000)
  p.on('pageerror',e=>errors.push(e.message))
  p.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
  const locator=s=>p.locator(s)
  const idle=async()=>{
    await p.waitForFunction(()=>!busy||document.querySelector('dialog[open] h2')?.textContent==='操作未完成')
    if(await locator('dialog[open]').count())throw Error(await locator('dialog').innerText())
    assert.deepEqual(errors,[])
  }
  const click=async selector=>{await locator(selector).first().click();await idle()}
  const dialog=async(selector,title)=>{
    await locator(selector).first().click()
    await locator('dialog[open]').waitFor()
    const text=await locator('dialog').innerText()
    assert.match(text,title,text)
    return text
  }
  const start=async(n,button='run')=>{
    const review=await dialog('[data-op="wf:'+button+'"]',new RegExp('确认运行 '+n+' 步'))
    if(n>1){
      assert.match(review,n===3?/NPT[\s\S]*NVT/:/NVT[\s\S]*径向分布/)
      await locator('dialog select[data-key="log"]').selectOption('both')
    }
    await click('dialog #yes')
    const {id}=submissions.at(-1)
    assert.ok(id)
    const card=locator('[data-job="'+id+'"]')
    await card.waitFor()
    return {id,card}
  }
  const submit=async(n,count)=>{
    const {id,card}=await start(n)
    await card.locator('.pill').filter({hasText:'已结束'}).waitFor({timeout:22000})
    assert.equal(await card.locator('[data-op^="outputUse:"]').count(),count)
    const job=status(id)
    assert.equal(job.status,'completed',job.error)
    assert.equal(job.steps.length,n)
    return job
  }
  const workbench=()=>click('aside [data-op="goto:4"]')
  const combo=async name=>{
    await dialog('.prop .wfRail [data-op="wf:combo"]',/添加常用组合/)
    await locator('dialog select[data-key="chain"]').selectOption(name)
    await click('dialog #yes')
  }
  const reopen=async()=>{
    await p.reload()
    await idle()
    await click('header [data-op="open"]')
    await workbench()
  }
  const expandHistory=async()=>{
    const details=locator('.prop details:has(.wfHistory)').first()
    if(!await details.evaluate(el=>el.open))await details.locator(':scope > summary').click()
    assert.ok(await locator('.prop .wfHistory').first().isVisible())
  }
  const verifyHistory=async n=>{
    await workbench()
    assert.equal(await locator('.wfHistory').count(),n)
    assert.equal(await locator('.wfStep').count(),0,'submitted steps returned as runnable drafts')
    assert.ok(await locator('[data-op="wf:run"]').isDisabled())
    assert.match(await locator('.wfIntro').innerText(),/继续这个项目/)
  }
  async function continuation(){
    // Keep the previous jobs available. A fallback to either would produce a valid but unrelated input.
    await combo('geo')
    await click('[data-op="wf:pick:1"]')
    assert.match(await locator('.wfSource').innerText(),/自动继承[\s\S]*几何优化.*第 1 步/)
    await click('[data-op="wf:pick:0"]')
    fs.mkdirSync(record(blocker),{recursive:true})
    fs.writeFileSync(join(record(blocker),'status.json'),JSON.stringify({id:blocker,status:'unknown',submittedAt:new Date().toISOString()}))
    const {id}=await start(1,'single')
    const [opt,npt]=json(project).workflow.steps.slice(-2)
    assert.equal(status(id).status,'queued')
    assert.deepEqual(submissions.at(-1).ids,[opt.id])
    assert.deepEqual(npt.source,{step:opt.id})
    const checkBlocked=async()=>{
      assert.equal(await locator('.wfStep').count(),1)
      assert.match(await locator('.wfStep').innerText(),/NPT/)
      assert.match(await locator('.wfIssue').innerText(),/上游未完成/)
      assert.doesNotMatch(await locator('.wfSource').innerText(),/#00[12]|source\.xsd/)
    }
    await workbench()
    await checkBlocked()
    await reopen()
    await checkBlocked()
    await dialog('[data-op="wf:single"]',/上游未完成/)
    assert.ok(errors.length<=1)
    if(errors.length)assert.match(errors.shift(),/上游未完成/)
    await click('dialog #yes')
    assert.equal(calls.filter(c=>c==='preflight').length,3)
    assert.equal(submissions.length,3)
    bridge('rpc',{method:'queue',params:{action:'release',id:blocker,confirmed:true}})
    await click('aside [data-op="goto:5"]')
    await locator('[data-job="'+id+'"] .pill').filter({hasText:'已结束'}).waitFor({timeout:22000})
    const producer=status(id)
    assert.equal(producer.steps[0].id,opt.id)
    await workbench()
    assert.match(await locator('.wfSource').innerText(),/几何优化.*末态.*#003/)
    assert.equal(await locator('.wfIssue').count(),0)

    // Fail at NVT, leaving a valid NPT prefix. Continue from that NPT and remap RDF to the new NVT ID.
    await combo('rdf')
    fs.writeFileSync(join(bin,'fail-nvt'),'yes')
    const failed=await start(3)
    await failed.card.locator('.pill').filter({hasText:'失败'}).waitFor({timeout:22000})
    fs.unlinkSync(join(bin,'fail-nvt'))
    const job=status(failed.id)
    const first=submissions.at(-1)
    assert.deepEqual(job.steps.map(s=>s.status),['completed','failed'])
    assert.equal(job.steps[0].id,npt.id)
    assert.equal(job.steps[0].inputHash,producer.steps[0].outputHash)
    assert.equal(first.sources[npt.id].key,'result/'+id+'/01-GeometryOptimization.xsd')
    await reopen()
    assert.equal(await locator('.wfStep').count(),0)
    await expandHistory()
    await click('[data-op="wf:reuse:'+failed.id+'"]')
    assert.equal(await locator('.wfStep').count(),2)
    assert.match(await locator('.wfSource').innerText(),/NPT.*末态.*#004/)
    await click('[data-op="wf:pick:1"]')
    assert.match(await locator('.wfSource').innerText(),/NVT.*轨迹.*第 1 步/)
    const continued=await submit(2,2),retry=submissions.at(-1)
    assert.deepEqual(continued.steps.map(s=>s.task),['Dynamics','RadialDistributionFunction'])
    assert.ok(retry.ids.every(id=>!first.ids.includes(id)))
    assert.equal(retry.sources[retry.ids[0]].key,'result/'+failed.id+'/01-Dynamics.xsd')
    assert.equal(continued.steps[0].inputHash,job.steps[0].outputHash)
    assert.deepEqual(retry.sources[retry.ids[1]],{step:retry.ids[0]})
    assert.equal(continued.steps[1].inputDocument,continued.steps[0].trajectory)
    await verifyHistory(5)
    assert.equal(submissions.length,5)
    assert.equal(calls.filter(c=>c==='preflight').length,5)
    assert.deepEqual(errors,[])
    console.log('PASS queued geometry pins the following NPT across reopen. Failed NVT resumes from the correct NPT and RDF reads the new trajectory.')
  }
  try{
    await p.exposeFunction('invokeTest',bridge)
    await p.addInitScript(()=>{window.__TAURI__={core:{invoke:window.invokeTest}}})
    await p.goto(pathToFileURL(join(app,'ui','index.html')).href)
    await idle()
    await workbench()
    await click('[data-op="wf:quick:Forcite:GeometryOptimization"]')
    await dialog('.wfSource',/更换输入/)
    await locator('dialog select[data-key="source"]').selectOption('xsd')
    await click('dialog #yes')
    assert.match(await locator('.wfSource').innerText(),/source\.xsd/)
    const relax=await submit(1,1)
    assert.match(read(relax.outputDocument),/relaxed/)
    assert.equal(json(project).name,'工作台验证')
    await verifyHistory(1)
    await dialog('.wfIntro [data-op="wf:combo"]',/添加常用组合/)
    await locator('dialog select[data-key="chain"]').selectOption('full')
    await click('dialog #yes')
    assert.equal(await locator('.wfStep').count(),3)
    assert.match(await locator('.wfSource').innerText(),/末态.*#001/)
    const chain=await submit(3,4)
    const [npt,nvt,rdf]=chain.steps
    assert.equal(npt.inputHash,relax.steps[0].outputHash)
    assert.equal(nvt.inputHash,npt.outputHash)
    assert.equal(rdf.inputDocument,nvt.trajectory)
    assert.match(read(npt.outputDocument),/NPT/)
    assert.match(read(nvt.outputDocument),/NVT/)
    assert.match(read(rdf.inputDocument),/NVT trajectory/)
    assert.equal(json(join(chain.jobDir,'request.json')).logMode,'both')
    assert.deepEqual(json(project).workflow.steps.map(s=>s.id),[...relax.steps,...chain.steps].map(s=>s.id))
    await verifyHistory(2)
    await p.reload()
    await idle()
    await click('header [data-op="open"]')
    await verifyHistory(2)
    await expandHistory()
    const detail=await dialog('.wfHistory:has-text("3 步")',/任务详情/)
    assert.match(detail,/NPT[\s\S]*NVT/)
    assert.match(detail,/第 2 步轨迹/)
    await click('dialog #yes')
    assert.equal(submissions.length,2)
    assert.equal(calls.filter(c=>c==='preflight').length,2)
    assert.equal(calls.filter(c=>c==='save').length,2)
    assert.deepEqual(errors,[])
    console.log('PASS Edge + RPC + offline MCP: geometry → NPT → NVT → RDF, 2 submissions, 4 saved step IDs, 0 drafts after reopening')
    await continuation()
  }catch(e){
    console.error('Recent RPC calls:',calls.slice(-12),'page errors:',errors)
    console.error((await locator('body').innerText()).slice(-1500))
    await p.screenshot({path:join(root,'failure.png')})
    throw e
  }finally{await browser.close()}
}
test().then(()=>{
  if(path.dirname(root)===path.resolve(os.tmpdir())&&path.basename(root).startsWith('mn-flow-ui-'))
    fs.rmSync(root,{recursive:true,force:true,maxRetries:4})
}).catch(e=>{console.error(e,'Fixture:',root);process.exitCode=1})

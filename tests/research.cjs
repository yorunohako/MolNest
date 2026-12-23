const {chromium}=require('playwright')
const fs=require('fs'),path=require('path'),assert=require('node:assert/strict')
const root=fs.mkdtempSync(path.join(require('os').tmpdir(),'MN-study-')),file=path.join(root,'测试.molp')
const bin=path.join(root,'etc/Scripting/bin')
fs.mkdirSync(bin,{recursive:true})
const sphere=['CELL_XY=100,100']
for(let z=1;z<20;z+=2)for(let i=0;i<32;i++){
 const a=Math.PI*i/16,r=Math.sqrt(625-(z+5)**2)
 sphere.push('WATER_XYZ='+r*Math.cos(a)+','+r*Math.sin(a)+','+z)
}
sphere.push('WETTING_SAVED=1')
fs.writeFileSync(path.join(bin,'points.txt'),sphere.join('\r\n'))
for(const n of ['test.xsd','water.xsd'])fs.copyFileSync('runtime/builtin/HOH.xsd',path.join(root,n))
for(const n of ['test.xtd','test.trj'])fs.writeFileSync(path.join(root,n),'fixture')
fs.writeFileSync(path.join(bin,'RunMatScript.bat'),[
 '@echo off','if not "%1 %2 %3"=="-project -np 2" exit /b 3','if not exist "%4.pl" exit /b 4',
 'mkdir "%4_Files\\Documents"','goto %4',
 ':trajectory','if not exist input.trj exit /b 5','>trajectory.pl.out echo TRAJECTORY_SAVED=1','>>trajectory.pl.out echo DIFFUSION=0.42',
 '>trajectory_Files\\Documents\\result.std echo fixture','exit /b 0',
 ':forcecheck','>forcecheck.pl.out echo FORCECHECK_OK','>forcecheck.csv echo field,value','>>forcecheck.csv echo fixture,1','exit /b 0',
 ':wetting','copy "%~dp0points.txt" wetting.pl.out >nul','>>wetting.pl.out echo.','>>wetting.pl.out echo WATER_COUNT=100','copy input.xsd wetting_Files\\Documents\\droplet.xsd >nul','exit /b 0',''
].join('\r\n'))
function rpc(method,params={}){
 const r=JSON.parse(require('child_process').execFileSync(process.execPath,['runtime/server.mjs'],{input:JSON.stringify({method,params}),env:{...process.env,LOCALAPPDATA:root,MS_INSTALL_ROOT:root},windowsHide:true}))
 if(!r.ok)throw Error(r.error)
 return r.data
}
const opts={trajectory:'test.xtd',xsd:'test.xsd'}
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
  for(const [name,analysis,extra] of [['ms_force_check','Compare',{forcefields:['Universal','COMPASSIII']}],['ms_trajectory_analysis','MSD',{inputDocument:'test.xtd'}],['ms_wetting','ContactAngle',{surfaceZ:0}]]){
   const r=await client.callTool({name,arguments:{inputDocument:'test.xsd',analysis,cores:2,...extra}})
   assert(!r.isError,r.content[0].text)
   const data=JSON.parse(r.content[0].text)
   assert(data.ok,JSON.stringify(data))
   if(name==='ms_wetting')assert(Math.abs(data.angleDegrees-78.463)<.001)
   console.log('PASS standalone',name)
  }
 }finally{await client.close()}
}
;(async()=>{
 if(process.argv[2])await standalone(path.resolve(process.argv[2]))
 const b=await chromium.launch({...(process.env.EDGE_PATH?{executablePath:process.env.EDGE_PATH}:{channel:'msedge'}),headless:true})
 const p=await b.newPage({viewport:{width:1160,height:760}})
 p.on('pageerror',e=>console.error(e))
 p.on('console',m=>{if(m.type()==='error')console.error(m.text())})
 try{
 await p.exposeFunction('callRpc',bridge)
 await p.addInitScript(()=>window.__TAURI__={core:{invoke:window.callRpc}})
 await p.goto(require('url').pathToFileURL(path.resolve('ui/index.html')).href)
 p.setDefaultTimeout(7000)
 const wait=()=>p.waitForFunction(()=>!busy)
 const click=n=>p.locator('[data-op="'+n+'"]').first().click()
 const op=async n=>{await click(n);await wait()}
 const fill=(k,t)=>p.locator('[data-key="'+k+'"]').fill(t)
 await wait()
 const {catalog}=rpc('init').definitions
 for(const [i,[module,group]] of Object.entries(catalog).filter(([id])=>id!=='restraints').entries()){
  opts.xsd='test.xsd'
  await op('goto:'+(8+i));await op('analysisFile:source')
  await fill('cores','2')
  if(i===2){opts.xsd='water.xsd';await op('analysisFile:water')}
  for(const task of Object.keys(group.items)){
   await op('analysis:'+task)
   if(task==='RDF')await fill('research.trajectory.cutoff','8.5')
   if(task==='Scan')await fill('research.force.intervals','19')
   if(task==='Droplet')await fill('research.wet.radius','12')
   if(['RDF','Scan','Droplet'].includes(task)){
    await p.waitForTimeout(450)
    await p.screenshot({path:path.join(root,module+'.png')})
    await p.setViewportSize({width:960,height:640})
    await p.waitForTimeout(200)
    assert(await p.evaluate(()=>[...document.querySelectorAll('.work,.prop,.tabs button,footer')].every(e=>e.scrollWidth<=e.clientWidth+2)))
    await p.setViewportSize({width:1160,height:760})
   }
   await click('runAnalysis');await p.waitForSelector('dialog[open]');await p.click('#yes');await wait()
   let j
   for(let n=0;n<24;n++){j=rpc('jobs')[0];if(j.finishedAt)break;await p.waitForTimeout(250)}
   assert.equal(j.task,task)
   assert.equal(j.status,'completed',JSON.stringify(j))
   const ext=task==='Droplet'?'.xsd':group.results
   const {resultTarget}=await import('../runtime/compute.mjs')
   assert(resultTarget(j,ext==='.csv'?'csv':'model').endsWith(ext))
   const script=fs.readFileSync(path.join(j.nativeDir,fs.readdirSync(j.nativeDir).find(n=>n.endsWith('.pl'))),'utf8')
   const token={RDF:'8.5',Scan:'19',Droplet:'12',Forces:'Forces',Compare:'Compare',HydrogenBonds:'CalculateHBonds',MSD:'MeanSquareDisplacement',Diffusion:'MSDDiffusionCoefficient',Coordination:'RDF integral',ContactAngle:'WATER_XYZ'}[task]
   assert(script.includes(token),task)
   if(task==='Diffusion')assert.match(j.summary,/0\.42/)
   if(task==='ContactAngle'){
    assert.match(j.summary,/78\.46/)
    await op('jobs');await click('csv:0')
    await p.waitForSelector('dialog[open]')
    assert.match(await p.locator('dialog').textContent(),/78\.46/)
    await p.click('#yes');await wait()
   }
   console.log('PASS',module,task,ext)
   await op('goto:'+(8+i))
  }
 }
 const saved=rpc('open',{file})
 assert.equal(saved.project.research.trajectory.cutoff,8.5)
 assert.equal(saved.project.research.force.intervals,19)
 assert.equal(saved.project.research.wet.radius,12)
 const {researchArgs}=await import('../runtime/research.mjs')
 assert.throws(()=>researchArgs('force',{analysis:'Scan',atomB:1}))
 assert.throws(()=>researchArgs('trajectory',{analysis:'RDF',selectionA:'A'}))
 fs.renameSync(path.join(root,'test.trj'),path.join(root,'missing.trj'))
 assert.throws(()=>rpc('submit',{file,revision:saved.revision,kind:'research',module:'trajectory'}),/TRJ/)
 console.log('PASS project roundtrip, missing trajectory, invalid parameters',root)
 }catch(e){console.log(root,await p.locator('dialog').textContent());throw e}finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})


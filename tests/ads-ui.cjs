const {chromium}=require('playwright')
const fs=require('fs'),path=require('path'),assert=require('node:assert/strict')
const temp=fs.mkdtempSync(path.join(require('os').tmpdir(),'MN-Ads-'))
const file=path.join(temp,'sample.molp'),stub=path.join(temp,'Fake MS'),bin=path.join(stub,'etc','Scripting','bin')
fs.mkdirSync(bin,{recursive:true})
fs.writeFileSync(path.join(bin,'RunMatScript.bat'),[
 '@echo off','if not "%3"=="3" exit /b 2','if "%4"=="official" goto official','if not "%4"=="adsorb" exit /b 3',
 'mkdir "adsorb_Files\\Documents"',
 'findstr /C:"AdsorptionIsotherm" adsorb.pl >nul && (echo fixture>adsorb_Files\\Documents\\loading.std) || (copy host.xsd adsorb_Files\\Documents\\lowest.xsd >nul)',
 '>adsorb.pl.out echo ADSORPTION_SAVED=1','exit /b 0',
 ':official','>official.stp echo fixture','>official.pl.out echo OFFICIAL_OK=1','exit /b 0',''].join('\r\n'))
function rpc(method,params={}){
 const r=JSON.parse(require('child_process').execFileSync(process.execPath,['runtime/server.mjs'],{input:JSON.stringify({method,params}),env:{...process.env,LOCALAPPDATA:temp,MS_INSTALL_ROOT:stub},windowsHide:true}))
 if(!r.ok)throw Error(r.error)
 return r.data
}
function bridge(cmd,{method,params}={}){
 if(cmd==='save_file'||cmd==='pick_file')return file
 assert.equal(cmd,'rpc')
 assert.notEqual(method,'openResult')
 if(method==='submit')assert.equal(rpc('environment').installRoot,stub)
 return rpc(method,params)
}
const root=rpc('init').prefs.library
const frame=path.join(root,'TestFrame.xsd')
if(process.env.TEST_HOST)fs.copyFileSync(process.env.TEST_HOST,frame)
else fs.writeFileSync(frame,'<!DOCTYPE XSD []><XSD><SymmetrySystem><SpaceGroup AVector="10,0,0" BVector="0,10,0" CVector="0,0,10"/><Atom3d Components="C"/></SymmetrySystem></XSD>')
assert(rpc('inspect',{keys:['personal/TestFrame.xsd']})[0].cell3d)
const invalid=path.join(temp,'invalid.xsd')
fs.writeFileSync(invalid,'<!DOCTYPE XSD SYSTEM "invalid.dtd"><XSD><Atom3d Components="C"/></XSD>')
assert.throws(()=>rpc('import',{inputPath:invalid,name:'invalid'}),/XSD/)
;(async()=>{
 const browser=await chromium.launch({executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',headless:true})
 const p=await browser.newPage({viewport:{width:1140,height:800}})
 const errors=[]
 p.on('pageerror',e=>errors.push(e.message))
 p.on('console',m=>{if(m.type()==='error'&&!/三维周期|逸度/.test(m.text()))console.log(m.text())})
 try{
 await p.exposeFunction('callRpc',bridge)
 await p.addInitScript(()=>window.__TAURI__={core:{invoke:window.callRpc}})
 await p.goto(require('url').pathToFileURL(path.resolve('ui/index.html')).href)
 p.setDefaultTimeout(6500)
 const wait=()=>p.waitForFunction(()=>!busy)
 const click=name=>p.locator('[data-op="'+name+'"]').first().click()
 const op=async name=>{await click(name);await wait()}
 const fill=(k,t)=>p.locator('[data-key="'+k+'"]').fill(t)
 const choose=async (role,key)=>{
  await click('adsPick:'+role)
  await p.selectOption('dialog[open] select',key)
  await p.click('#yes');await wait()
 }
 const add=async task=>{
  await click('wf:add')
  await p.click('[data-wf-task="'+task+'"]');await wait()
 }
 const select=async (action,key)=>{
  await click(action)
  await p.selectOption('dialog[open] select[data-key="source"]',key)
  await p.click('#yes');await wait()
 }
 const setting=async (key,value)=>{
  await p.fill('#flowSearch',key)
  const control=p.locator('[data-flow-setting="'+key+'"]')
  if(key==='UseFugacityLogScale')await control.selectOption(value)
  else await control.fill(value)
 }
 const finished=async id=>{
  let j
  for(let n=0;n<40;n++){
   j=rpc('jobs').find(j=>j.id===id)
   if(j?.finishedAt)break
   await p.waitForTimeout(300)
  }
  assert.equal(j?.status,'completed',JSON.stringify(j))
  return j
 }
 const submit=async iso=>{
  await click(iso?'wf:single':'compute');await p.waitForSelector('dialog[open]')
  const msg=await p.locator('dialog').innerText()
  assert(msg.includes(iso?'Sorption AdsorptionIsotherm':'Adsorption Locator'),msg)
  await p.click('#yes');await wait()
  const j=await finished(rpc('jobs')[0].id)
  const src=fs.readFileSync(path.join(j.nativeDir,iso?'official.pl':'adsorb.pl'),'utf8')
  for(const s of iso?['"Temperature" => 310','"UseFugacityLogScale" => "No"','"NumEquilibrationSteps" => 0','"NumFugacitySteps" => 4','FugacityStart($component0) = 2','FugacityEnd($component0) = 100']:['NumberCycles => 5','Loading($g0) = 12','Loading($g1) = 1'])assert(src.includes(s),src)
  assert(j.outputDocument.endsWith(iso?'official.stp':'lowest.xsd'))
  const {resultTarget}=await import('../runtime/compute.mjs')
  assert.equal(resultTarget(j,iso?'project':'model',0),j.outputDocument)
  await op('jobs')
  for(const key of ['outputUse','outputSave'])assert.equal(await p.locator('[data-op^="'+key+':'+j.id+':"]').count(),iso?0:1)
  console.log('PASS',j.module,j.outputDocument)
 }
 await wait();await op('goto:4');await add('AdsorptionLocator')
 await choose('host','personal/TestFrame.xsd')
 await choose('guest','builtin/HOH.xsd')
 await choose('guest','builtin/SOD.xsd')
 await fill('adsorption.guests.0.count','12')
 await fill('adsorption.cycles','5')
 await fill('cores','3')
 await p.waitForTimeout(400)
 await p.screenshot({path:require('path').join(require('os').tmpdir(),'MolNest-'+process.pid+'-locator.png')})
 await submit(false)
 await op('goto:4');await add('Sorption.AdsorptionIsotherm')
 await select('wf:source','builtin/SOD.xsd')
 await select('wf:guest','builtin/HOH.xsd')
 await click('wf:single');await p.waitForSelector('dialog[open]')
 assert.match(await p.innerText('dialog'),/三维周期/)
 await p.click('#yes');await wait()
 assert.equal(rpc('jobs').length,1)
 await select('wf:source','personal/TestFrame.xsd')
 await setting('Temperature','310')
 await setting('NumFugacitySteps','4')
 await setting('NumEquilibrationSteps','0')
 await setting('UseFugacityLogScale','No')
 await p.fill('[data-wg="0"][data-field="startKPa"]','2')
 await p.fill('[data-wg="0"][data-field="endKPa"]','1')
 await click('wf:single');await p.waitForSelector('dialog[open]')
 assert.match(await p.innerText('dialog'),/逸度/)
 await p.click('#yes');await wait()
 assert.equal(rpc('jobs').length,1)
 await p.fill('[data-wg="0"][data-field="endKPa"]','100')
 await op('save');await op('open');await op('goto:4')
 assert.equal(await p.evaluate(()=>m.adsorption.guests[0].count),12)
 assert.equal(await p.evaluate(()=>m.workflow.steps[0].module),'Sorption')
 assert.equal(await p.inputValue('[data-wg="0"][data-field="startKPa"]'),'2')
 await p.waitForSelector('.toast',{state:'detached'})
 await p.screenshot({path:require('path').join(require('os').tmpdir(),'MolNest-'+process.pid+'-isotherm.png')})
 await p.setViewportSize({width:960,height:640});await p.waitForTimeout(320)
 const overflow=await p.evaluate(()=>[...document.querySelectorAll('.work,.prop,.wfGuests,.wfLink,footer')].filter(e=>e.scrollWidth>e.clientWidth+2).map(e=>[e.className,e.scrollWidth,e.clientWidth]))
 await submit(true)
 const x=rpc('open',{file})
 // Legacy project RPC still uses the native study table for the isotherm.
 x.project.module='Sorption'
 Object.assign(x.project.adsorption,{guest:x.project.adsorption.guests[0],temperatureK:310,intervals:4,scale:'linear',equilibrationSteps:0,endKPa:.01})
 const saved=rpc('save',{file,revision:x.revision,project:x.project})
 assert.throws(()=>rpc('submit',{file,revision:saved.revision,kind:'compute',logMode:'merged'}),/逸度/)
 x.project.adsorption.endKPa=100
 const host=x.project.input
 x.project.input=x.project.adsorption.guests[1]
 const nonPeriodic=rpc('save',{file,revision:saved.revision,project:x.project})
 assert.throws(()=>rpc('submit',{file,revision:nonPeriodic.revision,kind:'compute',logMode:'merged'}),/三维周期/)
 assert.equal(rpc('jobs').length,2)
 x.project.input=host
 const valid=rpc('save',{file,revision:nonPeriodic.revision,project:x.project})
 assert.equal(rpc('environment').installRoot,stub)
 const classic=await finished(rpc('submit',{file,revision:valid.revision,kind:'compute',logMode:'merged'}).id)
 const script=fs.readFileSync(path.join(classic.nativeDir,'adsorb.pl'),'utf8')
 for(const s of ['Temperature => 310','UseFugacityLogScale => "No"','NumEquilibrationSteps => 0','NumFugacitySteps => 4'])assert(script.includes(s),script)
 assert(classic.outputDocument.endsWith('loading.std'))
 const {resultTarget}=await import('../runtime/compute.mjs')
 assert.equal(resultTarget(classic,'model'),classic.outputDocument)
 assert.deepEqual(classic.outputs,[])
 console.log('PASS legacy isotherm',classic.outputDocument)
 assert.deepEqual(overflow,[])
 assert.deepEqual(errors,[])
 }catch(e){console.log(await p.locator('dialog').innerText({timeout:1000}).catch(()=>''),errors);throw e}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})

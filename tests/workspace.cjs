const {chromium}=require('playwright')
const fs=require('fs'),path=require('path'),assert=require('node:assert/strict')
const temp=fs.mkdtempSync(path.join(require('os').tmpdir(),'MolNest-UX-'))
const files=['A.molp','B.molp'].map(x=>path.join(temp,x))
let ix=0
const bin=path.join(temp,'etc/Scripting/bin')
fs.mkdirSync(bin,{recursive:true})
fs.writeFileSync(path.join(bin,'RunMatScript.bat'),'@exit /b 99')

console.log(temp)
function bridge(cmd,{method,params,suggested}={}){
 if(cmd==='select_folder')return temp
 if(cmd==='save_file'){assert(suggested.endsWith('.molp'));return files[ix++]}
 if(cmd==='pick_file')return files[0]
 assert.equal(cmd,'rpc')
 assert.notEqual(method,'submit')
 const p=require('child_process').spawnSync(process.execPath,['runtime/server.mjs'],{input:JSON.stringify({method,params}),encoding:'utf8',env:{...process.env,LOCALAPPDATA:temp,MS_INSTALL_ROOT:temp},windowsHide:true})
 const r=JSON.parse(p.stdout)
 if(!r.ok)throw Error(r.error)
 return r.data
}
;(async()=>{
const b=await chromium.launch({...(process.env.EDGE_PATH?{executablePath:process.env.EDGE_PATH}:{channel:'msedge'}),headless:true})
const p=await b.newPage({viewport:{width:1360,height:840}})
const errors=[]
p.on('pageerror',e=>errors.push(e.message))
p.on('console',m=>{if(m.type()==='error')console.log(m.text())})
try{
await p.exposeFunction('callRpc',bridge)
await p.addInitScript(()=>window.__TAURI__={core:{invoke:window.callRpc}})
await p.goto(require('url').pathToFileURL(path.resolve('ui/index.html')).href)
p.setDefaultTimeout(8000)
const wait=async()=>{await p.waitForFunction(()=>!busy);await p.waitForTimeout(80)}
const op=async name=>{await p.locator('[data-op="'+name+'"]').first().click();await wait()}
const fill=(key,t)=>p.locator('[data-key="'+key+'"]').fill(t)
await wait()

// Start with the in-memory defaults and a fresh built-in component fingerprint.
const sample=await p.evaluate(()=>m)
const entry=bridge('rpc',{method:'inspect',params:{keys:['builtin/HOH.xsd']}})[0]
sample.name='Synthetic sample'
sample.components=[{key:entry.key,hash:entry.hash,count:360}]
sample.boxMode='density'
sample.density=1
sample.resultsDir=temp
bridge('rpc',{method:'save',params:{file:files[0],project:sample}})
await op('open')
await p.keyboard.press('Control+k')
await p.fill('#globalSearch','Dynamics Temperature')
const match=p.locator('#matches button').filter({hasText:'Forcite / 分子动力学'}).filter({has:p.locator('span').filter({hasText:/· Temperature$/})})
await match.click()
await wait()
assert.equal(await p.evaluate(()=>page),4)
assert.deepEqual(await p.evaluate(()=>m.workflow.steps.map(s=>s.module+'.'+s.task)),['Forcite.Dynamics'])
assert.equal(await p.evaluate(()=>document.activeElement.dataset.flowSetting),'Temperature')
await p.screenshot({path:path.join(temp,'params.png')})
await p.keyboard.press('Control+k')
await p.fill('#globalSearch','RDF')
await p.keyboard.press('Enter');await wait()
assert.equal(await p.evaluate(()=>page),8)
await op('goto:3')
await p.click('[data-op=pack]')
await p.waitForSelector('dialog[open] .health',{timeout:14000})
await p.waitForTimeout(400)
assert((await p.innerText('dialog')).replaceAll(',','').includes('1080'))
assert.match(await p.innerText('.health'),/空闲内存 [0-9.]+ [KMGT]B/)
await p.screenshot({path:path.join(temp,'check.png')})
await p.click('#no');await wait()
const pj=await p.evaluate(()=>m)
pj.module='Forcite'
pj.choices={...pj.choices,Forcite:['Dynamics']}
pj.settings={...pj.settings,'Forcite.Dynamics':{NumberOfSteps:10000,TimeStep:0.5}}
pj.input={key:entry.key,hash:entry.hash,recipeStamp:'old'}
const res=bridge('rpc',{method:'preflight',params:{project:pj,kind:'compute',logMode:'both'}})
assert(res.stale);assert(res.lines.some(l=>l.includes('5 ps')));assert(res.warnings.some(l=>l.includes('1080')))
const saved=bridge('rpc',{method:'save',params:{file:files[1],project:pj}})
const rejected=JSON.parse(require('child_process').execFileSync(process.execPath,['runtime/server.mjs'],{input:JSON.stringify({method:'submit',params:{kind:'compute',logMode:'both',file:files[1],revision:saved.revision}}),env:{...process.env,LOCALAPPDATA:temp,MS_INSTALL_ROOT:temp}}))
assert(!rejected.ok&&rejected.error.includes('装填配方'),rejected.error)
await op('goto:5')
assert.match(await p.innerText('.prop'),/空闲内存\s*[0-9.]+ [KMGT]B/)
await p.click('[data-op="queue:limit"]')
await p.fill('dialog input','1');await p.click('#yes');await wait()
assert.equal(await p.evaluate(()=>queueInfo.maxCores),1)
assert.equal(await p.evaluate(()=>jobs.length),0)
const {verifyStep}=await import('../runtime/verification.mjs')
const dir=path.join(temp,'synthetic'),folder=path.join(dir,'engine')
fs.mkdirSync(folder,{recursive:true})
const frames=Array.from({length:40},(_,i)=>[i+1,i/10,0.0005,298+Math.sin(i),-4000+i,-3900+i,0.1,0.997].join(','))
fs.writeFileSync(path.join(folder,'forcite_Dynamics.pl.out'),'MN_FRAMES=40\n'+frames.map(x=>'MN_FRAME='+x).join('\n'))
const example=verifyStep({request:{kind:'compute',module:'Forcite',forcefield:'COMPASSIII'},task:'Dynamics',
 settings:{NumberOfSteps:10000,TimeStep:.5,Temperature:298},result:{jobDir:folder,ok:true},dir,base:'01-Dynamics'})
const id='0123456789abcdef',record=path.join(temp,'MolNest','compute',id)
fs.mkdirSync(record,{recursive:true})
fs.writeFileSync(path.join(record,'status.json'),JSON.stringify({id,name:'曲线测试 · 模拟数据',kind:'compute',module:'Forcite',task:'Dynamics',status:'completed',jobDir:dir,submittedAt:new Date().toISOString(),cores:1,verification:[example.report]}))
await op('jobs')
await p.click('.mnVerify summary')
assert.equal(await p.locator('.mnPlot svg').count(),5)
assert((await p.innerText('.mnVerify')).includes('未确认'))
await p.setViewportSize({width:960,height:640});await p.waitForTimeout(360)
assert.deepEqual(await p.evaluate(()=>[...document.querySelectorAll('.work,.prop,.mnVerify,.mnPlot,footer')].filter(n=>n.scrollWidth>n.clientWidth+2).map(n=>[n.className,n.scrollWidth,n.clientWidth])),[])
assert(await p.evaluate(()=>[...document.querySelectorAll('.mnPlot svg')].every(n=>n.getBoundingClientRect().width>120)))
await p.locator('.mnPlot').first().scrollIntoViewIfNeeded()
await p.screenshot({path:path.join(temp,'results.png')})
await p.setViewportSize({width:1360,height:840})


assert.equal(await p.evaluate(()=>jobCaption({name:'未命名项目',projectFile:'X:/fixtures/Sample-A.molp',jobDir:'X:/fixtures/Sample-A_Results/016_分子装填'})),'Sample-A · #016')
const failed='fedcba9876543210',failure=path.join(temp,'MolNest','compute',failed)
fs.mkdirSync(failure)
const failedRecord=JSON.stringify({id:failed,name:'模拟失败',kind:'pack',status:'failed',jobDir:dir,submittedAt:new Date().toISOString(),error:'模拟错误'})
fs.writeFileSync(path.join(failure,'status.json'),failedRecord)
await op('jobs')
assert.equal(await p.locator('.runItem').count(),2)
await op('center:filter:attention')
assert.equal(await p.locator('.runItem').count(),1)
await p.click('[data-op="center:remove:'+failed+'"]')
await p.click('#no');await wait()
assert.equal(await p.locator('.runItem').count(),1)
await p.click('[data-op="center:remove:'+failed+'"]')
await p.click('#yes');await wait()
assert.equal(await p.locator('.runItem').count(),0)
await p.reload();await wait();await op('goto:5')
assert.equal(await p.locator('.runItem').count(),1)
await op('center:filter:removed')
assert.equal(await p.locator('[data-job="'+failed+'"]').count(),1)
await op('center:restore:'+failed)
assert.equal(await p.locator('.runItem').count(),2)
assert.equal(fs.readFileSync(path.join(failure,'status.json'),'utf8'),failedRecord)
assert(await p.evaluate(()=>['running','unknown','queued','preparing','submitted'].every(status=>!jobCard({status,id:'active'},0).includes('center:remove:'))))
console.log('PASS task filters, cancellation, removal, reload, restore, immutable record and active guards')
await p.click('[data-op="center:remove:'+failed+'"]')
await p.click('#yes');await wait()
await op('center:filter:removed')
await p.click('[data-op="center:purge:'+failed+'"]')
await p.click('#no');await wait()
assert(fs.existsSync(failure))
await p.click('[data-op="center:purge:'+failed+'"]')
await p.click('#yes');await wait()
assert(!fs.existsSync(failure)&&fs.existsSync(dir))
assert.equal(await p.locator('.runItem').count(),0)
await op('jobs')
assert.equal(await p.locator('[data-job="'+failed+'"]').count(),0)
console.log('PASS cancel and confirm permanent record deletion with results retained')
assert.deepEqual(errors,[])
console.log('PASS search, parameter focus, preflight and stale rejection, queue limit')
}finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})

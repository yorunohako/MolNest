const {chromium}=require('playwright')
const fs=require('fs'),path=require('path'),assert=require('node:assert/strict')
const temp=fs.mkdtempSync(path.join(require('os').tmpdir(),'MolNest-UX-'))
const files=['A.molp','B.molp'].map(x=>path.join(temp,x))
// Run the packaged submission path with an isolated fake installation only.
const stub=path.join(temp,'Fake MS'),bin=path.join(stub,'etc','Scripting','bin')
fs.mkdirSync(bin,{recursive:true})
fs.writeFileSync(path.join(bin,'RunMatScript.bat'),[
 '@echo off','if not "%4"=="forcite_Energy" exit /b 5',
 'mkdir "%4_Files\\Documents"','copy input.xsd "%4_Files\\Documents\\result.xsd" >nul',
 '> "%4.stp" echo fixture','> "%4.pl.out" echo MOLNEST_SAVED=1','exit /b 0',''
].join('\r\n'))
let ix=0
function bridge(cmd,{method,params,suggested}={}){
 if(cmd==='select_folder')return temp
 if(cmd==='save_file'){assert(suggested.endsWith('.molp'));return files[ix++]}
 if(cmd==='pick_file')return files[0]
 assert.equal(cmd,'rpc')
 assert.notEqual(method,'submit')
 const p=require('child_process').spawnSync(process.execPath,['runtime/server.mjs'],{input:JSON.stringify({method,params}),encoding:'utf8',env:{...process.env,LOCALAPPDATA:temp,MS_INSTALL_ROOT:stub},windowsHide:true})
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
const op=async name=>{await p.locator('[data-op="'+name+'"]:visible').first().click();await wait()}
const fill=(key,t)=>p.locator('[data-key="'+key+'"]').fill(t)
await wait()
await op('output');assert.equal(await p.evaluate(()=>m.outputRoot),temp)
await fill('name','示例项目 · 测试')
await op('connect')
const first=await p.evaluate(()=>env)
assert(first.mcp && first.checkedAt)
await op('connect')
assert.notEqual(await p.evaluate(()=>env.checkedAt),first.checkedAt)
assert(await p.evaluate(()=>dirty))
await op('goto:1')
await fill('molecule.name','示例乙醇')
await fill('molecule.smiles','CCO')
await op('build')
assert.match(await p.locator('.buildNote').innerText(),/MMFF94/)
assert.equal(await p.evaluate(()=>page),6)
await op('add:3')
await op('goto:6');await op('add:1')
await p.locator('[data-count="1"]').fill('144')
await p.locator('[data-count="1"]').blur()
await op('goto:3');await fill('packCores','4');await op('goto:2')
await op('save')
await op('plus:1')
await op('saveas')
await op('open')
assert.equal(await p.evaluate(()=>m.outputRoot),temp)
await op('resetout');assert.equal(await p.evaluate(()=>m.outputRoot),'')
assert.equal(await p.evaluate(()=>m.packCores),4)
assert.equal(await p.evaluate(()=>m.cores),1)
assert.equal(await p.evaluate(()=>m.components[1].count),144)
assert.equal(JSON.parse(fs.readFileSync(files[1])).components[1].count,145)
await op('goto:2')
await p.waitForTimeout(420)
await p.screenshot({path:require('path').join(require('os').tmpdir(),'MolNest-'+process.pid+'-recipe.png')})
await op('goto:3');await op('box:1')
assert(await p.locator('[data-key=density]').count())
await op('goto:4')
const tasks=['GeometryOptimization','DensityOfStates']
for(const task of tasks){
 await p.locator('[data-op="wf:add"]').first().click()
 await p.click('[data-wf-task="CASTEP.'+task+'"]');await wait()
}
assert.deepEqual(await p.evaluate(()=>m.workflow.steps.map(s=>s.module+'.'+s.task)),tasks.map(t=>'CASTEP.'+t))
await p.waitForTimeout(500)
await p.screenshot({path:require('path').join(require('os').tmpdir(),'MolNest-'+process.pid+'-tasks.png')})
await p.setViewportSize({width:960,height:640})
const overflow=[]
for(let i=0;i<8;i++){await op('goto:'+i);await p.waitForTimeout(350)
 overflow.push(...await p.evaluate(()=>[...document.querySelectorAll('.work,.prop,header,footer')].filter(el=>el.scrollWidth>el.clientWidth+2).map(el=>[page,el.className||el.tagName,el.scrollWidth,el.clientWidth])))
}
const submitTest=(method,params)=>{
 const reply=JSON.parse(require('child_process').execFileSync(process.execPath,['runtime/server.mjs'],{input:JSON.stringify({method,params}),env:{...process.env,LOCALAPPDATA:temp,MS_INSTALL_ROOT:stub},windowsHide:true}))
 if(!reply.ok)throw Error(reply.error)
 return reply.data
}
submitTest('preferences',{key:'installRoot',dir:stub})
assert.equal(submitTest('environment').installRoot,stub)
const project=JSON.parse(fs.readFileSync(files[0]))
const legacy=path.join(temp,'legacy.msproj')
const converted=path.join(temp,'legacy.molp')
const old={...project};delete old.outputRoot;delete old.packCores;delete old.adsorption;delete old.research
fs.writeFileSync(legacy,JSON.stringify(old))
assert.throws(()=>submitTest('open',{file:legacy}),/molp/)
assert.throws(()=>submitTest('save',{file:legacy,project}),/molp/)
fs.copyFileSync(legacy,converted)
const restored=submitTest('open',{file:converted}).project
assert.equal(restored.outputRoot,'')
assert.equal(restored.packCores,1)
assert.deepEqual(restored.adsorption,project.adsorption)
assert.deepEqual(restored.components,project.components)
project.input={key:project.components[0].key,hash:project.components[0].hash}
project.choices.Forcite=['Energy']
project.outputRoot=path.join(temp,'结果 路径')
const file=path.join(temp,'样例'+path.extname(files[1]))
const {revision}=submitTest('save',{file,project})
const args={file,revision,kind:'compute',logMode:'merged'}
assert.throws(()=>submitTest('submit',args),/输出位置不可用/)
fs.mkdirSync(project.outputRoot)
const {id}=submitTest('submit',args)
let j
for(let n=0;n<36;n++){
 await p.waitForTimeout(250)
 j=submitTest('jobs').find(x=>x.id===id)
 if(j.finishedAt)break
}
assert.equal(j.status,'completed',JSON.stringify(j))
assert.equal(j.jobDir,path.join(project.outputRoot,'样例_Results','001_Energy'))
assert.match(j.workDir,/^[\x20-\x7e]+$/)
assert.equal(fs.readFileSync(path.join(j.jobDir,'MS-workdir.txt'),'utf8').trim(),j.workDir)
assert.equal(j.projects.length,1)
await op('goto:5')
assert(await p.locator('[data-op="project:0:0"]').isVisible())
await p.click('[data-op="outputUse:'+id+':0"]')
await p.waitForSelector('dialog[open]')
const target=p.locator('dialog [data-key="target"]')
if(await target.count())await target.selectOption('current')
await p.click('#yes');await wait()
assert.equal(await p.evaluate(()=>page),4)
const linked=await p.evaluate(()=>m.workflow.steps[+document.querySelector('.wfCurrent').dataset.wfIndex].source)
assert.equal(linked.key,'result/'+id+'/01-Energy.xsd')
assert.equal(submitTest('flowFile',{key:linked.key}).hash,linked.hash)
assert.equal(submitTest('inputPath',linked),j.outputDocument)
assert.equal(submitTest('jobs').length,1)
assert.deepEqual(overflow,[])
assert.equal(errors.length,0,errors.join(' '))
const model=JSON.parse(fs.readFileSync(files[0]))
fs.renameSync(path.join(temp,'MolNest','Library','示例乙醇.xsd'),path.join(temp,'moved.xsd'))
assert(bridge('rpc',{method:'inspect',params:{keys:[model.components[0].key]}})[0].error)
console.log('PASS UI project, chemistry, file reference, task selection, minimum size',temp)
}finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
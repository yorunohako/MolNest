// Real read-only RPCs use a scratch profile. The offline browser receives only
// their snapshots through a closed in-memory bridge, never the user's library.
const assert=require('node:assert/strict')
const fs=require('node:fs')
const path=require('node:path')
const os=require('node:os')
const {pathToFileURL}=require('node:url')
const {execFileSync}=require('node:child_process')
const {chromium}=require('playwright')
const {definitions}=require('../runtime/research.mjs')
const catalog=require('../runtime/MS-MCP/src/official.json')

function trj(){
 const words=(...values)=>{
  const b=Buffer.alloc(4*values.length)
  values.forEach((v,i)=>b.writeUInt32BE(v,i*4))
  return b
 }
 const double=x=>{const b=Buffer.alloc(8);b.writeDoubleBE(x);return b}
 const records=[Buffer.concat([Buffer.from('MDTR'),words(2010),Buffer.alloc(76)]),
  Buffer.from('    Forcite'.padEnd(84)),Buffer.alloc(84),words(3,0,0,0,0,0,0,0),
  Buffer.concat([words(1,1,1),Buffer.from('MStudio ')]),words(1,1),Buffer.alloc(11),Buffer.alloc(9)]
 for(const t of [2,2.5]){
  const meta=Buffer.alloc(492),volume=Buffer.alloc(96),cell=Buffer.alloc(176)
  meta.writeDoubleBE(t)
  volume.writeDoubleBE(1000,8)
  for(const offset of [16,24,32])cell.writeDoubleBE(10,offset)
  records.push(meta,volume,Buffer.alloc(32),cell,Buffer.alloc(116),double(1),double(2),double(3))
 }
 return Buffer.concat(records.flatMap(b=>[words(b.length),b,words(b.length)]))
}

function fixtures(root){
 const dir=path.join(root,'MolNest'),cfg=path.join(dir,'preferences.json')
 const recent=path.join(root,'测试.molp'),xtd=path.join(root,'input.xtd'),pair=path.join(root,'input.trj')
 const id='a'.repeat(16),pid='00000000-0000-4000-8000-000000000004',job=path.join(dir,'compute',id)
 fs.mkdirSync(job,{recursive:true})
 const prefs=JSON.stringify({recent:[recent],library:root})
 const key='builtin/HOH.xsd'
 const project=JSON.stringify({version:1,name:'测试',projectId:pid,forcefield:'COMPASSIII',quality:'Fine',
  components:[{key,count:17,hash:'b'.repeat(64)}],goal:'<img src=x>'})
 fs.writeFileSync(cfg,prefs)
 fs.writeFileSync(recent,project)
 fs.writeFileSync(path.join(job,'status.json'),JSON.stringify({id,projectId:pid,kind:'pack',submittedAt:'2026-01-01T12:00:00Z',status:'completed'}))
 const rpc=params=>JSON.parse(execFileSync(process.execPath,[path.resolve(__dirname,'../runtime/server.mjs')],{
  env:{...process.env,LOCALAPPDATA:root},windowsHide:true,encoding:'utf8',timeout:8000,
  input:JSON.stringify({method:'peek',params})
 }))
 const read=params=>{const v=rpc(params);assert.equal(v.ok,true,v.error);return v.data}
 const recentData=read({kind:'recent',file:recent})
 assert.equal(recentData.records.length,1)
 assert.equal(recentData.components[0].count,17)
 const component=read({kind:'component',key})
 assert.equal(component.atoms,3)
 assert.equal(component.charge,0)
 fs.writeFileSync(path.join(root,'sample.xsd'),'<XSD><Atom3d Components="Fe"/></XSD>')
 const space={file:recent,project:{projectRoot:root,projectLibrary:root}}
 const unknown=read({kind:'component',key:'project/sample.xsd',space})
 assert.equal(unknown.charge,null)
 assert.equal(rpc({kind:'component',key:'project/sample.xsd'}).ok,false)
 fs.writeFileSync(xtd,'<XSD><Atom3d ID="1" UserID="1" Components="Na" XYZ="0.1,0.2,0.3"/>'+
  '<SpaceGroup GroupName="P1" AVector="10,0,0" BVector="0,10,0" CVector="0,0,10"/><Trajectory Type="trj" End="2"/></XSD>')
 const trajectory=()=>read({kind:'trajectory',path:xtd})
 assert.match(trajectory().issue,/缺少/)
 fs.writeFileSync(pair,trj())
 const verified=trajectory()
 assert.deepEqual(verified,{atoms:1,frames:2,startPs:2,endPs:2.5})
 fs.truncateSync(pair,111)
 assert.equal(trajectory().endPs,undefined)
 fs.truncateSync(pair,65*1024*1024)
 assert.match(trajectory().issue,/64 MB/)
 assert.equal(rpc({kind:'trajectory',path:recent}).ok,false)
 assert.equal(rpc({kind:'trajectory',path:'../input.xtd'}).ok,false)
 assert.equal(rpc({kind:'component',key:'personal/../bad.xsd'}).ok,false)
 assert.equal(rpc({kind:'recent',file:path.join(root,'other.molp')}).ok,false)
 assert.equal(fs.readFileSync(cfg,'utf8'),prefs)
 assert.equal(fs.readFileSync(recent,'utf8'),project)
 return {key,recent,xtd,recentData,component,verified,definitions,catalog}
}

async function exercise(browser,fixture){
 const p=await browser.newPage({offline:true,reducedMotion:'reduce',viewport:{width:1040,height:680}})
 const errors=[]
 p.on('pageerror',e=>errors.push(e.message))
 p.setDefaultTimeout(4000)
 await p.addInitScript(f=>{
  window.calls=[]
  window.__TAURI__={core:{invoke:async(cmd,{method,params})=>{
   if(cmd!=='rpc')throw Error(cmd)
   if(method==='init')return {keys:[f.key],items:[{...f.component,key:f.key}],prefs:{recent:[f.recent]},definitions:f.definitions}
   if(method==='environment'||method==='chemStatus')return {available:false}
   if(method==='officialCatalog')return f.catalog
   if(method==='peek'){
    calls.push(params)
    if(window.hold)await new Promise(done=>window.release=done)
    return {recent:f.recentData,component:f.component,trajectory:f.verified}[params.kind]
   }
   if(method==='jobs')return [{id:'one',kind:'workflow',name:'样品',status:'failed',error:'测试异常',jobDir:'001_fixture',
    steps:[{step:1,module:'Forcite',task:'Dynamics',status:'running'}]}]
   if(method==='queue'&&params.action==='info')return {maxCores:3}
   if(method==='recipeGroups')return {choices:[]}
   if(method==='recent')return [f.recent]
   if(method==='history')return []
   calls.push({unexpected:method})
   throw Error(method)
  }}}
 },fixture)
 await p.goto(pathToFileURL(path.resolve(__dirname,'../ui/index.html')).href)
 const idle=()=>p.waitForFunction(()=>!busy)
 const go=async i=>{await p.locator('aside [data-op="goto:'+i+'"]').click();await idle()}
 const key=k=>p.keyboard.press(k)
 const body=p.locator('dialog[open] .mnPreview')
 const check=async text=>{
  await body.getByText(text).first().waitFor()
  await key('Escape')
  await body.waitFor({state:'hidden'})
 }
 await idle()
 const recent=p.locator('[data-recent-file]')
 await recent.hover()
 await key('Space')
 await body.getByText('分子装填').waitFor()
 assert.equal(await body.locator('img').count(),0)
 assert.equal(await body.locator('.mnPath').count(),0)
 await body.getByText('× 17').waitFor()
 await key('Space')
 await body.waitFor({state:'hidden'})
 const input=p.locator('[data-key="name"]')
 await input.fill('test')
 await recent.hover()
 await key('Space')
 assert.equal(await input.inputValue(),'test ')
 assert.equal(await body.count(),0)
 await p.evaluate(()=>{ask('其他对话框','<textarea id="check"></textarea>')})
 await p.locator('#check').focus()
 await key('Space')
 assert.equal(await p.locator('#check').inputValue(),' ')
 await key('Escape')
 await p.evaluate(()=>{window.hold=true})
 await recent.locator('.mnPeek').click()
 await p.waitForFunction(()=>!!window.release)
 await key('Escape')
 await go(6)
 await p.locator('.libraryRow .mnPeek').focus()
 await p.evaluate(()=>{window.hold=false})
 await key('Space')
 await body.getByText('0 e').waitFor()
 await p.evaluate(()=>window.release())
 await check('原子数')
 await p.evaluate(({key,component,xtd})=>{
  m.components=[{key,hash:component.hash,count:9}]
  m.research.trajectory={source:xtd,analysis:'RDF'}
  m.workflow.steps=[{id:'step1',module:'Forcite',task:'Dynamics',settings:{Ensemble3D:'NPT',TimeStep:1,NumberOfSteps:200},guests:[]}]
  window.beforePreview=JSON.stringify({m,file,revision,dirty})
 },fixture)
 await go(2)
 await p.locator('.table .mnPeek').click()
 await check('27')
 await go(4)
 assert.equal(await p.locator('.wfStep').evaluate(n=>{
  const boxes=Array.from(n.querySelectorAll('button'),el=>el.getBoundingClientRect())
  return boxes.some((a,i)=>boxes.slice(i+1).some(b=>
   a.right>b.left&&a.left<b.right&&a.bottom>b.top&&a.top<b.bottom))
 }),false,'step actions must not overlap in the narrow rail')
 await p.locator('.wfStep .mnPeek').focus()
 await key('Space')
 await check('NPT')
 await go(8)
 await p.locator('.taInput .mnPeek').click()
 await check('0.5 ps')
 await go(5)
 await p.locator('[data-job]').focus()
 await key('Space')
 await body.getByText('待核实').waitFor()
 await check('测试异常')
 await p.locator('[data-job] .mnPeek').click()
 await check('测试异常')
 assert.equal(await p.evaluate(()=>JSON.stringify({m,file,revision,dirty})===beforePreview),true)
 assert.deepEqual(await p.evaluate(()=>calls.map(x=>x.kind||x.unexpected)),['recent','recent','component','component','trajectory'])
 // A focused native button still handles Space even over another previewable row.
 await p.locator('aside [data-op="goto:6"]').focus()
 await p.locator('[data-job]').hover()
 await key('Space')
 await p.locator('.libraryRow').waitFor()
 assert.equal(await body.count(),0)
 assert.deepEqual(errors,[])
 console.log('PASS peek: restricted RPC, verified trajectory, five views, focus, stale response, no model changes',browser.version())
}

;(async()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'mn-peek-'))
 try{
  const fixture=fixtures(root)
  const browser=await chromium.launch({headless:true,...(process.env.EDGE_PATH?{executablePath:process.env.EDGE_PATH}:{channel:'msedge'})})
  try{await exercise(browser,fixture)}finally{await browser.close()}
 }finally{
  if(path.dirname(root)===path.resolve(os.tmpdir())&&path.basename(root).startsWith('mn-peek-'))
   fs.rmSync(root,{recursive:true,force:true})
 }
})().catch(e=>{console.error(e);process.exitCode=1})

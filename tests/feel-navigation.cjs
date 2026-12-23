// Read-only simulated IPC. The baseline flag compares the old UI with the same responses.
const assert=require('node:assert/strict')
const path=require('node:path')
const {pathToFileURL}=require('node:url')
const {chromium}=require('playwright')
const {definitions}=require('../runtime/research.mjs')
const baseline=!!process.argv[2]
const delay=120
async function main(){
 const browser=await chromium.launch({headless:true,...(process.env.EDGE_PATH?{executablePath:process.env.EDGE_PATH}:{channel:'msedge'})})
 try{
  const p=await browser.newPage({offline:true,viewport:{width:1360,height:840}})
  const errors=[]
  p.on('pageerror',e=>errors.push(String(e)))
  p.setDefaultTimeout(5000)
  await p.addInitScript(({definitions,delay})=>{
   const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms))
   window.nav=k=>document.querySelector('aside [data-op="goto:'+k+'"]').click()
   window.calls=[]
   window.events=[]
   window.block={}
   window.__TAURI__={core:{invoke:async(cmd,{method,params}={})=>{
    if(cmd!=='rpc')throw Error('unexpected '+cmd)
    calls.push(method)
    if(method==='save'){
     const project=structuredClone(params.project)
     window.saved=project.goal
     if(block.save)await block.save
     return {file:params.file,revision:'test-revision',project}
    }
    const blocked=block[method]
    if(blocked)await blocked
    else if(['init','environment','jobs','queueSnapshot','recent','inspect'].includes(method))await wait(delay)
    if(method==='init')return {queueSnapshot:true,items:[],prefs:{recent:[],library:'fixture'},keys:['personal/ok.xsd'],definitions}
    if(method==='jobs'||method==='recent'||method==='inspect')return []
    if(method==='queue'||method==='queueSnapshot')return method==='queue'?{maxCores:4}:{jobs:[],info:{maxCores:4}}
    if(method==='environment'||method==='chemStatus')return {available:true}
    if(method==='officialCatalog')return {}
    if(method==='connect')return {checkedAt:new Date().toISOString(),available:true}
    throw Error('unexpected RPC '+method)
   }}}
  },{definitions,delay})
  await p.goto(pathToFileURL(path.resolve(process.argv[2]||path.join(__dirname,'../ui'),'index.html')).href)
  const ready=()=>p.waitForFunction(()=>!busy)
  await ready()
  const result=await p.evaluate(async()=>{
   const sleep=ms=>new Promise(r=>setTimeout(r,ms))
   const values={start:Math.round(performance.now())}
   const go=async(i,q)=>{
    const t=performance.now()
    nav(i)
    while(!document.querySelector(q)&&performance.now()-t<1500)await sleep(2)
    const hit=document.querySelector(q)
    if(!hit)throw Error('missing '+q)
    hit.getBoundingClientRect()
    return +(performance.now()-t).toFixed(1)
   }
   values.build=[]
   for(let i=0;i<5;i++){
    values.build.push(await go(1,'[data-key="molecule.smiles"]'))
    while(busy)await sleep(2)
    nav(2)
    while(busy)await sleep(2)
   }
   nav(1)
   await sleep(10)
   nav(2)
   await sleep(170)
   values.rapid=page
   return values
  })
  console.log(baseline?'baseline':'candidate',result)
  if(baseline)return
  assert.equal(result.rapid,2)
  // Changes to fields during background detection must not be replaced.
  await p.evaluate(()=>{
   block.chemStatus=new Promise(r=>window.releaseChem=r)
   nav(7)
  })
  await ready()
  await p.locator('[data-op="reload"]').click()
  await ready()
  await p.evaluate(()=>{
   nav(1)
   const el=document.querySelector('[data-key="molecule.smiles"]')
   el.focus()
   el.value='CCO'
   el.dispatchEvent(new Event('input',{bubbles:true}))
   el.setSelectionRange(1,2)
   window.kept=el
   releaseChem()
  })
  await p.waitForTimeout(40)
  assert.deepEqual(await p.evaluate(()=>[kept===document.activeElement,kept.isConnected,kept.selectionStart,kept.selectionEnd,m.molecule.smiles,dirty]),[true,true,1,2,'CCO',true])
  await p.evaluate(()=>{
   block.queueSnapshot=new Promise(r=>window.releaseJobs=r)
   nav(5)
  })
  await p.waitForFunction(()=>calls.includes('queueSnapshot'))
  await p.waitForTimeout(320)
  assert.equal(await p.isVisible('.wait'),false)
  await p.evaluate(()=>nav(6))
  await ready()
  assert.equal(await p.evaluate(()=>page),6)
  await p.evaluate(()=>{releaseJobs();delete block.queueSnapshot})
  await p.waitForTimeout(80)
  assert.deepEqual(await p.evaluate(()=>[page,document.querySelector('.nav.active').dataset.op,m.molecule.smiles,dirty]),[6,'goto:6','CCO',true])
  await p.evaluate(()=>{
   block.recent=new Promise(r=>window.releaseRecent=r)
   nav(0)
  })
  await p.waitForFunction(()=>calls.includes('recent'))
  await p.keyboard.press('Control+k')
  await p.locator('#globalSearch').waitFor()
  await p.keyboard.press('Escape')
  await ready()
  await p.evaluate(()=>releaseRecent())
  await p.waitForTimeout(50)
  assert.equal(await p.evaluate(()=>page),6)
  await p.evaluate(()=>{nav(5)})
  await ready()
  assert.deepEqual(await p.evaluate(()=>[page,calls.includes('queue'),calls.includes('jobs'),document.querySelector('.content').inert]),[5,false,false,false])
  await p.evaluate(()=>{nav(0)})
  await ready()
  await p.evaluate(()=>{
   file='C:/fixture/continued.molp'
   block.save=new Promise(r=>window.releaseSave=r)
  })
  const goal=p.locator('[data-key=goal]')
  await goal.fill('first')
  await p.keyboard.press('Control+s')
  await p.waitForFunction(()=>window.saved==='first')
  await goal.fill('second')
  await p.evaluate(()=>{delete block.save;releaseSave()})
  await ready()
  assert.deepEqual(await p.evaluate(()=>[dirty,m.goal,saved,document.activeElement.dataset.key]),[true,'second','first','goal'])
  await p.evaluate(()=>document.querySelector('[data-key=goal]').setSelectionRange(2,4))
  await p.keyboard.press('Control+s')
  await ready()
  assert.deepEqual(await p.evaluate(()=>[dirty,m.goal,saved,document.activeElement.dataset.key,document.activeElement.selectionStart,document.activeElement.selectionEnd]),[false,'second','second','goal',2,4])
  // Delay startup until the first edit and a rapid pair of page clicks.
  await p.addInitScript(()=>{
   window.addEventListener('DOMContentLoaded',()=>{
    const goal=document.querySelector('[data-key=goal]')
    goal.focus()
    goal.value='early'
    goal.dispatchEvent(new Event('input',{bubbles:true}))
    nav(1)
    nav(2)
   },{once:true})
  })
  await p.reload()
  await ready()
  assert.deepEqual(await p.evaluate(()=>[page,m.goal,dirty]),[2,'early',true])
  assert.deepEqual(errors,[])
 }finally{await browser.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1})
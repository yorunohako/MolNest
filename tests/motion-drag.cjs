// Offline. All steps, paths and UI events are local to this browser page.
const assert=require('node:assert/strict')
const path=require('node:path')
const {pathToFileURL}=require('node:url')
const {chromium}=require('playwright')
const catalog=require('../runtime/MS-MCP/src/official.json')
const {definitions}=require('../runtime/research.mjs')

async function test(){
 const browser=await chromium.launch({headless:true,...(process.env.EDGE_PATH?{executablePath:process.env.EDGE_PATH}:{channel:'msedge'})})
 try{
  const p=await browser.newPage({offline:true,viewport:{width:1360,height:840}})
  p.setDefaultTimeout(4000)
  const errors=[]
  p.on('pageerror',e=>errors.push(e.message))
  await p.addInitScript(({catalog,definitions})=>{
   window.unexpected=[]
   window.__TAURI__={core:{invoke:async(cmd,{method}={})=>{
    if(cmd==='rpc'){
     if(method==='init')return {prefs:{recent:[]},keys:[],definitions}
     if(method==='environment'||method==='chemStatus')return {available:false}
     if(method==='officialCatalog')return catalog
     if(['history','jobs','recent'].includes(method))return []
    }
    unexpected.push([cmd,method])
    throw Error('Blocked '+cmd+' '+method)
   }}}
  },{catalog,definitions})
  await p.goto(pathToFileURL(path.resolve(__dirname,'../ui/index.html')).href)
  const idle=()=>p.waitForFunction(()=>!busy&&!document.querySelector('.mn-step-dragging,.mnDropNote'))
  const op=key=>p.locator('[data-op="'+key+'"]').first()
  const click=async key=>{await op(key).click();await idle()}
  const pick=i=>p.locator('.wfStep > .wfPick').nth(i)
  const midpoint=async el=>{
   const r=await el.boundingBox()
   return [r.x+r.width/2,r.y+r.height/2]
  }
  const start=async(i,j)=>{
   await p.waitForFunction(()=>[...document.querySelectorAll('.wfStep')].every(el=>!el.getAnimations().length))
   const point=await midpoint(pick(i)),end=await midpoint(pick(j))
   await p.mouse.move(...point)
   await p.mouse.down()
   await p.mouse.move(...end,{steps:4})
   await p.locator('.mnDropNote').waitFor()
  }
  const drop=async()=>{await p.mouse.up();await idle()}
  const list=p.locator('.wfList')
  const workflow=()=>p.evaluate(()=>[m.workflow.steps.map(s=>s.id),$('.wfCurrent').dataset.wfIndex,dirty])
  const trajectory=()=>p.evaluate(()=>[trajectoryUI.items().map(s=>s.cutoff),m.trajectoryPlan.active])
  const undo=async()=>{await p.locator('.mnUndoToast button').click();await idle()}
  await idle()
  await p.evaluate(()=>{
   m.workflow.steps=Array.from({length:6},(_,i)=>({id:'s'+i,module:'Forcite',task:'Dynamics',
    settings:{Ensemble3D:'NVT',Temperature:300+i},source:null,guests:[]}))
  })
  await click('goto:4')
  await click('wf:pick:1')
  const initial=await workflow()
  await start(0,2)
  await p.getByText(/移到第 3 步.*继承/).waitFor()
  assert.deepEqual(await workflow(),initial)
  await p.waitForFunction(()=>document.querySelector('[data-wf-index="1"]').getBoundingClientRect().top
   <document.querySelector('[data-wf-index="0"]').getBoundingClientRect().top)
  await p.keyboard.press('Escape')
  await drop()
  assert.deepEqual(await workflow(),initial)
  await start(0,2)
  await p.mouse.move(10,40)
  await p.getByText('松开取消').waitFor()
  await drop()
  assert.deepEqual(await workflow(),initial)
  for(const accept of [false,true]){
   await start(0,2)
   await p.getByText(/移到第 3 步.*继承/).waitFor()
   await p.mouse.up()
   await p.locator('dialog[open] h2').filter({hasText:'移动后输入将变化'}).waitFor()
   assert.deepEqual(await workflow(),initial)
   await p.click(accept?'#yes':'#no')
   await idle()
   if(!accept)assert.deepEqual(await workflow(),initial)
  }
  assert.deepEqual(await workflow(),[['s1','s2','s0','s3','s4','s5'],'2',true])
  await click('wf:undo')
  assert.deepEqual((await workflow())[0],initial[0])
  await p.emulateMedia({reducedMotion:'reduce'})
  await p.setViewportSize({width:940,height:620})
  await p.evaluate(()=>{
   const rows=Array.from({length:24},(_,i)=>({analysis:'RDF',cutoff:i+1,binWidth:.05,
    groupA:'Range',selectionA:i%2?'1,3,5,7,9,11,13,15,17,19':'1',groupB:'WaterO'}))
   trajectoryUI.restore('C:/fixture/source.xtd',rows,1)
  })
  await click('goto:8')
  const before=await trajectory()
  await start(0,1)
  await p.getByText('移到第 2 项 · Esc 取消').waitFor()
  await drop()
  const [order]=before
  assert.deepEqual(await trajectory(),[[2,1,...order.slice(2)],0])
  assert.equal(await p.evaluate(()=>document.getAnimations().length),0)
  await click('ta:up:1')
  assert.deepEqual(await trajectory(),before)
  await start(0,1)
  const box=await list.boundingBox()
  await p.mouse.move(box.x+box.width/2,box.y+box.height-5)
  await p.waitForFunction(()=>$('.wfList').scrollTop>250)
  await p.keyboard.press('Escape')
  await drop()
  assert.deepEqual(await trajectory(),before)
  assert.equal(await list.evaluate(el=>el.scrollTop),0)
  await start(0,1)
  await p.mouse.move(box.x+box.width/2,box.y+box.height-3)
  await p.waitForFunction(()=>$('.wfList').scrollTop+$('.wfList').clientHeight>=$('.wfList').scrollHeight-1)
  await drop()
  assert.deepEqual(await trajectory(),[[...order.slice(1),1],0])
  await click('ta:pick:0')
  const field=p.locator('[data-key="research.trajectory.cutoff"]')
  await click('ta:remove:0')
  assert.equal(await field.inputValue(),'3')
  await field.fill('6.5')
  await undo()
  assert.deepEqual(await trajectory(),[[2,6.5,...order.slice(3),1],0])
  assert.equal(await field.inputValue(),'2')
  await click('ta:pick:1')
  await click('ta:remove:0')
  await undo()
  assert.equal(await field.inputValue(),'6.5')
  assert.equal((await trajectory())[1],1)
  await p.evaluate(()=>{
   delete m.trajectoryPlan
   m.research.trajectory={analysis:'RDF',source:'C:/fixture/source.xtd',cutoff:11,minAngle:135}
   draw(false)
  })
  await click('ta:remove:0')
  assert.equal(await p.locator('.wfStep').count(),0)
  await undo()
  assert.equal(await field.inputValue(),'11')
  assert.deepEqual(await p.evaluate(()=>[!!m.trajectoryPlan,m.research.trajectory.minAngle]),[false,135])
  await click('ta:remove:0')
  await p.evaluate(()=>{m=structuredClone(m)})
  await undo()
  assert.deepEqual(await trajectory(),[[],0])
  assert.deepEqual(await p.evaluate(()=>unexpected),[])
  assert.deepEqual(errors,[])
  console.log('PASS offline Edge',browser.version(),'workflow preview, cancel, source confirmation, undo, trajectory arrows and drag, autoscroll, reduced motion, independent edits, legacy, project isolation')
 }finally{await browser.close()}
}
test().catch(e=>{console.error(e);process.exitCode=1})

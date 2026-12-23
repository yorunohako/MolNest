// Keep saves pending in memory so the test never depends on disk speed.
const assert=require('node:assert/strict')
const path=require('node:path')
const {pathToFileURL}=require('node:url')
const {chromium}=require('playwright')
const {definitions}=require('../runtime/research.mjs')
async function main(){
 const browser=await chromium.launch({headless:true,...(process.env.EDGE_PATH?{executablePath:process.env.EDGE_PATH}:{channel:'msedge'})})
 try{
  const p=await browser.newPage({offline:true,viewport:{width:1360,height:840},reducedMotion:'no-preference'})
  const errors=[]
  p.on('pageerror',e=>errors.push(String(e)))
  p.setDefaultTimeout(4500)
  await p.addInitScript(definitions=>{
   window.sample={key:'builtin/HOH.xsd',atoms:3,charge:0,hash:'fixture'}
   window.writes=[]
   window.__TAURI__={core:{invoke:async(cmd,{method,params}={})=>{
    if(cmd!=='rpc')throw Error(cmd)
    if(method==='init')return {items:[sample],prefs:{recent:[],library:'fixture'},keys:[sample.key],definitions}
    if(method==='recent')return []
    if(method==='inspect')return [sample]
    if(method==='environment'||method==='chemStatus')return {available:true}
    if(method==='save'){
     const project=structuredClone(params.project)
     writes.push(project.components[0].count)
     await new Promise((ok,fail)=>window.finish=toFail=>toFail?fail(Error('simulated')):ok())
     return {file:params.file,project,revision:'mock'}
    }
    throw Error('unexpected RPC '+method)
   }}}
  },definitions)
  await p.goto(pathToFileURL(path.resolve(__dirname,'../ui/index.html')).href)
  const ready=()=>p.waitForFunction(()=>!busy)
  await ready()
  const state=p.locator('header small')
  const field=p.locator('[data-count="0"]')
  await p.evaluate(()=>{
   file='C:/fixture/Flow.molp'
   m.components=[{key:sample.key,hash:sample.hash,count:10}]
   document.querySelector('aside [data-op="goto:2"]').click()
  })
  await ready()
  await field.fill('22')
  assert.equal(await state.textContent(),'未保存')
  assert.equal(await state.locator('.mnUnsaved').count(),1)
  assert.equal(await p.locator('.prop .stat b').nth(1).textContent(),'66')
  const begin=async()=>{
   await p.keyboard.press('Control+s')
   await state.locator('.mnRing').waitFor()
   assert.equal(await state.textContent(),'保存中')
  }
  await begin()
  assert.deepEqual(await p.evaluate(()=>writes),[22])
  const ring=state.locator('.mnRing .mnCursor')
  const drawing=await state.locator('.mnRing').evaluate(el=>{
   const paths=[...el.querySelectorAll('path')]
   const cursor=el.querySelector('.mnCursor')
   const orbit=el.querySelector('g')
   const pencil=el.querySelector('.mnPencil')
   const phases=[0,240,480,960].map(t=>{
    for(const a of el.getAnimations({subtree:true})){a.pause();a.currentTime=t}
    return [getComputedStyle(orbit).transform,+getComputedStyle(cursor).opacity]
   })
   return {phases,width:el.getBoundingClientRect().width,still:!pencil.getAnimations().length,
    outline:paths.length===2&&paths.every(p=>getComputedStyle(p).fill==='none')&&!el.querySelector('circle,rect')}
  })
  assert.equal(drawing.width,16)
  assert(drawing.still&&drawing.outline)
  const a=drawing.phases
  assert.notEqual(a[0][0],a[1][0])
  assert(a[0][1]<a[1][1]&&a[1][1]<a[2][1]&&a[2][1]===1)
  assert.equal(a[3][1],a[0][1])
  assert(!await p.locator('.wait').isVisible())
  await p.evaluate(()=>finish());await ready()
  assert.equal(await state.textContent(),'已保存')
  assert.equal(await state.locator('.mnCheck').count(),1)
  assert.equal(await field.inputValue(),'22')
  assert(await field.evaluate(el=>el===document.activeElement))
  await field.fill('0')
  await p.keyboard.press('Control+s')
  assert.deepEqual(await p.evaluate(()=>writes),[22])
  assert.equal(await state.textContent(),'未保存')
  await field.fill('30')
  await begin()
  await field.fill('34')
  await p.evaluate(()=>finish());await ready()
  assert.deepEqual(await p.evaluate(()=>writes),[22,30])
  assert.equal(await field.inputValue(),'34')
  assert.equal(await state.textContent(),'未保存')
  await p.emulateMedia({reducedMotion:'reduce'})
  await begin()
  assert.equal(await ring.evaluate(el=>el.closest('svg').getAnimations({subtree:true}).length),0)
  await p.evaluate(()=>finish(true))
  await p.locator('dialog[open] #yes').click()
  await ready()
  assert.equal(await state.textContent(),'未保存')
  await begin()
  await p.evaluate(()=>finish());await ready()
  assert.equal(await state.textContent(),'已保存')
  assert.deepEqual(await p.evaluate(()=>writes),[22,30,34,34])
  assert.deepEqual(errors,[])
  console.log('PASS line-art cursor cycle, live quantity, keyboard save, validation, concurrent edits, failure recovery and reduced motion')
 }finally{await browser.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1})

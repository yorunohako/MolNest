// Closed IPC bridge. No local projects, preferences or MS jobs are opened.
const assert=require('node:assert/strict')
const path=require('node:path')
const {pathToFileURL}=require('node:url')
const {definitions}=require('../runtime/research.mjs')
const {chromium}=require('playwright')

async function run(){
 const browser=await chromium.launch({headless:true,...(process.env.EDGE_PATH?{executablePath:process.env.EDGE_PATH}:{channel:'msedge'})})
 try{
  const p=await browser.newPage({reducedMotion:'reduce'})
  p.setDefaultTimeout(5000)
  const errors=[]
  p.on('pageerror',e=>errors.push(e.message))
  const initial=['D:/demo/'+'sample folder/'.repeat(15)+'old.molp','D:/demo/a/sample.molp','D:/demo/b/sample.molp']
  await p.addInitScript(({defs,initial})=>{
   window.available=initial
   window.opened=[]
   window.__TAURI__={core:{invoke:async(cmd,{method,params})=>{
    if(cmd!=='rpc')throw Error('Unexpected command '+cmd)
    if(method==='init')return {prefs:{recent:[...available],library:'test'},keys:[],definitions:defs}
    if(method==='recent')return [...available]
    if(method==='environment'||method==='chemStatus')return {available:true}
    if(method==='open'){
     opened.push(params.file)
     return {file:params.file,project:blank(),revision:'test'}
    }
    throw Error('Unexpected method '+method)
   }}}
  },{defs:definitions,initial})
  await p.goto(pathToFileURL(path.resolve(__dirname,'../ui/index.html')).href)
  const idle=()=>p.waitForFunction(()=>!busy)
  const op=k=>p.locator('[data-op="'+k+'"]').first()
  const click=async k=>{await op(k).click();await idle()}
  const paths=()=>p.locator('.work .card:has([data-op^="recent:"]) .hint').allTextContents()
  const removeFirst=()=>p.evaluate(()=>window.available.shift())
  await idle()
  assert.deepEqual(await paths(),initial)
  const checkRows=async()=>{
   const card=p.locator('[data-recent-file]').first()
   await card.locator('.mnPeek').waitFor()
   const layout=await card.evaluate(el=>{
    const rect=selector=>el.querySelector(selector).getBoundingClientRect()
    const title=rect('b'),preview=rect('.mnPeek svg'),file=rect('.hint'),open=rect('[data-op^="recent:"]')
    const mid=r=>(r.top+r.bottom)/2
    return {titleAligned:Math.abs(mid(title)-mid(preview))<1&&title.right<=preview.left,
     below:open.top>=Math.max(title.bottom,preview.bottom),pathAligned:Math.abs(mid(file)-mid(open))<1,
     separate:file.right<=open.left-8,centered:Math.abs((open.left+open.right-preview.left-preview.right)/2)<0.5,
     textAligned:Math.abs(title.left-file.left)<0.5,
     fits:el.scrollWidth<=el.clientWidth+1}
   })
   assert.deepEqual(layout,{titleAligned:true,below:true,pathAligned:true,separate:true,centered:true,textAligned:true,fits:true})
  }
  await checkRows()
  await p.setViewportSize({width:940,height:620})
  await checkRows()
  await click('recent:2')
  assert.deepEqual(await p.evaluate(()=>[file,...opened]),[initial[2],initial[2]])
  await p.setViewportSize({width:1280,height:720})
  await p.locator('[data-key="goal"]').fill('保留这份未保存的草稿')
  await click('goto:7')
  await removeFirst()
  await click('goto:0')
  assert.deepEqual(await paths(),initial.slice(1))

  // The next file has the same name. Never resolve a stale click by its new index.
  await removeFirst()
  await op('recent:0').click()
  await p.waitForFunction(()=>!busy||document.querySelector('dialog[open]'))
  if(await p.locator('dialog[open]').count()){
   assert.doesNotMatch(await p.locator('dialog').innerText(),/放弃未保存/)
   await p.click('#yes')
  }
  await idle()
  assert.deepEqual(await p.evaluate(()=>window.opened),[initial[2]])
  assert.deepEqual(await paths(),initial.slice(2))
  // Returning from Explorer must refresh only the list, preserving the active editor.
  const goal=await p.locator('[data-key="goal"]').elementHandle()
  await goal.evaluate(el=>{el.focus();el.setSelectionRange(2,5)})
  await removeFirst()
  await p.evaluate(()=>window.dispatchEvent(new Event('focus')))
  await p.locator('.work .empty').waitFor()
  assert.deepEqual(await goal.evaluate(el=>[el.isConnected,el===document.activeElement,el.selectionStart,el.selectionEnd]),[true,true,2,5])
  assert.deepEqual(await paths(),[])
  assert(await p.locator('.work .empty').isVisible())
  assert.equal(await p.locator('[data-key="goal"]').inputValue(),'保留这份未保存的草稿')
  assert.equal(await p.locator('header small').textContent(),'未保存')
  assert.deepEqual(errors,[])
  console.log('PASS recent layout, open by full path, return home, stale same-name click, window refocus, empty list, preserved caret and unsaved draft')
 }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})

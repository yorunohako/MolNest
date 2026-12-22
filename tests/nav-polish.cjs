// Offline Edge, an isolated browser profile and an in-memory bridge only.
const assert=require('node:assert/strict')
const path=require('node:path')
const {pathToFileURL}=require('node:url')
const {chromium}=require('playwright')
;(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.EDGE_PATH||'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'})
 try{
  const p=await browser.newPage({viewport:{width:1360,height:840},offline:true,reducedMotion:'reduce'})
  const errors=[]
  p.setDefaultTimeout(6000)
  p.on('pageerror',e=>errors.push(e.message))
  p.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
  await p.addInitScript(()=>{
   window.__TAURI_INTERNALS__={}
   window.calls=[]
   window.__TAURI__={core:{invoke:async(cmd,{method,action}={})=>{
    calls.push(cmd+'.'+(method||action))
    if(cmd==='window_action'&&action==='is_fullscreen')return false
    if(cmd==='rpc'){
     if(method==='init')return {keys:[],prefs:{recent:[],library:'C:/fixture/library'}}
     if(method==='recent')return []
     if(method==='environment'||method==='chemStatus')return {available:false}
    }
    throw Error('Unexpected bridge request '+cmd+' '+(method||action))
   }}}
  })
  await p.goto(pathToFileURL(path.resolve(__dirname,'../ui/index.html')).href)
  const key=k=>p.keyboard.press(k)
  const ready=()=>p.waitForFunction(()=>!busy)
  const nav=p.locator('aside button.nav')
  const state=()=>p.evaluate(()=>({m,file,dirty,revision}))
  const current=async index=>{
   await ready()
   assert.equal(await p.evaluate(()=>page),index)
   assert.equal(await nav.count(),12)
   assert.deepEqual(await p.locator('aside [aria-current="page"]').evaluateAll(bs=>bs.map(b=>[b.dataset.op,b.classList.contains('active')])),[['goto:'+index,true]])
   await p.waitForFunction(()=>{
    const a=document.querySelector('aside .nav.active').getBoundingClientRect()
    const b=document.querySelector('aside .plate').getBoundingClientRect()
    return ['x','y','width','height'].every(k=>Math.abs(a[k]-b[k])<1)
   })
  }
  const focused=async index=>{
   assert.equal(await p.evaluate(()=>document.activeElement.dataset.op),'goto:'+index)
   assert(await p.evaluate(()=>document.activeElement.matches('aside button.nav:focus-visible')&&getComputedStyle(document.activeElement).outlineStyle!=='none'))
  }
  await current(0)
  const draft=await state()
  const texture=()=>p.locator('.sidebarTexture').evaluate(el=>Number(getComputedStyle(el).opacity))
  const wide=await texture()
  await p.setViewportSize({width:940,height:620})
  assert(await texture()<wide)
  await p.locator('aside .findMenu').focus()
  await key('Tab')
  await focused(0)
  const before=await p.evaluate(()=>calls.filter(s=>s.startsWith('rpc.')))
  const order=await nav.evaluateAll(bs=>bs.map(b=>Number(b.dataset.op.split(':')[1])))
  await key('ArrowUp')
  await focused(order[0])
  for(const i of order.slice(1)){await key('ArrowDown');await focused(i)}
  await key('ArrowDown')
  await focused(order.at(-1))
  for(const i of order.slice(1,-1).reverse()){await key('ArrowUp');await focused(i)}
  await current(0)
  assert.deepEqual(await p.evaluate(()=>calls.filter(s=>s.startsWith('rpc.'))),before)
  assert.deepEqual(await state(),draft)
  await key('Enter')
  await current(1)
  await focused(1)
  await key('ArrowDown')
  await focused(2)
  await current(1)
  await key('Space')
  await current(2)
  await focused(2)
  await key('ArrowUp')
  await key('Tab')
  const divider=p.locator('[data-divider="nav"]')
  assert(await divider.evaluate(el=>el===document.activeElement))
  const width=()=>divider.getAttribute('aria-valuenow')
  const start=Number(await width())
  await key('ArrowRight')
  assert.equal(Number(await width()),start+8)
  await key('Enter')
  assert.equal(Number(await width()),start)
  await key('Shift+Tab')
  await focused(2)
  await nav.first().click()
  await current(0)
  const field=p.locator('textarea[data-key="goal"]')
  await field.focus()
  await key('ArrowDown')
  assert(await field.evaluate(el=>el===document.activeElement))
  const control=p.locator('[data-window="minimize"]')
  await control.focus()
  await key('ArrowUp')
  assert(await control.evaluate(el=>el===document.activeElement))
  await current(0)
  assert.deepEqual(await state(),draft)
  assert.deepEqual(errors,[])
  console.log('PASS sidebar focus and page, Enter/Space, narrow texture, divider, editor and window controls, unchanged draft')
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})

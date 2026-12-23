// Local WebView UI test. Native dialogs, file writes and window destruction are mocked.
const {chromium}=require('playwright')
const path=require('node:path'),assert=require('node:assert/strict')
;(async()=>{
 const b=await chromium.launch({headless:true,...(process.env.EDGE_PATH?{executablePath:process.env.EDGE_PATH}:{channel:'msedge'})})
 try{
 const p=await b.newPage({viewport:{width:1360,height:840}})
 const errors=[]
 p.setDefaultTimeout(5000)
 p.on('pageerror',e=>errors.push(String(e)))
 await p.addInitScript(()=>{
  window.historyCalls=[]
  window.__TAURI__={core:{invoke:async(cmd,{method,params}={})=>{
   if(cmd==='close_confirmed'){historyCalls.push('close');return}
   if(cmd==='save_file'){historyCalls.push('choose');return window.selection}
   if(cmd!=='rpc')throw Error('Unexpected '+cmd)
   if(method==='recent')return []
   if(method==='init')return {prefs:{recent:[],library:'Library'},keys:[]}
   if(method==='environment'||method==='chemStatus')return {available:false}
   if(method==='save'){
    historyCalls.push('save')
    if(window.fail)throw Error('Mock save failed')
    return {file:params.file,revision:'saved',project:{...params.project,projectId:'mock-id'}}
   }
   throw Error('Unexpected '+method)
  }}}
 })
 await p.goto(require('node:url').pathToFileURL(path.resolve('ui/index.html')).href)
 const idle=()=>p.waitForFunction(()=>!busy)
 await idle()
 const metrics=()=>p.locator('aside').evaluate(el=>({
  width:el.clientWidth,content:el.scrollWidth,height:el.clientHeight,extent:el.scrollHeight,
  barX:el.offsetHeight-el.clientHeight,barY:el.offsetWidth-el.clientWidth,
  visibleX:getComputedStyle(el).overflowX
 }))
 for(const [width,height] of [[1360,840],[1280,750],[1140,721],[940,620]]){
  await p.setViewportSize({width,height});await p.waitForTimeout(320)
  const a=await metrics()
  console.log(width,height,a)
  assert.equal(a.barX,0)
  assert.equal(a.width,a.content)
  assert.equal(a.visibleX,'hidden')
  if(height===840){
   assert.equal(a.height,a.extent)
  }
  assert(await p.locator('aside .nav.end').isVisible())
 }
 await p.locator('aside .nav.end').click();await idle()
 await p.waitForTimeout(410)
 assert.equal(await p.evaluate(()=>page),7)
 assert.equal((await metrics()).content,(await metrics()).width)
 await p.click('aside [data-op="goto:0"]');await idle()
 // The mock records the close request while keeping the page alive for further cases.
 const calls=()=>p.evaluate(()=>historyCalls.splice(0))
 const openPrompt=async()=>{
  await p.evaluate(()=>{void requestClose()})
  await p.waitForSelector('dialog[open] .closeChoices')
 }
 const button=label=>p.locator('dialog').getByRole('button',{name:label,exact:true})
 const click=async label=>{await button(label).click();await idle()}
 await p.evaluate(()=>requestClose())
 assert.deepEqual(await calls(),['close'])
 await p.fill('[data-key="name"]','示例项目 · A 组配方')
 await openPrompt()
 await p.waitForTimeout(410)
 assert.equal(await p.locator('dialog select').count(),0)
 assert.equal(await p.evaluate(()=>document.activeElement.value),'save')
 const left=await button('不保存').boundingBox(), right=await button('保存').boundingBox()
 assert(left.x+left.width<=right.x && Math.abs(left.y-right.y)<1)
 await p.keyboard.press('Escape');await idle()
 assert.deepEqual(await calls(),[])
 await openPrompt();await click('取消关闭')
 assert.deepEqual(await calls(),[])
 await openPrompt();await click('不保存')
 assert.deepEqual(await calls(),['close'])
 await openPrompt();await p.keyboard.press('Escape');await idle()
 assert.deepEqual(await calls(),[])
 await openPrompt();await click('保存')
 assert.deepEqual(await calls(),['choose'])
 assert(await p.evaluate(()=>dirty))
 await p.evaluate(()=>{window.selection='C:/mock/project.molp';window.fail=true})
 await openPrompt();await button('保存').click()
 await p.waitForSelector('dialog[open] #yes')
 assert.match(await p.innerText('dialog'),/Mock save failed/)
 await p.click('dialog #yes');await idle()
 assert.deepEqual(await calls(),['choose','save'])
 assert.deepEqual(await p.evaluate(()=>[dirty,m.name]),[true,'示例项目 · A 组配方'])
 await p.evaluate(()=>{window.fail=false})
 await openPrompt();await click('保存')
 assert.deepEqual(await calls(),['choose','save','close'])
 assert.equal(await p.evaluate(()=>dirty),false)
 await p.fill('[data-key="name"]','项目 <2>')
 await openPrompt()
 assert((await p.innerText('dialog')).includes('项目 <2>'))
 await p.keyboard.press('Enter');await idle()
 assert.deepEqual(await calls(),['save','close'])
 assert.deepEqual(errors,[])
 console.log('PASS sidebar, clean close, Escape, cancel, discard, file-dialog cancellation, write failure, first save and existing project')
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
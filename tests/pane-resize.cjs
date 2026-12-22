// Run with Node and headless Edge. The isolated profile and in-memory bridge never open a project or start a solver.
const assert=require('node:assert/strict')
const path=require('node:path')
const {pathToFileURL}=require('node:url')
const {chromium}=require('playwright')
const catalog=require('../runtime/MS-MCP/src/official.json')
const url=pathToFileURL(path.resolve(__dirname,'../ui/index.html')).href
const wide={width:1360,height:840},small={width:940,height:620}
const closeTo=(actual,expected,label)=>assert(Math.abs(actual-expected)<=2,label+' expected '+expected+', got '+actual)

async function exercise(context){
 const errors=[]
 let p,initial
 const handle=key=>p.locator('.shell [role="separator"][data-divider="'+key+'"]')
 const project=()=>p.evaluate(()=>({m,file,dirty,revision}))
 const settle=()=>p.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))))
 const idle=async()=>{
  await p.waitForFunction(()=>!busy||document.querySelector('dialog[open]'))
  await settle()
  assert.deepEqual(errors,[])
  assert.deepEqual(await p.evaluate(()=>rejected),[])
  assert.equal(await p.locator('dialog[open]').count(),0)
 }
 async function open(){
  if(p)await p.close()
  p=await context.newPage()
  p.on('pageerror',e=>errors.push(e.message))
  p.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
  await p.goto(url)
  await idle()
  // A clean in-memory draft makes the parameter editor and its scrollbars part of the test.
  await p.evaluate(()=>{
   m.workflow.steps=[{id:'fixture',module:'Forcite',task:'Dynamics',settings:{Ensemble3D:'NPT',Temperature:302.5},source:null,guests:[]}]
  })
  initial=await project()
  assert.equal(initial.dirty,false)
 }
 async function navigate(index){
  await p.locator('aside [data-op="goto:'+index+'"]').click()
  await idle()
  assert.equal(await p.evaluate(()=>page),index)
 }
 async function frame(){
  await settle()
  const {positions,issues}=await p.evaluate(()=>{
   const names=page===4?['nav','steps','inspector']:['nav','inspector']
   const selectors=page===4?['aside','.work','.wfRail','.wfInspector']:['aside','.work','.prop']
   const boxes=selectors.map(s=>document.querySelector(s).getBoundingClientRect())
   const issues=[],positions={}
   const handles=[...document.querySelectorAll('.shell [role="separator"][data-divider]')].filter(el=>el.getClientRects().length)
   if(handles.length!==names.length)issues.push(['unexpected dividers',handles.map(el=>el.dataset.divider)])
   for(const selector of [...selectors,'.shell','.panel','.content','header','footer']){
    const el=document.querySelector(selector)
    if(el.scrollWidth>el.clientWidth+2)issues.push([selector,'horizontal overflow',el.scrollWidth,el.clientWidth])
   }
   for(const button of document.querySelectorAll('aside .nav.active,.group .sel,.tabs .sel')){
    const active=button.getBoundingClientRect()
    const plate=button.parentElement.querySelector('.plate')?.getBoundingClientRect()
    if(!plate||['left','top','width','height'].some(k=>Math.abs(plate[k]-active[k])>1))
     issues.push([button.dataset.op,'misaligned selection',active.x,active.width,plate?.x,plate?.width])
   }
   for(const [i,r] of boxes.entries()){
    if(!r.width||!r.height||r.left<0||r.right>innerWidth+1||i&&r.left<boxes[i-1].right-1)
     issues.push([selectors[i],'outside window or overlapping',r.left,r.right])
    if(!i)continue
    const key=names[i-1],divider=handles.find(el=>el.dataset.divider===key)
    const d=divider?.getBoundingClientRect(),boundary=(boxes[i-1].right+r.left)/2
    if(!d||!d.width||!d.height||Math.abs(d.left+d.width/2-boundary)>3)
     issues.push([key,'divider missed boundary',boundary,d?.left,d?.right])
    positions[key]=boundary
   }
   return {positions,issues}
  })
  assert.deepEqual(issues,[],'layout at '+p.viewportSize().width+'px: '+JSON.stringify(issues))
  return positions
 }
 function compare(actual,expected,label){
  for(const key of Object.keys(expected))closeTo(actual[key],expected[key],label+' '+key)
 }
 async function drag(key,dx,cancel=false){
  const before=await frame(),r=await handle(key).boundingBox()
  const x=r.x+r.width/2,y=r.y+r.height/2
  await p.mouse.move(x,y)
  await p.mouse.down()
  await p.mouse.move(x+dx,y,{steps:4})
  const during=await frame()
  compare(during,{...before,[key]:before[key]+dx},'drag '+key+' by '+dx)
  if(cancel)await p.keyboard.press('Escape')
  await p.mouse.up()
  const after=await frame()
  compare(after,cancel?before:during,(cancel?'cancel ':'release ')+key)
  return after
 }
 async function checkControls(base){
  await drag('nav',26,true)
  for(const key of Object.keys(base)){
   const el=handle(key)
   await drag(key,24)
   await drag(key,-24)
   await el.focus()
   await p.keyboard.press('Shift+Tab')
   assert.equal(await el.evaluate(e=>e===document.activeElement),false)
   await p.keyboard.press('Tab')
   assert.equal(await el.evaluate(e=>e===document.activeElement),true,'cannot Tab to '+key)
   await p.keyboard.press('ArrowLeft')
   const left=await frame()
   assert(left[key]<base[key],'ArrowLeft on '+key)
   await p.keyboard.press('ArrowRight')
   compare(await frame(),base,'ArrowRight on '+key)
   await drag(key,key==='nav'?30:-30)
   await el.dblclick()
   compare(await frame(),base,'double click '+key)
  }
  await idle()
  assert.deepEqual(await project(),initial)
 }
 async function fit(saved){
  await p.setViewportSize(small)
  await frame()
  await p.setViewportSize(wide)
  compare(await frame(),saved,'restored after resizing')
  await idle()
  assert.deepEqual(await project(),initial)
 }

 async function compressed(split){
  // Shrinking alone preserves the wide preferences. Editing the constrained
  // layout must use the visible widths, including on release and reopen.
  await p.setViewportSize(small)
  await drag('nav',-8)
  if(split)await drag('steps',-6)
  const saved=await drag('inspector',10)
  await idle()
  assert.deepEqual(await project(),initial)
  await open()
  await p.setViewportSize(small)
  if(split)await navigate(4)
  compare(await frame(),saved,'reopened at minimum window size')
  await p.setViewportSize(wide)
 }

 await open()
 await navigate(3) // Includes a selected option in the right pane as well as the active navigation item.
 const ordinary=await frame()
 await checkControls(ordinary)
 await drag('nav',28)
 const saved=await drag('inspector',-30)
 await fit(saved)
 await open()
 compare(await frame(),saved,'reopened three panes')
 await compressed(false)
 await handle('nav').dblclick()
 await handle('inspector').dblclick()
 compare(await frame(),ordinary,'reset after reopening')
 await navigate(4)
 const workflow=await frame()
 compare(workflow,ordinary,'shared defaults')
 await checkControls(workflow)
 await drag('nav',24)
 await drag('steps',-34)
 const adjusted=await drag('inspector',-22)
 await fit(adjusted)
 await navigate(3)
 compare(await frame(),{nav:adjusted.nav,inspector:adjusted.inspector},'shared widths')
 await navigate(4)
 compare(await frame(),adjusted,'returning to calculation')
 assert.deepEqual(await project(),initial)
 await open()
 await navigate(4)
 compare(await frame(),adjusted,'reopened four panes')
 await compressed(true)
 assert.deepEqual(await project(),initial)
 await idle()
 console.log('PASS pane boundaries (CSS px)',{ordinary,saved,workflow,adjusted},'drag, Escape, Tab, arrows, reset, aligned selections, resize, compressed drag, reopen, clean project')
}

;(async()=>{
 const {definitions}=await import('../runtime/research.mjs')
 const browser=await chromium.launch({headless:true,executablePath:process.env.EDGE_PATH||'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'})
 try{
  const context=await browser.newContext({viewport:wide,reducedMotion:'reduce',offline:true})
  context.setDefaultTimeout(6000)
  await context.addInitScript(({catalog,definitions})=>{
   window.rejected=[]
   window.__TAURI__={core:{invoke:async(cmd,{method}={})=>{
    if(cmd==='rpc'){
     if(method==='init')return {keys:[],definitions,prefs:{recent:[],library:'C:/fixture/library'}}
     if(method==='officialCatalog')return catalog
     if(method==='environment'||method==='chemStatus')return {available:false}
    }
    rejected.push([cmd,method])
    throw Error('Unexpected bridge request '+cmd+' '+method)
   }}}
  },{catalog,definitions})
  await exercise(context)
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})

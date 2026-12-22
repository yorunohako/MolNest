// Real desktop UI with a read-only, in-memory bridge. No solver, files or clipboard.
const assert=require('node:assert/strict')
const path=require('node:path')
const {pathToFileURL}=require('node:url')
const {chromium}=require('playwright')
const catalog=require('../runtime/MS-MCP/src/official.json')
const url=pathToFileURL(path.resolve(__dirname,'../ui/index.html')).href

async function exercise(browser,definitions,width,height){
 const p=await browser.newPage({viewport:{width,height},reducedMotion:'no-preference'})
 const errors=[]
 p.on('pageerror',e=>errors.push(e.message))
 p.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
 p.setDefaultTimeout(6000)
 const op=key=>p.locator('[data-op="'+key+'"]:visible').first()
 const field=key=>p.locator('[data-flow-setting="'+key+'"]')
 const idle=async()=>{
  await p.waitForFunction(()=>!busy||document.querySelector('dialog[open] h2')?.textContent==='操作未完成')
  assert.deepEqual(errors,[])
  assert.equal(await p.locator('dialog[open]').count(),0)
 }
 const click=async key=>{await op(key).click();await idle()}
 const navigate=async index=>{
  await p.locator('aside [data-op="goto:'+index+'"]').click()
  await idle()
  assert.equal(await p.evaluate(()=>page),index)
  assert.equal(await p.locator('aside .nav.active').getAttribute('data-op'),'goto:'+index)
 }
 const frame=()=>p.evaluate(()=>{
  const box=el=>{const r=el.getBoundingClientRect();return [r.left,r.top,r.width,r.height].map(Math.round)}
  const layout={}
  for(const sel of ['aside','.brand','aside [data-op="search"]','.panel','header','header [data-op="open"]','header [data-op="save"]','header [data-op="saveas"]','footer'])layout[sel]=box(document.querySelector(sel))
  layout.editorLeft=box(document.querySelector('.work'))[0]
  const inspector=box(document.querySelector('.wfInspector')||document.querySelector('.prop'))
  layout.inspector=[inspector[0],inspector[2]]
  layout.navigation=[...document.querySelectorAll('aside .nav')].map(el=>[el.dataset.op,...box(el)])
  return layout
 })
 const verifyLayout=async expected=>{
  assert.deepEqual(await frame(),expected,'changing pages shifted the main navigation, toolbar or columns')
  assert.equal(await p.locator('.prop.wfSplit .wfRail:visible').count(),1)
  assert.equal(await p.locator('.prop.wfSplit .wfInspector .wfOverview:visible').count(),1)
  assert.equal(await p.locator('.shell > .wfRail').count(),0)
  const problems=await p.evaluate(()=>{
   const issues=[]
   const columns='.shell,aside,.panel,header,.content,.work,.prop,.wfRail,.wfList,.wfEditor,.wfHead,.flowParams,.wfInspector,.wfOverview,.wfLink,.wfDuration,.wfSource,footer'
   for(const el of document.querySelectorAll(columns)){
    if(el.clientWidth&&el.scrollWidth>el.clientWidth+2)issues.push([el.className||el.tagName,el.scrollWidth,el.clientWidth])
   }
   const columnsSeen=['.work','.wfRail','.wfInspector'].map(s=>document.querySelector(s).getBoundingClientRect())
   for(const [index,r] of columnsSeen.entries()){
    if(!r.width||!r.height||r.right>innerWidth+1||index&&r.left<columnsSeen[index-1].right-1)
     issues.push(['overlapping column',index,r.left,r.right])
   }
   for(const item of document.querySelectorAll('aside .nav,aside .brand,aside [data-op="search"]')){
    const r=item.getBoundingClientRect()
    if(!r.width||!r.height||r.left<0||r.top<0||r.bottom>innerHeight+1||r.right>innerWidth+1)issues.push([item.dataset.op||item.className,r.top,r.bottom])
   }
   return issues
  })
  assert.deepEqual(problems,[],width+'px overflow or inaccessible navigation')
 }
 try{
  await p.addInitScript(({catalog,definitions})=>{
   const id='0123456789abcdef'
   const history=[{id,kind:'official',projectId:'example',jobDir:'C:/fixture/017_GeometryOptimization',
    module:'Forcite',task:'GeometryOptimization',status:'completed',reviewReasons:[],submittedAt:'2026-01-01T10:00:00Z',
    outputs:[{step:1,type:'structure',key:'result/'+id+'/input1.xsd',hash:'a'.repeat(64),module:'Forcite',task:'GeometryOptimization'}]}]
   window.rejected=[]
   window.__TAURI__={core:{invoke:async(cmd,{method,params}={})=>{
    if(cmd==='rpc'){
     if(method==='init')return {keys:[],definitions,prefs:{recent:[],library:'C:/fixture/library'}}
     if(method==='recent')return []
     if(method==='officialCatalog')return catalog
     if(method==='environment'||method==='chemStatus')return {available:false}
     if(method==='history'||method==='jobs')return structuredClone(history)
     if(method==='queue'&&params.action==='info')return {waiting:0,availableCores:1,maxCores:1}
    }
    rejected.push([cmd,method])
    throw Error('Unexpected bridge request '+cmd+' '+method)
   }}}
  },{catalog,definitions})
  await p.goto(url)
  await idle()
  await p.evaluate(()=>{file='C:/fixture/peer.molp';m.name='测试溶液';m.projectId='example'})
  await navigate(3)
  const baseline=await frame()
  assert.equal(baseline.navigation.length,12)
  await navigate(4)
  await verifyLayout(baseline)
  assert.equal(await p.locator('.prop details:has(.wfHistory):not([open])').count(),1)
  await p.emulateMedia({reducedMotion:'reduce'})
  // The sidebar stays available even while a non-default draft is being edited.
  const combo=p.locator('.prop .wfRail [data-op="wf:combo"]')
  for(let i=0;i<5;i++){
   await combo.click()
   await p.selectOption('dialog[open] [data-key="chain"]','full')
   await p.click('dialog[open] #yes');await idle()
  }
  assert.equal(await p.locator('.prop .wfStep').count(),15)
  await click('wf:pick:0')
  assert.match(await p.innerText('.wfSource'),/几何优化.*末态.*#017/)
  await click('wf:pick:1')
  assert.match(await p.innerText('.wfSource'),/NPT.*末态/)
  await click('wf:pick:2')
  assert.match(await p.innerText('.wfSource'),/NVT.*轨迹/)
  await click('wf:manual')
  const manual=await p.evaluate(()=>m.workflow.steps)
  assert.equal(manual[0].source.key,'result/0123456789abcdef/input1.xsd')
  assert.equal(manual[1].source.step,manual[0].id)
  assert.equal(manual[2].source.step,manual[1].id)
  await click('wf:undo')
  assert.equal(await p.evaluate(()=>m.workflow.auto),true)
  await click('wf:pick:1')
  const inspect=p.locator('.wfInspector')
  const source=inspect.locator('[data-op="wf:source"]')
  assert.match(await source.innerText(),/NPT.*末态/)
  assert.match(await inspect.locator('[data-op="wf:pick:2"]').innerText(),/径向分布.*轨迹/)
  await source.click()
  assert.match(await p.innerText('dialog[open] h2'),/更换输入/)
  await p.click('dialog[open] #no');await idle()
  const duration=inspect.locator('[data-wf-duration]')
  const unit=inspect.locator('[data-wf-unit]')
  assert.equal(await duration.inputValue(),'50')
  await unit.selectOption('1000')
  assert.equal(await duration.inputValue(),'0.05')
  await unit.selectOption('1')
  await duration.fill('25');await duration.blur()
  assert.equal(await field('NumberOfSteps').inputValue(),'25000')
  assert.equal(await duration.inputValue(),'25')
  await verifyLayout(baseline)
  await field('Temperature').fill('305.5')
  await click('wf:undo')
  assert.equal(await field('Temperature').inputValue(),'298')
  await click('wf:redo')
  assert.equal(await field('Temperature').inputValue(),'305.5')
  const method='3DPeriodicElectrostaticSummationMethod'
  await p.fill('#flowSearch','3DPeriodic')
  await field(method).selectOption('Ewald')
  const selected=await p.locator('.flowParams').getAttribute('data-fp-owner')
  const matches=await p.locator('.fpSearch output').innerText()
  assert.match(matches,/\d+ \/ \d+/)
  const scroll=reset=>p.evaluate(reset=>['.work','.wfRail','.wfList','.wfInspector'].map(sel=>{
   const el=document.querySelector(sel)
   if(reset&&['auto','scroll'].includes(getComputedStyle(el).overflowY))el.scrollTop=sel==='.work'?255:60
   return el.scrollTop
  }),reset)
  const saved=await scroll(true)
  assert(saved[0]>100,'filtered parameter list must be long enough to test restoration')
  assert(saved[1]+saved[2]>0,'the step list must scroll independently')
  const restored=async()=>{
   assert.equal(await p.locator('.flowParams').getAttribute('data-fp-owner'),selected)
   assert.equal(await p.locator('.wfCurrent').getAttribute('data-wf-index'),'1')
   assert.equal(await p.inputValue('#flowSearch'),'3DPeriodic')
   assert.equal(await p.locator('.fpSearch output').innerText(),matches)
   assert.equal(await field('Temperature').inputValue(),'305.5')
   assert(!await field('Temperature').isVisible())
   assert(await field(method).isVisible())
   assert.equal(await field(method).inputValue(),'Ewald')
   assert.equal(await duration.inputValue(),'25')
   assert.match(await source.innerText(),/NPT.*末态/)
   const actual=await scroll(false)
   for(const [i,y] of saved.entries())assert(Math.abs(actual[i]-y)<=2,'scroll position '+i+' changed from '+y+' to '+actual[i])
  }
  for(const target of [3,5,1,2,12,8,9,10,6,7,0,3]){
   await navigate(target)
   assert.equal(await p.locator('.wfRail:not(.taRail)').count(),0)
   assert.equal(await p.locator('.taRail').count(),target===8?1:0)
   await navigate(4)
   await p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))))
   await verifyLayout(baseline)
   await restored()
   assert.equal(await p.evaluate(()=>document.getAnimations().filter(a=>a.playState==='running').length),0)
  }
  await p.fill('#flowSearch','Temperature')
  await field('Temperature').fill('302.25')
  await op('ask').click()
  const text=await p.inputValue('dialog[open] textarea')
  for(const target of ['第 2 步（当前）','Ensemble3D=NVT','Temperature=302.25',method+'=Ewald','RadialDistributionFunction'])assert(text.includes(target),target)
  assert.doesNotMatch(text,/C:[\\/]|peer\.molp/i)
  await p.click('dialog[open] #no');await idle()
  assert.deepEqual(await p.evaluate(()=>rejected),[])
  console.log('PASS',width+'x'+height,'shared navigation, direct page links, filtered draft and scroll, inheritance, undo, guidance and reduced motion')
 }catch(e){
  console.error(width+'x'+height,errors,(await p.locator('body').innerText()).slice(0,620))
  throw e
 }finally{await p.close()}
}

;(async()=>{
 const {definitions}=await import('../runtime/research.mjs')
 const browser=await chromium.launch({headless:true,executablePath:process.env.EDGE_PATH||'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'})
 try{
  await exercise(browser,definitions,940,620)
  await exercise(browser,definitions,1360,840)
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})

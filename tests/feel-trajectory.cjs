// Closed bridge in an offline browser. Optional --baseline <ui> records the same
// interactions in a previous UI with the same synthetic read latency and data.
const assert=require('node:assert/strict')
const path=require('node:path')
const {pathToFileURL}=require('node:url')
const {chromium}=require('playwright')
const {definitions}=require('../runtime/research.mjs')
const baseline=process.argv[2]==='--baseline'
const ui=baseline?process.argv[3]:path.resolve(__dirname,'../ui')
async function test(){
 const browser=await chromium.launch({headless:true,...(process.env.EDGE_PATH?{executablePath:process.env.EDGE_PATH}:{channel:'msedge'})})
 try{
  const p=await browser.newPage({offline:true,viewport:{width:1360,height:800},reducedMotion:'reduce'})
  const errors=[]
  p.on('pageerror',e=>errors.push(e.message))
  p.setDefaultTimeout(4000)
  await p.addInitScript(definitions=>{
   const choices=[
    {name:'样品',key:'personal/a/样品.xsd',hash:'a'.repeat(64),formula:'CH4O',count:2,matched:2,atoms:12,elements:['C','H','O'],elementCounts:{C:2,H:8,O:2}},
    {name:'样品',key:'personal/b/样品.xsd',hash:'b'.repeat(64),formula:'H2O',count:5,matched:5,atoms:15,elements:['H','O'],elementCounts:{H:10,O:5}}
   ]
   window.sample={signature:'c'.repeat(64),choices}
   window.sourceFile='C:/test/one/input1.xtd'
   window.reads=[]
   window.__TAURI__={core:{invoke:async(cmd,{method,params,kind})=>{
    if(cmd==='pick_file'&&kind==='trajectory')return sourceFile
    if(cmd!=='rpc')throw Error('Unexpected command '+cmd)
    if(method==='init')return {prefs:{recent:[],library:'test'},keys:[],definitions}
    if(method==='environment'||method==='chemStatus')return {available:true}
    if(method==='inspect')return structuredClone(choices)
    if(method==='recent'||method==='history')return []
    if(method==='recipeGroups'){
     reads.push(params.project.research.trajectory.source)
     const snapshot=structuredClone(sample)
     if(window.rejectRead)throw Error('模拟读取失败')
     if(window.hold){window.hold=false;await new Promise(done=>window.releaseRead=done)}
     else await new Promise(done=>setTimeout(done,120))
     return snapshot
    }
    throw Error('Unexpected method '+method)
   }}}
  },definitions)
  await p.goto(pathToFileURL(path.resolve(ui,'index.html')).href)
  const idle=()=>p.waitForFunction(()=>!busy)
  const op=k=>p.locator('[data-op="'+k+'"]').first()
  const click=async k=>{await op(k).click();await idle()}
  const group=s=>p.locator('.taEditor [data-key="research.trajectory.group'+s+'"]')
  const recipe=(s,key='key')=>p.locator('.taEditor [data-recipe-side="'+s+'"] [data-recipe-'+key+']')
  const count=()=>p.evaluate(()=>reads.length)
  const valid=()=>p.waitForFunction(()=>!document.querySelector('[data-op=runAnalysis]').disabled)
  await idle()
  await p.evaluate(async()=>{
   const selected=(i,element)=>{
    const {key,hash,count,formula}=sample.choices[i]
    return JSON.stringify({key,hash,count,formula,element,signature:sample.signature})
   }
   const rows=Array.from({length:14},(_,i)=>({analysis:'RDF',groupA:'Recipe',selectionA:selected(0,i%2?'C':'H'),
    groupB:'Recipe',selectionB:selected(1,'O'),cutoff:i+1}))
   m.components=sample.choices.map(({key,hash,count})=>({key,hash,count}))
   trajectoryUI.restore(sourceFile,rows)
   // Opening a project populates library metadata before the trajectory page.
   await refresh()
   window.start=performance.now()
   return go(8)
  })
  await valid()
  for(const k of ['ta:pick:1','ta:pick:0','ta:copy','analysis:Coordination','analysis:RDF']){
   await click(k)
   await valid()
  }
  await op('ta:combo').click()
  await p.waitForFunction(()=>!document.querySelector('dialog #yes').disabled)
  await p.click('#no')
  await idle()
  const stats=await p.evaluate(()=>({
   version:navigator.userAgent.match(/Edg\/[^ ]+/)?.[0],latencyMs:120,reads:reads.length,
   elapsedMs:Math.round(performance.now()-start),
   tabRows:new Set([...document.querySelectorAll('.taEditor .analysisTabs button')].map(el=>el.offsetTop)).size,
   nameLabels:[...document.querySelectorAll('.wfPick small')].slice(1,3).map(el=>el.textContent)
  }))
  await group('B').selectOption('Range')
  await recipe('A').waitFor()
  stats.offset=await p.evaluate(()=>{
   const top=s=>document.querySelector(s).getBoundingClientRect().top
   return {mode:top('[data-key="research.trajectory.groupA"]')-top('[data-key="research.trajectory.groupB"]'),
    value:top('[data-recipe-key]')-top('[data-key="research.trajectory.selectionB"]')}
  })
  if(process.env.MN_TRAJECTORY_PREVIEW)await p.screenshot({path:process.env.MN_TRAJECTORY_PREVIEW})
  console.log(JSON.stringify(stats))
  if(baseline)return
  assert.equal(stats.reads,1)
  assert.equal(stats.tabRows,1)
  assert(stats.nameLabels.every(label=>label.includes('CH4O')&&label.includes('H2O')))
  assert.deepEqual(stats.offset,{mode:0,value:0})
  assert(await group('B').evaluate(el=>document.activeElement===el))
  await group('B').selectOption('Recipe')
  await recipe('B').selectOption('personal/b/样品.xsd')
  await recipe('B','element').selectOption('H')
  assert.deepEqual(await p.evaluate(()=>trajectoryUI.items().slice(0,2).map(t=>JSON.parse(t.selectionB).element)),['O','H'])
  assert.equal(await count(),1)
  await p.setViewportSize({width:940,height:620})
  const before=await p.evaluate(()=>{
   document.querySelector('[data-ta-index="10"]').scrollIntoView({block:'center'})
   $('.work').scrollTop=95
   return [$('.taRail .wfList').scrollTop,$('.work').scrollTop]
  })
  await click('ta:pick:10')
  assert.deepEqual(await p.evaluate(()=>[$('.taRail .wfList').scrollTop,$('.work').scrollTop]),before)
  assert(await op('ta:pick:10').evaluate(el=>el===document.activeElement&&el.matches('[aria-current=step]')))
  assert.equal(await recipe('A','element').inputValue(),'C')
  assert.equal(await recipe('B','element').inputValue(),'O')
  const layout=()=>p.evaluate(()=>[...document.querySelectorAll('.taEditor,.analysisTabs,.taRail .wfList,.analysisFields,dialog[open] .taCombo')]
   .filter(el=>el.scrollWidth>el.clientWidth+2).map(el=>el.className))
  assert.deepEqual(await layout(),[])
  assert(await p.evaluate(()=>{
   const boxes=[...document.querySelectorAll('.analysisTabs button')].map(el=>el.getBoundingClientRect())
   return boxes[2].top<boxes[4].top&&Math.abs(boxes[2].right-boxes[4].right)<1
  }))
  // An in-flight read survives a local editor replacement. A combo joining
  // it must stay disabled until the same answer reaches both views.
  await p.evaluate(()=>{window.hold=true;draw(false)})
  await click('ta:copy')
  await op('ta:combo').click()
  assert(await p.isDisabled('dialog #yes'))
  assert.equal(await count(),2)
  await p.evaluate(()=>releaseRead())
  await valid()
  await p.click('dialog [data-ta-more]')
  const added=p.locator('.taGroups .taGroupRow').last()
  await added.locator('[data-ta-mode]').selectOption('Recipe')
  await added.locator('[data-recipe-key]').selectOption('personal/a/样品.xsd')
  await added.locator('[data-recipe-element]').selectOption('O')
  assert.deepEqual(await layout(),[])
  await p.click('dialog #yes')
  await idle()
  assert.deepEqual(await p.evaluate(()=>trajectoryUI.items().slice(-6).map(t=>
   [t.analysis,JSON.parse(t.selectionA).element,JSON.parse(t.selectionB).element])),
   ['RDF','Coordination','HydrogenBonds'].flatMap(task=>[[task,'C','O'],[task,'O','O']]))
  assert.equal(await count(),2)
  // Same basename, different source; deliberately release the old reply last.
  await p.evaluate(()=>{window.hold=true;draw(false);sourceFile='C:/test/two/input1.xtd';sample.signature='d'.repeat(64)})
  await op('analysisFile:source').click()
  await p.click('dialog #yes')
  await idle()
  await recipe('A').waitFor()
  await p.evaluate(()=>releaseRead())
  assert.equal(await recipe('A').inputValue(),'')
  assert(await op('runAnalysisAll').isDisabled())
  assert.equal(await count(),4)
  await p.evaluate(()=>{sample.signature='c'.repeat(64)})
  await click('analysisFile:source') // intentionally reselect the identical path
  await valid()
  assert.equal(await count(),5)
  await click('goto:9')
  await click('goto:8')
  await valid()
  assert.equal(await count(),6)
  for(const change of [()=>{m=structuredClone(m)},()=>{file='C:/test/two/project.molp'},
    ()=>{m.projectLibrary='C:/test/two/Library'},()=>{m.components.reverse()}]){
   const old=await count()
   await p.evaluate(change)
   await click('ta:copy')
   await valid()
   assert.equal(await count(),old+1)
  }
  await p.clock.install()
  await p.evaluate(()=>{window.rejectRead=true;window.dispatchEvent(new Event('focus'))})
  await p.getByText(/模拟读取失败/).first().waitFor()
  assert(await op('runAnalysis').isDisabled())
  await p.evaluate(()=>{window.rejectRead=false})
  await p.click('.taEditor [data-recipe-retry]')
  await valid()
  const reads=await count()
  await p.clock.fastForward(61000)
  await click('ta:copy')
  await valid()
  assert.equal(await count(),reads+1)
  await op('ta:combo').click()
  const activeB=p.locator('.taCombo [data-ta-task="RDF"] [data-recipe-key]')
  const previous=await activeB.inputValue()
  await p.evaluate(()=>{window.hold=true;window.dispatchEvent(new Event('focus'))})
  assert(await activeB.isDisabled())
  assert(await p.isDisabled('dialog #yes'))
  await p.evaluate(()=>releaseRead())
  await valid()
  assert(await activeB.isEnabled())
  assert.equal(await activeB.inputValue(),previous)
  assert.equal(await count(),reads+2)
  await p.click('dialog #no')
  await idle()
  // Same paths and unchanged library hashes, but an externally replaced XTD.
  // Hold its check until after we have inspected the generated question.
  await p.clock.fastForward(61000)
  await p.evaluate(()=>{sample.signature='d'.repeat(64);window.hold=true})
  await op('ask').click()
  const question=await p.locator('dialog[open] .guidance textarea').inputValue()
  assert.match(question,/待重新核对/)
  assert.doesNotMatch(question,/分组 [AB] = 配方 · 样品/)
  assert.equal(await count(),reads+3)
  await p.click('dialog #no')
  await idle()
  await p.evaluate(()=>releaseRead())
  await p.waitForFunction(()=>!document.querySelector('.taEditor .taRecipe[aria-busy]'))
  assert.equal(await recipe('A').inputValue(),'')
  assert(await op('runAnalysisAll').isDisabled())
  await p.evaluate(()=>{sample.signature='c'.repeat(64);window.dispatchEvent(new Event('focus'))})
  await valid()
  const prompt=await p.evaluate(()=>{
   const model=sample.choices[0]
   info[model.key].hash='f'.repeat(64)
   model.error='组分已变更'
   return makeGuidance([],true)
  })
  assert.match(prompt,/待重新核对/)
  await recipe('A').waitFor()
  assert.equal(await recipe('A').inputValue(),'')
  assert(await op('runAnalysisAll').isDisabled())
  assert.equal(await count(),reads+5)
  console.log('PASS selection, focus/scroll, responsive tabs, overlapping reads, combo groups, invalidation, retry and expiry')
  assert.deepEqual(errors,[])
 }finally{await browser.close()}
}
test().catch(e=>{console.error(e);process.exitCode=1})

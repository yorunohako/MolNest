// The page can only read synthetic, in-memory responses. Nothing reaches MS.
const assert=require('node:assert/strict')
const {pathToFileURL}=require('node:url')
const {resolve}=require('node:path')
const {definitions}=require('../runtime/research.mjs')
const {createContacts}=require('../runtime/contacts.mjs')
const {chromium}=require('playwright')

async function run(){
 const browser=await chromium.launch({headless:true,...(process.env.EDGE_PATH?{executablePath:process.env.EDGE_PATH}:{channel:'msedge'})})
 try{
  const p=await browser.newPage({offline:true,viewport:{width:940,height:620},reducedMotion:'reduce'})
  p.setDefaultTimeout(4500)
  const errors=[]
  p.on('pageerror',e=>errors.push(e.message))
  await p.addInitScript(defs=>{
   const file='C:/fixture/sample.molp'
   window.requests=[];window.denied=[]
   window.__TAURI__={core:{invoke:async(cmd,{method,params,kind}={})=>{
    if(cmd==='pick_file'&&kind==='trajectory')return 'C:/fixture/demo.xtd'
    if(cmd==='save_file')return file
    if(cmd==='rpc'){
     if(method==='init')return {prefs:{recent:[]},keys:[],definitions:defs}
     if(method==='environment'||method==='chemStatus')return {available:false}
     if(method==='history')return []
     if(method==='save')return window.saved=structuredClone({...params,revision:'test'})
     if(method==='open')return structuredClone(saved)
     if(method==='segmentStart'){requests.push(structuredClone(params.project.segments));return {id:'new-result'}}
     if(method==='segmentStatus')return window.statusResult
    }
    denied.push([cmd,method])
    throw Error('Unexpected IPC')
   }}}
  },definitions)
  await p.goto(pathToFileURL(resolve(__dirname,'../ui/index.html')).href)
  const idle=async()=>{
   await p.waitForFunction(()=>!busy||dialog.open)
   if(await p.locator('dialog[open]').count())throw Error(await p.locator('dialog').innerText())
  }
  const button=k=>p.locator('[data-op="'+k+'"]').first()
  const click=async k=>{await button(k).click();await idle()}
  const field=k=>p.locator('[data-seg-key="'+k+'"]')
  const fill=async(i,fields)=>{for(const [k,v] of Object.entries(fields))await field('stats.'+i+'.'+k).fill(String(v))}
  const add=async k=>{await click('seg:options');await click('seg:'+k)}
  const layout=async()=>assert.deepEqual(await p.evaluate(()=>[...document.querySelectorAll('.work,.prop,.segRow,.segSetup,.segMetric,footer')].filter(e=>e.scrollWidth>e.clientWidth+2).map(e=>[e.className,e.clientWidth,e.scrollWidth])),[])
  const question=async()=>{
   await button('ask').click()
   const text=await p.locator('dialog[open] textarea').inputValue()
   await p.click('dialog[open] #no');await idle()
   return text
  }
  await idle()
  await p.evaluate(()=>{trajectoryUI.restore('',[{analysis:'MSD'},{analysis:'Diffusion'}],1);dirty=false;return go(13)})
  const special=/钙|羧基|Ca–O|读取约束|跨链/
  assert.doesNotMatch(await p.locator('.content').innerText(),special)
  assert.doesNotMatch(await question(),special)
  await click('seg:options')
  await p.keyboard.press('Escape')
  assert(await button('seg:options').evaluate(el=>document.activeElement===el))
  assert.equal(await p.evaluate(()=>dirty||!!m.segments),false)
  await click('seg:add')
  await add('pair')
  await fill(0,{a:1,b:2})
  await add('link')
  await fill(1,{center:1,left:'2-3',right:'4，5',cutoff:3})
  await fill(1,{cutoff:0})
  await click('seg:start')
  assert(await field('stats.1.cutoff').evaluate(e=>!e.checkValidity()))
  await fill(1,{cutoff:3})
  await add('pair')
  await fill(2,{a:3,b:3,cutoff:2.5})
  await click('seg:start')
  assert.equal(await p.evaluate(()=>requests.length),0)
  assert(await field('stats.2.b').evaluate(e=>!e.checkValidity()))
  await fill(2,{b:4})
  assert(await field('stats.2.b').evaluate(e=>e.checkValidity()))
  await layout()
  const q=await question()
  assert.doesNotMatch(q,special)
  for(const part of ['仅测距','2-3','4，5','3 Å','2.5 Å','去重','最短镜像'])assert(q.includes(part),q)
  const stats=[{kind:'pair',a:1,b:2,cutoff:''},{kind:'bridge',center:1,left:'2-3',right:'4，5',cutoff:3},{kind:'pair',a:3,b:4,cutoff:2.5}]
  await click('save')
  await p.locator('.work [data-op="goto:8"]').click();await idle()
  assert.deepEqual(await p.evaluate(()=>[page,dirty,m.trajectoryPlan.active,m.research.trajectory.analysis]),[8,false,1,'Diffusion'])
  await p.evaluate(()=>openProject(saved.file))
  await click('goto:8');await click('goto:13')
  assert.deepEqual(await p.evaluate(()=>m.segments.stats),stats)
  // 1–2 wraps to 2 Å and 3 Å. Both frames have a left contact, only
  // frame one has a right contact. 3–4 is exactly at its cutoff in frame one.
  const calc=createContacts(await p.evaluate(()=>m.segments.stats),{atoms:5})
  for(const xs of [[0,18,5.5,3,7],[0,17,7,4,6]])calc.sample({xyz:xs.flatMap(x=>[x,0,0]),cell:[20,0,0,0,20,0,0,0,20]})
  const contacts=calc.summary()
  const summary={segments:[{path:'demo.xtd',kept:2,frames:2}],frames:2,atoms:5,duplicates:0,startPs:0,endPs:1,durationPs:1}
  const result={state:'completed',summary:{...summary,contacts},outDir:'C:/fixture/out',
    files:{summary:'summary.json',index:'index.csv',contacts:'contacts.csv'}}
  await p.evaluate(data=>window.statusResult=data,result)
  await click('seg:start')
  const results=p.locator('#segResults')
  await results.getByText('分析完成').waitFor()
  assert.deepEqual(await p.evaluate(()=>requests[0].stats),stats)
  await results.locator('details').evaluateAll(ds=>ds.forEach(d=>d.open=true))
  const text=await results.innerText()
  assert(text.includes('contacts.csv'))
  const metrics=await results.locator('.segMetric').allInnerTexts()
  assert.equal(metrics.length,3)
  assert.match(metrics[0],/仅测距\s+平均距离\s+2.5 Å/)
  assert.doesNotMatch(metrics[0],/%/)
  assert.match(metrics[1],/双侧桥接\s+1 \/ 2 帧 · 50.00%\s+全部同时接触\s+0 \/ 2 帧 · 0.00%/)
  assert.match(metrics[1],/左侧\s+2 \/ 2 帧 · 100.00%\s+右侧\s+1 \/ 2 帧 · 50.00%/)
  assert.match(metrics[2],/接触上限\s+2.5 Å\s+平均距离\s+2.75 Å/)
  assert.match(metrics[2],/接触\s+1 \/ 2 帧 · 50.00%/)
  assert.doesNotMatch(text,special)
  await layout()
  await p.setViewportSize({width:1360,height:800})
  await layout()
  await click('goto:8')
  await p.evaluate(()=>window.statusResult={state:'failed',error:'原始轨迹已变化，请重新分析'})
  await click('goto:13')
  await results.getByText(/原始轨迹已变化/).waitFor()
  await p.evaluate(summary=>window.statusResult={state:'completed',summary},summary)
  await click('seg:refresh')
  await results.getByText(/结果摘要不完整/).waitFor()
  await fill(1,{right:'4\n5'})
  assert.equal(await p.evaluate(()=>m.segmentResultId),undefined)
  assert.doesNotMatch(await results.innerText(),/结果摘要不完整|50.00%/)
  await click('seg:statRemove:0')
  assert.equal(await field('stats.0.right').inputValue(),'4\n5')
  await add('bridge')
  assert(await button('seg:suggest').isVisible())
  await click('seg:bridgeRemove:0')
  assert.doesNotMatch(await p.locator('.content').innerText(),special)
  const legacy={segments:[{path:'demo.xtd'}],bridges:[{ca:1,left:[2,3],right:[4,5]}],cutoff:3}
  const bridge=contacts.items[1]
  const calcium={cutoff:3,frames:2,bridges:[{...bridge,ca:1,pairs:bridge.pairs.map(v=>({...v,o:v.b}))}]}
  await p.evaluate(({legacy,summary,calcium})=>{
   window.statusResult={state:'completed',summary:{...summary,calcium}}
   m.segments=legacy;m.segmentResultId='old';dirty=false;draw(false)
  },{legacy,summary,calcium})
  await results.getByText('钙桥保留').waitFor()
  assert.match(await question(),/Ca–O/)
  assert.deepEqual(await p.evaluate(()=>[m.segments,dirty,denied]),[legacy,false,[]])
  assert.deepEqual(errors,[])
  console.log('PASS offline segments, 940×620 + 1360×800, draft / legacy / return / validation / results / stale files')
 }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})

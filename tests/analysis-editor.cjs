// The only IPC is this closed test bridge. No project files, queue or MS process.
const assert=require('node:assert/strict')
const path=require('node:path')
const {pathToFileURL}=require('node:url')
const {definitions,trajectoryBatchArgs}=require('../runtime/research.mjs')
const {chromium}=require('playwright')
async function run(){
 const browser=await chromium.launch({headless:true,...(process.env.EDGE_PATH?{executablePath:process.env.EDGE_PATH}:{channel:'msedge'})})
 try{
  const p=await browser.newPage({viewport:{width:940,height:620},reducedMotion:'reduce'})
  p.setDefaultTimeout(4800)
  const errors=[]
  p.on('pageerror',e=>errors.push(e.message))
  await p.addInitScript(defs=>{
   window.checks=[];window.requests=[];window.saved=null
   window.__TAURI__={core:{invoke:async(cmd,{method,params,kind})=>{
    if(cmd==='pick_file'&&kind==='trajectory')return 'X:/fixtures/frames.xtd'
    if(cmd==='save_file')return 'X:/fixtures/demo.molp'
    if(cmd!=='rpc')throw Error('Unexpected command '+cmd)
    if(method==='init')return {prefs:{recent:[],library:'test'},keys:[],definitions:defs}
    if(method==='environment'||method==='chemStatus')return {available:true}
    if(method==='preflight'){checks.push(structuredClone(params));return {lines:['模拟检查'],warnings:[],checkId:'mock'}}
    if(method==='save'){saved=structuredClone({...params,revision:'mock'});return saved}
    if(method==='open')return structuredClone(saved)
    if(method==='submit'){requests.push(structuredClone(params));return {id:'mock'}}
    if(method==='jobs'||method==='history')return []
    if(method==='queue')return {maxCores:4}
    throw Error('Unexpected method '+method)
   }}}
  },definitions)
  await p.goto(pathToFileURL(path.resolve(__dirname,'../ui/index.html')).href)
  const idle=()=>p.waitForFunction(()=>!busy)
  const op=k=>p.locator('[data-op="'+k+'"]').first()
  const click=async k=>{await op(k).click();await idle()}
  const field=k=>p.locator('[data-key="research.trajectory.'+k+'"]')
  const rows=()=>p.evaluate(()=>trajectoryUI.items())
  const confirm=async()=>{await p.click('dialog[open] #yes');await idle()}
  const layout=async()=>assert.deepEqual(await p.evaluate(()=>[...document.querySelectorAll('.work,.prop,.wfList,.wfInspector,.analysisTabs,.analysisFields,footer,dialog[open],dialog[open] .taCombo')].filter(e=>e.scrollWidth>e.clientWidth+2).map(e=>[e.className,e.clientWidth,e.scrollWidth])),[])
  await click('goto:8')
  assert.equal(await p.evaluate(()=>dirty),false)
  await click('analysisFile:source')
  await op('ta:combo').click()
  const groups=[2,4].map(start=>Array.from({length:20},(_,i)=>start+5*i).join(','))
  const area=p.locator('dialog [data-ta-group="A"] textarea')
  await area.fill(groups.join('\n'))
  const hb=p.locator('dialog [data-ta-task="HydrogenBonds"]')
  await hb.locator('summary').click()
  await hb.locator('[data-key="minAngle"]').fill('190')
  assert(await p.isDisabled('#yes'))
  await hb.locator('[data-key="minAngle"]').fill('142')
  await layout()
  assert(await hb.locator('[data-key="minAngle"]').evaluate(e=>e.clientWidth>80))
  await confirm()
  const initial=await rows()
  assert.equal(initial.length,6)
  const requested=trajectoryBatchArgs(await p.evaluate(()=>m))
  assert.deepEqual(requested.tasks.map(t=>t.task),['RDF','RDF','Coordination','Coordination','HydrogenBonds','HydrogenBonds'])
  for(const [i,t] of requested.tasks.entries()){
   assert.equal(t.parameters.selectionA,groups[i%2])
   assert.equal(t.parameters.groupB,i<4?'WaterO':'Water')
   if(i>=4)assert.equal(t.parameters.minAngle,142)
   assert(!('source' in initial[i]))
  }
  await layout()
  for(const action of ['ask','askAll','ask']){
   if(action==='askAll')await p.locator('[data-ta-menu]').click()
   await op(action).click()
   const question=await p.locator('dialog[open] .guidance textarea').inputValue()
   assert(question.includes(groups[0]))
   assert.equal(question.includes(groups[1]),action==='askAll')
   assert.equal(question.includes('第 6 项 · 氢键统计'),action==='askAll')
   await p.click('#no');await idle()
  }
  await click('ta:pick:1')
  await field('cutoff').fill('7.5')
  await click('ta:copy')
  await field('cutoff').fill('5')
  await click('ta:up:2')
  assert.deepEqual((await rows()).slice(0,3).map(r=>r.cutoff),[10,5,7.5])
  await click('ta:remove:1')
  await click('ta:pick:2')
  await op('runAnalysis').click()
  await p.waitForSelector('dialog[open]')
  assert(!await p.evaluate(()=>checks.at(-1).batch))
  assert(!(await p.locator('dialog').textContent()).includes(groups[1]))
  await p.click('#no');await idle()
  await p.setViewportSize({width:1360,height:800})
  await layout()
  await op('runAnalysisAll').click()
  await p.waitForSelector('dialog[open] .taReview')
  assert.equal(await p.locator('.taReview section').count(),6)
  assert(await p.locator('dialog[open]').evaluate(dialog=>{
   const r=dialog.getBoundingClientRect(),head=dialog.querySelector('h2'),bar=dialog.querySelector('#yes').parentElement
   const rows=dialog.querySelector('.taReview')
   return dialog.scrollTop===0&&head.getBoundingClientRect().top>=r.top&&Math.abs(r.bottom-bar.getBoundingClientRect().bottom)<3&&rows.scrollHeight<=rows.clientHeight+1
  }))
  await p.locator('dialog [data-key="logMode"]').selectOption('both')
  await confirm()
  assert.deepEqual(await p.evaluate(()=>requests.map(r=>[r.batch,r.logMode,r.module])),[[true,'both','trajectory']])
  assert.equal(await p.evaluate(()=>page),5)
  await click('goto:8')
  assert.deepEqual(await rows(),await p.evaluate(()=>saved.project.trajectoryPlan.items))
  await click('ta:pick:0')
  await op('ta:combo').click()
  await p.locator('[data-ta-replace]').check()
  assert((await p.locator('dialog .taCount').textContent()).includes('8 项'))
  await p.click('#no');await idle()
  assert.equal((await rows()).length,6)
  await op('ta:combo').click()
  await p.locator('[data-ta-more]').click()
  await p.locator('.taGroups [data-ta-mode]').last().selectOption('WaterO')
  await p.locator('[data-ta-task="MSD"] [type=checkbox]').check()
  await p.locator('[data-ta-task="HydrogenBonds"] [type=checkbox]').uncheck()
  await p.locator('[data-ta-task="Coordination"] [type=checkbox]').uncheck()
  await confirm()
  const extra=(await rows()).slice(6)
  assert.deepEqual(extra.map(r=>r.analysis),['RDF','RDF','MSD','MSD'])
  assert.equal(extra.at(-1).groupA,'WaterO')
  assert(!('groupB' in extra.at(-1)))
  await p.evaluate(()=>{trajectoryUI.restore('X:/fixtures/frames.xtd',[{analysis:'MSD',groupA:'WaterO'}]);draw(false)})
  await click('ta:remove:0')
  assert.equal((await rows()).length,0)
  await op('ta:add').click()
  await p.locator('dialog select[data-key=task]').selectOption('Diffusion')
  await confirm()
  assert.deepEqual(await rows(),[{analysis:'Diffusion'}])
  assert.deepEqual(errors,[])
  console.log('PASS trajectory combo, grouping, numeric checks, single/batch review, current/all/current prompts, editing, source reuse, list actions, small and wide layouts')
 }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})

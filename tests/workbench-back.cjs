// Offline synthetic project. The bridge cannot save, preflight, or submit jobs.
const assert=require('node:assert/strict')
const {pathToFileURL}=require('node:url')
const path=require('node:path')
const {chromium}=require('playwright')
const catalog=require('../runtime/MS-MCP/src/official.json')

async function test(){
 const browser=await chromium.launch({headless:true,...(process.env.EDGE_PATH?{executablePath:process.env.EDGE_PATH}:{channel:'msedge'})})
 try{
  const p=await browser.newPage({viewport:{width:1080,height:750},offline:true,reducedMotion:'reduce'})
  const errors=[]
  p.on('pageerror',e=>errors.push(e.message))
  p.setDefaultTimeout(4000)
  await p.addInitScript(data=>{
   window.unexpected=[]
   window.__TAURI__={core:{invoke:async(cmd,{method}={})=>{
    if(cmd==='rpc'){
     if(method==='init')return {prefs:{recent:[]},keys:[],definitions:{}}
     if(method==='environment'||method==='chemStatus')return {available:false}
     if(method==='officialCatalog')return data
     if(method==='history')return [{id:'prior',kind:'pack',status:'completed',outputs:[{key:'packed.xsd',type:'structure'}]}]
     if(method==='jobs')return []
    }
    unexpected.push([cmd,method])
    throw Error('Blocked '+cmd+' '+method)
   }}}
  },catalog)
  const op=key=>p.locator('[data-op="'+key+'"]').first()
  const click=async key=>{await op(key).click();await p.waitForFunction(()=>!busy)}
  const state=()=>p.evaluate(()=>({flow:m.workflow,dirty}))
  const active=()=>p.locator('.wfCurrent').count()
  await p.goto(pathToFileURL(path.resolve(__dirname,'../ui/index.html')).href)
  await op('goto:4').waitFor()
  await p.waitForFunction(()=>!busy)
  await p.evaluate(()=>{
   const step=(id,module,task,settings,source)=>({id,module,task,settings,source,guests:[]})
   m.workflow={auto:false,steps:[
    step('a','Forcite','GeometryOptimization',{Quality:'Fine'},{key:'fixture.xsd'}),
    step('b','Forcite','Dynamics',{Ensemble3D:'NVT',Temperature:311},{step:'a'}),
    step('c','Analysis','RadialDistributionFunction',{},{step:'b'})
   ]}
   file='C:/fixture/session.molp'
   dirty=false
  })
  await click('goto:4')
  await click('wf:pick:1')
  await p.locator('.wfPast summary').click()
  await p.fill('#flowSearch','Temperature')
  const saved=await state()
  assert.equal(saved.dirty,false)
  const help=p.locator('.wfStep .wfHelp').first()
  await help.click()
  await p.locator('.wfHelpPanel').waitFor()
  await p.keyboard.press('Escape')
  assert.ok(await help.evaluate(el=>el===document.activeElement))
  assert.equal(await p.locator('.wfCurrent').getAttribute('data-wf-index'),'1')
  assert.deepEqual(await state(),saved)
  assert.equal(await op('wf:back').count(),1,'Missing return control in the editor')
  await op('wf:back').press('Enter')
  await p.locator('.wfIntro').waitFor()
  assert.equal(await p.locator('.wfIntro h1').textContent(),'添加计算步骤')
  assert.equal(await p.locator('.wfStart button').count(),4)
  assert.equal(await p.locator('.wfStep').count(),3)
  assert.equal(await p.locator('.wfPast[open]').count(),1)
  assert.equal(await p.locator('.wfIntro h1:focus').count(),1)
  assert.equal(await active(),0)
  assert.equal(await op('wf:single').isDisabled(),true)
  assert.equal(await op('wf:run').isDisabled(),false)
  assert.equal(await op('wf:undo').isDisabled(),true)
  const guide=await p.evaluate(()=>flowUI.guide())
  assert.match(guide,/第 3 步/)
  assert.doesNotMatch(guide,/（当前）|【当前任务】/)
  await help.dragTo(op('wf:pick:1'))
  assert.equal(await p.locator('dialog[open]').count(),0)
  assert.equal(await active(),0)
  await op('wf:pick:0').dragTo(op('wf:pick:1'))
  await p.locator('dialog[open] #no').click()
  await p.waitForFunction(()=>!busy)
  assert.equal(await active(),0)
  assert.deepEqual(await state(),saved)
  assert.match(await p.evaluate(async()=>{
   try{await flowUI.act('wf:single')}catch(e){return e.message}
  }),/选择.*步骤/)
  await click('wf:pick:1')
  assert.equal(await p.locator('#flowSearch').inputValue(),'Temperature')
  const temperature=p.locator('[data-flow-setting="Temperature"]')
  assert.equal(await temperature.inputValue(),'311')
  await temperature.fill('315')
  const edited=await state()
  assert.equal(edited.flow.steps[1].settings.Temperature,315)
  assert.equal(edited.dirty,true)
  await click('wf:back')
  assert.deepEqual(await state(),edited)
  await click('wf:quick:Forcite:GeometryOptimization')
  assert.equal((await state()).flow.steps.length,4)
  assert.equal(await p.locator('.wfCurrent').getAttribute('data-wf-index'),'3')
  await click('wf:undo')
  assert.equal(await active(),0)
  assert.deepEqual(await state(),edited)
  await click('wf:redo')
  assert.equal(await p.locator('.wfCurrent').getAttribute('data-wf-index'),'3')
  await click('wf:undo')
  await click('wf:undo')
  assert.equal(await p.locator('.wfCurrent').getAttribute('data-wf-index'),'1')
  assert.deepEqual((await state()).flow,saved.flow)
  await click('wf:back')
  await p.locator('[data-divider="steps"]').press('End')
  for(const width of [960,1360]){
   await p.setViewportSize({width,height:750})
   await p.waitForFunction(()=>document.querySelector('.wfRail').clientWidth>0)
   const bad=await p.evaluate(()=>[...document.querySelectorAll('.wfList,.wfStep,.wfPick b,.wfPick small,.wfIntro,.wfRail,.wfStart')].filter(el=>el.scrollWidth>el.clientWidth+1).map(el=>el.className))
   assert.deepEqual(bad,[])
  }
  await click('wf:pick:1')
  await op('wf:add').click()
  await p.locator('[data-wf-task="AdsorptionLocator"]').click()
  await p.waitForFunction(()=>!busy&&flowUI.isLocator())
  const locator=await state()
  await click('wf:back')
  assert.equal(await active(),0)
  assert.equal(await p.locator('.wfStep').count(),3)
  assert.deepEqual(await state(),locator)
  // Same ensemble, display name and position, different producers.
  await p.evaluate(()=>{
   const nvt=id=>({id,module:'Forcite',task:'Dynamics',settings:{Ensemble3D:'NVT'},guests:[],source:{key:id+'.xsd'}})
   const rdf={id:'r',module:'Analysis',task:'RadialDistributionFunction',settings:{},guests:[],source:null}
   m={...blank(),workflow:{auto:true,steps:[nvt('a'),nvt('b'),rdf]}}
   projectRuns=[{id:'old',jobDir:'001_run',kind:'workflow',status:'completed',parameters:{tasks:[nvt('x'),nvt('y')]},
    outputs:['x','y'].map((stepId,i)=>({stepId,step:i+1,task:'Dynamics',type:'trajectory',key:'result/old/'+stepId+'.xtd'}))}]
   dirty=false
   draw(false)
  })
  const sourceOfRdf=()=>p.evaluate(()=>flowUI.fork().workflow.steps.find(s=>s.id==='r').source)
  const original=await state()
  assert.deepEqual(await sourceOfRdf(),{step:'b'})
  await op('wf:up:1').click()
  assert.equal(await p.locator('dialog[open]').count(),1,'Moving an auto-inherited source requires confirmation even when the labels match')
  assert.match(await p.locator('dialog').innerText(),/径向分布函数[\s\S]*原第 2 步.*轨迹.*→.*原第 1 步.*轨迹/)
  await p.click('dialog #no')
  await p.waitForFunction(()=>!busy)
  assert.deepEqual(await state(),original)
  assert.deepEqual(await sourceOfRdf(),{step:'b'})
  await op('wf:up:1').click()
  await p.click('dialog #yes')
  await p.waitForFunction(()=>!busy)
  assert.deepEqual(await sourceOfRdf(),{step:'a'})
  await click('wf:undo')
  await click('wf:pick:2')
  await op('wf:source').click()
  const past=await p.locator('[data-key="source"] option').allTextContents()
  assert.deepEqual(past.filter(t=>t.includes('#001')).map(t=>t.match(/第 (\d+) 步/)?.[1]),['2','1'])
  await p.click('dialog #no')
  await p.waitForFunction(()=>!busy)
  await click('wf:manual')
  await click('wf:up:1') // Explicit binding stays on b even when its position changes.
  assert.deepEqual(await sourceOfRdf(),{step:'b'})
  assert.deepEqual((await state()).flow.steps.map(s=>s.id),['b','a','r'])
  await op('wf:add').click()
  const search=p.locator('#wfFind')
  await search.fill('RDF')
  for(const init of [{isComposing:true},{keyCode:229}]){
   await search.dispatchEvent('keydown',{key:'Enter',...init})
   assert.equal(await p.locator('dialog[open]').count(),1,'Composition Enter must not add a task')
   assert.equal((await state()).flow.steps.length,3)
  }
  await search.press('Enter')
  await p.waitForFunction(()=>!busy)
  const picked=(await state()).flow.steps
  assert.equal(picked.length,4)
  assert.equal(picked[3].task,'RadialDistributionFunction')
  assert.deepEqual(await p.evaluate(()=>unexpected),[])
  assert.deepEqual(errors,[])
  console.log('PASS step help, return, clean/dirty state, single-step guard, reselect, append, undo/redo, narrow rail, locator, source identity, history, IME')
 }finally{await browser.close()}
}
test().catch(e=>{console.error(e);process.exitCode=1})

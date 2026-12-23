// Offline UI regression. The bridge only handles an in-memory fixture.
const assert=require('node:assert/strict')
const path=require('node:path')
const {pathToFileURL}=require('node:url')
const {chromium}=require('playwright')
const catalog=require('../runtime/MS-MCP/src/official.json')

async function exercise(browser,ui,baseline=false){
 const p=await browser.newPage({offline:true,viewport:{width:1180,height:710}})
 try{
  p.setDefaultTimeout(6000)
  const errors=[]
  p.on('pageerror',e=>errors.push(e.message))
  await p.addInitScript(data=>{
   window.rejected=[]
   window.segmentReads=0
   window.__TAURI__={core:{invoke:async(cmd,{method}={})=>{
    if(cmd==='rpc'){
     if(method==='init')return {prefs:{recent:[]},keys:[],definitions:{}}
     if(method==='environment'||method==='chemStatus')return {available:false}
     if(method==='officialCatalog')return data
     if(method==='recent'||method==='jobs')return []
     if(method==='history')return Array.from({length:60},(_,i)=>({id:'past'+i,kind:'pack',status:'completed',jobDir:(100+i)+'_pack',outputs:[{type:'structure',key:'result/'+i+'.xsd'}]}))
     if(method==='segmentStatus'){
      segmentReads++
      return {state:'completed',summary:{durationPs:3,frames:31}}
     }
    }
    rejected.push([cmd,method])
    throw Error('Unexpected call '+cmd+' '+method)
   }}}
  },catalog)
  const op=key=>p.locator('[data-op="'+key+'"]').first()
  const click=async key=>{await op(key).click();await p.waitForFunction(()=>!busy)}
  const field=key=>p.locator('[data-flow-setting="'+key+'"]')
  await p.goto(pathToFileURL(path.resolve(ui,'index.html')).href)
  await op('goto:4').waitFor()
  await p.waitForFunction(()=>!busy)
  await p.evaluate(()=>{
   file='C:/fixture/session.molp'
   m.archive={records:[{status:'completed'}]}
   m.segmentResultId='fixture'
   m.workflow.steps=Array.from({length:18},(_,i)=>({
    id:'step'+i,guests:[],source:null,
    ...(!i?{module:'CASTEP',task:'GeometryOptimization',settings:{Charge:1}}:
     i===1?{module:'CASTEP',task:'Dynamics',settings:{Charge:3}}:
     {module:'Forcite',task:'Dynamics',settings:{Ensemble3D:'NVT',NumberOfSteps:5000,TimeStep:1}})
   }))
  })
  await click('goto:4')
  await p.waitForSelector('[data-segment-overview] button')
  await p.evaluate(()=>{$('.wfPast').open=true})
  const metrics=await p.evaluate(async()=>{
   const stats={},tick=()=>new Promise(resolve=>requestAnimationFrame(resolve))
   const original={work:$('.work'),rail:$('.wfRail'),past:$('.wfPast'),cores:$('.wfCores input'),inspector:$('.wfInspector')}
   const op=key=>$('[data-op="wf:'+key+'"]')
   const field=$('#flowField-Charge')
   const run=async(name,action)=>{
    const start=performance.now()
    await action()
    // Measure handler + style/layout separately from the next frame callback.
    $('.work').getBoundingClientRect()
    const cost=performance.now()-start
    await tick()
    const frame=performance.now()-start
    ;(stats[name]??=[]).push({cost,frame})
   }
   await tick()
   field.focus()
   for(let i=0;i<12;i++)await run('edit',()=>{
    field.value=String(i+2)
    field.dispatchEvent(new Event('input',{bubbles:true}))
   })
   const editing={focus:document.activeElement===field,segment:!!$('[data-segment-overview] button')}
   field.blur()
   let lostFocus=0
   for(let i=0;i<12;i++)await run('switch',async()=>{
    const key='pick:'+(1-i%2),button=op(key)
    button.focus({preventScroll:true})
    await flowUI.act('wf:'+key)
    if(document.activeElement!==button)lostFocus++
   })
   for(let i=0;i<12;i++)await run('history',async()=>{
    await flowUI.act(i%2?'wf:redo':'wf:undo')
    if($('#flowField-Charge').value!==(i%2?'13':'1'))throw Error('Incorrect history')
   })
   const replaced=Object.keys(original).filter(key=>!original[key].isConnected)
   const ms=(rows,k)=>rows.map(x=>x[k]).sort((a,b)=>a-b).map(x=>+x.toFixed(2))
   const timings={}
   for(const [name,samples] of Object.entries(stats)){
    const cost=ms(samples,'cost'),frame=ms(samples,'frame')
    timings[name]={medianMs:+((cost[5]+cost[6])/2).toFixed(2),maxMs:cost.at(-1),overFrameBudget:cost.filter(n=>n>1000/60).length,
     frameMedianMs:+((frame[5]+frame[6])/2).toFixed(2),frameOver25ms:frame.filter(n=>n>25).length}
   }
   return {editing,lostFocus,replaced,segmentReads,timings}
  })
  console.log(baseline?'Before':'Current',JSON.stringify(metrics))
  assert.deepEqual(await p.evaluate(()=>rejected),[])
  assert.deepEqual(errors,[])
  if(baseline)return
  assert.deepEqual(metrics.editing,{focus:true,segment:true})
  assert.deepEqual(metrics.replaced,[])
  assert.equal(metrics.lostFocus,0)
  assert.equal(metrics.segmentReads,1)
  assert.equal(await p.locator('.wfPast[open]').count(),1)
  assert.equal(await p.locator('.wfHistory').first().getAttribute('data-run-id'),'past59')
  assert.equal(await field('Charge').inputValue(),'13')
  // Filtered fields, their help and scroll offsets belong to a single step.
  const search=p.locator('#flowSearch')
  const scroll=()=>p.evaluate(()=>[$('.work').scrollTop,$('.wfInspector').scrollTop])
  await p.evaluate(()=>{
   $('.work').scrollTop=185
   $('.wfInspector').scrollTop=55
   $('#flowField-Charge').closest('.fpEntry').querySelector('.fpHelp').open=true
  })
  const saved=await scroll()
  assert(saved.every(x=>x>0))
  await search.fill('Charge')
  await field('Charge').fill('12345')
  assert.equal(await field('Charge').getAttribute('aria-invalid'),'true')
  assert.match(await p.locator('.wfIssue').first().innerText(),/Charge/)
  await click('wf:pick:1')
  assert.equal(await field('Charge').inputValue(),'3')
  assert.equal(await search.inputValue(),'')
  await click('wf:undo')
  assert.equal(await field('Charge').inputValue(),'13')
  assert.equal(await field('Charge').getAttribute('aria-invalid'),'false')
  assert.equal(await p.locator('.wfIssue').count(),0)
  assert.equal(await search.inputValue(),'Charge')
  assert(await field('Charge').evaluate(el=>el.closest('.fpEntry').querySelector('.fpHelp').open))
  await click('wf:redo')
  assert.equal(await field('Charge').inputValue(),'3')
  await click('wf:pick:0')
  assert.equal(await field('Charge').inputValue(),'12345')
  await click('wf:undo')
  for(const i of [1,2,3,4,0])await click('wf:pick:'+i)
  assert.equal(await search.inputValue(),'Charge')
  assert.equal(await field('Charge').inputValue(),'13')
  await search.fill('')
  assert.deepEqual(await scroll(),saved)
  // A synthetic history refresh promotes one draft to a completed job. Never
  // apply a stale field to the new first step, even though both have Charge.
  await p.evaluate(()=>{
   window.oldCharge=$('#flowField-Charge')
   const history=window.__TAURI__.core.invoke
   window.__TAURI__.core.invoke=async(cmd,args)=>{
    const value=await history(cmd,args)
    return args?.method==='history'?[{id:'new',kind:'workflow',status:'completed',parameters:{tasks:[structuredClone(m.workflow.steps[0])]}},...value]:value
   }
  })
  await p.evaluate(()=>readProjectRuns())
  await click('wf:remove:0')
  assert.equal(await p.evaluate(()=>m.workflow.steps.length),18)
  assert.match(await p.locator('.toast').innerText(),/项目记录/)
  assert.equal(await p.locator('.wfStep').count(),17)
  await click('wf:refresh')
  assert.equal(await field('Charge').inputValue(),'3')
  assert.equal(await p.evaluate(()=>flowUI.input(oldCharge)),false)
  assert.deepEqual(await p.evaluate(()=>m.workflow.steps.slice(0,2).map(s=>s.settings.Charge)),[13,3])
  await click('wf:pick:1')
  const duration=p.locator('[data-wf-duration]')
  await p.locator('[data-wf-unit]').selectOption('1000')
  await duration.fill('0.012')
  await duration.press('Enter')
  assert(await duration.evaluate(el=>el===document.activeElement))
  assert.equal(await field('NumberOfSteps').inputValue(),'12000')
  await click('wf:undo')
  assert.equal(await duration.inputValue(),'0.005')
  await click('wf:redo')
  await click('wf:pick:2')
  assert.equal(await duration.inputValue(),'5')
  await click('wf:pick:1')
  assert.equal(await duration.inputValue(),'0.012')
  await field('Ensemble3D').selectOption('NPT')
  assert.match(await p.locator('.wfCurrent .wfPick b').innerText(),/NPT/)
  assert.match(await p.locator('.wfCurrent .wfHelp').getAttribute('data-help'),/NPT/)
  await click('wf:pick:2')
  assert.match(await p.locator('.wfSource b').innerText(),/NPT/)
  await click('wf:undo')
  assert.match(await p.locator('.wfHead h1').innerText(),/NVT/)
  assert.equal(await field('Ensemble3D').inputValue(),'NVT')
  await p.evaluate(()=>{
   m={...blank(),workflow:{auto:true,steps:[{id:'step2',module:'Forcite',task:'Dynamics',settings:{NumberOfSteps:125},source:null,guests:[]}]}}
   file='';projectRuns=[];draw(false)
  })
  assert.equal(await field('NumberOfSteps').inputValue(),'125')
  assert.equal(await p.locator('[data-wf-unit]').inputValue(),'1')
  assert(await op('wf:undo').isDisabled())
  assert.equal(await p.locator('.wfPast').count(),0)
  // The mock accepts read-only preflight, never save or submit. Its latest
  // result must override exactly what was shown before the history changed.
  await p.evaluate(()=>{
   file='C:/fixture/other.molp'
   env={available:true}
   const prior=window.__TAURI__.core.invoke
   window.__TAURI__.core.invoke=async(cmd,args)=>{
    if(cmd==='rpc'&&args?.method==='history')return [{id:'latest',kind:'pack',status:'completed',outputs:[{type:'structure',key:'new.xsd'}]}]
    if(cmd==='rpc'&&args?.method==='preflight'){
     window.gate=structuredClone(args.params)
     return {lines:['本地测试'],warnings:[]}
    }
    return prior(cmd,args)
   }
  })
  await field('NumberOfSteps').fill('507')
  await click('wf:undo')
  await click('wf:redo')
  await op('wf:single').click()
  await p.locator('dialog[open] #no').click()
  await p.waitForFunction(()=>!busy)
  const request=await p.evaluate(()=>window.gate)
  assert.deepEqual(request.ids,['step2'])
  assert.deepEqual(request.sources,{step2:{key:'new.xsd'}})
  assert.equal(request.project.workflow.steps[0].settings.NumberOfSteps,507)
  await p.evaluate(()=>{
   window.savedSteps=[]
   window.closedRequests=0
   dirty=false
   const prior=window.__TAURI__.core.invoke
   window.__TAURI__.core.invoke=async(cmd,args)=>{
    if(cmd==='close_confirmed'){closedRequests++;return}
    if(cmd==='rpc'&&args?.method==='save'&&args.params.file===file){
     const project=structuredClone(args.params.project)
     savedSteps.push(project.workflow.steps[0].settings.NumberOfSteps)
     if(window.holdSave)await new Promise(resolve=>{window.finishSave=resolve})
     return {project,file,revision:'test'}
    }
    return prior(cmd,args)
   }
  })
  const saveKeys=async()=>{
   await duration.press('Control+s')
   await p.waitForFunction(()=>!busy)
  }
  const saves=()=>p.evaluate(()=>savedSteps)
  await duration.fill('1.752')
  await saveKeys()
  assert.deepEqual(await saves(),[1752],'Ctrl+S must include the focused duration')
  assert.equal(await p.evaluate(()=>dirty),false)
  await duration.fill('1.7525')
  await saveKeys()
  assert.deepEqual(await saves(),[1752])
  assert.equal(await duration.inputValue(),'1.7525')
  assert(await duration.evaluate(el=>el===document.activeElement&&!el.checkValidity()))
  await click('save')
  assert.deepEqual(await saves(),[1752])
  assert.equal(await duration.inputValue(),'1.7525')
  assert.equal(await field('NumberOfSteps').inputValue(),'1752')
  await duration.press('Escape')
  assert.equal(await duration.inputValue(),'1.752')
  assert(await duration.evaluate(el=>el.checkValidity()))
  await p.evaluate(()=>{window.gate=null})
  await duration.fill('0.0001')
  await op('wf:single').click()
  assert.equal(await p.evaluate(()=>window.gate),null)
  assert.equal(await duration.inputValue(),'0.0001')
  await duration.blur()
  assert.equal(await duration.inputValue(),'1.752')
  assert.match(await p.locator('.toast').innerText(),/恢复原时长/)
  await p.locator('[data-wf-unit]').selectOption('1000')
  await duration.fill('')
  await saveKeys()
  assert.deepEqual(await saves(),[1752])
  await p.evaluate(()=>window.requestClose())
  assert.equal(await p.evaluate(()=>closedRequests),0)
  assert.equal(await duration.inputValue(),'')
  await duration.fill('0.002')
  await saveKeys()
  assert.deepEqual(await saves(),[1752,2000])
  await click('wf:undo')
  assert.equal(await field('NumberOfSteps').inputValue(),'1752')
  await click('wf:redo')
  assert.equal(await field('NumberOfSteps').inputValue(),'2000')
  await p.evaluate(()=>{window.holdSave=true})
  await duration.fill('0.004')
  await duration.press('Control+s')
  await p.waitForFunction(()=>typeof window.finishSave==='function')
  await duration.fill('0.005')
  await p.evaluate(()=>{window.holdSave=false;window.finishSave()})
  await p.waitForFunction(()=>!busy)
  assert.deepEqual(await saves(),[1752,2000,4000])
  assert.equal(await p.evaluate(()=>dirty),true)
  assert.equal(await duration.inputValue(),'0.005')
  await saveKeys()
  assert.deepEqual(await saves(),[1752,2000,4000,5000])
  assert.equal(await p.evaluate(()=>dirty),false)
  await duration.fill('0.0020005')
  await p.evaluate(()=>{
   // The native title bar moves focus to its close button before requestClose.
   const button=document.createElement('button')
   button.dataset.window='close'
   document.body.append(button)
   button.focus()
   void window.requestClose()
   button.remove()
  })
  assert.equal(await p.evaluate(()=>closedRequests),0)
  assert.equal(await duration.inputValue(),'0.0020005')
  await duration.fill('0.003')
  await p.evaluate(()=>{void window.requestClose()})
  await p.locator('.closePrompt [value="save"]').click()
  await p.waitForFunction(()=>!busy)
  assert.deepEqual(await saves(),[1752,2000,4000,5000,3000])
  assert.equal(await p.evaluate(()=>closedRequests),1)
  assert.deepEqual(await p.evaluate(()=>rejected),[])
  assert.deepEqual(errors,[])
  console.log('PASS retained controls, search and scroll, undo/redo, refresh, duration units, source, help, project isolation, preflight and focused save/close')
 }finally{await p.close()}
}
async function test(){
 const browser=await chromium.launch({headless:true,...(process.env.EDGE_PATH?{executablePath:process.env.EDGE_PATH}:{channel:'msedge'})})
 try{
  console.log('Offline Edge',browser.version(),'1180x710, 18 steps, 60 prior jobs, 208/204 fields, 12 samples per action')
  if(process.env.MOLNEST_BASE_UI)await exercise(browser,process.env.MOLNEST_BASE_UI,true)
  await exercise(browser,path.resolve(__dirname,'../ui'))
 }finally{await browser.close()}
}
test().catch(e=>{console.error(e);process.exitCode=1})

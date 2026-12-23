// Only mock queue replies. Drive the actual polling callback without waiting six seconds.
const assert=require('node:assert/strict')
const path=require('node:path')
const {pathToFileURL}=require('node:url')
const {chromium}=require('playwright')

async function run(browser){
 const p=await browser.newPage({offline:true,viewport:{width:1150,height:700},reducedMotion:'reduce'})
 p.setDefaultTimeout(5000)
 const errors=[]
 p.on('pageerror',e=>errors.push(e.message))
 await p.addInitScript(()=>{
  const schedule=window.setInterval
  window.setInterval=(fn,ms,...rest)=>ms===6000?(window.tick=fn,1):schedule(fn,ms,...rest)
  window.unexpected=[]
  window.report=n=>({name:'RDF',step:n,file:n+'.json',summary:'已核对',rows:[['核数',1,1]],notes:['演示'],plots:[]})
  const sample=id=>({id,kind:'compute',task:'Dynamics',module:'Forcite',name:id,status:'completed',jobDir:id,
   verification:[report(2)],steps:[{step:1,status:'completed',task:'Dynamics'}]})
  window.batch={...sample('batch'),kind:'research',module:'trajectory',batch:true,status:'running',
   batchTasks:[1,2,3].map(()=>({task:'RDF',parameters:{groupA:'All'}})),
   steps:[1,2,3].map(step=>({step,status:'completed',outputDocument:'mock.std'}))}
  window.rows=[sample('lead'),batch,...Array.from({length:12},(_,i)=>sample('job-'+i))]
  window.infoReply={waiting:0,maxCores:2,availableCores:8}
  window.__TAURI__={core:{invoke:async(cmd,{method,params}={})=>{
   if(cmd==='rpc'){
    if(method==='init')return {queueSnapshot:true,prefs:{recent:[]},keys:[],definitions:{groupModes:{All:['全体系']},catalog:{trajectory:{items:{RDF:['径向分布']}}}}}
    if(method==='environment'||method==='chemStatus')return {available:false}
    if(method==='officialCatalog')return {}
    if(method==='queueSnapshot')return structuredClone({jobs:rows,info:infoReply})
    if(method==='jobs')return structuredClone(rows)
    if(method==='queue'&&params.action==='info')return structuredClone(infoReply)
    if(method==='history'){
     if(window.historyOffline)throw Error('模拟项目记录读取失败')
     return structuredClone(rows.map(j=>({...j,reviewReasons:[],warnings:[],inputs:[],upstreamIds:[],downstreamIds:[]})))
    }
    if(method==='openResult'){window.opened=params;return}
   }
   unexpected.push([cmd,method])
   throw Error('Unexpected call '+cmd+' '+method)
  }}}
 })
 const ui=process.env.MOLNEST_QUEUE_UI||path.resolve(__dirname,'../ui')
 await p.goto(pathToFileURL(path.resolve(ui,'index.html')).href)
 await p.waitForFunction(()=>!busy)
 await p.evaluate(()=>{file='mock.molp'})
 await p.click('[data-op="goto:5"]')
 await p.waitForFunction(()=>!busy&&!!document.querySelector('.jobAnalysis'))
 const first=await p.evaluate(async()=>{
  window.at=()=>document.querySelectorAll('.jobAnalysis')[1]
  const active=at(),detail=active.querySelector('.mnVerify')
  document.querySelectorAll('.jobAnalysis>details').forEach(el=>el.open=true)
  detail.open=true
  const verify=detail.querySelector('summary')
  verify.scrollIntoView({block:'center'})
  verify.focus({preventScroll:true})
  const before=verify.getBoundingClientRect().top
  window.sameCard=document.querySelector('[data-job="job-8"]')
  batch.verification.unshift(report(1))
  batch.elapsedSeconds=120
  await tick()
  const after=at().querySelector('.mnVerify summary')
  return {kept:document.activeElement===after,shift:Math.abs(after.getBoundingClientRect().top-before),
   details:[...document.querySelectorAll('.mnVerify')].slice(0,2).map(x=>x.open),
   same:sameCard.isConnected,updated:document.querySelector('[data-job="batch"]').innerText.includes('2 分钟')}
 })
 console.log('Earlier nested report',first)
 assert.deepEqual(first.details,[false,true])
 assert(first.kept&&first.shift<1.1&&first.same&&first.updated)

 const move=await p.evaluate(async()=>{
  const target=at().querySelector('[data-op^="taResult:"]')
  target.focus()
  target.scrollIntoView({block:'center'})
  const before=target.getBoundingClientRect().top
  const head={...rows[0],id:'head',status:'running'}
  rows.unshift(head)
  batch.status='completed'
  infoReply.maxCores=4
  await tick()
  return {op:document.activeElement.dataset.op,shift:Math.abs(document.activeElement.getBoundingClientRect().top-before),
   max:document.querySelectorAll('.prop>.stat b')[1].textContent}
 })
 assert.equal(move.op,'taResult:2:2')
 assert(move.shift<1.1)
 assert.equal(move.max,'4')
 await p.keyboard.press('Enter')
 await p.waitForFunction(()=>!busy&&!!window.opened)
 assert.deepEqual(await p.evaluate(()=>opened),{id:'batch',kind:'model',index:1})

 const reading=await p.evaluate(async()=>{
  const card=()=>document.querySelector('[data-job="job-3"]')
  const reportPanel=()=>card().querySelector('.mnVerify[open]')
  card().querySelector('.mnVerify').open=true
  card().querySelector('.jobDetails').open=true
  card().querySelector('button[data-op=fold]').click()
  await new Promise(requestAnimationFrame)
  const side=document.querySelector('.prop [data-op="runInfo:8"]')
  side.focus()
  side.scrollIntoView({block:'center'})
  reportPanel().scrollIntoView({block:'start'})
  const top=reportPanel().getBoundingClientRect().top,right=side.getBoundingClientRect().top
  rows.find(j=>j.id==='job-3').verification.unshift(report(1))
  rows[0].summary='新进度'
  infoReply.blocked=true
  await tick()
  return {received:card().querySelectorAll('.mnVerify').length===2&&queueInfo.blocked,file:reportPanel()?.textContent.includes('2.json'),steps:card().querySelector('.jobDetails').open,
   fold:card().querySelector('button[data-op=fold]').ariaExpanded,
   leftShift:Math.abs(reportPanel()?.getBoundingClientRect().top-top),rightShift:Math.abs(document.activeElement.getBoundingClientRect().top-right),
   op:document.activeElement.dataset.op}
 })
 console.log('Independent reading positions',reading)
 assert(reading.received&&reading.file&&reading.steps&&reading.fold==='true')
 assert.equal(reading.op,'runInfo:8')
 assert(reading.leftShift<1.1&&reading.rightShift<1.1)
 // Free memory can change without a single job changing.
 const memory=await p.evaluate(async()=>{
  const mem=document.querySelector('.prop [data-queue-memory]')
  const changes=[]
  const watch=new MutationObserver(list=>changes.push(...list))
  watch.observe(document.querySelector('.content'),{childList:true,attributes:true,subtree:true})
  infoReply.freeMemory='12.34 GB'
  await tick()
  changes.push(...watch.takeRecords())
  watch.disconnect()
  return [mem.textContent,queueInfo.freeMemory,changes.length,changes[0]?.target===mem]
 })
 assert.deepEqual(memory,['12.34 GB','12.34 GB',1,true])
 // Selecting text for copy freezes changes only until the selection is released.
 const selection=await p.evaluate(async()=>{
  const selected=document.querySelector('[data-job="head"] .hint')
  window.getSelection().selectAllChildren(selected)
  const text=String(window.getSelection())
  rows[0].summary='选中后变化'
  await tick()
  const held=!!text&&String(window.getSelection())===text&&jobs[0].summary!==rows[0].summary
  window.getSelection().removeAllRanges()
  await tick()
  return {held,resumed:jobs[0].summary===rows[0].summary}
 })
 assert.deepEqual(selection,{held:true,resumed:true})
 // If the focused job leaves the selected filter, stay on the active filter
 // rather than transferring a keystroke to a different job at the same index.
 await p.click('[data-op="center:filter:active"]')
 await p.waitForFunction(()=>!busy)
 const fallback=await p.evaluate(async()=>{
  document.querySelector('[data-job="head"] .jobFile').focus()
  rows[0].status='completed'
  await tick()
  return [document.activeElement.dataset.op,document.querySelectorAll('[data-job]').length]
 })
 assert.deepEqual(fallback,['center:filter:active',0])
 // The external archive has independent user-controlled details.
 await p.evaluate(()=>{m.archive={records:[{id:'local',name:'归档',status:'completed',
  files:Array.from({length:7},(_,i)=>({type:'report',path:'report-'+i+'.txt'}))}]}})
 await p.click('[data-op="center:filter:project"]')
 await p.click('[data-op="archive:toggle:0"]')
 await p.waitForFunction(()=>!busy)
 assert(await p.evaluate(async()=>{
  const more=document.querySelector('.mnArchive .arcExtra')
  more.open=true
  const summary=more.querySelector('summary')
  summary.focus()
  rows[1].summary='更新记录'
  await tick()
  return more.isConnected&&more.open&&document.activeElement===summary
 }))
 // The queue gained "head" while the journal still shows the original rows.
 // Opening details and generating a question each refresh the history array
 // without replacing those buttons. Neither may change a button's destination.
 const show=async(op,title,warning)=>{
  await p.click('[data-op="'+op+'"]')
  const dialog=p.locator('dialog[open]')
  assert.equal(await dialog.locator('h2').textContent(),title)
  if(warning)assert.match(await dialog.innerText(),warning)
  await dialog.locator(title==='生成提问'?'#no':'#yes').click()
  await p.waitForFunction(()=>!busy)
 }
 await show('runInfo:2','任务详情 · job-0')
 await show('runInfo:3','任务详情 · job-1')
 await p.evaluate(()=>rows.unshift({...rows[0],id:'newer'}))
 await show('ask','生成提问')
 await show('runInfo:3','任务详情 · job-1')
 // After a queue refresh, Enter must still open the same record at its new index.
 await p.evaluate(async()=>{
  document.querySelector('.journal [data-op="runInfo:3"]').focus()
  await tick()
 })
 assert.equal(await p.evaluate(()=>document.activeElement.dataset.op),'runInfo:5')
 await p.keyboard.press('Enter')
 assert.equal(await p.locator('dialog[open] h2').textContent(),'任务详情 · job-1')
 await p.click('dialog[open] #yes')
 await p.waitForFunction(()=>!busy)
 await p.evaluate(()=>{window.historyOffline=true})
 await show('runInfo:5','操作未完成',/模拟项目记录读取失败/)
 await p.evaluate(()=>{window.historyOffline=false})
 await show('runInfo:5','任务详情 · job-1')
 await p.evaluate(()=>{rows=rows.filter(j=>j.id!=='job-1')})
 await show('runInfo:5','操作未完成',/刷新项目记录/)
 // The workbench history uses the same actions inside a separate disclosure.
 await p.click('aside [data-op="goto:4"]')
 await p.click('.wfPast summary')
 await p.evaluate(()=>rows.unshift({...rows[0],id:'latest'}))
 await show('runInfo:1','任务详情 · head')
 await show('runInfo:2','任务详情 · lead')
 assert.deepEqual(await p.evaluate(()=>unexpected),[])
 assert.deepEqual(errors,[])
 console.log('PASS queue',browser.version())
}

;(async()=>{
 const browser=await chromium.launch({headless:true,...(process.env.EDGE_PATH?{executablePath:process.env.EDGE_PATH}:{channel:'msedge'})})
 try{await run(browser)}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})


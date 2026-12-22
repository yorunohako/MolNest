// Real task-center controls in headless Edge. The bridge is in-memory only.
const assert=require('node:assert/strict')
const path=require('node:path')
const {pathToFileURL}=require('node:url')
const {chromium}=require('playwright')

function fixture(letter,name,types,kind='official'){
 const id=letter.repeat(16),jobDir='D:/Mock/'+name+'_Results/018_Dynamics'
 const step={step:1,id:'warm',base:'01-Dynamics',module:'Forcite',task:'Dynamics',status:'completed'}
 return {id,kind,jobDir,projectFile:'D:/Mock/'+name+'.molp',module:step.module,task:step.task,status:step.status,
  steps:[step],outputs:types.map(type=>{
   const file=step.base+(type==='structure'?'.xsd':'.xtd')
   return {type,step:1,stepId:step.id,key:'result/'+id+'/'+file,path:jobDir+'/'+file}
  })}
}
const single=fixture('a','短名',['structure','trajectory'])
single.logPath=single.jobDir+'/run.log'
single.stage='计算完成'
single.summary='LongDescription'.repeat(12)
single.verification=[{name:'动力学',summary:'已核验',rows:[],notes:[],plots:[]}]
single.projects=[{step:'01-Dynamics',path:single.jobDir+'/official.stp'}]
const multi=fixture('b','多步流程-'+ 'LongName'.repeat(9),['structure','trajectory'],'workflow')
multi.status='failed'
multi.canRetry=true
multi.logPath=multi.jobDir+'/run.log'
multi.steps.push({...multi.steps[0],id:'sample',step:2,base:'02-Dynamics'},
 {step:3,id:'rdf',base:'03-RDF',task:'RadialDistributionFunction',status:'failed'})
// The failed project's position must not change the index sent for the next eligible project.
multi.projects=[0,2,1].map(n=>({step:multi.steps[n].base,path:multi.jobDir+'/'+n+'/official.stp'}))
const packed=fixture('e','装填',['structure'],'pack')
packed.outputDocument=packed.outputs[0].path
const queued={...fixture('f','等待',[]),steps:[],status:'queued',queuePosition:1}
const removed={...single,id:'0'.repeat(16),outputs:[]}
const fixtures=[single,multi,fixture('c','仅轨迹',['trajectory']),
 {...fixture('d','仅结构',['structure']),logPath:'D:/Mock/run.log'},packed,queued,removed]

async function exercise(p){
 const errors=[]
 p.on('pageerror',e=>errors.push(e.message))
 p.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
 p.setDefaultTimeout(5000)
 await p.addInitScript(records=>{
  window.calls=[]
  window.__TAURI__={core:{invoke:async(cmd,{method,params})=>{
   if(cmd==='rpc'){
    if(method==='init')return {keys:[],prefs:{recent:[]},definitions:{catalog:{}}}
    if(method==='environment'||method==='chemStatus')return {available:false}
    if(method==='jobs')return structuredClone(records)
    if(method==='queue'&&params.action==='info')return {waiting:1,maxCores:1,availableCores:1}
    if(['openResult','log','flowFile'].includes(method)){
     calls.push([method,params])
     return method==='log'?'模拟日志':{}
    }
   }
   throw Error('Unexpected request '+cmd+' '+method)
  }}}
 },fixtures)
 await p.goto(pathToFileURL(path.resolve(__dirname,'../ui/index.html')).href)
 const idle=async()=>{
  await p.waitForFunction(()=>!busy||document.querySelector('dialog[open] h2')?.textContent==='操作未完成')
  assert.deepEqual(errors,[])
  assert.equal(await p.locator('dialog[open]').count(),0)
 }
 const card=j=>p.locator('[data-job="'+j.id+'"]')
 const button=(j,name)=>card(j).getByRole('button',{name,exact:true})
 await idle()
 await p.locator('aside [data-op="goto:5"]').click()
 await idle()
 const direct=button(single,'打开 MS 项目')
 assert.equal(await direct.getAttribute('title'),single.projects[0].step)
 await direct.click()
 await idle()
 const choose=button(multi,'打开 MS 项目')
 assert.equal(await choose.getAttribute('aria-haspopup'),'dialog')
 await choose.click()
 const choices=p.locator('dialog[open] .jobProjectList button')
 assert.deepEqual(await choices.allTextContents(),['01-Dynamics','02-Dynamics'])
 await p.keyboard.press('ArrowDown')
 await p.keyboard.press('Enter')
 await idle()
 await choose.click()
 await p.keyboard.press('Escape')
 await idle()
 await choose.click()
 await choices.first().click()
 await idle()
 await button(multi,'结果文件夹').click()
 await idle()
 await button(multi,'查看日志').click()
 assert.match(await p.locator('dialog[open]').innerText(),/模拟日志/)
 await p.locator('dialog #yes').click()
 await idle()
 for(const [job,name] of [[single,'使用末态结构'],[single,'使用轨迹'],[packed,'使用末态结构']]){
  await button(job,name).click()
  await p.locator('dialog[open] #no').click()
  await idle()
 }
 assert.deepEqual(await p.evaluate(()=>calls),[
  ['openResult',{id:single.id,kind:'project',index:0}],
  ['openResult',{id:multi.id,kind:'project',index:2}],
  ['openResult',{id:multi.id,kind:'project',index:0}],
  ['openResult',{id:multi.id,kind:'folder',index:0}],
  ['log',{id:multi.id}],
  ...[...single.outputs,...packed.outputs].map(o=>['flowFile',{key:o.key}])
 ])
 assert.equal(await card(queued).locator('.jobControls button').count(),3)
 assert.equal(await card(queued).locator('.jobManage').count(),0)
 console.log('PASS project selection, cancellation, file actions and structure/trajectory routing')
}

function measure(width){
 const work=document.querySelector('.work')
 // Render every variant at the same content width, including the removed record.
 localStorage.setItem(hiddenKey(jobs.at(-1).id),'1')
 work.innerHTML=jobs.map(jobCard).join('')
 const rect=e=>e.getBoundingClientRect()
 const cards=[...work.querySelectorAll('[data-job]')]
 // The card's indent can change at a container breakpoint. Size the action area itself.
 for(let pass=0;pass<2;pass++){
  const extra=rect(cards[0]).width-rect(cards[0].querySelector('.jobActions')).width
  for(const card of cards)card.style.width=(width+extra)+'px'
 }
 return cards.map(card=>{
  const area=rect(card.querySelector('.jobActions'))
  const overflow=[card,...card.querySelectorAll('.jobResults,.jobOutput,.jobControls,.jobActions,.jobFiles,.jobManage,button')]
   .some(e=>e.clientWidth&&e.scrollWidth>e.clientWidth)
  const buttons=el=>Array.from(el.querySelectorAll('button'),b=>{
   const {top,left,right,bottom,height}=rect(b)
   return {top,left,right,bottom,height,op:b.dataset.op,label:b.textContent,icon:!!b.querySelector('svg')}
  })
  const origin=rect(card).left
  const inset=e=>rect(e).left-origin+parseFloat(getComputedStyle(e).paddingLeft)
  const hints=[...card.querySelectorAll(':scope > .hint')]
  const text=document.createRange()
  text.selectNodeContents(hints.at(-1))
  const rules=card.querySelectorAll(':scope > .section,:scope > .mnVerify,.jobResults section')
  return {width:area.width,left:area.left,right:area.right,overflow,
   title:inset(card.querySelector('.taskTitle')),
   headings:Array.from(card.querySelectorAll(':scope > :is(details.jobDetails,details.mnVerify) > summary,:scope > .section > button'),inset),
   hints:hints.map(inset),lines:Array.from(text.getClientRects(),r=>r.left-origin),
   outer:parseFloat(getComputedStyle(card).borderBottomWidth),
   inner:Math.max(...Array.from(rules,e=>parseFloat(getComputedStyle(e).borderTopWidth))),
   rows:Array.from(card.querySelectorAll('.jobOutput'),buttons),
   files:buttons(card.querySelector('.jobFiles')),manage:card.querySelector('.jobManage')?buttons(card.querySelector('.jobManage')):[]}
 })
}
function verify(r,i,width,label){
 const j=fixtures[i],where=label+' / '+j.id
 assert.equal(r.width,width,where)
 assert.equal(r.overflow,false,'Horizontal overflow at '+where)
 assert.equal(r.title,0,'Task title indent at '+where)
 assert.ok(r.outer>=2&&r.outer>r.inner,'Task boundary must outweigh internal dividers at '+where)
 if(j===single){
  const indent=r.headings[0]
  assert.ok([8,16].includes(indent),'Disclosure indent at '+where)
  assert.deepEqual(r.headings,[indent,indent,indent],'Steps, verification and files at '+where)
  assert.deepEqual(r.hints,[2*indent,2*indent,2*indent],'Metadata, stage and summary at '+where)
  assert.ok(r.lines.length>1&&r.lines.every(x=>x===2*indent),'Wrapped summary indent at '+where)
 }
 const files=[...(j.projects?['打开 MS 项目']:[]),'结果文件夹',...(j.logPath?['查看日志']:[])]
 assert.deepEqual(r.files.map(b=>b.label),files,where)
 assert.ok(r.files.every(b=>b.icon),where)
 const manage=j===removed?['恢复记录','永久删除']:j===queued?[]:['从列表移除']
 assert.deepEqual(r.manage.map(b=>b.label),manage,where)
 assert.equal(r.rows.length,j.outputs.length,where)
 r.rows.forEach(([use,save,...extra],k)=>{
  const model=j.outputs[k].type==='structure'
  assert.equal(use.label,model?'使用末态结构':'使用轨迹',where)
  assert.equal(use.op,j===packed?'next:'+i:'outputUse:'+j.id+':'+k,where)
  assert.equal(save?.op,model?(j===packed?'result:'+i:'outputSave:'+j.id+':'+k):undefined,where)
  assert.equal(extra.length,0,where)
  assert.deepEqual([use.left,use.right],[r.rows[0][0].left,r.rows[0][0].right],'Misaligned use buttons at '+where)
 })
 const actions=[...r.files,...r.manage]
 const all=[...r.rows.flat(),...actions]
 for(const [k,b] of all.entries()){
  assert.ok(b.right>b.left&&b.height>0&&b.left>=r.left&&b.right<=r.right,'Button outside card at '+where)
  for(const a of all.slice(0,k))assert.ok(a.bottom<=b.top||a.right<=b.left,'Overlapping controls at '+where)
 }
 assert.equal(actions[0].left,r.left,where)
 if(width>=680){
  if(r.manage.length)assert.equal(actions.at(-1).right,r.right,where)
  for(const [k,b] of actions.entries()){
   assert.deepEqual([b.top,b.height],[actions[0].top,actions[0].height],where)
   if(k&&k<r.files.length)assert.ok(Math.abs(b.left-actions[k-1].right-8)<=1,'File button gap at '+where)
  }
 }
 if(width<=365){
  const tracks=Map.groupBy(actions,b=>b.top)
  for(const row of tracks.values()){
   assert.equal(row[0].left,r.left,where)
   assert.equal(row.at(-1).right,r.right,'Incomplete action row at '+where)
   if(row.length===2)assert.ok(Math.abs(row[1].left-row[0].right-8)<=1,where)
  }
 }
}

;(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.EDGE_PATH||'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'})
 try{
  const p=await browser.newPage({viewport:{width:1680,height:960},reducedMotion:'reduce'})
  await exercise(p)
  for(const size of [0,17]){
   if(size)await p.addStyleTag({content:'.runItem :is(.jobResults,.jobActions,.jobControls),.runItem :is(.jobResults,.jobActions,.jobControls) *{font-size:'+size+'px!important}'})
   for(const width of [750,680,580,480,365,290]){
    const label=width+'px / '+(size||'default')
    const results=await p.evaluate(measure,width)
    assert.equal(results.length,fixtures.length,label)
    results.forEach((r,i)=>verify(r,i,width,label))
    console.log('PASS',label)
   }
  }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})

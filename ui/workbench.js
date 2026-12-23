// Project workflow. A submitted ID belongs to history. Copies always receive a new ID.
Object.assign(officialTasks,{
 ElasticConstants:'弹性常数',Frequency:'声子与频率',BandStructure:'能带结构',DensityOfStates:'态密度',
 PartialDensityOfStates:'分波态密度',BandStructureAndDOS:'能带与态密度',ChargeDensity:'电荷密度',DensityDifference:'差分电荷密度',
 TSSearch:'过渡态搜索',TSOptimization:'过渡态优化',TSConfirmation:'过渡态确认',
 ElectronTransport:'电子输运',MinimumEnergyPath:'最小能量路径'
})
const flowUI=(()=>{
 const model=()=>m.workflow??={auto:true,steps:[]}
 const spec=s=>officialCatalog[s.module][s.task]
 const mod=k=>({DMol3:'DMol³',Analysis:'Forcite 分析'}[k]||k)
 const taskName=s=>s.task==='Dynamics'&&s.settings?.Ensemble3D?s.settings.Ensemble3D+' 动力学':officialTasks[s.task]||s.task||mod(s.module)
 const value=(s,k)=>s.settings[k]??flowParamLocal(s,k,spec(s).settings[k])?.default
 const fitIssue=s=>window.msFit?.problem(s.module,s.task,s.settings)||''
 const fitTask=(a,b)=>window.msFit?.task(a,b)
 function access(info){
  if(info?.state==='unsupported')throw Error(info.reason)
 }
 function fitControl(info,control){
  if(info?.state!=='unsupported')return control
  return '<span class="wfBlocked" aria-disabled="true"'+flowFitAttrs(info.reason,true)+'>'+control+'</span>'
 }
 function fitButton(op,text,cl,info,disabled=false){
  const lock=info?.state==='unsupported'
  const note=lock||info?.state==='unknown'?info.reason:''
  return fitControl(info,'<button data-op="'+esc(op)+'" class="'+cl+'"'+(lock||disabled?' disabled':'')+flowFitAttrs(note)+'>'+text+'</button>')
 }
 function runActions(rows,r){
  const failed=rows.find(row=>row.incompatible)
  const block=row=>row?.incompatible?{state:'unsupported',reason:'第 '+(row.index+1)+' 步 · '+row.incompatible}:null
  return fitButton('wf:single','▷　运行本步','soft',block(r),!r)+fitButton('wf:run','▶　运行流程 · '+rows.length+' 步','primary',block(failed),!rows.length)
 }
 const time=s=>s?.module==='Forcite'&&s.task==='Dynamics'?Number(value(s,'TimeStep'))*Number(value(s,'NumberOfSteps'))/1000:0
 const numbers=new Intl.NumberFormat('en-US',{maximumSignificantDigits:6})
 const fmt=n=>numbers.format(Number(n.toPrecision(6)))
 const refOf=o=>({key:o.key,...(o.hash?{hash:o.hash}:o.trajectoryStamp?{trajectoryStamp:o.trajectoryStamp}:{})})
 const xType=r=>/\.xtd$/i.test(r?.key||r?.path)?'trajectory':'structure'
 const kind=t=>t==='trajectory'?'轨迹':'结构'
 const type=s=>s.module==='Forcite'&&s.task==='Dynamics'&&[true,'Yes'].includes(s.settings.TrajectoryRestart)?'trajectory':spec(s).input
 const pathTask=s=>['TSSearch','TSConfirmation'].includes(s.task)
 const accepts=(s,t)=>type(s)==='both'||type(s)===t
 const tag=j=>base(j.jobDir||'').match(/^(\d+)_/)?.[1]
 const number=j=>tag(j)?' #'+tag(j):''
 const byDate=()=>[...projectRuns].sort((a,b)=>String(b.submittedAt||'').localeCompare(a.submittedAt||'')||Number(tag(b))-Number(tag(a)))
 const label=j=>j.batch?jobLabel(j):j.kind==='pack'?'分子装填':j.kind==='workflow'&&j.parameters?.tasks?.length>1?'组合计算 · '+j.parameters.tasks.length+' 步':taskName(j.parameters?.tasks?.[0]||j.steps?.[0]||{})||j.name||j.module
 const recorded=j=>j.kind==='workflow'?[...j.parameters?.tasks||[],...j.steps||[]].map(s=>s.id).filter(Boolean):[]
 let owner,current='',pending=null,locator=false,submitted=new Set(),undo=[],redo=[]
 function ensure(){
  if(owner!==m){owner=m;current='';pending=null;locator=false;submitted=new Set();undo=[];redo=[]}
  const count=submitted.size
  for(const j of projectRuns)for(const id of recorded(j))submitted.add(id)
  // A refresh can promote a draft without going through run() in this window.
  if(count!==submitted.size){undo=[];redo=[]}
  return model().steps.filter(s=>!submitted.has(s.id))
 }
 const sourceMode=s=>s.source?.step?'绑定上游':s.source?'手动指定':model().auto?'自动继承':'手动选择'
 function historySources(){
  return byDate().filter(j=>!removedJob(j)).flatMap(j=>[...j.outputs||[]].reverse().map(o=>({
   ref:refOf(o),type:o.type,job:j,stepId:o.stepId,step:o.step,
   title:(j.kind==='pack'?'分子装填':o.task?taskName(j.parameters?.tasks?.find(s=>o.stepId&&s.id===o.stepId)||o):label(j))+
    (o.type==='trajectory'?' · 轨迹':o.task==='GeometryOptimization'||o.task==='Dynamics'?' · 末态':' · 结构')+number(j)+(o.step?' · 第 '+o.step+' 步':'')
  })))
 }
 function plan(list=ensure()){
  const prior=[],past=historySources(),rows=[]
  if(m.input)past.push({ref:refOf(m.input),type:'structure',title:nameOf(m.input.key)+' · 项目输入'})
  for(const [i,s] of list.entries()){
   const required=type(s),allowed=r=>required==='both'||required===r.type
   let opts=pathTask(s)?[]:[...prior,...past].filter(allowed)
   // Select the trajectory for analysis and the final structure for the next simulation.
   if(required==='both'){
    const preferred=s.module==='Analysis'?'trajectory':'structure'
    for(let n=1;n<opts.length;n++){
     const a=opts[n-1],b=opts[n]
     if(b.type===preferred&&a.type!==preferred&&(b.ref.step&&b.ref.step===a.ref.step||b.job&&b.job===a.job&&a.stepId===b.stepId&&a.step===b.step)){
      opts[n-1]=b;opts[n]=a
     }
    }
   }
   // A draft reference is an ID. The engine decides which of its products is consumed.
   const candidates=new Set()
   opts=opts.filter(o=>!o.ref.step||(!candidates.has(o.ref.step)&&candidates.add(o.ref.step)))
   let pick,error='',waiting=''
   if(s.source?.step){
    pick=opts.find(o=>(o.ref.step||o.stepId)===s.source.step)
    if(!pick){
     const job=projectRuns.find(j=>recorded(j).includes(s.source.step))
     const producer=job?.parameters?.tasks?.find(t=>t.id===s.source.step)
     if(job&&producer&&!removableJob(job)){
      waiting='等待 '+taskName(producer)+number(job)+' · '+(statusLabels[job.status]||job.status)
      error='上游未完成，请在结束后刷新'
     }else error='指定的上游未完成、顺序有误或输出类型不匹配'
    }
   }else if(s.source){
    const t=xType(s.source),key=s.source.key
    const found=key&&past.find(o=>o.ref.key===key)
    pick={...found,ref:s.source,type:t,title:found?.title||(key?nameOf(key):base(s.source.path))+' · '+kind(t)}
    if(!allowed(pick))error='输入类型与任务不匹配'
   }else if(model().auto){
    pick=opts[0]
    if(historyError&&!pick?.ref.step)error='无法核对历史记录，请刷新后重试'
   }
   if(!pick&&!error)error=pathTask(s)?'请指定反应路径 XTD':type(s)==='trajectory'?'请选择 XTD 轨迹及同名 TRJ':'请选择本步输入'
   const fields=flowParamError(s,officialCatalog)
   if(!error&&s.module==='Sorption'){
    if(!s.guests.length)error='请添加吸附质'
    else if(s.guests.some(g=>gFields[s.task].some(k=>!(g[k]>0)||k==='loading'&&!Number.isInteger(g[k]))||g.startKPa>=g.endKPa&&g.startKPa!=null))error='请检查吸附质分子数或逸度范围'
   }
   const incompatible=fitIssue(s)
   rows.push({s,pick,opts,waiting,incompatible,error:incompatible||error||fields||'',index:i})
   const d=spec(s),out=[]
   const add=t=>out.push({ref:{step:s.id},type:t,title:taskName(s)+' · '+(t==='trajectory'?'轨迹':'末态')+'（第 '+(i+1)+' 步）'})
   if(d.trajectory||d.trajectoryForXtd&&pick?.type==='trajectory')add('trajectory')
   if(d.structure)add('structure')
   prior.unshift(...out)
  }
  return rows
 }
 // A fresh project opens its first draft. Explicitly returning to Add clears selection.
 function chosen(rows){return current===null?undefined:rows.find(r=>r.s.id===current)||rows[0]}
 function selected(steps=ensure()){
  return current===null?undefined:steps.find(s=>s.id===current)||steps[0]
 }
 // Only drafts are editable. Keep the original submitted objects in their slots.
 const snapshot=()=>({auto:model().auto,current,pending,steps:model().steps.map(s=>submitted.has(s.id)?s:structuredClone(s))})
 const stepTitle=(s,i)=>'第 '+(i+1)+' 步 · '+taskName(s)
 function checkpoint(title,detail='',editId,state=snapshot()){
  const entry={state,title,detail,editId}
  undo.push(entry)
  if(undo.length>40)undo.shift()
  redo=[]
  return entry
 }
 function transfer(key,count=1){
  const [from,to]=key==='undo'?[undo,redo]:[redo,undo]
  if(!Number.isInteger(count)||count<1||count>from.length)return
  const originalInput=m.input
  let state=snapshot()
  for(let i=0;i<count;i++){
   const entry=from.pop(),inverse={...entry,state}
   // Only a library attachment owns the project input. A later independent
   // host selection supersedes that change, including on the reverse trip.
   if(entry.inputChange){
    const {expected,restore}=entry.inputChange
    if(m.input===expected){
     m.input=restore
     inverse.inputChange={expected:restore,restore:expected}
    }else delete inverse.inputChange
   }
   to.push(inverse)
   state=entry.state
  }
  Object.assign(model(),{auto:state.auto,steps:state.steps})
  current=state.current
  pending=state.pending
  commit()
  if(m.input!==originalInput&&m.input&&!info[m.input.key])return checkRestoredInput(m.input)
  return true
 }
 // Re-entering the workbench inspects only the new references. Check the
 // final restored input once, without replacing its saved fingerprint.
 async function checkRestoredInput(ref){
  const project=m
  try{
   const [item]=await rpc('inspect',{keys:[ref.key]})
   if(m===project&&m.input===ref){
    info[ref.key]=item
    if(bad(ref))toast('已恢复输入引用，请核对 '+base(ref.key)+' · '+bad(ref))
   }
  }catch(e){
   if(m===project&&m.input===ref)toast('已恢复输入引用，未能核对文件 · '+e.message)
  }
  return true
 }
 function editDetails(entry,after){
  if(!entry.editId)return entry.detail
  const before=entry.state.steps.find(s=>s.id===entry.editId)
  const next=after.steps.find(s=>s.id===entry.editId)
  const diffs=[]
  for(const k of new Set([...Object.keys(before.settings),...Object.keys(next.settings)])){
   if(Object.is(before.settings[k],next.settings[k]))continue
   const d=spec(before).settings[k]
   const {label,unit}=flowParamMeta(before,k,d||{})
   const show=v=>v===undefined?'未指定':v===''?'未填完整':v+(unit?' '+unit:'')
   diffs.push(label+'　'+show(before.settings[k])+' → '+show(next.settings[k]))
  }
  before.guests?.forEach((g,i)=>{
   for(const k of gFields[before.task]||[]){
    const v=next.guests[i][k]
    if(g[k]!==v)diffs.push(nameOf(g.inputDocument)+' · '+gLabel[k]+'　'+g[k]+' → '+v)
   }
  })
  return diffs.join('\n')
 }
 async function editHistory(){
  if(!undo.length)return
  const entries=undo.slice().reverse()
  const items=entries.map((entry,i)=>{
   const details=editDetails(entry,i?entries[i-1].state:model())
   return '<button data-wf-undo-count="'+(i+1)+'"><span><b>'+esc(entry.title)+'</b>'+
    (details?'<small>'+esc(details)+'</small>':'')+'</span><em>撤销 '+(i+1)+' 项</em></button>'
  })
  const done=ask('撤销历史',hint('从最近一次修改开始，连同所选项一起撤销。可按 Ctrl+Y 逐项重做。')+
   '<div class="wfUndoList">'+items.join('')+'</div>','取消','')
  const list=dialog.querySelector('.wfUndoList')
  let count=0
  list.onclick=e=>{
   const b=e.target.closest('[data-wf-undo-count]')
   if(b){count=Number(b.dataset.wfUndoCount);dialog.close()}
  }
  list.onkeydown=e=>{
   const b=e.target
   if(!['ArrowUp','ArrowDown','Home','End'].includes(e.key))return
   e.preventDefault()
   const next={ArrowUp:b.previousElementSibling,ArrowDown:b.nextElementSibling,Home:list.firstElementChild,End:list.lastElementChild}[e.key]
   next?.focus()
  }
  await done
  if(!count||owner!==m||staleList())return
  ensure()
  if(entries[0]!==undo.at(-1))return
  await transfer('undo',count)
  $('.wfTools [data-op="wf:redo"]')?.focus({preventScroll:true})
 }
 function repaint(reset=false,rows){
  if(!display||display.owner!==m||display.runs!==projectRuns||display.error!==historyError||
    display.catalog!==officialCatalog||display.env!==env||locator||!$('.wfOverview'))draw(false)
  else refreshEditor(rows||plan())
  if(reset)$('.wfCurrent')?.scrollIntoView({block:'nearest'})
 }
 // A question or a cancelled preflight can refresh history while the old list
 // is still on screen. Never apply a positional action to its new neighbour.
 function staleList(){
  if(!display||display.runs===projectRuns)return false
  const list=ensure()
  if(display.rows.length===list.length&&display.rows.every((a,i)=>a.s.id===list[i].id))return false
  draw(false)
  toast('项目记录有变化，已刷新待运行步骤。请重新选择。')
  return true
 }
 function commit(reset=true){window.mnContinuity?.before('wf',{rows:display?.rows});changed();repaint(reset)}
 function build(module,task,settings={},source=null,guests=[]){
  const d=officialCatalog[module][task].settings
  const defaults={}
  if(d.Quality&&['Forcite','Sorption'].includes(module))defaults.Quality=m.quality
  if(d.CurrentForcefield)defaults.CurrentForcefield=m.forcefield
  for(const k of Object.keys(settings))if(!Object.hasOwn(d,k))throw Error('旧设置 '+k+' 不在此任务目录中，请手动核对。')
  return {id:crypto.randomUUID(),module,task,settings:{...defaults,...settings},source,guests}
 }
 function append(steps){
  const start=ensure().length
  checkpoint(steps.length===1?'添加'+stepTitle(steps[0],start):'添加 '+steps.length+' 个步骤',
   steps.length===1?mod(steps[0].module):steps.map((s,i)=>stepTitle(s,start+i)).join('\n'))
  if(pending&&!steps[0].source){steps[0].source=pending;pending=null}
  current=steps[0].id;model().steps.push(...steps);commit()
 }
 function unavailable(list){
  if(historyError&&file)throw Error('请先刷新项目记录，防止重复提交。')
  if(!list.length)throw Error('请添加待运行步骤。')
 }
 const gFields={Locate:['loading'],FixedLoading:['loading'],FixedPressure:['fugacity'],AdsorptionIsotherm:['startKPa','endKPa'],HenryConstant:[]}
 const gLabel={loading:'分子数',fugacity:'逸度 (kPa)',startKPa:'起始逸度 (kPa)',endKPa:'终止逸度 (kPa)'}
 function guests(s){
  if(s.module!=='Sorption')return ''
  return '<div class="wfGuests">'+bar('<b>吸附质</b>',btn('wf:guest','＋ 添加分子','push soft'))+s.guests.map((g,i)=>bar('<span class="clip">'+esc(nameOf(g.inputDocument))+'</span>',
   ...gFields[s.task].map(k=>`<label>${gLabel[k]}<input type="number" data-wg="${i}" data-field="${k}" class="val" min="0" step="${k==='loading'?1:'any'}" value="${esc(g[k])}"></label>`),btn('wf:dropGuest:'+i,'移除','push'))).join('')+'</div>'
 }
 function rail(rows){
  const past=byDate().filter(j=>!removedJob(j))
  const outcome=j=>j.verification?.at(-1)?.rows?.some(([k,,v])=>k==='几何收敛'&&v==='已收敛')?'已收敛':'已完成'
  const item=j=>runInfoButton(j,projectRuns.indexOf(j),`<span><b>${esc(label(j)+number(j))}</b><small>${esc((j.status==='completed'?outcome(j):j.batch&&j.partial?'部分完成':statusLabels[j.status]||j.status)+(j.validity==='review'?' · 需复核':''))}</small></span>${ic(9,13)}`,'wfHistory')+(j.kind==='workflow'&&removableJob(j)&&recorded(j).some(id=>model().steps.some(s=>s.id===id))?
   btn('wf:reuse:'+j.id,j.status==='completed'?'复制为草稿':'继续未完成步骤','wfReuse'):'')
  return `<section class="wfRail" aria-label="计算步骤">
   <div class="wfRailTitle"><h2>计算步骤</h2><small>${rows.length}</small></div>
   <div class="wfAdd">${btn('wf:add','＋ 添加','soft')+btn('wf:combo',ic(1,14)+'组合','soft')}</div>
   <div class="wfList" aria-label="待运行步骤"><div class="wfDrafts">${display.items.join('')||hint('添加计算或选择常用组合。')}</div>
    ${past.length?'<details class="wfPast"><summary>项目记录 <small>'+past.length+'</small>'+ic(9,14)+'</summary>'+past.map(item).join('')+'</details>':''}
   </div>
   <div class="wfRailEnd"><div class="wfMode"><b>结果继承</b><div role="group" aria-label="结果继承">${['auto','manual'].map((k,i)=>'<button data-op="wf:'+k+'" aria-pressed="'+(model().auto===!i)+'">'+(i?'手动':'自动')+'</button>').join('')}</div></div>
   <p>${model().auto?'沿用前面最近的兼容结果':'每一步单独指定输入来源'}</p></div>
  </section>`
 }
 function stepItem({s,error,index:i,pick,incompatible},count){
  const name=taskName(s),ps=time(s)
  const removeLabel=esc('删除第 '+(i+1)+' 步 · '+name)
  const description=ps?fmt(ps)+' ps · '+mod(s.module):mod(s.module)+(pick?.type==='trajectory'?' · 轨迹':'')
  return `<div class="wfStep" data-wf-index="${i}" data-wf-id="${esc(s.id)}">
    <button class="wfPick" data-op="wf:pick:${i}" ${incompatible?'data-ms-reason="'+esc(incompatible)+'"':''} title="${esc([name,description,error].filter(Boolean).join(' · '))}"><i class="${error?'wfAlert':''}">${error?'!':i+1}</i><span><b>${esc(name)}</b><small>${esc(description)}</small></span></button>
    ${flowStepHelp(s)}
    <button class="wfRemove" data-op="wf:remove:${i}" aria-label="${removeLabel}" title="${removeLabel}"><svg aria-hidden="true" width="11" height="11" viewBox="0 0 16 16"><circle cx="8" cy="8" r="8" fill="currentColor"/><path d="M4 8h8" stroke="white" stroke-width="2.2" stroke-linecap="round"/></svg></button>
    <div>${['up','down'].map((op,k)=>'<button aria-label="'+(k?'下移':'上移')+'" data-op="wf:'+op+':'+i+'" '+((k?i===count-1:i===0)?'disabled':'')+'>'+ic(9,15)+'</button>').join('')}</div></div>`
 }
 function duration(s){
  const blocked=['NumberOfSteps','TimeStep'].map(k=>flowParamStatus(s,k)).find(f=>f?.state==='unsupported')
  return '<div class="wfDuration"'+flowFitAttrs(blocked?.reason,!!blocked)+'><input '+(blocked?'disabled ':'')+'title="修改模拟时长可反算总步数" aria-label="模拟时长" required type="number" step="any" data-wf-duration><select aria-label="时长单位" data-wf-unit><option value="1">ps</option><option value="1000">ns</option><option value="0.001">fs</option></select></div>'+
   '<div class="wfTicks"></div>'+bar('<small>0</small>','<small class="push" data-wf-time></small>')+'<p class="hint" data-wf-stride></p>'
 }
 function showDuration(s,restore){
  const dur=time(s)
  if(!(dur>0))return
  const unit=$('[data-wf-unit]'),box=$('[data-wf-duration]')
  if(restore)unit.value=restore
  const n=Number((dur/Number(unit.value)).toPrecision(13))
  if(!box.dataset.pendingUnit&&box.valueAsNumber!==n)box.value=n
  const stride=Number(value(s,'TrajectoryFrequency'))*Number(value(s,'TimeStep'))/1000
  setText('[data-wf-time]',fmt(dur)+' ps')
  setText('[data-wf-stride]',stride>dur?'保存间隔超过模拟时长，请核对轨迹输出。':stride?'每 '+fmt(stride)+' ps 保存一次轨迹':'请核对轨迹保存设置')
 }
 function clearDurationError(box){
  box.setCustomValidity('')
  box.removeAttribute('aria-invalid')
 }
 // Ctrl+S and native window close do not blur a focused number field.
 // Only convert an actual edit, never the rounded value shown by the preview.
 function commitActive(focus=true){
  const box=$('[data-wf-duration]')
  if(!box?.dataset.pendingUnit)return true
  if(staleList())return false
  const s=selected(),unit=Number(box.dataset.pendingUnit)
  const dt=Number(value(s,'TimeStep')),raw=box.valueAsNumber*unit*1000/dt,n=Math.round(raw)
  if(!Number.isSafeInteger(n)||n<1||n>2e9||Math.abs(raw-n)>Math.max(1e-9,4*n*Number.EPSILON)){
   const reason='模拟时长须能由时间步长整除，步数为 1 至 20 亿。请修改或按 Esc 恢复原时长。'
   box.setCustomValidity(reason)
   box.setAttribute('aria-invalid','true')
   toast(reason)
   if(focus)box.focus()
   return false
  }
  clearDurationError(box)
  delete box.dataset.pendingUnit
  if(n!==Number(value(s,'NumberOfSteps'))){
   const field=$('[data-flow-setting="NumberOfSteps"]')
   field.value=n
   if(!input(field))return false
   delete field.dataset.snapshot
  }
  return true
 }
 function updateDuration(t,cancel=false){
  if(!t.isConnected||staleList())return
  const unit=$('[data-wf-unit]'),box=$('[data-wf-duration]')
  if(cancel){
   delete box.dataset.pendingUnit
   clearDurationError(box)
  }else if(box.dataset.pendingUnit){
   unit.value=box.dataset.pendingUnit
   return commitActive(false)
  }
  showDuration(selected())
 }
 function overviewParts(rows,r){
  const dyn=rows.filter(a=>time(a.s)>0),ps=dyn.reduce((n,a)=>n+time(a.s),0)
  const next=r?rows.filter(a=>a.pick?.ref.step===r.s.id):[]
  const dur=time(r?.s)
  const issues=rows.filter(a=>a.error)
  return {
   totals:`<div class="wfTotal"><span><b>${rows.length}</b> 步待运行</span>${ps?'<span>合计 <b>'+fmt(ps)+'</b> ps</span>':''}</div>
   ${ps?'<div class="wfProgress" title="各段模拟时长占比">'+dyn.map(a=>'<span style="flex:'+time(a.s)+'"></span>').join('')+'</div><small>'+esc(dyn.length>3?'共 '+dyn.length+' 段动力学 · 时长占比':dyn.map(a=>taskName(a.s)+' '+fmt(time(a.s))+' ps').join('　'))+'</small>':''}`,
   preview:r?`<h3>本步预览</h3><div class="wfCard">${dur>0?'模拟时长'+duration(r.s):row('模块',mod(r.s.module))+row('已指定参数',Object.keys(r.s.settings).length+' 项')+hint(spec(r.s).structure?'输出结构须经核验后使用':spec(r.s).trajectory?'输出轨迹须经核验后使用':'结果请查阅原生输出')}</div>`:hint('运行前可逐步检查来源、参数和输出。'),
   links:r?`<h3>取自</h3>${btn('wf:source',ic(3,17)+'<span>'+esc(r.pick?.title||r.waiting||'指定输入')+'</span>'+ic(9,14),'wfLink')}
   ${next.length?'<h3>用于</h3>'+next.map(a=>btn('wf:pick:'+a.index,ic(4,17)+'<span>'+esc(taskName(a.s)+' · '+kind(a.pick.type))+'</span>'+ic(9,14),'wfLink')).join(''):''}`:'',
   issues:(historyError?warn(historyError):'')+issues.map(a=>btn('wf:pick:'+a.index,'第 '+(a.index+1)+' 步 · '+esc(a.error),'wfIssue')).join('')
  }
 }
 function summary(parts){
  const block=k=>'<div data-overview="'+k+'">'+parts[k]+'</div>'
  return `<div class="wfOverview">${bar('<h2>流程概览</h2>',btn('wf:refresh','刷新','push'))}
   ${block('totals')}
   ${m.archive?.records?.length?'<div class="wfCard">'+bar('<b>外部记录 · 只读</b>',btn('currentJobs','查看','push'))+hint(m.archive.records.filter(x=>x.status==='completed'&&!x.unavailable).length+' 条已完成 · 与待运行步骤分开记录')+'<div data-segment-overview></div></div>':''}
   ${block('preview')+block('links')+block('issues')}
   ${select('logMode','日志方式',m.logMode,logOpts)}</div>`
 }
 function intro(){
  const latest=historySources()[0]
  return `<div class="wfIntro"><h1 tabindex="-1">${latest&&current!==null?'继续这个项目':'添加计算步骤'}</h1>
   ${pending?hint('已指定下一步输入 · '+nameOf(pending.key||pending.path)):latest?hint('最近可用结果 · '+latest.title):hint(m.input?'项目输入 · '+nameOf(m.input.key):'可先添加任务，再选择结构或轨迹。')}
   <div class="wfStart">${[['Forcite','GeometryOptimization'],['Forcite','Dynamics'],['DMol3','GeometryOptimization'],['CASTEP','Energy']].map(([a,b])=>fitButton('wf:quick:'+a+':'+b,'<span><small>'+mod(a)+'</small><b>'+officialTasks[b]+'</b></span>'+ic(9,15),'',fitTask(a,b))).join('')}</div>
   ${bar(btn('wf:add','＋ 添加计算','primary'),btn('wf:combo','常用组合','soft'))}</div>`
 }
 function editor(r,cached=false){
  const s=r?.s
  const legacy=(m.choices[m.module]?.length||m.official?.task||m.module==='Sorption'&&m.adsorption.guest)&&!model().steps.length
  const tools=`<button data-op="wf:undo" title="撤销（Ctrl+Z） · 长按或右键查看历史" aria-keyshortcuts="Control+z Alt+ArrowDown" ${undo.length?'':'disabled'}>撤销</button>
   <button data-op="wf:history" class="wfHistoryMenu" aria-haspopup="dialog" aria-label="查看撤销历史" title="撤销历史（Alt+↓）" aria-keyshortcuts="Alt+ArrowDown" ${undo.length?'':'disabled'}>${ic(9,13)}</button>
   <button data-op="wf:redo" title="重做（Ctrl+Y）" aria-keyshortcuts="Control+y Control+Shift+z" ${redo.length?'':'disabled'}>重做</button>`
  const status=s&&fitTask(s.module,s.task)
  const center=s?`<div class="wfEditor">
   <div class="wfHead"><div class="wfTitle">${backButton('wf:back','返回添加计算步骤')}<div><h1>${esc(taskName(s))}</h1><small>${esc(mod(s.module))}　/　第 ${r.index+1} 步</small></div></div>
    <div class="wfTools">${tools}<span class="sep"></span>${fitButton('wf:dup','复制','',status)+btn('wf:remove','移除')}</div></div>
   <div class="wfConflict warning" ${r.incompatible?'':'hidden'}>${esc(r.incompatible)}</div>${status?.state==='unknown'?hint(status.reason):''}
   <button class="wfSource" data-op="wf:source">${ic(3,23)}<span><small>输入${r.pick?kind(r.pick.type):''} · ${sourceMode(s)}</small><b>${esc(r.pick?.title||r.waiting||'选择来源')}</b></span>更换 ⇄</button>
   ${spec(s).inputNote?hint(spec(s).inputNote):''}${guests(s)}${cached?'<div data-fields></div>':flowParams(s,officialCatalog)}${fitButton('wf:json','编辑本步 JSON','wfLegacy',status)}</div>`:intro()+'<div class="wfTools wfEmptyTools">'+tools+'</div>'
  return center+(legacy?btn('wf:legacy','从旧版设置添加计算…','wfLegacy'):'')
 }
 let display
 function view(){
  display=null
  if(locator)return adsorptionView(3)
  const rows=plan(),r=chosen(rows)
  display={owner:m,runs:projectRuns,error:historyError,env,catalog:officialCatalog,auto:model().auto,fields:new Map(),
   rows,r,items:rows.map(a=>stepItem(a,rows.length)),parts:overviewParts(rows,r),actions:runActions(rows,r)}
  return [editor(r),rail(rows)+'<section class="wfInspector" aria-label="流程概览">'+summary(display.parts)+'</section>',display.actions]
 }
 // Page state belongs to a project object, never to the saved calculation parameters.
 const screenState=new WeakMap()
 function remember(){
  if(page!==4||display?.owner!==m)display=null
  const rail=$('.wfRail')
  if(!rail||owner!==m)return
  const pageState=screenState.get(m)||{editors:new Map()}
  pageState.top=$('.wfList').scrollTop
  pageState.history=$('.wfPast')?.open||false
  const input=$('.flowParams')
  if(input){
   const id=input.dataset.fpOwner
   pageState.editors.delete(id)
   pageState.editors.set(id,{
    top:$('.work').scrollTop,side:$('.wfInspector').scrollTop,unit:$('[data-wf-unit]')?.value,
    query:$('#flowSearch')?.value||'',modified:input.querySelector('.fpModified')?.getAttribute('aria-pressed')==='true',searchTop:input.dataset.fpScroll,
    sections:[...input.querySelectorAll('details')].map(el=>[el.open,el.dataset.fpOpen])
   })
   if(pageState.editors.size>48)pageState.editors.delete(pageState.editors.keys().next().value)
  }
  screenState.set(m,pageState)
 }
 function mount(){
  if(locator||!display)return
  const state=screenState.get(m)
  const past=$('.wfPast'),list=$('.wfList')
  const overview=$('[data-segment-overview]')
  if(overview&&m.segmentResultId&&file)showSegmentOverview(overview)
  if(past&&state)past.open=state.history
  markCurrent(display.r)
  restoreEditor(display.r)
  list.scrollTop=state?.top||0
  $('footer .number').innerHTML='<label class="wfCores">核心数<input class="val" data-key="cores" type="number" min="1" max="256" step="1" value="'+esc(m.cores)+'"></label>'
 }
 function restoreEditor(r,cached=false){
  const input=$('.flowParams')
  const saved=screenState.get(m)?.editors.get(input?.dataset.fpOwner)
  if(input&&saved&&!cached){
   if((saved.query||saved.modified)&&$('#flowSearch')){
    if(saved.modified)input.querySelector('.fpModified')?.setAttribute('aria-pressed','true')
    $('#flowSearch').value=saved.query
    if(saved.searchTop!=null)input.dataset.fpScroll=saved.searchTop
    flowParamFilter(input,saved.query)
   }
   input.querySelectorAll('details').forEach((el,i)=>{
    const prior=saved.sections[i]
    if(!prior)return
    el.open=prior[0]
    if(prior[1]!==undefined)el.dataset.fpOpen=prior[1]
   })
  }
  if(input){
   // Keep only the current form and the two last visited. A new view (including
   // a project, catalog or MS connection change) discards all detached nodes.
   const {fields}=display,s=r.s
   fields.delete(s.id)
   fields.set(s.id,{input,spec:spec(s),settings:{...s.settings}})
   if(fields.size>3)fields.delete(fields.keys().next().value)
   showDuration(s,saved?.unit||'1')
  }
  $('.work').scrollTop=saved?.top||0
  $('.wfInspector').scrollTop=saved?.side||0
 }
 function markCurrent(r){
  const prev=$('.wfCurrent'),next=r&&$('.wfDrafts').children[r.index]
  if(prev===next)return
  prev?.classList.remove('wfCurrent')
  prev?.querySelector('.wfPick').removeAttribute('aria-current')
  next?.classList.add('wfCurrent')
  next?.querySelector('.wfPick').setAttribute('aria-current','step')
 }
 function syncRail(rows,r,typing){
  const list=$('.wfDrafts'),old=display.items
  const items=rows.map((a,i)=>{
   const before=display.rows[i]
   if(typing&&a!==r&&a.s===before?.s&&a.error===before.error&&a.incompatible===before.incompatible&&a.pick?.type===before.pick?.type)return old[i]
   return stepItem(a,rows.length)
  })
  if(old.length!==items.length){
   list.innerHTML=items.join('')||hint('添加计算或选择常用组合。')
   $('.wfRailTitle small').textContent=rows.length
  }else items.forEach((html,i)=>{if(html!==old[i])list.children[i].outerHTML=html})
  if(display.auto!==model().auto){
   display.auto=model().auto
   for(const b of document.querySelectorAll('.wfMode button'))b.setAttribute('aria-pressed',String((b.dataset.op==='wf:auto')===display.auto))
   $('.wfRailEnd p').textContent=display.auto?'沿用前面最近的兼容结果':'每一步单独指定输入来源'
  }
  display.items=items
  markCurrent(r)
 }
 function syncPanels(rows,r,typing=false){
  syncRail(rows,r,typing)
  const parts=overviewParts(rows,r)
  for(const key in parts)if(display.parts[key]!==parts[key])$('[data-overview="'+key+'"]').innerHTML=parts[key]
  if(display.r?.s.id===r?.s.id)showDuration(r?.s)
  const actions=runActions(rows,r)
  if(actions!==display.actions){
   const single=$('footer [data-op="wf:single"]'),all=$('footer [data-op="wf:run"]')
   ;(single.closest('.wfBlocked')||single).outerHTML=actions
   ;(all.closest('.wfBlocked')||all).remove()
  }
  Object.assign(display,{parts,actions,rows,r})
 }
 function setText(selector,text){
  const el=$(selector)
  if(el.textContent!==text)el.textContent=text
 }
 function syncHeader(r){
  setText('.wfHead h1',taskName(r.s))
  setText('.wfTitle small',mod(r.s.module)+'　/　第 '+(r.index+1)+' 步')
  setText('.wfConflict',r.incompatible)
  if($('.wfConflict').hidden!==!r.incompatible)$('.wfConflict').hidden=!r.incompatible
  setText('.wfSource b',r.pick?.title||r.waiting||'选择来源')
  setText('.wfSource small','输入'+(r.pick?kind(r.pick.type):'')+' · '+sourceMode(r.s))
  const back=$('[data-op="wf:undo"]'),forward=$('[data-op="wf:redo"]')
  const focused=document.activeElement
  if(back.disabled!==!undo.length)back.disabled=$('[data-op="wf:history"]').disabled=!undo.length
  if(forward.disabled!==!redo.length)forward.disabled=!redo.length
  if((focused===back||focused===forward)&&focused.disabled)(focused===back?forward:back).focus({preventScroll:true})
 }
 function refreshEditor(rows){
  const r=chosen(rows),s=r?.s,form=s&&display.fields.get(s.id)
  const cached=form&&form.spec===spec(s)
  const same=cached&&form.input.isConnected
  if(!same)remember()
  if(cached){
   // Undo, redo and JSON edits replace model values, even on a detached form.
   const keys=new Set([...Object.keys(form.settings),...Object.keys(s.settings)])
   for(const key of keys)if(!Object.is(s.settings[key],form.settings[key]))flowParamRefresh(form.input,s,form.spec,key)
   form.settings={...s.settings}
  }
  if(same){
   syncHeader(r)
   if(s.module==='Sorption')$('.wfGuests').outerHTML=guests(s)
  }else{
   $('.work').innerHTML=editor(r,cached)
   if(cached)$('[data-fields]').replaceWith(form.input)
  }
  syncPanels(rows,r)
  if(!same)restoreEditor(r,cached)
 }
 async function picker(){
  const choiceButton=(a,b,title,subtitle)=>{
   const info=fitTask(a,b),locked=info?.state==='unsupported'
   const key=a==='AdsorptionLocator'?a:a+'.'+b
   const label=locked?' · 不可用':info?.state==='unknown'?' · 待核实':''
   return fitControl(info,'<button data-wf-task="'+esc(key)+'"'+(locked?' disabled':'')+flowFitAttrs(label&&info.reason)+'><b>'+esc(title)+'</b><small>'+esc(subtitle+label)+'</small></button>')
  }
  const groups=Object.entries(officialCatalog).map(([a,tasks])=>{
   const status=window.msFit?.module(a)
   const disabled=status?.state==='unsupported'
   return '<section><h3'+(disabled?' class="wfMuted"'+flowFitAttrs(status.reason,true):'')+'>'+mod(a)+(disabled?' · 本机不可用':'')+'</h3>'+
    Object.entries(tasks).map(([b,d])=>choiceButton(a,b,officialTasks[b]||b,b+' · '+Object.keys(d.settings).length+' 项')).join('')+'</section>'
  }).join('')
  const list='<section><h3>Adsorption Locator</h3>'+choiceButton('AdsorptionLocator','SimulatedAnnealing','吸附位点搜索','独立运行 · 模拟退火')+'</section>'
  const done=ask('添加计算','<input class="val" id="wfFind" autofocus placeholder="按名称或模块查找，例如 RDF、DMol³、几何优化"><div class="wfPicker">'+groups+list+'</div><p hidden id="wfEmpty">未找到该任务</p>','取消','')
  let choice=''
  const pick=b=>{if(!b.disabled){choice=b.dataset.wfTask;dialog.close()}}
  const items=[...dialog.querySelectorAll('[data-wf-task]')]
  for(const b of items)b.onclick=()=>pick(b)
  $('#wfFind').oninput=e=>{
   const clean=x=>x.toLowerCase().replace(/³/g,'3').replace(/\s/g,'')
   const term=clean(e.target.value)
   for(const b of items){
    b.hidden=!clean(b.textContent+b.dataset.wfTask+(b.dataset.wfTask.endsWith('RadialDistributionFunction')?'RDF':'')).includes(term)
    if(b.disabled)b.parentElement.hidden=b.hidden
   }
   for(const sec of dialog.querySelectorAll('.wfPicker section'))sec.hidden=!sec.querySelector('button:not([hidden])')
   $('#wfEmpty').hidden=items.some(b=>!b.hidden)
  }
  $('#wfFind').onkeydown=e=>{
   if(e.key!=='Enter'||e.isComposing||e.keyCode===229)return
   e.preventDefault()
   const b=items.find(b=>!b.hidden&&!b.disabled)
   if(b)pick(b)
   else items.find(b=>!b.hidden)?.parentElement.focus()
  }
  await done
  if(choice==='AdsorptionLocator'){access(fitTask('AdsorptionLocator','SimulatedAnnealing'));m.module=choice;locator=true;commit();return}
  if(choice){const [module,task]=choice.split('.');access(fitTask(module,task));append([build(module,task)])}
 }
 async function combos(){
  return chooseFlowCombo({build,append,fitIssue,auto:model().auto})
 }
 async function legacy(){
  const a=m.official,prev=[]
  for(const t of m.choices[m.module]||[]){
   const prior=m.settings[m.module+'.'+t]||{}
   // Match effectiveSettings() of legacy compute. Independent official tasks have no injected defaults.
   const settings={Quality:m.quality,...(m.module==='Forcite'?{CurrentForcefield:m.forcefield}:{}),
    ...(m.module==='DMol3'?{GeometryOptimizationQuality:prior.Quality||m.quality,TheoryLevel:'GGA',Charge:0,UseSymmetry:'No'}:{}),...prior}
   prev.push([m.module,t,settings])
  }
  if(m.adsorption.guest&&m.module==='Sorption'){
   const g=m.adsorption
   prev.push(['Sorption','AdsorptionIsotherm',unifiedMerged({module:'Sorption',task:'AdsorptionIsotherm'}),null,[{inputDocument:g.guest.key,startKPa:g.startKPa,endKPa:g.endKPa}]])
  }
  const v=await ask('从旧版设置添加计算',select('set','作为新草稿添加，不会重新运行历史任务',prev.length?'list':'one',[
   ...(prev.length?[['list',prev.map(([x,y])=>mod(x)+' '+officialTasks[y]).join(' → ')]]:[]),
   ...(a?.task?[['one',mod(a.module)+' '+officialTasks[a.task]+' · 原单次任务']]:[])
  ]),'添加')
  if(!v)return
  const list=v.set==='one'?[build(a.module,a.task,a.settings,!a.libraryInput&&a.inputDocument?await verified({path:a.inputDocument}):null,
   (a.components||[]).map((g,i)=>a.libraryGuest&&!i&&m.adsorption.guest?{...g,inputDocument:m.adsorption.guest.key}:g))]:prev.map(t=>build(...t))
  if(v.set==='one')list[0].settings=structuredClone(a.settings||{})
  if(!list[0].source&&m.input)list[0].source=refOf(m.input)
  append(list)
 }
 async function verified(ref){
  const v=await rpc('flowFile',ref)
  return {...ref,...(v.hash?{hash:v.hash}:{trajectoryStamp:v.trajectoryStamp})}
 }
 async function chooseSource(r,guest=false){
  const s=r?.s,opts=guest?[]:r?.opts||historySources()
  const allow=t=>guest?t==='structure':!s||accepts(s,t)
  const outside=!guest&&m.archive?externalSources().filter(x=>allow(x.item.type)):[]
  const choices=[
   ...(!guest&&s&&model().auto&&!pathTask(s)?[['auto','自动继承 · '+(opts[0]?.title||'暂无可用来源')]]:[]),
   ...opts.map((o,i)=>['opt'+i,o.title]),
   ...outside.map((x,i)=>['external:'+i,x.title]),
   ...(allow('structure')?[['xsd','从本地选择 XSD 结构…']]:[]),
   ...(allow('trajectory')?[['trajectory','从本地选择 XTD 轨迹…']]:[]),
   ...(allow('structure')?keys.map(k=>[k,nameOf(k)+' · '+(k.startsWith('builtin/')?'内置组分':k.startsWith('project/')?'项目库':'个人库')]):[])
  ]
  const v=await ask(guest?'添加吸附质':s?'更换输入 · '+taskName(s):'指定下一步输入',select('source','可用来源',choices[0]?.[0],choices)+hint(guest?'请选择非周期单分子 XSD。':'指定的来源会固定保留。XTD 需要同目录下的同名 TRJ。'),'选择')
  if(!v)return
  const key=v.source
  let ref=null
  if(key==='xsd'||key==='trajectory'){
   const path=await invoke('pick_file',{kind:key})
   if(!path)return
   ref=await verified({path})
  }else if(key.startsWith('external:')){
   ref=await rpc('archiveFile',{item:outside[Number(key.slice(9))].item})
  }else if(key.startsWith('opt')){
   const opt=opts[Number(key.slice(3))]
   ref=opt.ref.step?opt.ref:await verified({key:opt.ref.key})
  }else if(key!=='auto')ref=await verified({key})
  if(guest){
   checkpoint('添加吸附质 · '+stepTitle(s,r.index),nameOf(ref.key||ref.path))
   const g={inputDocument:ref.key||ref.path}
   for(const k of gFields[s.task])g[k]=({loading:1,fugacity:100,startKPa:.1,endKPa:100})[k]
   s.guests.push(g)
  }else recordSource(r,ref)
  commit(false)
  if(!s)await picker()
 }
 async function repeat(jobId){
  const j=projectRuns.find(j=>j.id===jobId)
  if(!j)throw Error('记录已变更，请刷新后重试')
  const complete=new Set((j.steps||[]).filter(s=>s.status==='completed').map(s=>s.id))
  const tasks=j.parameters?.tasks||[]
  const copies=[],ids=new Map()
  for(const step of tasks){
   if(j.status!=='completed'&&complete.has(step.id))continue
   const original=model().steps.find(s=>s.id===step.id)
   if(!original)throw Error('项目中未找到对应的步骤设置，请从任务详情核对。')
   const s=structuredClone(original)
   s.id=crypto.randomUUID();ids.set(original.id,s.id)
   if(step.source.step)s.source={step:ids.get(step.source.step)||step.source.step}
   else{
    const src=j.inputs[step.source.input]
    if(src)s.source={...(src.key?{key:src.key}:{path:src.path}),...(src.trajectory?{trajectoryStamp:src.trajectory}:src.hash?{hash:src.hash}:{})}
   }
   copies.push(s)
  }
  if(!copies.length)throw Error('没有可继续的步骤。')
  append(copies)
 }
 async function json(s){
  const v=await ask('编辑本步 JSON','<label class="field">本步显式参数<textarea class="val" rows="12" data-key="json">'+esc(JSON.stringify(s.settings,null,2))+'</textarea></label>'+hint('省略的字段交由任务预设或 MS 决定。只接受该任务目录中的参数。'),'应用')
  if(!v)return
  const settings=JSON.parse(v.json)
  if(!settings||typeof settings!=='object'||Array.isArray(settings)||Object.entries(settings).some(([k,x])=>!['number','string','boolean'].includes(typeof x)||!Object.hasOwn(spec(s).settings,k)))throw Error('请使用当前任务的参数键及单个值。')
  const issue=fitIssue({...s,settings})||flowParamError({...s,settings},officialCatalog)
  if(issue)throw Error(issue)
  if([...new Set([...Object.keys(s.settings),...Object.keys(settings)])].every(k=>Object.is(s.settings[k],settings[k])))return
  checkpoint(stepTitle(s,ensure().indexOf(s))+' · JSON','',s.id);s.settings=settings;commit(false)
 }
 async function run(one){
  const was=selected()
  if(one&&!was)throw Error('请先选择要运行的步骤。')
  if(!env.available)throw Error('请先在「我的项目」检查 MS 连接。')
  await readProjectRuns()
  const rows=plan()
  unavailable(rows)
  const requested=one?rows.filter(r=>r.s.id===was?.id):rows
  unavailable(requested)
  const sources={},ids=[],summary=[]
  for(const r of requested){
   const {s,pick,index,error}=r
   if(error)throw Error('第 '+(index+1)+' 步 · '+error)
   if(pick.ref.step&&!ids.includes(pick.ref.step))throw Error('本步依赖尚未执行的步骤。请先运行上游，或选择「运行流程」。')
   ids.push(s.id);sources[s.id]=pick.ref
   summary.push(taskName(s)+'　←　'+pick.title)
  }
  const mode=m.logMode==='ask'?'merged':m.logMode
  const request={kind:'workflow',ids,sources,logMode:mode}
  const gate=await rpc('preflight',{...request,project:m,file})
  const answer=await ask('确认运行 '+ids.length+' 步？','<div class="health">'+hint(summary.join('\n'))+
   gate.lines.map(t=>hint('✓ '+t)).join('')+gate.warnings.map(warn).join('')+
   (gate.stale?'<label class="accept"><input id="useOld" type="checkbox" required>已核对装填配方或设置变化，确认沿用原结构</label>':'')+'</div>'+
   (ids.length>1&&m.logMode==='ask'?select('log','日志方式','merged',logOpts.slice(1)):'')+
   hint(outputLocation()+' · '+m.cores+' 核')+warn('保存项目后将提交到本机 MS，使用计算资源和相应许可证。关闭窗口后任务可继续。'),'保存并提交')
  if(!answer)return
  // Keep the unsent downstream draft bound to the submitted producer, even while queued.
  for(const a of rows)if(!ids.includes(a.s.id)&&!a.s.source&&ids.includes(a.pick?.ref.step)){
   a.s.source={step:a.pick.ref.step};changed()
  }
  if((dirty||!file)&&!await save())return
  const job=await rpc('submit',{...request,file,revision,checkId:gate.checkId,acceptStale:!!gate.stale,logMode:answer.log||mode})
  for(const id of ids)submitted.add(id)
  current='';undo=[];redo=[]
  await go(5);toast('已提交 '+ids.length+' 步 · '+job.id)
 }
 function guide(){
  const rows=plan(),r=chosen(rows)
  const steps=rows.map(a=>({...a.s,source:a.pick?.ref||a.s.source}))
  return flowGuide({project:m,steps,active:steps[r?.index],history:historyError?null:projectRuns,auto:model().auto,cores:m.cores,
   source:[r?sourceMode(r.s):'',r?.pick?.ref?.path?'本地'+kind(r.pick.type):r?.pick?.title||r?.waiting,r?.error].filter(Boolean).join(' · '),catalog:officialCatalog})
 }
 function sameSource(a,b){
  if(!a||!b)return a===b
  return a.type===b.type&&a.job?.id===b.job?.id&&a.stepId===b.stepId&&a.step===b.step&&
   a.ref.step===b.ref.step&&a.ref.key===b.ref.key&&a.ref.path===b.ref.path
 }
 async function move(from,to){
  if(!commitActive()||staleList())return
  const list=ensure()
  if(!Number.isInteger(from)||!Number.isInteger(to)||!list[from]||!list[to]||from===to)return
  const original=new Map(plan(list).map(row=>[row.s.id,row]))
  // Use the same pre-move numbering on both sides, even for identical task names.
  const describe=row=>'原第 '+(row.index+1)+' 步 · '+taskName(row.s)
  const source=row=>{
   const upstream=original.get(row.pick?.ref.step)
   if(upstream)return describe(upstream)+' · '+(row.pick.type==='trajectory'?'轨迹':'末态')
   return row.pick?.title||row.waiting||row.error||'未指定'
  }
  const item=list.splice(from,1)[0];list.splice(to,0,item)
  const next=plan(list)
  const changes=next.map(a=>{
   const before=original.get(a.s.id)
   if(sameSource(before.pick,a.pick))return ''
   return hint(describe(before)+' 的输入\n'+source(before)+' → '+source(a))
  }).join('')
  if(changes&&!await ask('移动后输入将变化',changes,'确认移动'))return
  checkpoint('移动 · '+taskName(item),'第 '+(from+1)+' 步 → 第 '+(to+1)+' 步')
  model().steps=[...model().steps.filter(s=>submitted.has(s.id)),...list]
  if(current!==null)current=item.id
  commit()
  return true
 }
 async function act(op){
  const [,key,p,q]=op.split(':'),i=Number(p)
  if(!commitActive())return
  if(key==='refresh'){await readProjectRuns();draw(false);return}
  if(staleList())return
  if(key==='undo'||key==='redo'||key==='history'){
   ensure()
   return key==='history'?editHistory():transfer(key)
  }
  if(key==='single'||key==='run')return run(key==='single')
  const rows=plan(),r=chosen(rows),s=r?.s
  switch(key){
   case 'back':
    window.mnContinuity?.before('wf',{view:true})
    current=null;locator=false;repaint(false,rows)
    $('.wfIntro h1')?.focus({preventScroll:true})
    return
   case 'quick':access(fitTask(p,q));append([build(p,q)]);return
   case 'clear':{
    if(!s||!Object.hasOwn(s.settings,p)||flowParamStatus(s,p)?.state!=='unsupported')return
    checkpoint(stepTitle(s,r.index),'',s.id);delete s.settings[p];return commit(false)
   }
   case 'json':return json(s)
   case 'reuse':return repeat(p)
   case 'pick':
    if(current===null)window.mnContinuity?.before('wf',{view:true})
    current=rows[i].s.id;repaint(true,rows);return
   case 'up':case 'down':return move(i,i+(key==='up'?-1:1))
   case 'add':return picker()
   case 'legacy':return legacy()
   case 'combo':return combos()
   case 'source':return chooseSource(r)
   case 'guest':return chooseSource(r,true)
   case 'dropGuest':checkpoint('移除吸附质 · '+stepTitle(s,r.index),nameOf(s.guests[i].inputDocument));s.guests.splice(i,1);break
   case 'manual':case 'auto':{
    if(model().auto===(key==='auto'))return
    checkpoint('结果继承',key==='manual'?'自动 → 手动':'手动 → 自动')
    if(key==='manual')for(const a of rows)if(!a.s.source&&a.pick)a.s.source=a.pick.ref
    model().auto=key==='auto'
    if(model().auto)toast('新步骤将自动继承。已指定来源可在「更换」中恢复自动。')
    break
   }
   case 'dup':{
    access(fitTask(s.module,s.task))
    checkpoint('复制'+stepTitle(s,r.index),'添加为第 '+(r.index+2)+' 步')
    const copy=structuredClone(s);copy.id=crypto.randomUUID()
    current=copy.id;model().steps.splice(model().steps.indexOf(s)+1,0,copy);break
   }
   case 'remove':{
    const target=p===undefined?r:rows[i]
    if(!target)return
    const downstream=rows.filter(a=>a.pick?.ref.step===target.s.id)
    if(downstream.length&&!await ask('移除第 '+(target.index+1)+' 步「'+taskName(target.s)+'」？',hint(downstream.map(a=>taskName(a.s)).join('、')+' 将失去原上游。请核对新的输入。'),'移除'))return
    const text=stepTitle(target.s,target.index)
    const entry=checkpoint('移除'+text,mod(target.s.module))
    const project=m
    model().steps.splice(model().steps.indexOf(target.s),1)
    if(target===r)current=rows[r.index+1]?.s.id||rows[r.index-1]?.s.id||''
    commit(target===r)
    window.mnUndoToast?.('已移除'+text,()=>{
     if(m!==project||page!==4||locator||undo.at(-1)!==entry||dialog.open||!commitActive()||staleList())return false
     ensure()
     return undo.at(-1)===entry&&transfer('undo')
    })
    return
   }
   default:throw Error('操作不可用')
  }
  commit()
 }
 let editSequence=0
 function input(t){
  if(t.matches('[data-wf-duration]')&&!t.disabled){
   t.dataset.pendingUnit=$('[data-wf-unit]').value
   clearDurationError(t)
   return true
  }
  if(!t.closest('.flowParams,.wfGuests'))return false
  if(!t.isConnected||staleList())return false
  const list=ensure(),step=selected(list)
  if(!step||!display||display.owner!==m||display.r?.s.id!==step.id)return false
  if(t.id==='flowSearch')return flowParamInput(t,step,officialCatalog)
  if(t.disabled||t.dataset.wg==null&&!t.dataset.flowSetting)return false
  // One undo entry per field edit. Reverting the text while still focused
  // must not leave a blank entry, nor remove a different step's change.
  const previous=undo.at(-1)
  const editing=t.dataset.snapshot&&t.dataset.snapshot===previous?.token&&previous.editId===step.id
  const before=editing?previous.state:snapshot()
  const read=s=>t.dataset.wg!=null?s.guests[+t.dataset.wg][t.dataset.field]:s.settings[t.dataset.flowSetting]
  const prior=read(step)
  if(t.dataset.wg!=null)step.guests[+t.dataset.wg][t.dataset.field]=t.value===''?'':Number(t.value)
  else if(!flowParamInput(t,step,officialCatalog))return false
  if(Object.is(prior,read(step)))return true
  if(!editing){
   const entry=checkpoint(stepTitle(step,display.r.index),'',step.id,before)
   t.dataset.snapshot=entry.token=String(++editSequence)
  }else if(Object.is(read(before.steps.find(s=>s.id===step.id)),read(step))){
   undo.pop()
   delete t.dataset.snapshot
  }
  changed()
  display.fields.get(step.id).settings={...step.settings}
  const rows=plan(list),r=chosen(rows)
  syncHeader(r)
  syncPanels(rows,r,true)
  return true
 }
 async function open(module,task,k){
  access(fitTask(module,task))
  if(k)access(flowParamStatus({module,task},k))
  await go(4)
  const list=ensure(),active=selected(list),matches=s=>s?.module===module&&s.task===task
  const found=matches(active)?active:list.find(matches)
  if(found){current=found.id;repaint(true)}
  else append([build(module,task)])
  if(k){
   $('.fpModified')?.setAttribute('aria-pressed','false')
   const find=$('#flowSearch');find.value=k;flowParamInput(find,selected(),officialCatalog)
   const t=$('[data-flow-setting="'+CSS.escape(k)+'"]')
   t?.focus();t?.scrollIntoView({block:'center'})
  }
 }
 function recordSource(r,ref){
  const describe=source=>{
   if(!source)return r&&model().auto?'自动继承':'未指定'
   if(!source.step)return base(source.key||source.path)
   const list=ensure(),i=list.findIndex(s=>s.id===source.step)
   return i<0?'已提交的上游':stepTitle(list[i],i)
  }
  const entry=checkpoint(r?'更换输入 · '+stepTitle(r.s,r.index):'指定下一步输入',describe(r?r.s.source:pending)+' → '+describe(ref))
  if(r)r.s.source=ref
  else pending=ref
  return entry
 }
 function attach(ref,options={}){
  const entry=recordSource(chosen(plan()),ref)
  if(Object.hasOwn(options,'previousInput')){
   const previous=options.previousInput
   entry.inputChange={expected:ref,restore:previous}
   entry.detail+='\n项目输入　'+(previous?base(previous.key):'未指定')+' → '+base(ref.key)
  }
  commit()
 }
 async function external(ref,record){
  const title=record.name+' · '+base(ref.path)
  if(!await ask('用外部'+kind(xType(ref))+'继续计算？',hint(title)+hint(record.standalone?'独立文件没有完成凭据，请自行核对来源。':'仅关联原文件，不会提交任务。'),'选择步骤'))return
  await go(4)
  const s=selected(),compatible=s&&accepts(s,xType(ref))
  if(compatible){
   const choice=await ask('指定输入',select('target','使用位置','current',[['current','当前草稿 · '+taskName(s)],['new','新增一个步骤']])+hint('只修改所选草稿的输入。确认设置后再手动提交。'),'继续')
   if(!choice)return
   if(choice.target==='current'){attach(ref);return}
  }
  const old=pending
  pending=ref
  try{await picker()}finally{if(pending===ref)pending=old}
 }
 async function output(j,o,asLibrary){
  const v=await rpc('flowFile',{key:o.key})
  if(asLibrary)return addFile(v.path)
  const ref=refOf({...v,key:o.key})
  const other=j.projectFile&&(j.projectId?j.projectId!==m.projectId:file.toLowerCase()!==j.projectFile.toLowerCase())
  if(other){
   const v=await ask('在哪个项目继续？',select('target','选择归属','original',[['original','打开来源项目 · '+base(j.projectFile)],['current','关联到当前项目 · '+m.name]])+hint('将保留原结果，并把所选'+kind(o.type)+'指定给当前步骤或下一步。'),'继续')
   if(!v)return
   if(v.target==='original'&&!await openProject(j.projectFile))return
  }else if(!await ask('使用本次'+kind(o.type)+'？',hint((o.task?taskName(o):label(j))+number(j)+' · '+base(o.path)+'\n将指定给当前草稿或下一步，不改写结果文件。'),'设为输入'))return
  await go(4)
  attach(ref)
  if(!selected())await picker()
 }
 function fork(){
  const steps=plan().map(a=>({...a.s,source:a.pick?.ref||a.s.source}))
  return {...m,workflow:{auto:model().auto,steps}}
 }
 return {ensure,view,mount,remember,act,guide,commitActive,updateDuration,input,open,output,external,attach,move,reorder:move,fork,leave:()=>{locator=false},isLocator:()=>locator}
})()
const useFlowOutput=(j,o,save)=>flowUI.output(j,o,save)
const openFlowTask=(module,task,key='')=>flowUI.open(module,task,key)
document.addEventListener('change',e=>{
 if(e.target.matches('[data-wf-duration],[data-wf-unit]'))flowUI.updateDuration(e.target)
})
document.addEventListener('focusout',e=>{
 const t=e.target
 if(t.dataset)delete t.dataset.snapshot
 // A normal blur cancels an invalid duration with feedback. Moving to a
 // command must keep the draft so its validation can block that command.
 if(t.matches('[data-wf-duration]')&&t.validity.customError&&!e.relatedTarget?.closest?.('[data-op],[data-window="close"]')){
  flowUI.updateDuration(t,true)
  toast('模拟时长须能由时间步长整除，步数为 1 至 20 亿。已恢复原时长。')
 }
})
document.addEventListener('keydown',e=>{
 if(e.key==='Escape'&&!e.isComposing&&e.target.matches('[data-wf-duration]')){
  e.preventDefault()
  flowUI.updateDuration(e.target,true)
  return
 }
 if(page!==4||dialog.open||!$('.wfRail')||flowUI.isLocator()||e.isComposing||e.target.matches('input,textarea,select,[contenteditable]'))return
 if(e.altKey&&e.key==='ArrowDown'&&e.target.closest('.wfTools')){
  e.preventDefault();guard(()=>flowUI.act('wf:history'));return
 }
 if(!e.ctrlKey||e.altKey)return
 if(['z','y'].includes(e.key.toLowerCase())){e.preventDefault();guard(()=>flowUI.act(e.shiftKey||e.key.toLowerCase()==='y'?'wf:redo':'wf:undo'))}
})
document.addEventListener('contextmenu',e=>{
 const button=e.target.closest('[data-op="wf:undo"]')
 if(!button)return
 e.preventDefault()
 if(!button.disabled&&!dialog.open){button.focus({preventScroll:true});guard(()=>flowUI.act('wf:history'))}
})
document.addEventListener('pointerdown',e=>{
 const button=e.target.closest('[data-op="wf:undo"]')
 if(!button||button.disabled||e.button!==0||!e.isPrimary||busy||dialog.open)return
 const stop=new AbortController(),options={signal:stop.signal}
 const cancel=()=>{clearTimeout(timer);stop.abort()}
 const timer=setTimeout(()=>{
  cancel()
  if(button.isConnected&&!button.disabled&&!dialog.open)guard(()=>flowUI.act('wf:history'))
 },500)
 button.addEventListener('pointerleave',cancel,options)
 document.addEventListener('pointerup',cancel,options)
 document.addEventListener('pointercancel',cancel,options)
 window.addEventListener('blur',cancel,options)
})


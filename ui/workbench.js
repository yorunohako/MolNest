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
  return fitButton('wf:single','▷　运行本步','soft',block(r),!r)+fitButton('wf:run','▶　运行流程 · '+rows.length+' 步','primary',block(failed),!r)
 }
 const time=s=>s?.module==='Forcite'&&s.task==='Dynamics'?Number(value(s,'TimeStep'))*Number(value(s,'NumberOfSteps'))/1000:0
 const fmt=n=>Number(n.toPrecision(6)).toLocaleString('en-US',{maximumSignificantDigits:6})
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
  for(const j of projectRuns)for(const id of recorded(j))submitted.add(id)
  return model().steps.filter(s=>!submitted.has(s.id))
 }
 const sourceMode=s=>s.source?.step?'绑定上游':s.source?'手动指定':model().auto?'自动继承':'手动选择'
 function historySources(){
  return byDate().filter(j=>!removedJob(j)).flatMap(j=>[...j.outputs||[]].reverse().map(o=>({
   ref:refOf(o),type:o.type,job:j,stepId:o.stepId,
   title:(j.kind==='pack'?'分子装填':o.task?taskName(j.parameters?.tasks?.find(s=>o.stepId&&s.id===o.stepId)||o):label(j))+
    (o.type==='trajectory'?' · 轨迹':o.task==='GeometryOptimization'||o.task==='Dynamics'?' · 末态':' · 结构')+number(j)
  })))
 }
 function plan(list=ensure()){
  const prior=[],past=historySources(),rows=[]
  if(m.input)past.push({ref:refOf(m.input),type:'structure',title:nameOf(m.input.key)+' · 项目输入'})
  for(const [i,s] of list.entries()){
   const allowed=r=>accepts(s,r.type)
   const options=[...prior,...past].filter(allowed)
   let opts=pathTask(s)?[]:options
   // Select the trajectory for analysis and the final structure for the next simulation.
   if(type(s)==='both'){
    const preferred=s.module==='Analysis'?'trajectory':'structure'
    for(let n=1;n<opts.length;n++){
     const a=opts[n-1],b=opts[n]
     if(b.type===preferred&&a.type!==preferred&&(b.ref.step&&b.ref.step===a.ref.step||b.job&&b.job===a.job&&a.stepId===b.stepId)){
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
 function chosen(rows=plan()){return rows.find(r=>r.s.id===current)||rows[0]}
 function selected(){return chosen()?.s}
 const snapshot=()=>({flow:structuredClone(model()),current,pending})
 function checkpoint(){undo.push(snapshot());if(undo.length>40)undo.shift();redo=[]}
 function repaint(reset=false){
  draw(false)
  if(reset)$('.wfCurrent')?.scrollIntoView({block:'nearest'})
 }
 function commit(reset=true){changed();repaint(reset)}
 function build(module,task,settings={},source=null,guests=[]){
  const d=officialCatalog[module][task].settings
  const defaults={}
  if(d.Quality&&['Forcite','Sorption'].includes(module))defaults.Quality=m.quality
  if(d.CurrentForcefield)defaults.CurrentForcefield=m.forcefield
  for(const k of Object.keys(settings))if(!Object.hasOwn(d,k))throw Error('旧设置 '+k+' 不在此任务目录中，请手动核对。')
  return {id:crypto.randomUUID(),module,task,settings:{...defaults,...settings},source,guests}
 }
 function append(steps){
  checkpoint()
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
 function rail(rows,r){
  const past=byDate().filter(j=>!removedJob(j))
  const outcome=j=>j.verification?.at(-1)?.rows?.some(([k,,v])=>k==='几何收敛'&&v==='已收敛')?'已收敛':'已完成'
  const item=j=>btn('runInfo:'+projectRuns.indexOf(j),`<span><b>${esc(label(j)+number(j))}</b><small>${esc((j.status==='completed'?outcome(j):j.batch&&j.partial?'部分完成':statusLabels[j.status]||j.status)+(j.validity==='review'?' · 需复核':''))}</small></span>${ic(9,13)}`,'wfHistory')+(j.kind==='workflow'&&removableJob(j)&&recorded(j).some(id=>model().steps.some(s=>s.id===id))?
   btn('wf:reuse:'+j.id,j.status==='completed'?'复制为草稿':'继续未完成步骤','wfReuse'):'')
  return `<section class="wfRail" aria-label="计算步骤">
   <div class="wfRailTitle"><h2>计算步骤</h2><small>${rows.length}</small></div>
   <div class="wfAdd">${btn('wf:add','＋ 添加','soft')+btn('wf:combo',ic(1,14)+'组合','soft')}</div>
   <div class="wfList" aria-label="待运行步骤">${rows.map(a=>stepItem(a,r,rows.length)).join('')||hint('添加计算或选择常用组合。')}
    ${past.length?'<details class="wfPast"><summary>项目记录 <small>'+past.length+'</small>'+ic(9,14)+'</summary>'+past.map(item).join('')+'</details>':''}
   </div>
   <div class="wfRailEnd"><div class="wfMode"><b>结果继承</b><div role="group" aria-label="结果继承">${['auto','manual'].map((k,i)=>'<button data-op="wf:'+k+'" aria-pressed="'+(model().auto===!i)+'">'+(i?'手动':'自动')+'</button>').join('')}</div></div>
   <p>${model().auto?'沿用前面最近的兼容结果':'每一步单独指定输入来源'}</p></div>
  </section>`
 }
 function stepItem({s,error,index:i,pick,incompatible},r,count){
  const active=s===r.s,name=taskName(s)
  const removeLabel=esc('删除第 '+(i+1)+' 步 · '+name)
  const description=time(s)?fmt(time(s))+' ps · '+mod(s.module):mod(s.module)+(pick?.type==='trajectory'?' · 轨迹':'')
  return `<div class="wfStep ${active?'wfCurrent':''}" draggable="true" data-wf-index="${i}">
    <button class="wfPick" data-op="wf:pick:${i}" ${incompatible?'data-ms-reason="'+esc(incompatible)+'"':''} title="${esc([name,description,error].filter(Boolean).join(' · '))}" ${active?'aria-current="step"':''}><i class="${error?'wfAlert':''}">${error?'!':i+1}</i><span><b>${esc(name)}</b><small>${esc(description)}</small></span></button>
    <button class="wfRemove" data-op="wf:remove:${i}" aria-label="${removeLabel}" title="${removeLabel}"><svg aria-hidden="true" width="11" height="11" viewBox="0 0 16 16"><circle cx="8" cy="8" r="8" fill="currentColor"/><path d="M4 8h8" stroke="white" stroke-width="2.2" stroke-linecap="round"/></svg></button>
    <div>${['up','down'].map((op,k)=>'<button aria-label="'+(k?'下移':'上移')+'" data-op="wf:'+op+':'+i+'" '+((k?i===count-1:i===0)?'disabled':'')+'>'+ic(9,15)+'</button>').join('')}</div></div>`
 }
 function duration(s){
  const n=time(s)
  if(!(n>0))return ''
  const unit=$('[data-wf-unit]')?.value||'1'
  const blocked=['NumberOfSteps','TimeStep'].map(k=>flowParamStatus(s,k)).find(f=>f?.state==='unsupported')
  return '<div class="wfDuration"'+flowFitAttrs(blocked?.reason,!!blocked)+'><input '+(blocked?'disabled ':'')+'title="修改模拟时长可反算总步数" aria-label="模拟时长" required type="number" step="any" data-wf-duration value="'+Number((n/Number(unit)).toPrecision(13))+'"><select aria-label="时长单位" data-wf-unit>'+[['1','ps'],['1000','ns'],['0.001','fs']].map(([x,l])=>'<option value="'+x+'" '+(unit===x?'selected':'')+'>'+l+'</option>').join('')+'</select></div>'
 }
 function updateDuration(t){
  const box=$('[data-wf-duration]'),s=selected(),unit=Number($('[data-wf-unit]').value)
  if(box.disabled||t!==box){box.value=Number((time(s)/unit).toPrecision(13));return}
  const dt=Number(value(s,'TimeStep')),raw=Number(t.value)*unit*1000/dt,n=Math.round(raw)
  if(!Number.isSafeInteger(n)||n<1||n>2e9||Math.abs(raw-n)>Math.max(1e-9,4*n*Number.EPSILON)){
   t.value=Number((time(s)/unit).toPrecision(13));toast('时长须能由时间步长整除，步数为 1 至 20 亿。已保留原步数。');return
  }
  if(n!==Number(value(s,'NumberOfSteps'))){
   checkpoint();s.settings.NumberOfSteps=n;changed()
   const field=$('[data-flow-setting="NumberOfSteps"]')
   field.value=n
   field.dataset.snapshot='1';input(field);delete field.dataset.snapshot
  }
 }
 function summary(rows,r){
  const dyn=rows.filter(a=>time(a.s)>0),ps=dyn.reduce((n,a)=>n+time(a.s),0)
  const next=r?rows.filter(a=>a.pick?.ref.step===r.s.id):[]
  const dur=time(r?.s),stride=dur&&Number(value(r.s,'TrajectoryFrequency'))*Number(value(r.s,'TimeStep'))/1000
  const issues=rows.filter(a=>a.error)
  return `<div class="wfOverview">${bar('<h2>流程概览</h2>',btn('wf:refresh','刷新','push'))}
   <div class="wfTotal"><span><b>${rows.length}</b> 步待运行</span>${ps?'<span>合计 <b>'+fmt(ps)+'</b> ps</span>':''}</div>
   ${ps?'<div class="wfProgress" title="各段模拟时长占比">'+dyn.map(a=>'<span style="flex:'+time(a.s)+'"></span>').join('')+'</div><small>'+esc(dyn.length>3?'共 '+dyn.length+' 段动力学 · 时长占比':dyn.map(a=>taskName(a.s)+' '+fmt(time(a.s))+' ps').join('　'))+'</small>':''}
   ${r?`<h3>本步预览</h3><div class="wfCard">${dur>0?'模拟时长'+duration(r.s)+'<div class="wfTicks"></div>'+bar('<small>0</small>','<small class="push">'+fmt(dur)+' ps</small>')+hint(stride>dur?'保存间隔超过模拟时长，请核对轨迹输出。':stride?'每 '+fmt(stride)+' ps 保存一次轨迹':'请核对轨迹保存设置'):row('模块',mod(r.s.module))+row('已指定参数',Object.keys(r.s.settings).length+' 项')+hint(spec(r.s).structure?'输出结构须经核验后使用':spec(r.s).trajectory?'输出轨迹须经核验后使用':'结果请查阅原生输出')}</div>
   <h3>取自</h3>${btn('wf:source',ic(3,17)+'<span>'+esc(r.pick?.title||r.waiting||'指定输入')+'</span>'+ic(9,14),'wfLink')}
   ${next.length?'<h3>用于</h3>'+next.map(a=>btn('wf:pick:'+a.index,ic(4,17)+'<span>'+esc(taskName(a.s)+' · '+kind(a.pick.type))+'</span>'+ic(9,14),'wfLink')).join(''):''}`:hint('运行前可逐步检查来源、参数和输出。')}
   ${historyError?warn(historyError):''}${issues.map(a=>btn('wf:pick:'+a.index,'第 '+(a.index+1)+' 步 · '+esc(a.error),'wfIssue')).join('')}
   ${select('logMode','日志方式',m.logMode,logOpts)}</div>`
 }
 function intro(){
  const latest=historySources()[0]
  return `<div class="wfIntro"><h1>${latest?'继续这个项目':'添加计算步骤'}</h1>
   ${pending?hint('已指定下一步输入 · '+nameOf(pending.key||pending.path)):latest?hint('最近可用结果 · '+latest.title):hint(m.input?'项目输入 · '+nameOf(m.input.key):'可先添加任务，再选择结构或轨迹。')}
   <div class="wfStart">${[['Forcite','GeometryOptimization'],['Forcite','Dynamics'],['DMol3','GeometryOptimization'],['CASTEP','Energy']].map(([a,b])=>fitButton('wf:quick:'+a+':'+b,'<span><small>'+mod(a)+'</small><b>'+officialTasks[b]+'</b></span>'+ic(9,15),'',fitTask(a,b))).join('')}</div>
   ${bar(btn('wf:add','＋ 添加计算','primary'),btn('wf:combo','常用组合','soft'))}</div>`
 }
 function view(){
  const rows=plan(),r=chosen(rows),s=r?.s
  const legacy=(m.choices[m.module]?.length||m.official?.task||m.module==='Sorption'&&m.adsorption.guest)&&!model().steps.length
  if(locator)return adsorptionView(3)
  const tools=btn('wf:undo','撤销','',!undo.length)+btn('wf:redo','重做','',!redo.length)
  const status=s&&fitTask(s.module,s.task)
  const center=s?`<div class="wfEditor">
   <div class="wfHead"><div><h1>${esc(taskName(s))}</h1><small>${esc(mod(s.module))}　/　第 ${r.index+1} 步</small></div>
    <div class="wfTools">${tools}<span class="sep"></span>${fitButton('wf:dup','复制','',status)+btn('wf:remove','移除')}</div></div>
   <div class="wfConflict warning" ${r.incompatible?'':'hidden'}>${esc(r.incompatible)}</div>${status?.state==='unknown'?hint(status.reason):''}
   <button class="wfSource" data-op="wf:source">${ic(3,23)}<span><small>输入${r.pick?kind(r.pick.type):''} · ${sourceMode(s)}</small><b>${esc(r.pick?.title||r.waiting||'选择来源')}</b></span>更换 ⇄</button>
   ${spec(s).inputNote?hint(spec(s).inputNote):''}${guests(s)}${flowParams(s,officialCatalog)}${fitButton('wf:json','编辑本步 JSON','wfLegacy',status)}</div>`:intro()+'<div class="wfTools wfEmptyTools">'+tools+'</div>'
  return [center+(legacy?btn('wf:legacy','从旧版设置添加计算…','wfLegacy'):''),
   rail(rows,r)+'<section class="wfInspector" aria-label="流程概览">'+summary(rows,r)+'</section>',runActions(rows,r)]
 }
 // Page state belongs to a project object, never to the saved calculation parameters.
 const screenState=new WeakMap()
 function remember(){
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
    query:$('#flowSearch')?.value||'',
    sections:[...input.querySelectorAll('details')].map(el=>[el.open,el.dataset.fpOpen])
   })
   if(pageState.editors.size>48)pageState.editors.delete(pageState.editors.keys().next().value)
  }
  screenState.set(m,pageState)
 }
 function mount(){
  if(locator)return
  const state=screenState.get(m)
  const past=$('.wfPast'),list=$('.wfList')
  if(past&&state)past.open=state.history
  list.scrollTop=state?.top||0
  const input=$('.flowParams')
  const saved=state?.editors.get(input?.dataset.fpOwner)
  if(input&&saved){
   if(saved.query&&$('#flowSearch')){
    $('#flowSearch').value=saved.query
    flowParamFilter(input,saved.query)
   }
   input.querySelectorAll('details').forEach((el,i)=>{
    const prior=saved.sections[i]
    if(!prior)return
    el.open=prior[0]
    if(prior[1]!==undefined)el.dataset.fpOpen=prior[1]
   })
   const unit=$('[data-wf-unit]')
   if(saved.unit&&unit&&unit.value!==saved.unit){unit.value=saved.unit;updateDuration(unit)}
  }
  $('.work').scrollTop=saved?.top||0
  $('.wfInspector').scrollTop=saved?.side||0
  $('footer .number').innerHTML='<label class="wfCores">核心数<input class="val" data-key="cores" type="number" min="1" max="256" step="1" value="'+esc(m.cores)+'"></label>'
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
  $('#wfFind').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();const b=items.find(b=>!b.hidden&&!b.disabled);if(b)pick(b);else items.find(b=>!b.hidden)?.parentElement.focus()}}
  await done
  if(choice==='AdsorptionLocator'){access(fitTask('AdsorptionLocator','SimulatedAnnealing'));m.module=choice;locator=true;commit();return}
  if(choice){const [module,task]=choice.split('.');access(fitTask(module,task));append([build(module,task)])}
 }
 async function combos(){
  const dyn=e=>build('Forcite','Dynamics',{Ensemble3D:e,Temperature:298,...(e==='NPT'?{Pressure:.0001}:{}),TimeStep:1,NumberOfSteps:50000,TrajectoryFrequency:1000})
  const chains=[
   ['full','NPT 动力学 → NVT 动力学 → 径向分布函数 RDF',[dyn('NPT'),dyn('NVT'),build('Analysis','RadialDistributionFunction')]],
   ['double','NPT 动力学 → NVT 动力学',[dyn('NPT'),dyn('NVT')]],
   ['geo','几何优化 → NPT 动力学',[build('Forcite','GeometryOptimization'),dyn('NPT')]],
   ['rdf','NVT 动力学 → 径向分布函数 RDF',[dyn('NVT'),build('Analysis','RadialDistributionFunction')]]
  ].map(([key,label,steps])=>({key,label,steps,reason:steps.map(fitIssue).find(Boolean)}))
  const disabled=chains.filter(c=>c.reason)
  const options=chains.map(({key,label,reason})=>'<option value="'+key+'"'+(reason?' disabled'+flowFitAttrs(reason):'')+'>'+label+(reason?' · 不可用':'')+'</option>').join('')
  const tips=disabled.map(({label,reason})=>'<p class="wfMuted"'+flowFitAttrs(reason,true)+'>'+label+' · '+esc(reason)+'</p>').join('')
  const choose=chains[0].reason?'<option selected disabled value="">'+(disabled.length===chains.length?'本机暂无可用组合':'请选择本机可用的组合')+'</option>':''
  const done=ask('添加常用组合','<label class="field">顺序<select data-key="chain" class="val">'+choose+options+'</select></label>'+tips+
   hint('每段动力学 50 ps，298 K，步长 1 fs，每 1,000 步保存轨迹。NPT 压力 0.0001 GPa。可逐步修改，适用性需按体系核对。'),'添加到流程')
  const selectChain=dialog.querySelector('[data-key="chain"]')
  const sync=()=>{dialog.querySelector('#yes').disabled=!selectChain.value}
  selectChain.onchange=sync;sync()
  const v=await done
  if(!v)return
  const chain=chains.find(c=>c.key===v.chain)
  if(!chain||chain.reason)throw Error(chain?.reason||'请先选择可用的组合。')
  const {steps}=chain
  if(!model().auto)for(let i=1;i<steps.length;i++)steps[i].source={step:steps[i-1].id}
  append(steps)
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
  const choices=[
   ...(!guest&&s&&model().auto&&!pathTask(s)?[['auto','自动继承 · '+(opts[0]?.title||'暂无可用来源')]]:[]),
   ...opts.map((o,i)=>['opt'+i,o.title]),
   ...(allow('structure')?[['xsd','从本地选择 XSD 结构…']]:[]),
   ...(allow('trajectory')?[['trajectory','从本地选择 XTD 轨迹…']]:[]),
   ...(allow('structure')?keys.map(k=>[k,nameOf(k)+' · '+(k.startsWith('builtin/')?'内置组分':'个人库')]):[])
  ]
  const v=await ask(guest?'添加吸附质':s?'更换输入 · '+taskName(s):'指定下一步输入',select('source','可用来源',choices[0]?.[0],choices)+hint(guest?'请选择非周期单分子 XSD。':'指定的来源会固定保留。XTD 需要同目录下的同名 TRJ。'),'选择')
  if(!v)return
  const key=v.source
  let ref=null
  if(key==='xsd'||key==='trajectory'){
   const path=await invoke('pick_file',{kind:key})
   if(!path)return
   ref=await verified({path})
  }else if(key.startsWith('opt')){
   const opt=opts[Number(key.slice(3))]
   ref=opt.ref.step?opt.ref:await verified({key:opt.ref.key})
  }else if(key!=='auto')ref=await verified({key})
  checkpoint()
  if(guest){
   const g={inputDocument:ref.key||ref.path}
   for(const k of gFields[s.task])g[k]=({loading:1,fugacity:100,startKPa:.1,endKPa:100})[k]
   s.guests.push(g)
  }else if(s)s.source=ref
  else pending=ref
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
  checkpoint();s.settings=settings;commit(false)
 }
 async function run(one){
  if(!env.available)throw Error('请先在「我的项目」检查 MS 连接。')
  const before=plan(),was=chosen(before)
  await readProjectRuns()
  const rows=plan()
  unavailable(rows)
  const selected=one?rows.filter(r=>r.s.id===was?.s.id):rows
  unavailable(selected)
  const sources={},ids=[],summary=[]
  for(const r of selected){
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
 async function move(from,to){
  const list=ensure()
  if(!list[from]||!list[to]||from===to)return
  const original=plan(list)
  const item=list.splice(from,1)[0];list.splice(to,0,item)
  const next=plan(list)
  const changes=next.map(a=>{
   const before=original.find(b=>b.s===a.s)
   if(before.pick?.title===a.pick?.title)return ''
   return hint(taskName(a.s)+' · '+(before.pick?.title||'未指定')+' → '+(a.pick?.title||a.error))
  }).join('')
  if(changes&&!await ask('移动后输入将变化',changes,'确认移动'))return
  checkpoint()
  model().steps=[...model().steps.filter(s=>submitted.has(s.id)),...list]
  current=item.id;commit()
 }
 async function act(op){
  const [,key,p,q]=op.split(':'),i=Number(p)
  const rows=plan(),r=chosen(rows),s=r?.s
  switch(key){
   case 'refresh':await readProjectRuns();repaint();return
   case 'quick':access(fitTask(p,q));append([build(p,q)]);return
   case 'clear':{
    if(!s||!Object.hasOwn(s.settings,p)||flowParamStatus(s,p)?.state!=='unsupported')return
    checkpoint();delete s.settings[p];return commit(false)
   }
   case 'json':return json(s)
   case 'reuse':return repeat(p)
   case 'pick':current=rows[i].s.id;repaint(true);return
   case 'up':case 'down':return move(i,i+(key==='up'?-1:1))
   case 'add':return picker()
   case 'legacy':return legacy()
   case 'combo':return combos()
   case 'source':return chooseSource(r)
   case 'guest':return chooseSource(r,true)
   case 'dropGuest':checkpoint();s.guests.splice(i,1);break
   case 'undo':case 'redo':{
    const stack=key==='undo'?undo:redo
    if(!stack.length)return
    const next=stack.pop();(key==='undo'?redo:undo).push(snapshot())
    m.workflow=next.flow;current=next.current;pending=next.pending;break
   }
   case 'manual':case 'auto':{
    if(model().auto===(key==='auto'))return
    checkpoint()
    if(key==='manual')for(const a of rows)if(!a.s.source&&a.pick)a.s.source=a.pick.ref
    model().auto=key==='auto'
    if(model().auto)toast('新步骤将自动继承。已指定来源可在「更换」中恢复自动。')
    break
   }
   case 'dup':{
    access(fitTask(s.module,s.task))
    checkpoint()
    const copy=structuredClone(s);copy.id=crypto.randomUUID()
    current=copy.id;model().steps.splice(model().steps.indexOf(s)+1,0,copy);break
   }
   case 'remove':{
    const target=p===undefined?r:rows[i]
    if(!target)return
    const downstream=rows.filter(a=>a.pick?.ref.step===target.s.id)
    if(downstream.length&&!await ask('移除第 '+(target.index+1)+' 步「'+taskName(target.s)+'」？',hint(downstream.map(a=>taskName(a.s)).join('、')+' 将失去原上游。请核对新的输入。'),'移除'))return
    checkpoint()
    model().steps.splice(model().steps.indexOf(target.s),1)
    if(target===r)current=rows[r.index+1]?.s.id||rows[r.index-1]?.s.id||''
    return commit(target===r)
   }
   case 'single':case 'run':return run(key==='single')
   default:throw Error('操作不可用')
  }
  commit()
 }
 function input(t){
  if(!t.closest('.flowParams,.wfGuests'))return false
  const step=selected()
  if(!step)return false
  if(t.id==='flowSearch')return flowParamInput(t,step,officialCatalog)
  if(!t.dataset.snapshot){checkpoint();t.dataset.snapshot='1'}
  if(t.dataset.wg!=null)step.guests[+t.dataset.wg][t.dataset.field]=t.value===''?'':Number(t.value)
  else if(!flowParamInput(t,step,officialCatalog))return false
  changed()
  const rows=plan(),r=chosen(rows)
  // Keep the list and history mounted while typing. Only dependent labels need updating.
  const inspector=$('.wfInspector'),offset=inspector.scrollTop
  inspector.innerHTML=summary(rows,r)
  inspector.scrollTop=offset
  if(rows.some(a=>a.incompatible)||$('footer .wfBlocked')){
   // A stale enum value can be fixed without remounting the active input.
   const banner=$('.wfConflict')
   if(banner){banner.hidden=!r.incompatible;banner.textContent=r.incompatible}
   const prev=$('footer [data-op="wf:single"]'),next=$('footer [data-op="wf:run"]')
   ;(prev.closest('.wfBlocked')||prev).outerHTML=runActions(rows,r)
   ;(next.closest('.wfBlocked')||next).remove()
  }
  const items=$('.wfList').querySelectorAll('.wfStep')
  for(const a of rows){
   const item=items[a.index],text=stepItem(a,r,rows.length)
   if(item&&(a===r||a.pick?.ref.step===step.id))item.outerHTML=text
  }
  $('.wfHead h1').textContent=taskName(step)
  const from=$('.wfSource span')
  from.querySelector('b').textContent=r.pick?.title||r.waiting||'选择来源'
  from.querySelector('small').textContent='输入'+(r.pick?kind(r.pick.type):'')+' · '+sourceMode(step)
  $('[data-op="wf:undo"]').disabled=false;$('[data-op="wf:redo"]').disabled=true
  return true
 }
 async function open(module,task,k){
  access(fitTask(module,task))
  if(k)access(flowParamStatus({module,task},k))
  await go(4)
  const found=ensure().find(s=>s.module===module&&s.task===task)
  if(found){current=found.id;repaint(true)}
  else append([build(module,task)])
  if(k){
   const find=$('#flowSearch');find.value=k;flowParamInput(find,selected(),officialCatalog)
   const t=$('[data-flow-setting="'+CSS.escape(k)+'"]')
   t?.focus();t?.scrollIntoView({block:'center'})
  }
 }
 function attach(ref){
  const s=selected()
  checkpoint()
  if(s)s.source=ref
  else pending=ref
  commit()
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
 return {ensure,view,mount,remember,act,guide,updateDuration,input,open,output,attach,move,fork,leave:()=>{locator=false},isLocator:()=>locator}
})()
const useFlowOutput=(j,o,save)=>flowUI.output(j,o,save)
const openFlowTask=(module,task,key='')=>flowUI.open(module,task,key)
document.addEventListener('change',e=>{
 if(e.target.matches('[data-wf-duration],[data-wf-unit]'))flowUI.updateDuration(e.target)
})
document.addEventListener('focusout',e=>{if(e.target.dataset)delete e.target.dataset.snapshot})
document.addEventListener('keydown',e=>{
 if(page!==4||dialog.open||!$('.wfRail')||flowUI.isLocator()||!e.ctrlKey||e.target.matches('input,textarea,select'))return
 if(['z','y'].includes(e.key.toLowerCase())){e.preventDefault();guard(()=>flowUI.act(e.shiftKey||e.key.toLowerCase()==='y'?'wf:redo':'wf:undo'))}
})
document.addEventListener('dragstart',e=>{
 const row=e.target.closest('[data-wf-index]')
 if(row)e.dataTransfer.setData('application/x-molnest-step',row.dataset.wfIndex)
})
document.addEventListener('dragover',e=>{
 if(e.target.closest('[data-wf-index]')&&e.dataTransfer.types.includes('application/x-molnest-step'))e.preventDefault()
})
document.addEventListener('drop',e=>{
 const row=e.target.closest('[data-wf-index]'),from=e.dataTransfer.getData('application/x-molnest-step')
 if(row&&from!==''){e.preventDefault();guard(()=>flowUI.move(+from,+row.dataset.wfIndex))}
})


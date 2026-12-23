let queueInfo={}
async function queueSnapshot(read=rpc){
 if(sharedQueueRead)return read('queueSnapshot')
 const [jobs,info]=await Promise.all([read('jobs'),read('queue',{action:'info'})])
 return {jobs,info}
}
async function readQueue(){
 const next=await queueSnapshot()
 jobs=next.jobs;queueInfo=next.info
}
async function review(kind,module,extra={}){
 const reason=window.extraFitProblem?.(kind,module)
 if(reason)throw Error(reason)
 const check=await rpc('preflight',{file,project:m,kind,module,logMode:extra.logMode||'merged',...(extra.batch===true&&{batch:true})})
 return {
  html:'<div class="health"><strong>提交前检查</strong>'+check.lines.map(t=>hint('✓  '+t)).join('')+
    check.warnings.map(warn).join('')+hint('许可证及数值结果需在运行时核实。排队任务轮到后会自动启动。')+
    (check.stale?'<label class="accept"><input type="checkbox" id="useOld" required>我确认本次沿用旧模型</label>':'')+'</div>',
  restraintAtoms:check.restraintAtoms,params:{checkId:check.checkId,acceptStale:check.stale}
 }
}
const statusLabels={preparing:'暂存输入',submitted:'已提交',running:'运行中',queued:'排队中',completed:'已结束',failed:'失败',unknown:'待核实',released:'已解除占位',cancelled:'已取消',stopped:'已停止'}
const when=t=>t?new Date(t).toLocaleString():'—'
let jobFilter='all'
const jobSections={active:'进行中',waiting:'排队中',attention:'需处理',done:'已完成',closed:'已取消或停止',removed:'已移除'}
const removableJob=j=>['failed','cancelled','stopped','released','completed'].includes(j.status)
const hiddenKey=id=>'molnest.removed.'+id
function removedJob(j){
 try{return removableJob(j)&&localStorage.getItem(hiddenKey(j.id))==='1'}catch{return false}
}
function jobSection(j){
 if(removedJob(j))return 'removed'
 if(j.status==='queued')return 'waiting'
 if(['unknown','failed'].includes(j.status))return 'attention'
 if(j.status==='completed')return 'done'
 return removableJob(j)?'closed':'active'
}
async function centerAction(op){
 const [,kind,id]=op.split(':')
 if(kind==='pulse')return window.mnPulse.locate(id)
 if(kind==='filter'){jobFilter=id;draw(false);return}
 if(kind==='projects')return chooseJobProject(Number(id))
 const j=jobs.find(r=>r.id===id)
 if(!j||!removableJob(j))throw Error('只能移除已结束的记录，请刷新任务中心。')
 if(kind==='remove'){
  if(!await ask('从任务中心移除？',hint(jobCaption(j)+' · '+when(j.submittedAt))+hint('保留项目、结果和日志。可在本机「已移除」中恢复。'),'移除','取消'))return
  localStorage.setItem(hiddenKey(id),'1')
 }else if(kind==='purge'&&removedJob(j)){
  const {dirs,reason}=await rpc('queue',{action:'purgePreview',id,project:m})
  const selection=dirs.length?select('scope','删除范围','record',[['record','仅永久删除记录，保留磁盘文件'],['files','永久删除记录和下列目录中的所有文件']])+
   '<div class="purgePaths">'+dirs.map(hint).join('')+'</div>'+hint('如选择删除文件，目录中自行放入的内容也会删除。请先确认没有其他项目或外部程序使用这些文件。'):hint(reason)
  const answer=await ask('永久删除这条任务？',hint(jobCaption(j)+' · '+when(j.submittedAt))+selection+
    warn('无法从「已移除」恢复。不会删除项目文件和个人组分库。'),'永久删除','取消')
  if(!answer)return
  await rpc('queue',{action:'purge',id,confirmed:true,scope:answer.scope||'record',dirs,submittedAt:j.submittedAt,project:m})
  localStorage.removeItem(hiddenKey(id))
  await go(5)
  toast(answer.scope==='files'?'已永久删除任务和文件':'已永久删除任务记录')
  return
 }else if(kind==='restore'){
  localStorage.removeItem(hiddenKey(id))
  jobFilter='all'
 }else return
 draw(false)
 toast(kind==='restore'?'任务已恢复':'已移除，可在「已移除」中恢复')
}
function jobList(){
 const rows=jobs.map((j,i)=>({j,i,section:jobSection(j)}))
 const visible=rows.filter(r=>r.section!=='removed')
 const current=new Set(projectRuns.map(r=>r.id))
 const filters={all:['全部',visible],project:['本项目',visible.filter(r=>current.has(r.j.id))],
  active:['进行中',visible.filter(r=>['active','waiting'].includes(r.section))],
  attention:['需处理',visible.filter(r=>r.section==='attention')],
  done:['已完成',visible.filter(r=>r.section==='done')],
  removed:['已移除',rows.filter(r=>r.section==='removed')]}
 const unavailable=!file||!!historyError
 const active=unavailable&&jobFilter==='project'?'all':jobFilter
 const tabs=Object.entries(filters).map(([key,[label,items]])=>{
  if(key==='project'&&unavailable)return '<button disabled aria-pressed="false">'+label+'</button>'
  return '<button data-op="center:filter:'+key+'" aria-pressed="'+(active===key)+'">'+label+' <small>'+items.length+'</small></button>'
 }).join('')
 const note=!file?bar(hint('尚未打开已保存的项目。打开项目后可筛选它的任务。'),btn('open','打开项目','soft')):
  historyError?hint('项目记录读取失败，暂时无法按项目筛选。'):''
 const selected=filters[active][1]
 const sections=Object.entries(jobSections).map(([key,label])=>{
  const group=selected.filter(r=>r.section===key)
  if(!group.length)return ''
  if(key==='waiting')group.sort((a,b)=>a.j.queuePosition-b.j.queuePosition)
  return '<h2 class="jobHead">'+label+' · '+group.length+'</h2>'+group.map(({j,i})=>jobCard(j,i)).join('')
 }).join('')
 return '<div class="jobTabs">'+tabs+'</div>'+note+(active==='project'&&typeof archivePanel==='function'?archivePanel():'')+(sections||empty(active==='project'?'暂无本机任务':'暂无任务',active==='all'?'提交任务后，可在这里查看进度和结果。':'此分类下没有记录。',active==='all'?'':btn('center:filter:all','查看全部','soft')))
}
function jobCaption(j){
 const project=j.projectFile?base(j.projectFile).replace(/\.molp$/i,''):''
 const name=j.name&&j.name!=='未命名项目'&&j.name!==project?j.name:''
 const number=/^(\d+)_/.exec(base(j.jobDir||''))?.[1]
 return [project||name||'未命名项目',project&&name,number&&'#'+number].filter(Boolean).join(' · ')
}
function jobLabel(j){
 if(j.batch)return '轨迹分析 · '+(j.batchTasks?.length||j.totalSteps||'—')+' 项'
 if(j.kind==='workflow')return '计算流程 · '+(j.totalSteps||j.steps?.length||j.parameters?.tasks?.length||'—')+' 步'
 if(j.kind==='pack')return '分子装填'
 if(j.kind==='research')return definitions.catalog[j.module]?.items[j.task]?.[0]||j.task||j.module
 return [j.module,officialTasks[j.task]||j.task].filter(Boolean).join(' · ')
}
function outputUseLabel(o){return o.type==='structure'?'使用末态结构':'使用轨迹'}
function canUseOutput(j,o){
 if(!j||!o||removedJob(j)||!['structure','trajectory'].includes(o.type))return false
 if(j.status!=='completed'&&!(j.kind==='workflow'&&['failed','cancelled','stopped'].includes(j.status)))return false
 return !j.steps?.length||j.steps[o.step-1]?.status==='completed'
}
async function outputAction(op){
 const match=/^(outputUse|outputSave):([^:]+):(0|[1-9]\d*)$/.exec(op)
 const job=match&&jobs.find(j=>j.id===match[2])
 const output=job?.outputs?.[Number(match[3])]
 if(!canUseOutput(job,output))throw Error('结果不可用，请刷新任务中心。')
 const save=match[1]==='outputSave'
 if(save&&output.type!=='structure')throw Error('仅可将 XSD 结构加入个人库。')
 return await useFlowOutput(job,output,save)
}
function workflowOrigin(j,s){
 const ref=s.source
 if(!ref)return '来源未记录'
 const kind=/\.xtd$/i.test(s.inputDocument)?'轨迹':/\.xsd$/i.test(s.inputDocument)?'结构':''
 const prior=ref.step&&j.steps.find(t=>t.id===ref.step)
 if(prior)return '来自第 '+prior.step+' 步'+(kind==='结构'?'末态结构':kind)
 if(!Number.isInteger(ref.input))return '上游来源待核对'
 const input=(j.inputs||projectRuns.find(r=>r.id===j.id)?.inputs)?.[ref.input]
 const owner=input?.upstreamId&&jobs.find(t=>t.id===input.upstreamId)
 return '来自'+(owner?jobCaption(owner):'输入 '+(ref.input+1))+(kind?' · '+kind:'')
}
// Keep the submission order even if an analysis fails before it has a result.
function batchSourceLabel(path){
 const folder=path.match(/_Results[\\/](\d+)_[^\\/]+[\\/]/i)?.[1]
 return (folder?'#'+folder+' · ':'')+base(path)
}
function stepStatus(job,s){
 // A disconnected worker can leave its last written step marked running.
 return s?.status==='running'&&job.status!=='running'?'unknown':s?.status
}
function batchResults(j,readOnly,index){
 const tasks=j.batchTasks||[],steps=j.steps||[]
 const closed=removableJob(j)
 const edit=!readOnly&&closed&&index!=null
 const reports=new Map((j.verification||[]).map(r=>[r.step,r]))
 const rows=tasks.map(({task,parameters:p},i)=>{
   const n=i+1,s=steps[i],done=s?.status==='completed'
   const state=done?'已完成':statusLabels[stepStatus(j,s)]||(closed?'未运行':'待运行')
   const name=definitions.catalog.trajectory.items[task]?.[0]||task
   const group=(side,short=false)=>{
     const value=p['selection'+side]||''
     const kind=p['group'+side]||(value?'Set':'All')
     if(kind==='Recipe')return recipeLabel(value,short)
     const label=definitions.groupModes[kind]?.[0]||kind
     let text=value
     if(short&&value.length>20){
       if(kind==='Range'||kind==='Fragment'){
         const parts=value.split(/[,，]/)
         if(parts.length>4)text=parts.slice(0,3).join(',')+',…,'+parts.at(-1)
       }else text=value.slice(0,12)+'…'+value.slice(-5)
     }
     return (short?label.split(' · ')[0]:label)+(text?' '+text:'')
   }
   const both=!['MSD','Diffusion'].includes(task)
   const b=both&&group('B',true)
   const groups=group('A',true)+(b&&b!=='全体系'?'  /  '+b:'')
   const params=task==='HydrogenBonds'?'氢到受体 ≤ '+p.cutoff+' Å · 供体–氢–受体角 ≥ '+p.minAngle+'°':
     p.cutoff!=null?'截断距离 '+p.cutoff+' Å · 分箱宽度 '+p.binWidth+' Å':''
   const report=reports.get(n)
   const display=done&&s.outputDocument&&!readOnly&&index!=null?btn('taResult:'+index+':'+n,'打开数据表','soft'):''
   const detail=(s?.summary&&s.groupCounts?hint(s.summary):
     hint('A 组 · '+group('A'))+(both?hint('B 组 · '+group('B')):'')+(s?.summary?hint(s.summary):''))+
     (params?hint(params):'')+(s?.error?warn(s.error):'')+(s?.outputDocument?hint(s.outputDocument):'')+
     (report&&!readOnly?verificationView({verification:[report]}):'')+
     (edit?btn('taRetry:'+index+':'+n,'复制本项到草稿','soft'):'')
   return '<section class="jobAnalysis"'+(window.mnPulse?.step(j,s,n)||'')+'><details><summary><b>'+n+' · '+esc(name)+'</b>'+
     '<span class="'+(s?.status==='failed'?'jobIssue':'')+'">'+esc(state)+'</span>'+
     '<small>'+esc(groups)+'</small></summary><div>'+detail+'</div></details>'+display+'</section>'
 }).join('')
 const again=edit?bar((steps.some(s=>s.status==='failed')?btn('taRetry:'+index+':failed','仅修改失败项','soft'):'')+
   btn('taRetry:'+index+':all','全部复制到草稿')):''
 return '<div class="jobBatch">'+rows+again+'</div>'
}
// Use the server's verified output list. The original outputDocument may be an MS project.
function jobResults(j,readOnly=false,jobIndex){
 if(removedJob(j))return ''
 if(j.batch)return batchResults(j,readOnly,jobIndex)
 const flow=j.kind==='workflow'
 const steps=flow?j.steps||[]:[null]
 const groups=new Map()
 for(const [i,o] of (j.outputs||[]).entries()){
  if(!canUseOutput(j,o))continue
  const key=flow?o.step:0
  if(!groups.has(key))groups.set(key,[])
  const model=o.type==='structure'
  let label=model?(j.kind==='pack'?'装填结构':'末态结构')+' · XSD':'轨迹 · XTD + TRJ'
  if(!flow&&(j.steps||[]).length>1)label='第 '+o.step+' 步 · '+label
  const packed=model&&j.kind==='pack'&&j.outputs.length===1&&o.path===j.outputDocument&&jobIndex!=null
  const use=packed?'next:'+jobIndex:'outputUse:'+j.id+':'+i
  const save=packed?'result:'+jobIndex:'outputSave:'+j.id+':'+i
  const buttons=btn(use,outputUseLabel(o),'soft')+(model?btn(save,'加入个人库'):'')
  groups.get(key).push(readOnly?hint(label+' · '+o.path):
    '<div class="jobOutput">'+esc(label)+'<div class="row">'+buttons+'</div></div>')
 }
 const body=steps.map(s=>{
  const outputs=groups.get(s?.step||0)||[]
  const name=s?'第 '+s.step+' 步 · '+jobLabel(s):''
  const stage=s?row(name,s.status==='completed'?'已完成':statusLabels[stepStatus(j,s)]||s.status)+hint(workflowOrigin(j,s)):''
  const project=readOnly&&s?.project?hint('MS 项目 · '+s.project):''
  return stage||outputs.length?'<section'+(s&&window.mnPulse?.step(j,s)||'')+'>'+stage+outputs.join('')+project+'</section>':''
 }).join('')
 const note=j.outputReason&&(flow||j.kind==='official'||/\.xsd$/i.test(j.outputDocument))?hint(j.outputReason):''
 return body?'<div class="jobResults">'+body+'</div>'+note:note
}
function jobProjects(j,i){
 const items=[]
 for(const [n,p] of (j.projects||[]).entries()){
  // Keep the original index for openResult, even when only some steps finished.
  if(j.status!=='completed'&&!j.steps?.some(s=>s.base===p.step&&s.status==='completed'))continue
  items.push({op:'project:'+i+':'+n,step:p.step,file:base(p.path||'')})
 }
 return items
}
async function chooseJobProject(i){
 const job=jobs[i],items=job?jobProjects(job,i):[]
 if(!items.length)throw Error('MS 项目不可用，请刷新任务中心。')
 const selected=await new Promise(resolve=>{
  const choices=items.map(({op,step,file})=>{
   const repeated=items.some(p=>p.step===step&&p.op!==op)
   return '<button value="'+esc(op)+'">'+esc(repeated&&file?step+' · '+file:step||file)+'</button>'
  }).join('')
  dialog.innerHTML='<form method="dialog" class="jobProjects"><h2 id="jobProjectsTitle">打开 MS 项目</h2>'+
   '<div class="jobProjectList">'+choices+'</div>'+bar('<button value="">取消</button>')+'</form>'
  dialog.setAttribute('aria-labelledby','jobProjectsTitle')
  const list=dialog.querySelector('.jobProjectList')
  list.onkeydown=e=>{
   if(e.isComposing||e.altKey||e.ctrlKey||e.metaKey||e.shiftKey)return
   const buttons=[...list.children],current=buttons.indexOf(e.target)
   const next={ArrowDown:current+1,ArrowUp:current-1,Home:0,End:buttons.length-1}[e.key]
   if(next===undefined)return
   e.preventDefault()
   buttons[(next+buttons.length)%buttons.length].focus()
  }
  dialog.returnValue=''
  dialog.onclose=()=>{
   dialog.removeAttribute('aria-labelledby')
   resolve(dialog.returnValue)
  }
  dialog.showModal()
 })
 if(!selected)return
 if(job!==jobs[i]||!items.some(p=>p.op===selected))throw Error('MS 项目不可用，请刷新任务中心。')
 return action(selected)
}
function jobFileButton(op,label,path,title='',more=false){
 const icon=(d,size,cl='')=>'<svg aria-hidden="true" class="'+cl+'" width="'+size+'" height="'+size+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="'+d+'"/></svg>'
 return '<button class="jobFile" data-op="'+esc(op)+'"'+(title?' title="'+esc(title)+'"':'')+
   (more?' aria-haspopup="dialog"':'')+'>'+icon(path,16)+esc(label)+(more?icon('M6 9l6 6 6-6',12,'jobChevron'):'')+'</button>'
}
function jobActions(j,i,removed){
 const projects=jobProjects(j,i)
 const project=projects.length===1?jobFileButton(projects[0].op,'打开 MS 项目',icons[3],projects[0].step):
   projects.length?jobFileButton('center:projects:'+i,'打开 MS 项目',icons[3],'',true):''
 const folder=jobFileButton('folder:'+i,'结果文件夹',icons[0])
 const log=j.logPath?jobFileButton('log:'+i,'查看日志','M5 3h10l4 4v14H5z M14 3v5h5 M9 12h6 M9 16h6'):''
 const manage=removed?btn('center:restore:'+j.id,'恢复记录','soft')+btn('center:purge:'+j.id,'永久删除','jobPurge'):
   removableJob(j)?btn('center:remove:'+j.id,'从列表移除','jobRemove'):''
 return '<div class="jobActions"><div class="jobFiles">'+project+folder+log+'</div>'+
   (manage?'<div class="jobManage">'+manage+'</div>':'')+'</div>'
}
function jobCard(j,i){
 const removed=removedJob(j)
 const control=(key,label,disabled=false)=>btn('queue:'+key+':'+j.id,label,'soft',disabled)
 const complete=j.status==='completed'
 const queued=j.status==='queued'
 const mainAction=complete&&/\.(csv|std|xsd)$/i.test(j.outputDocument)?(j.outputDocument.endsWith('.csv')?btn('csv:'+i,'查看数据','soft push'):btn('model:'+i,j.outputDocument.endsWith('.std')?'在 MS 中打开数据表':'在 MS 中打开','soft push')):''
 const name=jobLabel(j)
 const actions=removed?[]:[
  queued&&control('up','上移',j.queuePosition===1),queued&&control('down','下移',j.queuePosition===queueInfo.waiting),
  queued&&control('cancel','取消排队'),j.canStop&&control('stop','本步后停止'),j.canReconnect&&control('reconnect','重新连接'),
  j.canRelease&&control('release','核实后解除占位'),j.canRetry&&control('retry',j.kind==='pack'?'重新装填':'从失败步重跑')
 ].filter(Boolean)
 const steps=j.kind==='workflow'||j.batch?'':(j.steps||[]).map(s=>'<div'+(window.mnPulse?.step(j,s)||'')+'>'+row(s.step+' · '+(officialTasks[s.task]||s.task),statusLabels[stepStatus(j,s)]||s.status)+'</div>').join('')
 return '<div class="card runItem" tabindex="-1" data-job="'+esc(j.id)+'">'+bar('<strong class="taskTitle">'+esc(name)+'</strong>','<span class="pill" data-mn-state="'+esc(j.alert?'alert':j.status)+'">'+esc(queued?'队列 '+j.queuePosition:j.batch&&j.partial?'部分完成':statusLabels[j.status]||j.status)+'</span>',mainAction,window.mnPeek?.button('任务记录')||'')+
 hint([jobCaption(j),(j.cores||'—')+' 核',when(j.submittedAt)].join(' · '))+
 (j.batch&&j.batchSource?hint('轨迹 · '+batchSourceLabel(j.batchSource)):'')+
 (j.stage&&(!j.batch||!j.summary)?hint(j.stage):'')+(window.mnPulse?.progress(j)||'')+(window.MNLiveChart?.render(j)||'')+
 forceReport(j)+(j.summary?hint(j.summary):'')+(j.error?warn(j.error):'')+(j.alert?warn(j.alert):'')+(j.stopRequested?hint('已请求本步结束后停止'): '')+
 (actions.length?'<div class="jobControls">'+actions.join('')+'</div>':'')+(steps.length?'<details class="jobDetails"><summary>计算步骤 · '+j.steps.length+'</summary><div class="stageList">'+steps+'</div></details>':'')+
 (!j.batch&&j.verification?.length?verificationView(j):'')+
 jobResults(j,false,i)+jobActions(j,i,removed)+
 fold('原始文件与路径',(j.batch&&j.batchSource?hint('输入轨迹 · '+j.batchSource):'')+hint(j.jobDir)+bar(j.workDir?btn('raw:'+i,'打开原始目录'):'',btn('copydir:'+i,'复制结果路径'),j.workDir?btn('copywork:'+i,'复制原始目录'):''))+'</div>'
}
function jobsView(){
 const q=queueInfo
 return [title('任务中心',btn('jobs','刷新','push soft'))+jobList(),
 '<h2>串行队列</h2>'+row('等待中',q.waiting)+row('每项核数上限',q.maxCores)+row('可用逻辑核',q.availableCores)+'<div class="stat"><span class="muted">空闲内存</span><b data-queue-memory>'+esc(q.freeMemory||'—')+'</b></div>'+
 bar(btn('queue:limit','设置上限','soft'),btn('queue:resume','恢复调度','soft',!q.waiting||!!q.active||!!q.blocked))+
 (q.blocked?warn('请先核对失联任务。队列暂不启动新计算。'):'')+
 hint('仅调度 MolNest 任务，外部 MS 和 G16 作业不受影响。上限限制请求核数，不会改写已提交的参数。')+projectJournal()+
 fold('离开前与重启后',hint('关闭窗口后保持开机和登录。系统重启后请核实作业再恢复调度。超过 30 分钟没有观察到进展会提示核对。')+hint('可取消排队或让组合任务在当前步骤后停止。单步求解请在 MS 核实作业后管理。')),
 btn('goto:4','计算任务','primary')]
}
async function queueAction(op){
 const [,action,id]=op.split(':'),q=queueInfo,j=jobs.find(j=>j.id===id)
 const p={action,id}
 if(action==='limit'){
  const a=await ask('每项任务的核数上限',field('cores','1 至 '+q.availableCores+' 核',q.maxCores,'number','min=1 max='+q.availableCores+' required')+hint('已运行的任务不变。超过新上限的排队任务会等待。'),'保存')
  if(!a)return
  p.maxCores=Number(a.cores)
 }
 const questions={
  cancel:['取消这项排队任务？','保留提交记录和输入副本。','取消排队'],
  release:['确定原作业已结束？','先去 MS 和原始目录核实。解除占位后，等待中的作业可能立即运行。此操作不会终止原进程。','已核实并解除'],
  stop:['本步完成后停止？','保留已完成的步骤，不启动下一步。不会中断当前求解。','停止后续步骤'],
  retry:j?.kind==='pack'?['重新装填？','沿用失败时的组分快照和装填参数，在新目录运行。会占用 MS 许可和本机资源。','加入队列']:['从第 '+j?.step+' 步重新运行？','将从保存的结构重新运行失败步和后续步骤，不继承轨迹或波函数。会占用 MS 许可和本机资源。','加入队列'],
  resume:['恢复队列调度？','请确认没有需要先核对的外部作业。排队的计算可能立即启动。','恢复调度']
 }
 if(questions[action]){
  const [head,msg,ok]=questions[action]
  if(!await ask(head,(j?hint(j.name+' · '+j.jobDir):'')+warn(msg),ok,'返回'))return
  p.confirmed=true
 }
 await rpc('queue',p);if(action==='retry')jobFilter='all';await go(5)
}

// Scope recency to this open model. Only page numbers and catalog IDs are
// remembered. Components always come from the live library and recipe.
const findHistory=new WeakMap()
function rememberFind(kind,id){
 let recent=findHistory.get(m)
 if(!recent){recent={pages:[],tasks:[]};findHistory.set(m,recent)}
 const list=recent[kind]
 if(list[0]!==id)recent[kind]=[id,...list.filter(x=>x!==id)].slice(0,3)
}
document.addEventListener('focusin',e=>{
 const key=e.target.dataset?.flowSetting
 if(!key)return
 const owner=e.target.closest('.flowParams')?.dataset.fpOwner
 const step=m.workflow?.steps.find(s=>s.id===owner)
 if(step)rememberFind('tasks',step.module+'.'+step.task+'.'+key)
})
async function findFlowTask(module,task,key){
 if(!key){await openFlowTask(module,task);rememberFind('tasks',module+'.'+task);return}
 await openFlowTask(module,task,key)
 // The editor opens the correct group and scrolls its focused control into view.
 const field=document.activeElement
 if(field?.dataset?.flowSetting!==key)return
 const control=field.closest('.fpControl')
 control.classList.add('findHit')
 field.addEventListener('blur',()=>control.classList.remove('findHit'),{once:true})
}
function searchEntry(name,section,aliases,visit,fit,id){
 return {name,section,words:[name,section,aliases].join(' ').toLowerCase(),label:name.toLowerCase(),visit,fit,id}
}
// Cache only catalog labels and actions. The current connection determines MS
// support when a row is displayed or opened. Library and project data stay live.
let findCatalog
function catalogEntries(){
 if(!officialCatalog)return []
 if(findCatalog?.source===officialCatalog)return findCatalog.entries
 const entries=[]
 for(const [module,group] of Object.entries(officialCatalog)){
  for(const [task,spec] of Object.entries(group)){
   const label=officialTasks[task]||task,section=module==='Analysis'?'Forcite 分析':module
   const id=module+'.'+task
   entries.push(searchEntry(label,section,task,()=>findFlowTask(module,task),()=>window.msFit?.task(module,task),id))
   for(const [k,d] of Object.entries(spec.settings)){
    const meta=typeof flowParamMeta==='function'?flowParamMeta({module,task},k,d):{}
    const human=meta.label||officialLabel(k)
    entries.push(searchEntry(human&&human!==k?human+' · '+k:k,section+' / '+label,[task,k,meta.group].join(' '),
     ()=>findFlowTask(module,task,k),()=>window.msFit?.param(module,task,k),id+'.'+k))
   }
  }
 }
 findCatalog={source:officialCatalog,entries}
 return entries
}
function searchItems(){
 const all=[]
 pages.forEach((name,i)=>{
  if(i===11)return
  const aliases=['文件 连接 项目','SMILES','组分 数量','密度 盒子 高级装填 近接触 范德华 缩放','任务 全部任务 计算工作台 参数 流程','队列 日志 结果','水 钙 钠','设置','MSD','力场','接触角','','谐和距离约束 原子对 弹簧力常数 Ca-O Harmonic Restraint','多段 合并 去重 距离 原子对 接触 接触率 桥接 钙桥 Ca-O']
  all.push(searchEntry(name,'页面',aliases[i],()=>go(i),undefined,i))
 })
 for(const [idx,module] of researchPages.entries()){
  for(const [id,[name,,note]] of Object.entries(definitions.catalog[module].items)){
   const task=module+'.'+id
   all.push(searchEntry(name,pages[8+idx],id+' '+note,async()=>{
    await go(8+idx);await setAnalysis('analysis',id);rememberFind('tasks',task)
   },undefined,task))
  }
 }
 all.push(...catalogEntries())
 for(const key of keys)all.push(searchEntry(nameOf(key),'组分库',key,async()=>{await go(6);const f=$('#filter');f.value=key;f.dispatchEvent(new Event('input',{bubbles:true}));f.focus()},undefined,key))
 return all
}
function suggestedFinds(items){
 const recent=findHistory.get(m)
 const pages=recent?.pages.filter(i=>i!==page)??[],tasks=recent?.tasks??[]
 if(!pages.length&&!tasks.length&&!m.components.length&&!m.projectLibrary)return items
 const first=new Map()
 function promote(item,label){
  if(item&&!first.has(item))first.set(item,{...item,section:label})
 }
 for(const id of pages)promote(items.find(t=>t.id===id),'最近访问')
 for(const id of tasks){
  const t=items.find(t=>t.id===id)
  if(t)promote(t,'最近 · '+t.section)
 }
 if(m.components.length||m.projectLibrary){
  const library=new Map(items.filter(t=>t.section==='组分库').map(t=>[t.id,t]))
  for(const {key} of m.components)promote(library.get(key),'本项目配方')
  if(m.projectLibrary)for(const [key,t] of library)if(key.startsWith('project/'))promote(t,'项目组分库')
 }
 return [...first.values(),...items.filter(t=>!first.has(t))]
}
function rankSearch(items,text){
 const q=text.trim().toLowerCase()
 if(!q)return suggestedFinds(items)
 // Stable buckets preserve the order of equal scores without rescoring each comparison.
 const terms=q.split(/\s+/),groups=[[],[],[],[]]
 for(const t of items){
  if(!terms.every(w=>t.words.includes(w)))continue
  const n=t.label
  const score=n===q||n.split(' ').includes(q)?0:n.startsWith(q)?1:n.includes(q)?2:3
  groups[score].push(t)
 }
 return groups.flat()
}
async function openSearch(){
 if(dialog.open||page===4&&flowUI.commitActive?.()===false)return
 const selected=await new Promise(resolve=>{
  dialog.classList.add('finder')
  dialog.innerHTML='<div class="query">'+ic(8,20)+'<input id="globalSearch" type="search" role="combobox" aria-controls="matches" aria-expanded="true" aria-autocomplete="list" aria-label="搜索功能" placeholder="搜索页面、任务、参数或组分" autocomplete="off"><button id="closeFind">Esc</button></div><div id="matches" role="listbox" aria-label="搜索结果"><div class="findRows" role="presentation"></div></div><small id="findCount"></small>'
  const query=$('#globalSearch'),box=$('#matches'),rows=box.firstElementChild,count=$('#findCount')
  const height=44
  box.style.setProperty('--find-row',height+'px')
  let items,list=[],idx=0,item,first=-1,last=-1,moved=false
  let status=officialCatalog?'':'正在加载计算任务和参数…'
  function caption(){
   const match=list[idx]?.fit?.()
   const reason=match?.state==='unsupported'||match?.state==='unknown'?match.reason:''
   const help=list.length?'↑ ↓ 选择　Enter 打开':''
   count.textContent=reason||[list.length+' 项',status,help].filter(Boolean).join('　')
  }
  function rowHTML(i){
   const t=list[i],match=t.fit?.()
   const blocked=match?.state==='unsupported'?' aria-disabled="true" data-ms-reason="'+esc(match.reason)+'" aria-description="'+esc(match.reason)+'"':''
   return '<button type="button" role="option" tabindex="-1" aria-posinset="'+(i+1)+'" aria-setsize="'+list.length+'" id="find-'+i+'" data-index="'+i+'" style="top:'+i*height+'px" title="'+esc(t.name+' · '+t.section)+'"'+blocked+'><span>'+esc(t.name)+'</span><small>'+esc(t.section)+'</small></button>'
  }
  // Keep a buffer around the visible rows and the active descendant even when
  // the user scrolls it out of view. Every index remains reachable by scrolling.
  function paint(){
   if(!list.length)return
   const top=box.scrollTop,start=Math.floor(top/height),end=Math.ceil((top+box.clientHeight)/height)
   if(first<0||(first>0&&start<first+2)||(last<list.length&&end>last-2)){
    first=Math.max(0,start-7)
    last=Math.min(list.length,end+7)
    let html=''
    for(let i=first;i<last;i++)html+=rowHTML(i)
    if(idx<first||idx>=last)html+=rowHTML(idx)
    rows.innerHTML=html
   }
   const previous=rows.querySelector('.current'),active=rows.querySelector('#find-'+idx)
   if(previous===active)return
   previous?.classList.remove('current')
   previous?.removeAttribute('aria-selected')
   active.classList.add('current')
   active.setAttribute('aria-selected','true')
   query.setAttribute('aria-activedescendant',active.id)
  }
  function mark(n){
   if(!list.length)return
   moved=true
   idx=(n+list.length)%list.length
   const top=idx*height
   if(top<box.scrollTop)box.scrollTop=top
   else if(top+height>box.scrollTop+box.clientHeight)box.scrollTop=top+height-box.clientHeight
   paint()
   caption()
  }
  function results(keep){
   // A late catalog must not change the action under Enter or move visible
   // matches. Append its hits until the next edit ranks all sources together.
   const append=keep&&query.value.trim()&&list.length
   if(append){
    list=list.concat(rankSearch(catalogEntries(),query.value))
   }else{
    const previous=keep&&moved?list[idx]:null
    list=rankSearch(items,query.value)
    idx=previous?Math.max(0,list.findIndex(t=>t.words===previous.words)):0
    moved=!!previous
   }
   first=last=-1
   rows.style.height=list.length?list.length*height+'px':''
   if(!append)box.scrollTop=idx*height
   if(!list.length){
    rows.innerHTML=status?'':hint('未找到匹配项，请换一个关键词。')
    query.removeAttribute('aria-activedescendant')
   }else paint()
   caption()
  }
  function choose(i){
   if(list[i]?.fit?.()?.state==='unsupported'){mark(i);query.focus();return}
   if(list[i]){item=list[i];dialog.close()}
  }
  box.onscroll=paint
  box.onclick=e=>{const b=e.target.closest('button');if(b)choose(+b.dataset.index)}
  $('#closeFind').onclick=()=>dialog.close()
  query.oninput=()=>results(false)
  query.onkeydown=e=>{
   if(e.isComposing||e.keyCode===229)return
   if(['ArrowDown','ArrowUp','Enter'].includes(e.key)){
    e.preventDefault()
    if(e.key==='Enter')choose(idx);else mark(idx+(e.key==='ArrowDown'?1:-1))
   }else if(e.key==='Escape'){e.preventDefault();dialog.close()}
  }
  const resize=new ResizeObserver(paint)
  resize.observe(box)
  dialog.onclose=()=>{resize.disconnect();dialog.classList.remove('finder');resolve(item)}
  dialog.showModal();query.focus()
  items=searchItems()
  results(false)
  if(!officialCatalog){
   const current=()=>dialog.open&&query.isConnected
   rpc('officialCatalog').then(data=>{
    if(!current())return
    officialCatalog=data
    items=searchItems()
    status=''
    results(true)
   }).catch(e=>{
    if(!current())return
    status='计算任务和参数加载失败，重新打开可重试。'+(e?.message||String(e))
    caption()
   })
  }
 })
 if(selected)await selected.visit()
}
document.addEventListener('keydown',e=>{
 if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'&&!e.isComposing&&!dialog.open){e.preventDefault();guard(openSearch,true)}
})

// Only the active page moves the white plate. Arrow keys move keyboard focus.
function sidebarTabStop(sidebar,stop){
 for(const button of sidebar.querySelectorAll('button.nav')){
  const index=button===stop?0:-1
  if(button.tabIndex!==index)button.tabIndex=index
 }
}
function sidebarKeys(e){
 if(!['ArrowUp','ArrowDown'].includes(e.key)||!e.target.matches('button.nav'))return
 if(e.defaultPrevented||e.isComposing||e.altKey||e.metaKey||e.ctrlKey||e.shiftKey||dialog.open)return
 e.preventDefault()
 const buttons=[...e.currentTarget.querySelectorAll('button.nav:enabled')]
 const next=buttons[buttons.indexOf(e.target)+(e.key==='ArrowDown'?1:-1)]
 if(next){sidebarTabStop(e.currentTarget,next);next.focus()}
}
function sidebarExit(e){
 if(e.target.matches('button.nav')&&!e.relatedTarget?.matches?.('button.nav'))
  sidebarTabStop(e.currentTarget,e.currentTarget.querySelector('.nav.active'))
}
window.syncSidebarFocus=()=>{
 if(!workbenchLoading())rememberFind('pages',page)
 const sidebar=$('aside'),current=sidebar.querySelector('.nav.active')
 const previous=sidebar.querySelector('.nav[aria-current="page"]')
 if(previous!==current){
  previous?.removeAttribute('aria-current')
  current.setAttribute('aria-current','page')
 }
 sidebarTabStop(sidebar,sidebar.querySelector('button.nav:focus')||current)
 sidebar.addEventListener('keydown',sidebarKeys)
 sidebar.addEventListener('focusout',sidebarExit)
}

// Build from the selected step and its full catalog. Collapsed controls and the DOM are irrelevant.
function flowGuide({project={},steps=[],active,history,auto,cores,source,catalog={}}){
 const lines=[]
 // Free text is data. Never serialize a project, raw error, file reference or user directory.
 function clean(v){
  if(v==null||typeof v==='object')return ''
  if(typeof v==='number')return Number.isFinite(v)?String(v):''
  return String(v).replace(/(?:[a-z]:[\\/]|\\\\|(?:file|https?):\/\/|(?:^|[\s（(=：，])\/(?=\S)|\b(?:result|personal|builtin)\/)[^，。；！？、\r\n）)]*/gi,'（路径已省略）')
   .replace(/\b[a-f0-9]{16,}\b/ig,'（标识已省略）').replace(/[\x00-\x1f\u2028\u2029]+/g,' ').trim()
 }
 const title=s=>{
  if(s.kind==='pack')return '分子装填'
  const label=typeof officialTasks==='object'?officialTasks?.[s.task]:null
  return clean(s.module)+' · '+clean(s.task)+(label?'（'+clean(label)+'）':'')
 }
 const stepNo=id=>steps.findIndex(s=>s.id===id)+1
 const records=Array.isArray(history)?history.filter(j=>!j.projectId||!project.projectId||j.projectId===project.projectId):[]
 const number=j=>String(j.jobDir||'').match(/(?:^|[\\/])(\d{3,9})_[^\\/]*$/)?.[1]
 const tag=j=>number(j)?'#'+number(j)+' ':''
 function component(r,i){
  let name=clean(r.name)
  if(/^(personal|builtin)\/[^\\/:]+\.xsd$/i.test(r.key)){
   name=clean(typeof componentDescription==='function'?componentDescription(r):r.key.split('/')[1].replace(/\.xsd$/i,''))
  }
  return (name||'组分 '+(i+1))+' × '+(clean(r.count)||'待定')
 }
 const recipe=project.components||[]
 const box=project.boxMode==='density'&&project.density?clean(project.density)+' g/cm³':
  project.boxMode==='length'&&project.box?.length===3?project.box.map(clean).join(' × ')+' Å':''
 lines.push('我正在 MolNest 计算工作台配置 Materials Studio 的计算。请根据下列信息用中文指导我，按参数名说明该如何填写。')
 const goal=clean(project.goal)
 lines.push(goal?'我的研究目标是'+goal+'。':'我还没有填写研究目标。请先问我决定计算方案所必需的问题。')
 if(recipe.length)lines.push('项目配方为 '+recipe.map(component).join('、')+'。'+(box?'项目装填设置为 '+box+'。':'')+'本步实际使用的模型以输入来源为准。')
 else lines.push('项目尚未填写配方。')
 const selected=active&&catalog[active.module]?.[active.task]
 const match=typeof window!=='undefined'?window.msFit:null
 const local=k=>match?.setting(active.module,active.task,k)
 const requested=new Set()
 function origin(s,i){
  const ref=s.source
  if(ref?.step){
   const n=stepNo(ref.step)
   if(n&&n<=i)return '指定第 '+n+' 步结果'
   const upstream=records.find(j=>j.kind==='workflow'&&j.parameters?.tasks?.some(t=>t.id===ref.step))
   if(upstream&&['running','submitted','preparing','queued','unknown'].includes(upstream.status)){
    requested.add(upstream)
    const pos=upstream.parameters.tasks.findIndex(t=>t.id===ref.step)+1
    return '等待上游 '+tag(upstream)+'第 '+pos+' 步结果'
   }
   return '指定来源已失效，请检查步骤顺序'
  }
  if(ref?.key||ref?.path){
   const matches=o=>ref.key?o.key===ref.key:o.path===ref.path
   const prior=records.find(j=>j.outputs?.some(matches)||ref.key&&(j.modelKey===ref.key||j.trajectoryKey===ref.key))
   const kind=/\.xtd$/i.test(ref.key||ref.path)?'轨迹':'结构'
   if(prior){
    requested.add(prior)
    const out=prior.outputs?.find(matches)
    return tag(prior)+(out?'第 '+out.step+' 步':'')+'结果'+kind
   }
   return (ref.key?'已选':'本地')+kind
  }
  return auto?'自动沿用兼容输入':'待指定输入'
 }
 const summaryKeys=['Ensemble3D','Temperature','Pressure','TimeStep','NumberOfSteps','TrajectoryFrequency','Quality','CurrentForcefield','MaxIterations']
 const index=active?stepNo(active.id):0
 if(steps.length){
  lines.push('','【计划流程】','按下列顺序配置，执行进度见项目记录。'+(auto?'新步骤自动沿用最近的兼容结果。':'新步骤单独指定输入。'))
  for(const [i,s] of steps.entries()){
   const current=i+1===index
   const chosen=[...new Set([...summaryKeys,...Object.keys(s.settings||{})])].filter(k=>s.settings?.[k]!=null).map(k=>{
    const unit=catalog[s.module]?.[s.task]?.settings?.[k]?.unit
    return k+'='+clean(s.settings[k])+(unit?' '+unit:'')
   })
   lines.push('第 '+(i+1)+' 步'+(current?'（当前）':index&&i>=index?'（后续）':'')+' '+title(s)+' · '+origin(s,i)+
     (!current&&chosen.length?' · '+chosen.join('，'):''))
  }
 }
 if(active&&selected){
  const type={structure:'XSD 结构',trajectory:'XTD 轨迹及同名 TRJ',both:'XSD 结构或 XTD 轨迹及同名 TRJ'}
  const restart=active.module==='Forcite'&&active.task==='Dynamics'&&[true,'Yes'].includes(active.settings?.TrajectoryRestart)
  const input=type[restart?'trajectory':selected.input]
  lines.push('','【当前任务】',title(active)+'，使用 '+(clean(cores??project.cores)||'待定')+' 核。')
  lines.push('输入为'+(clean(source)||'待确认')+'。'+(input?'需要 '+input+'。':'')+(selected.inputNote||''))
  const logs={ask:'多步提交时询问',merged:'合并 LOG',separate:'分段 LOG',both:'合并和分段都生成'}
  lines.push('日志方式为'+(logs[project.logMode]||'未指定')+'。')
  if(active.module==='Forcite'&&active.task==='Dynamics'){
   const steps=Number(active.settings?.NumberOfSteps??local('NumberOfSteps')?.default??selected.settings?.NumberOfSteps?.default)
   const dt=Number(active.settings?.TimeStep??local('TimeStep')?.default??selected.settings?.TimeStep?.default)
   if(steps>0&&dt>0)lines.push('按当前步数和步长估算的模拟时长为 '+Number((steps*dt/1000).toPrecision(10))+' ps，未显式设置的项按文档默认值估算。')
  }
  if(active.module==='Sorption'){
   const guests=active.guests||[]
   if(!guests.length)lines.push('还未指定吸附质。')
   for(const [i,g] of guests.entries()){
    const values=[['loading','分子数','个/晶胞'],['fugacity','逸度','kPa'],['startKPa','起始逸度','kPa'],['endKPa','终止逸度','kPa']]
     .filter(([k])=>g[k]!=null).map(([k,name,unit])=>name+' '+(clean(g[k])||'待填')+' '+unit)
    lines.push('吸附质 '+(i+1)+'（'+(g.inputDocument?'已选结构':'待指定结构')+'）'+values.join('，'))
   }
  }
 }
 const status={completed:'已完成',running:'运行中',submitted:'已提交',preparing:'准备中',queued:'排队中',failed:'失败',
  unknown:'状态待核实',cancelled:'已取消',stopped:'已停止',released:'已解除占位'}
 const metrics=new Set(['原子总数','晶胞边长','密度','几何收敛','迭代上限 / 实际迭代数','末态势能','力场','运行步数','步长','输出帧数','系综'])
 function observation(v){
  return (v?.rows||[]).filter(([k])=>metrics.has(k)).map(([k,,value,u])=>
   k+' '+(clean(value)||'未确认')+(u&&value!=='未确认'?' '+clean(u):'')).join('，')
 }
 const related=records.filter(j=>j.kind==='pack'||j.kind==='official'||j.kind==='compute'||
  j.kind==='workflow')
 const chosen=[...new Set([...requested,...related.slice(0,4)])]
 lines.push('','【本项目的执行记录】')
 if(!Array.isArray(history))lines.push('无法读取任务记录，执行情况未知。')
 else if(!chosen.length)lines.push('尚未找到相关执行记录，没有可核对的读回值。')
 else{
  lines.push('下列读回只对应当时的输入和参数。请将历史结果与上面的计划分开判断。')
  for(const j of chosen){
   const summary=j.kind==='workflow'?'计算流程':title(j)
   lines.push(tag(j)+summary+' · '+(status[j.status]||'状态待核实')+(j.validity==='review'?'，需复核':''))
   if(j.kind==='pack'&&j.parameters){
    const {quality,forcefield}=j.parameters
    if(quality||forcefield)lines.push('  当时的装填设置 '+[clean(forcefield),clean(quality)].filter(Boolean).join(' · '))
   }
   for(const [i,t] of (j.parameters?.tasks||[]).entries()){
    const params=Object.entries(t.settings||{}).map(([k,v])=>{
     const u=catalog[t.module||j.module]?.[t.task]?.settings?.[k]?.unit
     return clean(k)+'='+clean(v)+(u?' '+clean(u):'')
    })
    if(params.length)lines.push('  第 '+(i+1)+' 步 '+title({...t,module:t.module||j.module})+' 当时提交 '+params.join('，'))
   }
   if(j.kind==='workflow'){
    for(const [i,s] of (j.steps||[]).entries()){
     const read=s.status==='completed'&&observation(j.verification?.[i])
     lines.push('  第 '+(i+1)+' 步 '+title(s)+' '+(status[s.status]||'状态待核实')+(read?'，读回 '+read:''))
    }
   }else if(j.status==='completed'){
    const read=observation(j.verification?.at(-1))
    if(read)lines.push('  末步读回 '+read)
   }
  }
  if(chosen.some(j=>['running','submitted','preparing','queued','unknown'].includes(j.status)))lines.push('请先核对尚未结束或状态不明的任务，避免重复提交。')
 }
 if(!selected){
  lines.push('请结合研究目标和已有结果，说明应选择什么任务、需要什么输入和怎样验证结果。')
  return lines.join('\n')
 }
 const {settings:defs={},preset={}}=selected
 const settings=active.settings||{}
 const method=match?.task(active.module,active.task)
 if(method?.state==='unknown'||method?.state==='unsupported'||method?.unknownSettings)lines.push('当前任务'+(method.state==='unsupported'?'不可用':'待核实')+' · '+clean(method.reason))
 if(method&&method.state!=='idle')lines.push('默认值和可选项优先采用本机文档，未核实的条目仅供参考。')
 lines.push('','【本步全部参数，含折叠项，共 '+Object.keys(defs).length+' 项】')
 if(selected.runTask)lines.push('实际调用 '+active.module+'.'+selected.runTask+'。任务预设先应用，本步显式值优先。')
 lines.push('逐行格式为「参数键=本步值｜单位｜文档默认值｜可选值或范围｜名称及条件」。— 表示文档未列明。')
 lines.push('显式值来自当前步骤。未指定表示本步不传该项，由 MS 决定。清空参数后，项目中的同名设置不会自动补入。')
 if(defs.Quality)lines.push('精度预设会影响关联参数，单项设置可覆盖预设。单凭文档默认值或精度等级无法确定实际阈值，请在运行后核对本次原生报告。')
 const groups=new Map()
 for(const [k,d] of Object.entries(defs)){
  const meta=typeof flowParamMeta==='function'?flowParamMeta(active,k,d)||{}:{}
  const label=meta.label||(typeof officialLabel==='function'?officialLabel(k):'')
  const unit=meta.unit??d.unit??(d.kind==='number'&&typeof officialUnit==='function'&&!['DMol3','CASTEP'].includes(active.module)?officialUnit(k):'')
  const group=meta.group||(typeof unifiedGroup==='function'?unifiedGroup(k):'')
  const linked=typeof flowParamQualityLinked==='function'?flowParamQualityLinked(active,k):
   !!defs.Quality&&/^(?:Use)?Max(?:Energy|Force|Stress|Displacement)$/.test(k)
  const explicit=Object.hasOwn(settings,k)&&settings[k]!=null
  const same=explicit&&((k==='Quality'&&settings[k]===project.quality)||(k==='CurrentForcefield'&&settings[k]===project.forcefield))
  const invalid=explicit&&typeof flowParamProblem==='function'&&flowParamProblem(k,d,settings[k])
  const value=invalid?(clean(settings[k])||'未填')+'〔待修正，'+clean(invalid)+'〕':
   explicit?(clean(settings[k])||'空字符串')+'〔显式'+(same?'，与项目一致':'')+'〕':
   Object.hasOwn(preset,k)?clean(preset[k])+'〔任务预设〕':'未指定'+(linked?'〔精度联动〕':'')
  const note=[label&&label!==k?label:'',meta.note||d.note].filter(Boolean).join(' · ')
  const range=d.values||meta.values||({number:'数值，范围未列明',text:'文本',boolean:'Yes | No'})[d.kind]||'—'
  const fit=match?.param(active.module,active.task,k,settings[k])
  const ref=local(k),def=ref?.default??d.default
  const cols=[k+'='+value,unit||'—',def==null||def===''?'—':clean(def),ref?.choices?.map(clean).join(' | ')||range]
  if(fit?.state==='unsupported')cols.push('本机不可用 · '+clean(fit.reason))
  if(note)cols.push(note)
  if(!groups.has(group))groups.set(group,[])
  groups.get(group).push(cols.join('｜'))
 }
 for(const [group,rows] of groups){
  if(group)lines.push('【'+group+'】')
  lines.push(...rows)
 }
 lines.push('','请先判断输入、步骤衔接和参数是否适合研究目标。按上面的分组列出需修改和需确认的字段，给出参数键、建议值及单位、原因与启用条件。其余字段请说明能否保持现状。')
 if(active.module==='Forcite')lines.push('请结合模型的周期性，说明静电和范德华相互作用各自应选的求和方式及适用条件。')
 lines.push('条件不足时请先问关键问题。最后说明运行后从哪些报告或轨迹核对结果，以及满足什么条件才能进入下一步。')
 return lines.join('\n')
}

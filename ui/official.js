const officialTasks={
 Energy:'单点能',GeometryOptimization:'几何优化',Dynamics:'分子动力学',Shear:'剪切',ConfinedShear:'受限剪切',
 CohesiveEnergyDensity:'内聚能密度',MechanicalProperties:'力学性质',SolvationFreeEnergy:'溶剂化自由能',
 DipoleAutocorrelationFunction:'偶极自相关函数',FluctuationProperties:'涨落性质',MeanSquareDisplacement:'均方位移',
 RotationalTimeCorrelationFunction:'转动时间相关函数',SpaceTimeCorrelationFunction:'时空相关函数',
 StressAutocorrelationFunction:'应力自相关函数',TemperatureProfile:'温度剖面',VelocityAutocorrelationFunction:'速度自相关函数',
 VelocityProfile:'速度剖面',CellParameters:'晶胞参数',Density:'密度',Hamiltonian:'哈密顿量',PotentialEnergyComponents:'势能分量',
 Pressure:'压力',Temperature:'温度',TotalKineticEnergy:'总动能',AngleDistribution:'键角分布',AngleEvolution:'键角演化',
 ConcentrationProfile:'浓度剖面',DensityField:'密度场',LengthDistribution:'长度分布',LengthEvolution:'长度演化',
 RadialDistributionFunction:'径向分布函数',RadiusOfGyration:'回转半径',RadiusOfGyrationEvolution:'回转半径演化',
 Scattering:'散射',SpatialOrientationCorrelationFunction:'空间取向相关函数',TorsionDistribution:'扭转角分布',
 TorsionEvolution:'扭转角演化',ViewInStudyTable:'结构数据表',FixedPressure:'定压吸附',FixedLoading:'定量吸附',
 HenryConstant:'亨利常数',AdsorptionIsotherm:'吸附等温线',Locate:'吸附位点搜索'
}
const officialLabels={
 CurrentForcefield:'力场',Quality:'精度',WriteLevel:'输出详略',CalculateHessian:'计算海森矩阵',
 AssignForcefieldTypes:'分配力场类型',AssignBondOrder:'分配键级',AssignChargeGroups:'分配电荷组',
 ChargeAssignment:'电荷分配方式',UseGPU:'使用 GPU',OptimizationAlgorithm:'优化算法',OptimizeCell:'优化晶胞',
 MaxIterations:'最大迭代次数',Temperature:'温度',Pressure:'压力',ExternalPressure:'外压',NumberOfSteps:'步数',
 TimeStep:'时间步长',TrajectoryFrequency:'轨迹保存间隔',TrajectoryRestart:'从轨迹重启',Thermostat:'恒温器',
 Barostat:'恒压器',InitialVelocities:'初速度',WriteVelocities:'保存速度',WriteForces:'保存力',RandomSeed:'随机种子',
 ActiveDocumentFrameRange:'帧范围',NumFugacitySteps:'逸度步数',UseFugacityLogScale:'逸度对数刻度',
 MonteCarloScheme:'蒙特卡洛方案',GridQuality:'网格精度',AnnealCycles:'退火循环次数',SetName:'原子集名称',
 MaxForce:'力收敛阈值',MaxStress:'应力收敛阈值',MaxEnergy:'能量收敛阈值',MaxDisplacement:'位移收敛阈值'
}
function officialLabel(k){
 return officialLabels[k]||Object.entries({SetA:'原子集 A',SetB:'原子集 B',FrameOriginStep:'起始帧间隔',
 MaxFrameLength:'最大帧长度',BinWidth:'分箱宽度',Cutoff:'截断距离',CutOff:'截断距离',RawPlot:'原始曲线',
 SmoothedPlot:'平滑曲线',SmoothedWidth:'平滑宽度',EquilibrationSteps:'平衡步数',ProductionSteps:'生产步数',
 Temperature:'温度',SummationMethod:'求和方式',TruncationMethod:'截断方式',Ensemble3D:'三维系综',
 Ensemble2D:'二维系综',Ensemble0D:'非周期系综'}).find(([s])=>k.endsWith(s))?.[1]||''
}
function officialUnit(k){
 if(/^(Temperature|TemperatureDifference|EndTemperature|MaximumTemperature|FinalTemperature)$/.test(k))return 'K'
 if(/^(ExternalPressure|Pressure|MaxStress|Stress[XYZ]{2})$/.test(k))return 'GPa'
 if(/TimeStep$/.test(k))return 'fs'
 if(/(DecayConstant|CellTimeConstant|ElectricFieldPeriod)$/.test(k))return 'ps'
 if(/(AngleDistributionBinWidth|TorsionDistributionBinWidth|TwoTheta|RotationAmplitude|TwistAmplitude)$/.test(k))return '°'
 if(/(CutOff|Cutoff|BinWidth|CubicSplineWidth|BufferWidth|MaxDisplacement|TranslationAmplitude|GridInterval|Wavelength|CorrectionRadius)$/.test(k))return 'Å'
 if(/(SumAccuracy|PPPMAccuracy|EnergyDeviation|MaxEnergy)$/.test(k))return 'kcal/mol'
 return {ShearRate:'ps⁻¹',ConfinedShearWallVelocity:'Å/ps',MaxForce:'kcal/mol/Å',ExternalForceStrength:'kcal/mol/Å',ElectricFieldStrength:'V/Å'}[k]||''
}
function officialAccept(module,task,path){
 const kind=officialCatalog[module][task].input
 return kind==='trajectory'?/\.xtd$/i.test(path):kind==='structure'?/\.xsd$/i.test(path):/\.x(sd|td)$/i.test(path)
}
function officialSummary(){
 const o=officialState()
 return [o.module+' · '+officialTasks[o.task]+' / '+o.task, unifiedFile(o),unifiedDetails(o),m.cores+' 核',
 ...o.components.map(c=>JSON.stringify(c)),Object.keys(o.settings).length?JSON.stringify(o.settings):'使用 MS 默认参数'].join('\n')
}
function officialOptions(entries,current){
 return entries.map(([k,v])=>'<option value="'+esc(k)+'" '+(k===current?'selected':'')+'>'+esc(v)+'</option>').join('')
}
function officialForcefieldIssue(o){
 const k='CurrentForcefield',value=o.settings[k]
 if(value===undefined)return ''
 const spec=officialCatalog[o.module][o.task].settings[k]
 if(!spec)return '该任务不支持设置力场。'
 const status=flowParamStatus(o,k,value)
 return status?.state==='unsupported'?status.reason:flowParamProblem(k,spec,value)
}
function officialRow(k,d,v,inherited,group,o){
 const label=officialLabel(k),unit=officialUnit(k),choices=d.values.split('|').map(s=>s.trim())
 const attr=' class="val" data-off-setting="'+esc(k)+'" aria-label="'+esc(k)+'"'
 const commonIso=o.shared&&unifiedKey(o)===unifiedIso&&Object.hasOwn(unifiedIsoKeys,k)
 if(commonIso)v=inherited
 const placeholder=!commonIso&&inherited!==undefined?'项目 · '+inherited:'默认'+(d.default?' · '+d.default:'')
 const custom=k==='CurrentForcefield'
 let field
 if(custom){
  const state=flowParamStatus(o,k),locked=state?.state==='unsupported'
  const id='officialForcefield',issue=officialForcefieldIssue(o)
  const attrs=attr+' id="'+id+'" aria-invalid="'+!!issue+'" aria-describedby="'+id+'-error"'+(locked?' disabled':'')
  const picker=forcefieldControl(o,attrs,choices,v,placeholder,id,locked)
  return '<div class="offRow" data-off-find="'+esc([k,label,d.values,group].join(' ').toLowerCase())+'">'+
   '<label for="'+id+'">'+esc(k)+'<small>'+esc(label)+'</small></label><div'+flowFitAttrs(locked?state.reason:'',locked)+'>'+picker+
   '<small role="alert" id="'+id+'-error">'+esc(issue)+'</small></div></div>'
 }else if(choices.length>1){
  if(v!==undefined&&!choices.includes(String(v)))choices.push(String(v))
  field='<select'+attr+'>'+officialOptions([['',placeholder],...choices.map(s=>[s,s])],v===undefined?'':String(v))+'</select>'
 }else{
  const numeric=/^(≥|>|[-+\d.]+(?:e[-+]?\d+)? to )/i.test(d.values)||(!d.values&&d.default!==''&&Number.isFinite(+d.default))
  const range=d.values.match(/^(.+) to (.+)$/)
  let limits=''
  if(range)limits=' min="'+esc(range[1].replace(/^\+/,''))+'" max="'+esc(range[2].replace(/^\+/,''))+'"'
  else if(d.values.startsWith('≥'))limits=' min="'+esc(d.values.slice(1).trim())+'"'
  if(commonIso&&k==='NumFugacitySteps')limits=' min="1" max="10000"'
  const integer=['NumberOfSteps','TrajectoryFrequency','MaxIterations','NumFugacitySteps','NumProductionSteps','NumEquilibrationSteps'].includes(k)
  field='<input'+attr+(numeric?' type="number" step="'+(integer?'1':'any')+'"'+limits:'')+' value="'+esc(v)+'" placeholder="'+esc(placeholder)+'">'
 }
 const note=[label,unit,choices.length===1?d.values:''].filter(Boolean).join(' · ')
 return '<label class="offRow" data-off-find="'+esc([k,note,d.values,group].join(' ').toLowerCase())+'"><span>'+esc(k)+'<small>'+esc(note)+'</small></span>'+field+'</label>'
}

const officialComponentFields={
 FixedPressure:['fugacity'],FixedLoading:['loading'],Locate:['loading'],HenryConstant:[],AdsorptionIsotherm:['startKPa','endKPa']
}
function officialGuests(o){
 const names={loading:'分子数 / 晶胞',fugacity:'逸度 · kPa',startKPa:'起始逸度 · kPa',endKPa:'终止逸度 · kPa'}
 return '<div class="offGuests"><div class="row"><h3>吸附质</h3>'+btn('officialAdd','添加组分','soft push')+'</div>'+
 hint('每个组分选择一个非周期单分子 XSD。')+
 o.components.map((c,i)=>'<div class="offGuest"><div class="row"><b title="'+esc(c.inputDocument)+'">'+esc(o.libraryGuest&&!i?m.adsorption.guest?.key||'库引用缺失':base(c.inputDocument))+'</b>'+btn('officialRemove:'+i,'移除','push')+'</div><div class="offPair">'+
 officialComponentFields[o.task].map(k=>'<label>'+names[k]+'<input class="val" type="number" required min="0" step="'+(k==='loading'?1:'any')+'" data-off-index="'+i+'" data-off-component="'+k+'" value="'+esc(c[k])+'"></label>').join('')+'</div></div>').join('')+'</div>'
}
function officialView(){
 if(!officialCatalog?.Forcite)return [hint('暂时无法读取任务目录。'),'','']
 const o=officialState(),spec=officialCatalog[o.module][o.task]
 const kinds={structure:'结构 XSD',trajectory:'轨迹 XTD',both:'结构 XSD 或轨迹 XTD'}
 const modules=[['Forcite','Forcite 计算'],['Analysis','Forcite 分析'],['Sorption','Sorption 吸附']]
 const taskList=Object.keys(officialCatalog[o.module]).map(k=>[k,officialTasks[k]+' · '+k])
 const unresolved=unifiedDiff(o).length>0
 const libraryOption=unifiedSupported(o)&&m.input&&!o.libraryInput
 const canLinkGuest=unifiedKey(o)===unifiedIso&&m.adsorption.guest&&!o.libraryGuest
 const raw=m.choices.Forcite.indexOf(o.task)
 const work='<div class="offPage">'+title('任务参数',btn('goto:4','返回计算任务','push soft'))+
 '<div class="offPair"><label>模块<select class="val" id="officialModule">'+officialOptions(modules,o.module)+'</select></label>'+
 '<label>任务<select class="val" id="officialTask">'+officialOptions(taskList,o.task)+'</select></label></div>'+
 unifiedConflictView(o)+
 '<div class="offFile"><div><strong>'+(o.libraryInput?'跟随计算输入':o.module==='Sorption'?'周期骨架 XSD':kinds[spec.input])+'</strong>'+
 hint(unifiedFile(o))+'</div><div>'+btn('officialFile',o.inputDocument||o.libraryInput?'更换文件':'选择文件','soft')+
 (libraryOption?btn('officialLibrary','用计算输入'):'')+'</div></div>'+
 (spec.input!=='structure'?hint('轨迹需配套的同名 TRJ。'):'')+
 (canLinkGuest?btn('officialLibraryGuest','引用等温线吸附质','soft'):'')+
 (o.libraryGuest?hint('首个吸附质的逸度范围跟随计算任务，其余吸附质单独设置。'):'')+
 (o.module==='Sorption'?officialGuests(o):'')+
 '<div class="offFilter"><input id="officialSearch" class="val" type="search" placeholder="搜索参数、分组或选项"><label><input id="officialOnly" type="checkbox">仅已设置</label><small id="officialCount">'+Object.keys(spec.settings).length+' 项</small></div>'+
 '<p id="officialEmpty" class="hint" hidden>没有符合条件的参数。</p>'+
 unifiedGroups(o,spec,unresolved)+'</div>'
 const prop='<div class="offSide"><h2>'+esc(officialTasks[o.task])+'</h2>'+hint(o.task)+
 '<div id="officialDetails">'+hint(unifiedDetails(o))+'</div>'+
 (unresolved?'':unifiedDuration(o)+unifiedDisclosure(o))+
 (o.module==='Forcite'&&raw>=0&&!unresolved?btn('officialJson','组合任务 JSON','soft'):'')+
 '<label class="field">CPU 核数<input type="number" min="1" max="256" required step="1" id="officialCores" class="val" value="'+esc(m.cores)+'"></label>'+
 unifiedIsoReadout(o)+
 '<h3>本次参数</h3>'+hint('项目值来自计算设置。留空使用标注的项目值或 MS 默认值。')+
 '<div id="officialOverrides">'+officialOverrides(o)+'</div>'+hint('单次任务仅保存最近编辑的一项，组合任务参数另行保留。')+'</div>'
 return [work,prop,unifiedFoot(o)]
}
function officialOverrides(o){
 const entries=Object.entries(o.settings)
 const manual=m.settings[unifiedKey(o)]||{}
 return entries.length?entries.map(([k,v])=>{
  const inherited=o.shared&&!Object.hasOwn(manual,k)&&['CurrentForcefield','Quality'].includes(k)
  return '<div class="offOverride"><span>'+esc(k)+'<br><b>'+esc(v)+' '+esc(officialUnit(k))+'</b></span>'+
    (inherited?'<small>跟随项目</small>':!unifiedDiff(o).length?btn('officialReset:'+k,'恢复'):'')+'</div>'
 }).join(''):hint('所有参数均使用默认值。')
}
function officialFilter(){
 const words=$('#officialSearch').value.toLowerCase().trim().split(/\s+/)
 const only=$('#officialOnly').checked,search=only||!!words[0]
 let count=0
 for(const group of document.querySelectorAll('.offGroup')){
  let show=0
  for(const row of group.querySelectorAll('.offRow')){
   const field=row.querySelector('[data-off-setting]')
   row.hidden=!words.every(w=>row.dataset.offFind.includes(w))||(only&&!field.value&&!field.matches(':focus'))
   if(!row.hidden)show++
  }
  count+=show
  group.hidden=show===0
  group.querySelector('small').textContent=show
  if(search){
   group.dataset.wasOpen??=String(group.open)
   group.open=true
  }else if(group.dataset.wasOpen!==undefined){
   group.open=group.dataset.wasOpen==='true'
   delete group.dataset.wasOpen
  }
 }
 $('#officialCount').textContent=count+' 项'
 $('#officialEmpty').hidden=count!==0
}
function officialSide(o){
 $('#officialDetails').innerHTML=hint(unifiedDetails(o))
 $('#officialOverrides').innerHTML=officialOverrides(o)
 if($('#officialIsoNote'))$('#officialIsoNote').innerHTML=unifiedIsoNote()
}
document.addEventListener('input',({target:t})=>{
 if(!t.closest('.offPage,.offSide'))return
 if(t.id==='officialSearch'||t.id==='officialOnly')return officialFilter()
 const o=officialState(),k=t.dataset.offSetting,c=t.dataset.offComponent
 if(t.id==='officialCores')m.cores=Number(t.value)
 else if(t.id==='officialDuration'||t.id==='officialUnit'){
  unifiedUpdateDuration(o,t.id==='officialDuration')
  officialSide(o)
  return
 }else if(c){
  const index=Number(t.dataset.offIndex),component=o.components[index]
  if(t.value)component[c]=Number(t.value)
  else delete component[c]
  if(o.libraryGuest&&!index)m.adsorption[c]=Number(t.value)
  unifiedCommit(o)
 }else if(k){
  if(unifiedDiff(o).length)return
  unifiedSet(o,k,t.value.trim()?(t.type==='number'?Number(t.value):t.value):undefined)
  if(k==='CurrentForcefield'){
   const issue=officialForcefieldIssue(o)
   t.setAttribute('aria-invalid',String(!!issue))
   $('#officialForcefield-error').textContent=issue
  }
  if(['TimeStep','NumberOfSteps','TrajectoryFrequency'].includes(k))unifiedUpdateDuration(o)
  officialSide(o)
 }else return
 changed()
})
document.addEventListener('change',({target:t})=>{
 if(t.id==='officialModule')officialSwitch(t.value)
 if(t.id==='officialTask')officialSwitch(officialState().module,t.value)
 if(t.dataset.offSetting){
  if(!t.value&&officialState().shared&&unifiedKey(officialState())===unifiedIso&&Object.hasOwn(unifiedIsoKeys,t.dataset.offSetting))t.value=officialState().settings[t.dataset.offSetting]
  if($('#officialOnly').checked)officialFilter()
 }
})
async function officialAction(op,button){
 const [action,arg]=op.split(':')
 if(action==='officialBrowse')return openUnified()
 if(action==='officialIsotherm')return openUnified('Sorption','AdsorptionIsotherm')
 const o=officialState()
 if(action==='officialAdopt')return unifiedAdopt(o,arg)
 if(action==='officialSubmit'||action==='officialJoin'){
  const issue=officialForcefieldIssue(o)
  if(issue){unifiedFocus('CurrentForcefield');throw Error(issue)}
 }
 if(action==='officialSubmit'){
  if(unifiedDiff(o).length)throw Error('请先核对旧项目的两套设置。')
  if(unifiedUnknown(o).length)throw Error('单次运行无法传入目录外参数。可返回组合任务或修改 JSON。')
  if(!unifiedValidate())return
  await unifiedFiles(o)
  if(!officialAccept(o.module,o.task,o.inputDocument))throw Error('请先选择任务所需的输入文件。')
  if(o.module==='Sorption'&&!o.components.length)throw Error('请先添加吸附质。')
  const seen=new Set([o.inputDocument.toLowerCase()])
  for(const c of o.components){
   const key=c.inputDocument.toLowerCase()
   if(seen.has(key))throw Error('同一文件不能重复使用。')
   seen.add(key)
   if(officialComponentFields[o.task].some(k=>!(c[k]>0)))throw Error('分子数或逸度须大于零。')
   if(c.endKPa<=c.startKPa)throw Error('终止逸度须大于起始逸度。')
  }
  unifiedCommit(o)
  return await submitOfficial()
 }
 if(action==='officialJoin'){
  if(!unifiedValidate())return
  if(o.module!=='Forcite'||!unifiedSupported(o)||o.shared===false||unifiedDiff(o).length)throw Error('请先核对组合任务设置。')
  if(!m.choices.Forcite.includes(o.task))m.choices.Forcite.push(o.task)
  m.module='Forcite'
  unifiedCommit(o)
  await go(4)
  if(!o.libraryInput)toast('已加入组合，请在计算任务中核对输入。')
  return
 }
 if(action==='officialJson'){
  await params(m.choices.Forcite.indexOf(o.task),true,'Forcite')
  return
 }
 if(action==='officialReset'){
  const field=Array.from(document.querySelectorAll('[data-off-setting]')).find(t=>t.dataset.offSetting===arg)
  field.value=''
  field.dispatchEvent(new Event('input',{bubbles:true}))
  if(o.shared&&unifiedKey(o)===unifiedIso&&Object.hasOwn(unifiedIsoKeys,arg))field.value=o.settings[arg]
  officialFilter()
  return
 }
 if(action==='officialRemove'){
  if(Number(arg)===0)o.libraryGuest=false
  o.components.splice(Number(arg),1)
 }else if(action==='officialLibrary'){
  o.inputDocument=''
  o.libraryInput=true
 }else if(action==='officialLibraryGuest'){
  o.libraryGuest=true
  o.components.unshift({inputDocument:'',startKPa:m.adsorption.startKPa,endKPa:m.adsorption.endKPa})
 }else if(action==='officialFile'||action==='officialAdd'){
  const host=action==='officialFile'
  const path=await invoke('pick_file',{kind:host?'official':'xsd'})
  if(!path)return
  if(host?!officialAccept(o.module,o.task,path):! /\.xsd$/i.test(path))throw Error('文件格式与任务要求不符。')
  if(o.components.some(c=>c.inputDocument.toLowerCase()===path.toLowerCase())||(!host&&path.toLowerCase()===o.inputDocument.toLowerCase()))throw Error('同一文件不能重复使用。')
  if(host){o.inputDocument=path;o.libraryInput=false}
  else o.components.push({inputDocument:path})
 }else throw Error('未知任务操作')
 unifiedCommit(o)
 draw(false)
}

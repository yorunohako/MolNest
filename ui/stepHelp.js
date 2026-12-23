// A disclosure is a sibling of the step picker. It never dispatches a workflow action.
const flowStepHelp=(()=>{
 const descriptions={
  Energy:['保持几何构型不变，计算体系能量','单点能及计算报告'],
  GeometryOptimization:['调整原子位置，寻找附近的低能构型','优化结构和收敛报告'],
  Dynamics:['跟踪原子随时间的运动','末态结构和动力学轨迹'],
  Shear:['施加剪切，观察材料的流动响应','剪切轨迹、末态和应力记录'],
  ConfinedShear:['研究受限空间中材料的剪切响应','受限剪切轨迹、末态和应力记录'],
  CohesiveEnergyDensity:['估算单位体积内的分子间内聚作用','内聚能密度'],
  MechanicalProperties:['通过形变考察材料的力学响应','弹性性质报告'],
  SolvationFreeEnergy:['估算溶质转入溶剂时的自由能变化','溶剂化自由能','须指定溶质原子集合'],
  DipoleAutocorrelationFunction:['考察偶极矩随时间的相关性','偶极自相关曲线'],
  FluctuationProperties:['由平衡涨落估算热力学性质','所选涨落性质的统计结果','核对平衡区间与系综'],
  MeanSquareDisplacement:['衡量选定对象随时间移动的幅度','均方位移随时间的曲线','只看指定对象时填写 MS 集合名'],
  RotationalTimeCorrelationFunction:['考察分子取向随时间的变化','转动时间相关曲线'],
  SpaceTimeCorrelationFunction:['观察空间分布如何随时间变化','时空相关函数'],
  StressAutocorrelationFunction:['衡量应力涨落的时间相关性','应力自相关曲线','需要应力记录'],
  TemperatureProfile:['比较不同空间区域的温度','沿指定方向的温度分布','需要速度数据'],
  VelocityAutocorrelationFunction:['衡量速度随时间保持相关的程度','速度自相关曲线','需要速度数据'],
  VelocityProfile:['比较不同空间区域的流速','沿指定方向的速度分布','需要速度数据'],
  CellParameters:['跟踪周期盒尺寸和形状的变化','晶胞边长和夹角的时间序列'],
  Density:['检查体系密度是否趋于稳定','密度随时间的曲线'],
  Hamiltonian:['检查模拟中的哈密顿量漂移','哈密顿量随时间的曲线'],
  PotentialEnergyComponents:['比较各项相互作用对势能的贡献','势能分量随时间的曲线'],
  Pressure:['检查压力及其波动','压力随时间的曲线'],
  Temperature:['检查温度及其波动','温度随时间的曲线'],
  TotalKineticEnergy:['跟踪体系整体运动能量的变化','总动能随时间的曲线'],
  AngleDistribution:['比较不同键角出现的频率','键角分布'],
  AngleEvolution:['跟踪键角随时间的变化','键角时间序列'],
  ConcentrationProfile:['检查组分沿空间方向的富集程度','浓度剖面'],
  DensityField:['定位选定对象经常出现的区域','三维密度场'],
  LengthDistribution:['比较不同键长出现的频率','键长分布'],
  LengthEvolution:['跟踪键长随时间的变化','键长时间序列'],
  RadialDistributionFunction:['比较不同距离处邻近粒子的相对密度','径向分布函数 g(r)','如指定 A、B 集合，须在输入中存在'],
  RadiusOfGyration:['衡量选定对象在质心周围的展开程度','回转半径','核对链或原子集合'],
  RadiusOfGyrationEvolution:['跟踪选定对象的舒展和收缩','回转半径随时间的曲线','核对链或原子集合'],
  Scattering:['由结构估算散射信号','散射强度分布'],
  SpatialOrientationCorrelationFunction:['比较不同间距下分子取向的一致性','空间取向相关曲线'],
  TorsionDistribution:['比较不同扭转构象的出现频率','扭转角分布'],
  TorsionEvolution:['跟踪构象随时间的转变','扭转角时间序列'],
  ViewInStudyTable:['整理结构或轨迹中的数据供逐项查看','MS 研究表'],
  FixedPressure:['在指定逸度下采样吸附平衡','吸附量及统计结果','填写吸附质逸度'],
  FixedLoading:['固定吸附质数量，采样吸附构型','吸附构型和能量统计','填写装载量'],
  HenryConstant:['估算低压极限下的吸附亲和性','亨利常数'],
  AdsorptionIsotherm:['在同一温度下比较不同压力的吸附量','吸附等温线','填写起止逸度'],
  Locate:['寻找吸附质优先占据的位置','候选吸附位点和构型','填写装载量'],
  TSSearch:['在反应物与产物之间搜索过渡态','候选过渡态结构'],
  TSOptimization:['从初猜结构精修过渡态','优化后的过渡态候选结构和收敛报告'],
  TSConfirmation:['检查过渡态与两端结构的连接关系','反应路径与确认报告'],
  ElasticConstants:['计算晶体在微小应变下的应力响应','弹性常数矩阵'],
  ElectronTransport:['研究电极之间的电子输运','电子输运性质报告'],
  MinimumEnergyPath:['寻找反应沿途的低能路径','候选反应路径和能量变化'],
  Frequency:['分析晶格振动模式'],
  DensityOfStates:['查看电子态在各能量范围的分布'],
  PartialDensityOfStates:['区分不同原子或轨道的电子态贡献'],
  BandStructure:['沿倒空间路径查看电子能级变化'],
  BandStructureAndDOS:['对照能级色散与电子态分布'],
  ChargeDensity:['观察电子在空间中的分布'],
  DensityDifference:['比较体系与参考态的电荷分布']
 }
 const ensembles={NVE:'固定体积和总能量',NVT:'控制温度并固定体积',NPH:'控制压力并保持焓',NPT:'控制温度和压力，允许体积变化'}
 // The scripting bridge runs CASTEP property presets as Energy with explicit overrides.
 function castepProducts(spec,settings){
  const effective={...spec.preset,...settings}
  const results=['单点能']
  for(const [dispersion,dos,band,density] of [
   ['CalculateBandStructure','CalculateDOS','能带','态密度'],
   ['CalculatePhononDispersion','CalculatePhononDOS','声子色散','声子态密度']
  ]){
   const mode=effective[dispersion],type=effective[dos]
   if(mode==='Dispersion'||mode==='DispersionAndDos')results.push(band)
   if(type==='Full')results.push('总'+density)
   else if(type==='Partial')results.push('分波'+density)
   else if(mode==='DispersionAndDos')results.push(density)
  }
  for(const [key,label] of [['CalculateChargeDensity','电荷密度'],['CalculateDensityDifference','差分电荷密度']]){
   const value=effective[key]
   if(value==='Field'||value==='FieldAndIsosurface')results.push(label+'场'+(value==='FieldAndIsosurface'?'和等值面':''))
  }
  return '当前请求'+results.join('、')+'。实际产物取决于本步参数和计算结果。'
 }
 function describe({module,task,settings={}}){
  const spec=officialCatalog[module][task]
  let [purpose,output,extra]=descriptions[task]
  const name=({DMol3:'DMol³',Analysis:'Forcite 分析'})[module]||module
  let title=name+' · '+officialTasks[task]
  const restart=module==='Forcite'&&task==='Dynamics'&&[true,'Yes'].includes(settings.TrajectoryRestart)
  let input={structure:'XSD 结构',trajectory:'XTD 轨迹与同名 TRJ',both:'XSD 结构或 XTD 轨迹与同名 TRJ'}[spec.input]
  if(module==='CASTEP'&&(spec.preset||task==='Energy')){
   if(Object.keys(spec.preset||{}).some(k=>Object.hasOwn(settings,k)&&settings[k]!==spec.preset[k]))
    purpose='已修改任务预设，单点能计算按当前参数执行'
   output=castepProducts(spec,settings)
  }
  if(module==='Sorption')input='主体 XSD 结构和吸附质 XSD 分子'
  if(restart)input='续算所需的 XTD 轨迹与同名 TRJ'
  else if(spec.inputNote)input+='。'+spec.inputNote
  if(extra)input+='。'+extra
  if(task==='Dynamics'){
   const modes=[]
   for(const [key,label] of [['Ensemble3D','三维'],['Ensemble2D','二维'],['Ensemble0D','非周期'],['Ensemble','']]){
    const value=settings[key]
    if(value&&Object.hasOwn(ensembles,value))modes.push(label+value+' '+ensembles[value])
   }
   if(modes.length)purpose+='。'+modes.join('。')
   if(settings.Ensemble3D||settings.Ensemble)title+=' · '+(settings.Ensemble3D||settings.Ensemble)
  }
  return {title,purpose,input,output}
 }
 function close(back=false){
  const panel=document.querySelector('.wfHelpPanel')
  if(!panel)return
  const button=panel.trigger
  panel.remove()
  button.setAttribute('aria-expanded','false')
  button.removeAttribute('aria-controls')
  if(back)button.focus({preventScroll:true})
 }
 function place(panel){
  const r=panel.trigger.getBoundingClientRect()
  const w=panel.offsetWidth,h=panel.offsetHeight,space=8
  // Keep the relevant steps in sight whenever a side has enough room.
  const container=panel.trigger.closest('dialog,.wfRail')?.getBoundingClientRect()
  const side=box=>!box?null:box.left>=w+2*space?box.left-space-w:
   innerWidth-box.right>=w+2*space?box.right+space:null
  const beside=side(container)??side(r)
  const x=beside??(r.left+(r.width-w)/2)
  const y=beside!=null?r.top+(r.height-h)/2:r.bottom+space+h<=innerHeight-space?r.bottom+space:r.top-h-space
  panel.style.left=Math.max(space,Math.min(x,innerWidth-w-space))+'px'
  panel.style.top=Math.max(space,Math.min(y,innerHeight-h-space))+'px'
 }
 document.addEventListener('click',e=>{
  const button=e.target.closest('.wfHelp')
  if(!button)return
  const open=button.getAttribute('aria-expanded')==='true'
  close(open)
  if(open)return
  const panel=document.createElement('section')
  panel.className='wfHelpPanel'
  panel.id='wfHelpDetails'
  panel.trigger=button
  panel.tabIndex=-1
  panel.setAttribute('role','dialog')
  panel.setAttribute('aria-labelledby','wfHelpTitle')
  panel.setAttribute('aria-describedby','wfHelpBody')
  const {title,purpose,input,output}=JSON.parse(button.dataset.help)
  panel.innerHTML='<strong id="wfHelpTitle">'+esc(title)+'</strong><dl id="wfHelpBody">'+
   [['做什么',purpose],['需要什么',input],['得到什么',output]].map(([label,value])=>'<dt>'+label+'</dt><dd>'+esc(value)+'</dd>').join('')+'</dl>'
  if(typeof panel.showPopover==='function'){
   panel.popover='manual'
   button.after(panel)
   panel.showPopover()
  }else{
   // Escape the clipped rail while remaining inside a modal dialog's focus scope.
   const host=button.closest('dialog')||document.body
   host.append(panel)
  }
  button.setAttribute('aria-expanded','true')
  button.setAttribute('aria-controls',panel.id)
  place(panel)
  panel.focus({preventScroll:true})
 })
 document.addEventListener('keydown',e=>{
  if(e.isComposing)return
  const back=e.key==='Tab'&&e.shiftKey&&e.target.closest('.wfHelpPanel')
  if((e.key==='Escape'||back)&&document.querySelector('.wfHelpPanel')){
   e.preventDefault()
   e.stopPropagation()
   close(true)
  }
 },true)
 for(const event of ['pointerdown','focusin'])document.addEventListener(event,e=>{
  if(!e.target.closest('.wfHelpPanel,.wfHelp'))close()
 })
 document.addEventListener('close',e=>{if(e.target.querySelector?.('.wfHelpPanel'))close()},true)
 window.addEventListener('resize',()=>{const panel=document.querySelector('.wfHelpPanel');if(panel)place(panel)})
 document.addEventListener('scroll',e=>{
  const panel=document.querySelector('.wfHelpPanel')
  if(panel&&e.target.contains(panel)&&e.target!==panel)place(panel)
 },true)
 return s=>{
  const info=describe(s),label=esc('查看'+info.title+'说明')
  return '<button class="wfHelp" type="button" aria-haspopup="dialog" aria-expanded="false" aria-label="'+label+'" title="'+label+'" data-help="'+esc(JSON.stringify(info))+'">'+
    '<svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4"><circle cx="8" cy="8" r="6.5"/><path stroke-linecap="round" d="M8 7.3v4M8 4.8v.1"/></svg></button>'
 }
})()

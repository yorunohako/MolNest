// Extract API facts from the installed Materials Studio 23.1 help, without starting MS.
const fs=require('node:fs')
const path=require('node:path')
const assert=require('node:assert/strict')
const base=process.argv[2]||(process.env.MS_INSTALL_ROOT&&path.join(process.env.MS_INSTALL_ROOT,'share/doc/content/scripting'))
assert(base,'Pass the scripting help directory or set MS_INSTALL_ROOT')
const result={Forcite:{},Analysis:{},Sorption:{},DMol3:{},CASTEP:{}}
function clean(s){
  return s.replace(/<br\s*\/?>|<\/p>\s*<p>/gi,' | ').replace(/<[^>]+>/g,'')
    .replace(/&#160;|&nbsp;/g,' ').replace(/&gt;/g,'>').replace(/&lt;/g,'<')
    .replace(/&amp;/g,'&').replace(/\u2212|&#8209;/g,'-').replace(/\s+/g,' ').trim().replace(/ \|$/,'')
}
function read(folder,file){
  const html=fs.readFileSync(path.join(base,folder,file),'utf8')
  const signature=clean(html.match(/<pre class="api".*?<\/pre>/s)[0]).replace(/\s/g,'')
  const tables=[...html.matchAll(/<table\b.*?<\/table>/gs)].map(t=>
    [...t[0].matchAll(/<tr\b.*?<\/tr>/gs)].map(r=>
      [...r[0].matchAll(/<t[dh]\b.*?<\/t[dh]>/gs)].map(c=>clean(c[0]))))
  return {signature,tables}
}
function valueKind(key,value,values){
  if(values==='Yes | No'||values==='No | Yes')return 'boolean'
  // CurrentForcefield also accepts arbitrary named project forcefields.
  if(key==='CurrentForcefield')return 'text'
  if(values.includes(' | ')||(values&&values===value))return 'enum'
  if(/^(?:≥|≤|[><]=?|[-+.\dEe]+ to )/.test(values)||(!values&&value&&Number.isFinite(+value)))return 'number'
  return 'text'
}

// Module dialog help fills in units missing on the scripting pages.
// Forcite: dlgforcitegeometryopt, dlgforcitedynamicsconstraints and the
// Analysis angle, torsion, length and gyration pages. CASTEP: dynamics and
// optimization Stress tabs (dlgcastepdynstress and dlgcastepgeomoptstress).
// DMol3 transition state confirmation: dmol_calc_react.
function settingUnit(group,key,description){
  if(group==='CASTEP'&&/^S[xyz]{2}$/.test(key))return 'GPa'
  if(group==='DMol3'&&key==='EnergyConvergence')return 'Ha'
  if(group==='DMol3'&&key==='GradientConvergence')return 'Ha/Å'
  if(/^(?:MaxDisplacement|DisplacementConvergence|LengthDistributionBinWidth|RadiusOfGyrationBinWidth)$/.test(key))return 'Å'
  if(/^(?:Angle|Torsion)DistributionBinWidth$/.test(key))return '°'
  if(key==='ElectrostaticKSpaceTimeStep')return 'fs'
  if(/^(Charge|BSSEChargeSet[12]|ConvergenceLimit)$/.test(key))return 'e'
  if(group==='Sorption'&&/^(Maximum|Final)Temperature$/.test(key))return 'K'
  if(/MaxFrameLength$/.test(key)&&description.includes('percentage'))return '%'
  if(/FrameOriginStep$|NumberFramesPerBlock$|^BlockAverageFrame/.test(key))return '帧'
  if(/SmoothedWidth$|NumberOfBins$/.test(key))return '个分箱'
  if(/^(NumberOfSteps|NumSteps|TrajectoryFrequency|ReducedTrajectoryFrequency|DataFrequency|NumProductionSteps|NumEquilibrationSteps|ProductionSteps|EquilibrationSteps|SnapshotInterval|PropertyCalculationInterval)$/.test(key))return '步'
  if(/^(MaxIterations|ConjugateMaxIterations|MaxChargeIterations|MaximumSCFCycles)$/.test(key))return '次'
  const unit=description.match(/(?:\bin |\()(Hartree\/Å|Hartree|Ha\/Å2|Ha\/Å|Ha|1\/Å|Å-1|Å3|Å\/ps|Å|kcal\/mol\/Å|kcal\/Å mol|kcal mol-1|kcal\/mol|V\/Å|eV\/Å\/e|eV\/Å|eV\/Atom|eV\/Cell|eV Å-2|eV|GPa|fs|ps-1|ps|THz|cm-1|nm|MB|K|V|degrees|°|e)(?=[.,)\s]|$)/)?.[1]
  return unit?.replace('Hartree','Ha').replace('kcal mol-1','kcal/mol').replace('kcal/Å mol','kcal/mol/Å')
    .replace('Å2','Å²').replace('Å3','Å³').replace('-1','⁻¹').replace('-2','⁻²').replace('degrees','°')
}

// Short usage notes, not a substitute for checking the run report. Never
// materialize quality-derived defaults as user settings.
function usage(group,key,description){
  if(key==='Quality')return '先应用总精度，再应用单独设置的参数。关联参数的实际值以本次报告为准。'
  if(group==='Forcite'||group==='Sorption'){
    if(/^Max(Energy|Force|Displacement|Stress)$/.test(key))return '需启用 Use'+key+'。精度会影响阈值和启用状态。'
    if(/^UseMax(Energy|Force|Displacement|Stress)$/.test(key))return '决定是否将 '+key.slice(3)+' 用作收敛条件。'
    const common={
      CurrentForcefield:'可用力场名称，也可引用 MS 项目内的力场。',
      WriteLevel:'Silent 不生成报告，Summary 输出摘要，Verbose 输出详细信息。',
      UseGPU:'If requested 取决于提交作业时的 GPU 请求。部分任务不支持 GPU。',
      AssignForcefieldTypes:'Yes 重新赋予力场类型，No 沿用结构已有类型。',
      ChargeAssignment:'Use current 沿用现有电荷，Forcefield assigned 按力场赋值。',
      InitialCharge:'用于 QEq 迭代的初始电荷。',
      OptimizeCell:'周期结构可同时优化晶胞参数。',
      MaxIterations:'达到迭代上限也会停止，是否收敛须另行核验。',
      '3DPeriodicElectrostaticSummationMethod':'三维周期结构的静电求和方法。Atom based 按原子截断，Group based 按电荷组截断。',
      '3DPeriodicvdWSummationMethod':'三维周期结构的范德华求和方法。Atom based 按原子截断，Group based 按电荷组截断。',
      Ensemble3D:'三维周期体系可选 NVE、NVT、NPH、NPT。NPT 同时控制温度与压力。',
      Ensemble2D:'适用于二维周期体系。',
      Ensemble0D:'适用于非周期体系。',
      Pressure:'等压系综的目标压力，单位为 GPa。',
      Thermostat:'用于控温系综。参数随所选控温算法变化。',
      Barostat:'用于恒压或恒应力系综。参数随所选控压算法变化。',
      InitialVelocities:'Random 按温度随机生成速度，Current 读取原子已有速度。',
      RandomSeed:'值为 1 表示不指定种子。',
      ElectrostaticKSpaceTimeStep:'多重时间步开启时，控制 Ewald 或 PPPM 的倒空间静电计算。',
      TrajectoryFrequency:'每隔指定步数保存一帧完整轨迹。',
      ReducedTrajectoryFrequency:'设为 0 时不写出精简轨迹。',
      WriteVelocities:'保存每帧的原子速度，供速度相关分析使用。',
      TrajectoryRestart:'仅对轨迹输入生效。No 从当前帧开始新模拟。',
      AppendTrajectory:'重启时 Yes 追加到输入轨迹副本，No 替换副本中的原轨迹。',
      NumFugacitySteps:'逸度区间数，采样点数比区间数多 1。',
    }
    if(common[key])return common[key]
  }
  if(group==='DMol3'){
    const dmol={
      MaxMemory:'每个 CPU 核心可用的内存上限。',
      COOPSmearing:'展宽单位由 COOPEnergyUnits 决定。',
      Multiplicity:'UseFormalSpin 为 No 时使用此值。',
      ElectronicQuality:'影响基组、积分网格和 SCF 收敛条件。',
      GeometryOptimizationQuality:'控制能量、力和位移收敛条件。',
      KPointSeparation:'IsMetal 为 No 时文档默认 0.08，为 Yes 时默认 0.05。',
      Frequency:'计算并导入振动频率。',
      Thermostat:'用于 NVT 系综。',
    }
    if(dmol[key])return dmol[key]
  }
  if(group==='CASTEP'){
    if(/^(?:TS)?(?:Energy|SCF)Convergence(?:PerCell)?$/.test(key))return 'EnergyTolerancesScope 选 '+(key.endsWith('PerCell')?'Cell 时按晶胞计。':'Atom 时按原子计。')
    const castep={
      EnergyCutoff:'自定义平面波截断能需启用 UseCustomEnergyCutoff。',
      EnergyTolerancesScope:'Atom 按原子指定容差，Cell 按晶胞指定容差。',
      CalculateDOS:'Full 计算总态密度，Partial 计算分波态密度。',
      CalculateBandStructure:'Dispersion 计算能带，DispersionAndDos 同时计算态密度。',
      CalculatePhononDispersion:'Dispersion 计算声子色散，DispersionAndDos 同时计算声子态密度。',
    }
    if(castep[key])return castep[key]
  }
  const condition=description.match(/(?:[Oo]nly (?:used|available|required|applicable)|[Aa]pplies only|[Aa]vailable only) (?:if|when) (\w+) => "([^"]+)"(?: or "([^"]+)")?\./)
  if(condition)return '适用条件为 '+condition[1]+' 选 '+condition.slice(2).filter(Boolean).join(' 或 ')+'。'
}

function settings(page){
  const group=page.signature.includes('->Analysis')?'Analysis':page.signature.split('->')[1]
  const map={}
  for(const table of page.tables.filter(t=>t[0][0]==='Setting')){
    // The second set of DMol3 tables describes quality overrides, not new setting names.
    if(group==='DMol3' && table[0][1]==='Coarse'){
      assert.deepEqual(table[0],['Setting','Coarse','Medium','Fine'])
      continue
    }
    assert.deepEqual(table[0],['Setting','Default','Values','Description'])
    for(const row of table.slice(1)){
      assert.equal(row.length,4)
      const [key,value,values,description]=row
      assert.match(key,/^\w+$/)
      assert(!/&(?:#?\w+);/.test(value+values),key)
      const entry={default:value,values,kind:valueKind(key,value,values),
        unit:settingUnit(group,key,description),note:usage(group,key,description)}
      // CalculatePotential is listed twice on the ElectronTransport page.
      if(Object.hasOwn(map,key))assert.deepEqual(entry,map[key],key)
      map[key]=entry
    }
  }
  assert(Object.keys(map).length)
  return map
}
function input(page){
  const row=page.tables[0][1]
  assert(['system','document'].includes(row[0]))
  const structure=/3D Atomistic Document/i.test(row[3])
  const trajectory=/3D Atomistic Trajectory Document/i.test(row[3])
  assert(structure||trajectory,row[3])
  return structure?(trajectory?'both':'structure'):'trajectory'
}
for(const group of ['Forcite','Sorption','DMol3','CASTEP']){
  const folder=group.toLowerCase()+'scripting'
  const modulePage=read(folder,'api'+group.toLowerCase()+'.htm')
  const quantum=group==='DMol3'||group==='CASTEP'
  const prefix={Forcite:'forcite',Sorption:'',DMol3:'dmol',CASTEP:'castep'}[group]
  // Files requires a complete set of linked input files, and ReactionKinetics
  // needs a 3D Atomistic Collection. Neither accepts an isolated XSD/XTD pair.
  const excluded=group==='DMol3'?['Files','ReactionKinetics']:group==='CASTEP'?['Files']:[]
  const runs=new Map()
  for(const file of fs.readdirSync(path.join(base,folder)).filter(s=>/^api(?:dmol|castep)?run/.test(s))){
    const page=read(folder,file)
    const task=page.signature.match(/->(\w+)->Run\(<(?:document|system)>,<settings>\)$/)[1]
    if(quantum)assert(page.signature.includes('->'+group+'->'+task),task)
    runs.set(task,page)
  }
  for(const [task] of modulePage.tables[0].slice(1)){
    if(excluded.includes(task))continue
    const file='api'+prefix+task.toLowerCase()+'.htm'
    const page=read(folder,file)
    assert(page.signature.endsWith('->'+group+'->'+task),task)
    if(task==='Analysis'){
      const common=settings(page)
      for(const [name] of page.tables[1].slice(1).filter(row=>row.length===2)){
        const analysis=read(folder,'apiforcite'+name.toLowerCase()+'.htm')
        assert(analysis.signature.endsWith('->Analysis->'+name+'(<document>,<settings>)'),name)
        result.Analysis[name]={settings:{...common,...settings(analysis)},input:input(analysis)}
      }
    }else{
      assert(runs.has(task),task)
      const run=runs.get(task)
      const names=run.tables.slice(1).flatMap(t=>t.slice(1).map(r=>r[0]))
      if(quantum)assert(names.includes('Structure'),task)
      if(task==='GeometryOptimization')assert(names.includes('Converged'),task)
      const trajectory=['Dynamics','Shear','ConfinedShear'].includes(task)
      if(trajectory)assert(names.includes('Trajectory'),task)
      const structure=quantum||trajectory||group==='Forcite'&&['Energy','GeometryOptimization'].includes(task)
      const spec={settings:settings(page),input:input(run),structure,trajectory}
      const inputNote={
        TSSearch:'输入须为包含反应物和产物的反应路径轨迹。',
        TSConfirmation:'输入须为近似反应路径轨迹。',
        TSOptimization:'结构须包含 Hessian 矩阵。',
        ElectronTransport:'结构须包含至少两个电极对象。',
        MinimumEnergyPath:'按 MEPRunMode 提供反应路径或过渡态初猜。',
      }[task]
      if(inputNote)spec.inputNote=inputNote
      else if(group==='DMol3'&&spec.input==='both')spec.inputNote='使用轨迹时仅计算当前帧。'
      if(group==='Forcite'&&task==='GeometryOptimization')spec.inputNote='轨迹输入会逐帧优化，全部帧收敛后可使用末帧结构。'
      if(group==='Forcite'&&task==='Dynamics')spec.inputNote='轨迹输入时请确认是否重启。重启与追加由 TrajectoryRestart 和 AppendTrajectory 控制。'
      if(group==='Forcite'&&structure&&!trajectory)spec.trajectoryForXtd=true
      result[group][task]=spec
    }
  }
  assert.equal(runs.size,Object.keys(result[group]).length+excluded.length)
}
for(const spec of Object.values(result.Analysis))Object.assign(spec,{structure:false,trajectory:false})
// The seven existing MolNest CASTEP choices are Energy settings, not Run methods.
const presets={
  Frequency:{CalculatePhononDOS:'Full',CalculatePhononDispersion:'DispersionAndDos'},
  DensityOfStates:{CalculateDOS:'Full'},
  PartialDensityOfStates:{CalculateDOS:'Partial'},
  BandStructure:{CalculateBandStructure:'Dispersion'},
  BandStructureAndDOS:{CalculateBandStructure:'DispersionAndDos',CalculateDOS:'Full'},
  ChargeDensity:{CalculateChargeDensity:'FieldAndIsosurface'},
  DensityDifference:{CalculateDensityDifference:'FieldAndIsosurface'},
}
for(const [task,preset] of Object.entries(presets)){
  for(const [key,value] of Object.entries(preset)){
    assert(result.CASTEP.Energy.settings[key].values.split(' | ').includes(value),key)
  }
  result.CASTEP[task]={...result.CASTEP.Energy,runTask:'Energy',preset}
}
assert.deepEqual(Object.values(result).map(group=>Object.keys(group).length),[8,30,5,9,13])
for(const [name,group] of Object.entries(result)){
  const keys=Object.values(group).flatMap(task=>Object.keys(task.settings))
  console.log(name,Object.keys(group).length,keys.length,new Set(keys).size)
}
fs.writeFileSync(process.argv[3]||path.resolve(__dirname,'../runtime/MS-MCP/src/official.json'),JSON.stringify(result,null,2)+'\n')


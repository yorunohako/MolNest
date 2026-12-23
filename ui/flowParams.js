// The run catalog owns defaults, value domains and units. Only explicit edits
// enter step.settings. These labels are shared by the editor and the guide.
const flowParamLabels={
  Ensemble3D:'三维周期系综',Ensemble2D:'二维周期系综',Ensemble0D:'非周期系综',Ensemble:'系综',
  CurrentForcefield:'力场',Quality:'计算精度',NumberOfSteps:'总步数',NumSteps:'总步数',
  TrajectoryFrequency:'轨迹保存间隔',ReducedTrajectoryFrequency:'精简轨迹保存间隔',ReducedTrajectorySet:'精简轨迹原子集',
  DataFrequency:'数据输出间隔',TemperatureDifference:'速度缩放温差',AppendTrajectory:'追加轨迹',
  UseMultipleTimeSteps:'多重时间步',ElectrostaticKSpaceTimeStep:'倒空间静电时间步长',EnergyDeviation:'相邻步能量偏差上限',
  QRatio:'Nosé Q 比',AndersenThermostatCollisionRatio:'Andersen 碰撞周期倍数',
  BerendsenThermostatDecayConstant:'Berendsen 温度衰减常数',NHLThermostatDecayConstant:'NHL 温度衰减常数',
  PressureDecayConstant:'压力衰减常数',SouzaMartinsConstantStressMode:'Souza–Martins 恒应力模式',
  AssignFixedBonds:'分配固定键',InitialCharge:'初始电荷',TotalChargeTolerance:'电荷组总电荷容差',
  ChargeGroupAssignmentMethod:'电荷组分配方法',RandomizeChargeGroupAssignment:'随机分配电荷组',
  MaxChargeIterations:'电荷迭代上限',ConvergenceLimit:'电荷转移收敛阈值',ParameterFile:'电荷参数文件',
  KeepMotionGroupsRigid:'保持运动组刚性',IgnoreMotionGroupInvariantTerms:'忽略运动组不变项',
  ComputeIntraMolecularEnergy:'计算分子内能',IncludeStructuresInStudyTable:'在研究表中包含结构',
  StopIfAutomaticParameters:'使用自动参数时停止',ReportAutomaticTerms:'报告自动分配的参数项',
  ConjugateAlgorithm:'共轭梯度算法',ConjugateConvergence:'线搜索收敛容差',ConjugateLineSearch:'线搜索精度',
  ConjugateMaxIterations:'线搜索迭代上限',MaxStrain:'最大应变',NumberStrains:'应变采样数',
  MechanicalPropertiesCalculationMethod:'力学性质计算方法',OptimizeStructure:'先优化结构',
  ExternalForceSet:'外力作用原子集',ExternalForceStrength:'外力强度',CounterExternalForce:'平衡外力',
  ElectricFieldStrength:'电场强度',ElectricFieldPeriod:'电场周期',CounterElectricField:'反向电场',
  ConfinedShearWallVelocity:'受限剪切壁面速度',ShearRate:'剪切速率',ShearDirection:'剪切方向',
  CouplingParameterStart:'耦合参数起点',CouplingParameterEnd:'耦合参数终点',CouplingParameterSteps:'耦合参数步数',
  SoftCoreAlpha:'软核参数 α',FreeEnergyContribution:'自由能贡献项',Algorithm:'计算算法',
  ThermodynamicIntegrationDeltaLambda:'热力学积分 Δλ',AcceptanceRatioConvergenceTolerance:'接受率收敛容差',
  ActiveDocumentFrameRange:'分析帧范围',BlockAverageFrameWidth:'分块平均帧数',BlockAverageFrameInterval:'分块平均帧间隔',
  RDFCutoff:'径向分布截断距离',RDFStructureFactorInterval:'结构因子采样间隔',FluctuationsEnsemble:'涨落系综',
  ScatteringWavelength:'散射波长',ScatteringMinTwoTheta:'最小 2θ',ScatteringMaxTwoTheta:'最大 2θ',
  ScatteringMinScatterVector:'最小散射矢量',ScatteringMaxScatterVector:'最大散射矢量',
  ScatteringModelSizeCorrectionRadius:'模型尺寸修正半径',ScatteringPlotType:'散射图类型',ScatteringRadiation:'辐射类型',
  ScatteringUseModelSizeCorrection:'使用模型尺寸修正',DensityFieldCalculateStructureFactor:'计算结构因子',
  DensityFieldCategoryProperty:'分类属性',DensityFieldCreateIsosurfaces:'创建等值面',DensityFieldTrimOutput:'裁剪输出区域',
  DensityFieldUseCategory:'按类别分析',ViewInStudyTableIncludeStructures:'在研究表中包含结构',
  TemperatureProfileCorrectForFlow:'扣除流动影响',VelocityProfileCalculateAbsoluteVelocity:'计算绝对速度',
  PotentialEnergyComponentsShowAll:'显示全部能量分量',NumFugacitySteps:'逸度区间数',
  AutomaticStepSizes:'自动调节步长',AutomatedTemperatureControl:'自动控温',NumTemperatureSteps:'温度步数',
  EndTemperature:'终止温度',FinalTemperature:'冷却终温',MaximumTemperature:'最高温度',
  BoxStart:'区域起点',BoxEnd:'区域终点',BoxOrientation:'区域方向',ConfineToBox:'限制在区域内',
  CheckCloseContacts:'检查近接触',CloseContactvdWScale:'近接触范德华半径比例',LoadingMoves:'装填尝试次数',
  NumLowEnergyConfigurations:'低能构型数',ReturnLowEnergyConfigurations:'输出低能构型',ReturnSnapshots:'输出快照',
  NumberBiasedHeadSegmentSteps:'头段偏置采样数',NumberBiasedTorsionSteps:'扭转偏置采样数',NumberChemicalPotentialSteps:'化学势采样步数',
  OptimizeLowestEnergyFrame:'优化最低能量帧',PropertyCalculationInterval:'性质计算间隔',SnapshotInterval:'快照间隔',
  RetainIntermediateFiles:'保留中间文件',UseFieldToDefineRegion:'用场定义区域',UseHenryLogScale:'亨利常数对数刻度',
  CalculateEnergyDistributions:'计算能量分布',CalculateEnergyFields:'计算能量场',CalculateProbabilityFields:'计算概率场',
  Charge:'总电荷',Multiplicity:'自旋多重度',UseFormalSpin:'使用形式自旋',SpinUnrestricted:'自旋非限制计算',
  InitialSpin:'初始自旋',SpinTreatment:'自旋处理',AssignSpin:'分配自旋',AssignCharge:'分配电荷',
  OptimizeTotalSpin:'优化总自旋',TotalSpinOptimizationDelay:'总自旋优化延迟',TheoryLevel:'理论水平',
  XCFunctional:'交换关联泛函',LocalFunctional:'局域泛函',NonLocalFunctional:'非局域泛函',
  MetaFunctional:'元广义梯度泛函',MetaNonLocalFunctional:'元非局域泛函',HybridFunctional:'杂化泛函',
  Basis:'基组',BasisFile:'基组文件版本',ElectronicQuality:'电子计算精度',CoreTreatment:'核芯处理',
  MaxMemory:'每核内存上限',FileUsage:'临时文件策略',UseDFTD:'色散校正',DFTDMethod:'色散校正方法',
  UseDFTU:'使用 DFT+U',UseLDAU:'使用 LDA+U',UseSymmetry:'使用对称性',AdjustSymmetry:'调整对称性',
  Pseudopotentials:'赝势类型',PseudopotentialRepresentation:'赝势表示',RelativisticTreatment:'相对论处理',
  EnergyCutoff:'平面波截断能',EnergyCutoffQuality:'截断能精度',UseCustomEnergyCutoff:'自定义截断能',
  EnergyTolerancesScope:'能量容差基准',EnergyConvergence:'能量收敛阈值',EnergyConvergencePerCell:'每晶胞能量阈值',
  SCFConvergence:'SCF 收敛阈值',SCFConvergencePerCell:'每晶胞 SCF 阈值',MaximumSCFCycles:'SCF 迭代上限',
  SCFMinimizationAlgorithm:'SCF 最小化算法',ElectronicConvergenceWindow:'电子收敛窗口',
  ForceConvergence:'力收敛阈值',GradientConvergence:'梯度收敛阈值',StressConvergence:'应力收敛阈值',
  DisplacementConvergence:'位移收敛阈值',MaximumDisplacement:'最大位移',RMSConvergence:'均方根收敛阈值',
  Iterations:'迭代上限',GeometryOptimizationQuality:'几何优化精度',CellOptimization:'晶胞优化',
  CellOptimizationScheme:'晶胞优化方法',OptimizeCellDisplacement:'晶胞优化位移',OptimizeCellSteps:'晶胞优化步数',
  KPointQuality:'k 点精度',KPointOverallQuality:'k 点总精度',KPointSeparation:'k 点间距',KPointDerivation:'k 点网格生成方式',
  PropertiesKPointQuality:'性质计算 k 点精度',PropertiesKPointSeparation:'性质计算 k 点间距',
  IntegrationGrid:'积分网格',GridInterval:'网格间距',OrbitalCutoffQuality:'轨道截断精度',CutoffQuality:'截断精度',
  AtomCutoff:'原子轨道截断半径',CutoffScheme:'截断方案',CutoffType:'截断类型',IsMetal:'金属体系',
  Smearing:'展宽',UseSmearing:'使用热展宽',FixOccupancy:'固定占据数',EmptyBands:'空能带数',
  UseDIIS:'使用 DIIS',MaxDIISCycles:'DIIS 循环上限',DIISHistory:'DIIS 历史步数',
  DensityMixingScheme:'密度混合方案',DensityMixingAmplitude:'密度混合幅度',DensityMixingCutoff:'密度混合截断',
  SpinMixingAmplitude:'自旋混合幅度',SpinMixingCutoff:'自旋混合截断',ChargeMixingAmplitude:'电荷混合幅度',
  UseCosmo:'启用 COSMO',CosmoSolvent:'COSMO 溶剂',CosmoRSParameterization:'COSMO-RS 参数化',
  Solvent:'溶剂',SolventDielectric:'溶剂介电常数',SolventSurfaceTension:'溶剂表面张力',UseSolvationModel:'溶剂化模型',
  MDTemperature:'动力学温度',NoseRatio:'Nosé 比值',NoseChainLength:'Nosé 链长',ThermostatRelaxationTime:'控温弛豫时间',
  AutoTimeStep:'自动更新时间步长',FixCenterOfMass:'固定质心',LangevinConstant:'Langevin 常数',
  Frequency:'振动频率',PhononMethod:'声子计算方法',PhononUnits:'声子频率单位',PhononRcut:'声子截断半径',
  CalculateDOS:'态密度',CalculateBandStructure:'能带结构',CalculatePhononDOS:'声子态密度',CalculatePhononDispersion:'声子色散',
  CalculateChargeDensity:'电荷密度',CalculateDensityDifference:'差分电荷密度',DensityOfStates:'计算态密度',
  CalculateHomoOrbital:'计算 HOMO',CalculateLumoOrbital:'计算 LUMO',CalculatePDOSinDOS:'计算分波态密度',
  CalculateNMR:'计算核磁共振',NMRCalculation:'核磁共振类型',NMRMaxSteps:'核磁共振计算步数上限',
  CalculateRaman:'拉曼光谱',RamanWavelength:'拉曼波长',RamanWaveLength:'拉曼波长',RamanTemperature:'拉曼温度',
  RamanUnits:'拉曼单位',RamanMinFreq:'拉曼最低频率',RamanMaxFreq:'拉曼最高频率',RamanSmearing:'拉曼展宽',
  RamanBroadeningType:'拉曼展宽方式',ScissorsOperator:'剪刀算符',OpticsUnits:'光学单位',OpticsGeometry:'光学几何',
  OpticsSmearing:'光谱展宽',OpticsSmearingWidth:'光谱展宽宽度',OpticsBroadeningMethod:'光谱展宽方法',
  TSSearchMethod:'过渡态搜索方法',SearchMethod:'搜索方法',TSSearchQuality:'过渡态搜索精度',
  TSConfirmationQuality:'过渡态确认精度',TSOptimizationQuality:'过渡态优化精度',TSPathPoints:'过渡态路径点数',
  PathPoints:'路径点数',PathQuality:'路径精度',MaximumCGSteps:'共轭梯度步数上限',NumberQSTCycles:'QST 循环数',
  OptimizeReactantProduct:'优化反应物和产物',UseHessian:'使用 Hessian 矩阵',PartialHessian:'部分 Hessian 矩阵',
  MEPRunMode:'最小能量路径模式',MEPPathCycles:'路径循环次数',MEPTSCandidates:'过渡态候选',MEPPathThreshold:'路径阈值',
  MEPUseAutomaticNEB:'自动执行 NEB',MEPUseInitialNEBTrajectory:'使用初始 NEB 轨迹',MEPNEBNumImages:'NEB 映像数',
  MEPNEBNumCycles:'NEB 循环次数',MEPNEBSpringConstant:'NEB 弹簧常数',CurrentElectrode:'电流电极',
  PotentialElectrode:'电势电极',PotentialSteps:'电势步数',TransmissionSteps:'透射步数',ElectrodeBuffer:'电极缓冲长度',
  MaxPotentialRange:'最高电势',MinPotentialRange:'最低电势',MaxTransmissionRange:'透射能量上限',MinTransmissionRange:'透射能量下限',
  ComputeRunningAverages:'计算累积平均',ComputeProfile:'计算剖面',ComputeBlockAverages:'计算分块平均',ConcentrationProfileProperty:'浓度剖面属性',
  BSSEChargeSet1:'BSSE 组 1 电荷',BSSEChargeSet2:'BSSE 组 2 电荷',BSSEMultiplicitySet1:'BSSE 组 1 多重度',BSSEMultiplicitySet2:'BSSE 组 2 多重度',
  Harris:'Harris 非自洽近似',UseDipoleCorrection:'使用偶极校正',MultipolarExpansion:'多极展开',UsePreconditioner:'使用预条件器',
  PreconditionerQ0:'预条件器 Q₀',BandStructureWithDOS:'能带图叠加态密度',CrystalOrbitalOverlap:'晶体轨道重叠',
  COOPEnergyUnits:'COOP 能量单位',COOPSmearing:'COOP 展宽',PopulationAnalysis:'布居分析',Mulliken:'Mulliken 布居',
  Hirshfeld:'Hirshfeld 布居',BondStrength:'键强度',ESPCharge:'静电势电荷',ElectronDensity:'电子密度',TotalDensity:'总密度',
  Electrostatics:'静电性质',ElectrostaticPotential:'静电势',NuclearElectricFieldGradient:'核电场梯度',ElectrostaticMoments:'静电多极矩',
  Workfunction:'功函数',UseCoarseGrainedParallelism:'位移模式并行',Fukui:'福井函数',FukuiFPlus:'福井函数 f⁺',
  FukuiFMinus:'福井函数 f⁻',FukuiFZero:'福井函数 f⁰',Orbitals:'分子轨道',HOMO:'最高占据轨道',LUMO:'最低未占据轨道',
  OpticalLevels:'光学计算能级数',OpticalMultiplicity:'光学跃迁多重度',OpticalMethod:'光学计算方法',PolarUseFrequencies:'频率相关极化',
  OpticsFWHM:'光谱半峰全宽',PolarFrequency:'极化外场频率',OptimizeExcitedState:'激发态优化',RamanIntensities:'拉曼强度',
  RamanFunction:'拉曼函数',RamanInverseEnergy:'反转拉曼能量轴',RamanInverseIntensity:'反转拉曼强度轴',
  ImportCOSMOChart:'导入 COSMO 图',Border:'体积网格边界',PrintEigenvalues:'输出本征值',CartesianCoordinates:'笛卡尔坐标',
  YoshidaParameter:'Yoshida 参数',CijDisplacement:'弹性常数位移',DeviceDensityMixing:'器件密度混合',
  NumberOfElectrodeKpoints:'电极 k 点数',MaxGridSpacing:'最大网格间距',PoissonBuffer:'泊松网格缓冲层',
  UseDefaultBoundary:'使用默认边界',ElectrodeBoundary:'电极边界',MEPOptimizeReactantProduct:'优化反应物与产物',
  MEPPathImageDensity:'路径映像密度',MEPPathImageMax:'路径映像数上限',MEPPathIterDensity:'路径迭代密度',
  MEPBFGSThreshold:'BFGS 收敛阈值',MEPBFGSSteps:'BFGS 步数上限',MEPBFGSMinSteps:'BFGS 最少步数',
  MEPLBFGSMemory:'L-BFGS 历史步数',MEPEnergyThreshold:'路径能量阈值',MEPCompareEnergiesOnly:'仅比较能量',
  MEPGeometryThreshold:'路径几何阈值',MEPPushOff:'初始推离位移',
  IncludeSpinOrbitCoupling:'自旋轨道耦合',UseCoreHoles:'引入芯空穴',UseInsulatorDerivation:'绝缘体参数推导',
  IncludeApolarSolvent:'溶剂非极性项',ScaleApolarSolvent:'缩放溶剂非极性项',UseBasisCorrection:'使用基组校正',DipoleCorrection:'偶极校正',
  RealSpaceTransformEnergy:'实空间变换能量',UseCustomRealSpaceTransformEnergy:'自定义实空间变换能量',
  RealSpaceQuality:'实空间精度',FFTQuality:'FFT 网格精度',FFTFineGrid:'FFT 精细网格',BasisSetCorrectionMode:'基组校正方式',
  NumBasisPoints:'基组校正能量点数',BasisSetEnergyDerivative:'基组能量导数',ImposeRealSpaceTransformTolerance:'指定实空间变换容差',
  RuntimeOptimization:'运行优化',PolarizabilityConvergence:'极化率收敛阈值',PhononUseInterpolation:'声子插值',
  PhononInterpolationSpacing:'声子插值间距',AdjustPhononGrid:'调整声子网格',PhononDOSCalcLOTO:'计算 LO–TO 分裂',
  PhononDispersionLineStyle:'声子色散线型',DOSorTOS:'态密度或积分态密度',PartialS:'s 轨道分量',PartialP:'p 轨道分量',
  PartialD:'d 轨道分量',PartialF:'f 轨道分量',PartialSum:'分波总和',OpticsTheory:'光学理论',NumTDDFTExcitations:'TDDFT 激发数',
  OpticalEnergyTolerance:'光学能量容差',PlasmaFrequency:'等离子体频率',DrudeDamping:'Drude 阻尼',
  EELSSpectrum:'电子能量损失谱能级',EELSUseLifetime:'考虑寿命展宽',EELSNormalizeSpectrum:'归一化能量损失谱',
  RamanMethod:'拉曼计算方法',EstimatedCompressibility:'估算压缩性',OptimizationPreconditioner:'优化预条件器',
  DampingAlgorithm:'阻尼算法',DampingRecalculationFrequency:'阻尼重算间隔',WavefunctionExtrapolation:'波函数外推',
  UseLineSearch:'使用线搜索',UseDelocalizedInternals:'使用离域内坐标',CharCellTime:'晶胞特征时间',
  UseXLBOMD:'扩展拉格朗日动力学',UseVolumeConservedStrain:'等体积应变',ApplyTunnelingCorrection:'隧穿校正',
  ReactionBarrierCorrection:'反应势垒校正',VibrationalFrequenciesScaling:'振动频率缩放系数',
  StartTemperature:'起始温度',ReactionMinTemperature:'反应最低温度',ReactionMaxTemperature:'反应最高温度',
}

const flowPropertyNames={
  Charge:'电荷',Potential:'电势',Spin:'自旋',ChargeDensity:'电荷密度',DeformationDensity:'变形密度',SpinDensity:'自旋密度',
  Forces:'原子力',Stress:'应力',Hessian:'Hessian 矩阵',BondOrder:'键级',FermiSurface:'费米面',Current:'电流',Transmission:'透射',
  Polarization:'极化',Polarizability:'极化率',Hyperpolarizabilities:'超极化率',Thermodynamics:'热力学性质',
  DOS:'态密度',BandStructure:'能带',COOP:'COOP',COHP:'COHP',EnergyEvolution:'能量演化',Optics:'光学性质',
  FukuiElectrophilic:'亲电 Fukui 函数',FukuiNucleophilic:'亲核 Fukui 函数',FukuiRadical:'自由基 Fukui 函数',
  ReactionKinetics:'反应动力学',SolvationEnergy:'溶剂化能',CoreLevelSpectrum:'芯能级谱',ExcitationEnergies:'激发能',
  GTensor:'g 张量',JCoupling:'J 耦合',ELF:'电子局域函数',BSSE:'基组叠加误差',STMprofile:'扫描隧道显微图',
  HomoOrbital:'HOMO 轨道',LumoOrbital:'LUMO 轨道',COSMOPoints:'COSMO 点',COSMOSurface:'COSMO 表面',COSMOChart:'COSMO 图',
}
function flowParamLabel(key){
  if(flowParamLabels[key])return flowParamLabels[key]
  let m=key.match(/^(Use)?(Non|2D|3D)Periodic(vdW|Electrostatic|HBond|EAM|NonBond2Body)(Atom|ChargeGroup)?(.+)$/)
  if(m){
    const part={Non:'非周期', '2D':'二维','3D':'三维'}[m[2]]+
      {vdW:'范德华',Electrostatic:'静电',HBond:'氢键',EAM:'嵌入原子势',NonBond2Body:'非键对'}[m[3]]+
      ({Atom:'原子',ChargeGroup:'电荷组'}[m[4]]||'')
    return part+({SummationMethod:'求和方式',CubicSplineCutOff:'样条截断距离',CubicSplineWidth:'样条宽度',
      TruncationMethod:'截断方式',LongRangeCorrection:'长程修正',ListBufferWidth:'列表缓冲宽度',
      EwaldLookupTable:' Ewald 查找表',PPPMLookupTable:' PPPM 查找表',EwaldSumAccuracy:' Ewald 精度',
      PPPMAccuracy:' PPPM 精度',EwaldRepulsiveCutOff:'排斥项截断距离'}[m[5]]||m[5])
  }
  if((m=key.match(/^Use(Max(?:Energy|Force|Displacement|Stress))$/)))return '启用'+officialLabel(m[1])
  if((m=key.match(/^Write(.+)Data$/)))return '输出'+({Density:'密度',Energy:'能量',EnergyComponent:'能量分量',
    LatticeVector:'晶格矢量',Pressure:'压力',Stress:'应力',Temperature:'温度',Volume:'体积'}[m[1]]||m[1])
  if((m=key.match(/^StopIfMissing(.+)$/))){
    const term=m[1].replace(/Separated/g,'分离').replace(/Bond/g,'键').replace(/Angle/g,'角')
      .replace(/Stretch/g,'伸缩').replace(/Bend/g,'弯曲').replace(/Torsion/g,'扭转').replace(/Inversion/g,'反转')
    return '缺少'+term+'项时停止'
  }
  if((m=key.match(/^([A-Za-z]+)BarostatCellTimeConstant$/)))return m[1]+' 晶胞时间常数'
  if((m=key.match(/^(SouzaMartinsReferenceCellVector|Stress|ElectricField|ExternalForce|Origin|Parameter|Polarization|EELSPolarization|BoundaryCondition)([ABCXYZ123]{1,2})(Max|Min)?$/))){
    return {SouzaMartinsReferenceCellVector:'参考晶胞矢量',Stress:'应力',ElectricField:'电场方向',ExternalForce:'外力方向',
      Origin:'原点偏移',Parameter:'网格参数',Polarization:'极化方向',EELSPolarization:'电子能量损失谱极化方向',BoundaryCondition:'边界条件'}[m[1]]+
      ' '+m[2]+({Max:' 上限',Min:' 下限'}[m[3]]||'')
  }
  if(/^S[xyz]{2}$/.test(key))return '外应力 '+key.slice(1).toUpperCase()
  if((m=key.match(/^(Metropolis|ConfigBias)(Exchange|Regrowth|Rotation|Translation|Twist|Conformer)(Amplitude|Ratio|Rescale)$/))){
    return (m[1]==='Metropolis'?'Metropolis ':'构型偏置')+
      {Exchange:'交换',Regrowth:'再生长',Rotation:'旋转',Translation:'平移',Twist:'扭转',Conformer:'构象'}[m[2]]+
      {Amplitude:'幅度',Ratio:'相对权重',Rescale:'重标度'}[m[3]]
  }
  if((m=key.match(/^(Calculate|Import|Create)(.+?)(Chart)?$/))&&flowPropertyNames[m[2]]){
    return {Calculate:'计算',Import:'导入',Create:'绘制'}[m[1]]+flowPropertyNames[m[2]]+(m[3]?'图':'')
  }
  if((m=key.match(/^(BandStructure|DOS|Optics|PhononDOS|EELS)(.+)$/))){
    const name={BandStructure:'能带',DOS:'态密度',Optics:'光学',PhononDOS:'声子态密度',EELS:'电子能量损失谱'}[m[1]]
    const tail={TheoryLevel:'理论水平',LocalFunctional:'局域泛函',NonLocalFunctional:'非局域泛函',UseNewXC:'独立交换关联泛函',
      NumExtraBands:'附加能带数',EnergyTolerance:'能量容差',Emax:'能量上限',LineStyle:'线型',InterpolationAccuracy:'插值精度',
      InterpolationBroadening:'插值展宽',SmearingWidth:'展宽宽度',Convergence:'收敛阈值',IntegrationMethod:'积分方法',
      PreferredIntegrationMethod:'首选积分方法',Normalization:'归一化',SpinDisplay:'自旋显示',InverseEnergy:'反转能量轴',
      InverseIntensity:'反转强度轴',Broadening:'展宽',Calculation:'计算方式',UseSpinOrbit:'自旋轨道耦合'}[m[2]]
    if(tail)return name+tail
  }
  if(key.startsWith('TS')&&flowParamLabels[key.slice(2)])return '过渡态'+flowParamLabels[key.slice(2)]
  if((m=key.match(/(?:Profile)(User[HKL]|SpecifiedDirection|NumberOfBins|UserNumberOfBins|NumberFramesPerBlock|AnalyzeInBlocks|FlowVector)$/))){
    return {UserH:'方向 h',UserK:'方向 k',UserL:'方向 l',SpecifiedDirection:'指定方向',NumberOfBins:'分箱数',
      UserNumberOfBins:'手动指定分箱数',NumberFramesPerBlock:'每块帧数',AnalyzeInBlocks:'分块分析',FlowVector:'流动矢量'}[m[1]]
  }
  if((m=key.match(/(ComputeAnisotropicComponents|ComputePowerSpectrum|Normalize|ComputeMolecularComponents|ComputeSelfInteractions|ComputeStructureFactor|UseBonds|UseMass)$/))){
    return {ComputeAnisotropicComponents:'各向异性分量',ComputePowerSpectrum:'计算功率谱',Normalize:'归一化',
      ComputeMolecularComponents:'计算分子分量',ComputeSelfInteractions:'计入自身相互作用',ComputeStructureFactor:'计算结构因子',
      UseBonds:'使用化学键',UseMass:'使用质量加权'}[m[1]]
  }
  return officialLabel(key)||flowPropertyNames[key]||key
}

function flowParamGroup(step,key){
  if(/^UseMax(?:Energy|Force|Stress|Displacement)$|^Max(?:Energy|Force|Stress|Displacement)$/.test(key))return '收敛阈值'
  if(/PeriodicvdW/.test(key))return '范德华相互作用'
  if(/PeriodicHBond|PeriodicEAM|PeriodicNonBond/.test(key))return '氢键与其他非键作用'
  if(/PeriodicElectrostatic/.test(key))return '静电相互作用'
  if(/StopIf|AutomaticTerms/.test(key))return '力场缺项处理'
  if(/^(Counter)?(ElectricField|ExternalForce)/.test(key))return '外场与外力'
  if(/^(MEP|TS|Path|Reaction|SearchMethod|OptimizeReactant)/.test(key))return '反应路径与过渡态'
  if(/KPoint|^Origin[ABC]$|^Parameter[ABC]$/.test(key))return 'k 点与网格'
  if(/Phonon|Raman|Thermodynamic|Vibrational/.test(key)&&step.module!=='Forcite')return '声子、拉曼与热力学'
  if(/BandStructure|DOS|FermiSurface|DensityOfStates|Orbital|COHP|COOP/.test(key))return '能带与态密度'
  if(/Optic|EELS|NMR|Polar|Excit|CoreLevel/.test(key))return '光学与谱学'
  if(/Cosmo|COSMO|Solvent|Solvation/.test(key))return '溶剂与溶剂化'
  if(/SCF|Mixing|DIIS|Smearing|Electron|^Spin|Basis|EnergyCutoff|Pseudopotential|Functional|^DFT|^UseDFT/.test(key))return '电子结构与自洽场'
  if(/Electrode|Transmission|Device|PotentialRange|BoundaryCondition/.test(key))return '电极与输运'
  if(/^(Import|Create|Calculate)/.test(key))return '计算性质与输出'
  if(/^(ConfigBias|Metropolis)/.test(key))return '蒙特卡洛移动'
  if(step.module==='Analysis'&&!/Frame|Plot|Smoothed/.test(key))return '分析选项'
  return unifiedGroup(key)
}

function flowParamQualityLinked(step,key){
  if(/^(?:Use)?Max(?:Energy|Force|Stress|Displacement)$/.test(key))return true
  if(step.module==='DMol3')return /^(?:ElectronicQuality|GeometryOptimizationQuality|KPointQuality|KPointDerivation|IntegrationGrid|Basis|SCFConvergence|EnergyConvergence|DisplacementConvergence|ForceConvergence|GradientConvergence)$/.test(key)
  return step.module==='CASTEP'&&/^(?:TS)?(?:Energy|Displacement|Force|Stress)Convergence(?:PerCell)?$/.test(key)
}

function flowParamMeta(step,key,d){
  const quantum=step.module==='DMol3'||step.module==='CASTEP'
  const label=flowParamLabel(key)
  return {label,group:flowParamGroup(step,key),unit:d.unit||(!quantum&&d.kind==='number'?officialUnit(key):''),
    values:d.values||'',note:d.note||(flowParamQualityLinked(step,key)?'此项与精度联动，实际值以本次报告为准。':'')}
}

function flowParamCommon(step,spec){
  const {module,task}=step,keys=Object.keys(spec.settings)
  const quantum=module==='DMol3'||module==='CASTEP'
  const interaction=['3DPeriodicvdWSummationMethod','3DPeriodicElectrostaticSummationMethod']
  let favorites
  if(module==='Forcite'&&task==='Dynamics')favorites=['Ensemble3D','Temperature','Pressure','TimeStep','NumberOfSteps','TrajectoryFrequency','CurrentForcefield','Quality']
  else if(module==='Forcite')favorites=['CurrentForcefield','Quality','OptimizationAlgorithm','MaxIterations','OptimizeCell','ChargeAssignment',
    'ShearRate','ConfinedShearWallVelocity','TimeStep','NumberOfSteps','TrajectoryFrequency','Temperature','SetName','Algorithm',
    'MechanicalPropertiesCalculationMethod','NumberStrains',...interaction,'AssignForcefieldTypes']
  else if(quantum)favorites=[...Object.keys(spec.preset||{}),'MEPRunMode','TSSearchMethod','SearchMethod','CurrentElectrode','PotentialElectrode',
    'Ensemble','Temperature','MDTemperature','TimeStep','NumSteps','Quality','Charge','TheoryLevel','XCFunctional','Basis',
    'Pseudopotentials','MaxIterations','Iterations','OptimizeCell','CellOptimization','SpinUnrestricted','SpinTreatment','KPointQuality']
  else if(module==='Sorption')favorites=['CurrentForcefield','Quality','Temperature','NumFugacitySteps','UseFugacityLogScale','EndTemperature',
    'NumTemperatureSteps','NumEquilibrationSteps','NumProductionSteps','AnnealCycles','MonteCarloScheme']
  else favorites=['ActiveDocumentFrameRange','RDFSetA','RDFSetB','RDFCutoff','RDFBinWidth','MSDSetA','MSDFrameOriginStep','MSDMaxFrameLength']
  const first=favorites.filter(k=>Object.hasOwn(spec.settings,k))
  return keys.length<=10||first.length<4?[...new Set([...first,...keys])].slice(0,keys.length<=10?10:6):first.slice(0,8)
}

function flowParamKind(d){
  if(d.kind)return d.kind
  if(/^(Yes \| No|No \| Yes)$/.test(d.values))return 'boolean'
  if(d.values.includes('|'))return 'enum'
  return /^(?:≥|≤|[><]|[-+.\dEe]+ to )/.test(d.values)?'number':'text'
}

function flowParamBounds(d){
  const range=d.values.match(/^([-+.\dEe]+) to ([-+.\dEe]+)$/)
  if(range)return {min:+range[1],max:+range[2]}
  const cmp=d.values.match(/^(≥|≤|[<>]=?)\s*([-+.\dEe]+)$/)
  if(!cmp)return {}
  const [,op,n]=cmp
  return /[≥>]/.test(op)?{min:+n,above:op==='>'}:{max:+n,below:op==='<'}
}

// The catalog groups discrete counts and continuous quantities under
// "number". A default of 5 or a range of 1 to 100 alone implies neither.
const flowCountKeys=new Set([
  'NumberOfSteps','NumSteps','RandomSeed','Iterations','AnnealCycles','NumberStrains',
  'NumFugacitySteps','NumTemperatureSteps','NumLowEnergyConfigurations','NumEquilibrationSteps',
  'NumProductionSteps','SnapshotInterval','PropertyCalculationInterval','LoadingMoves',
  'MaximumSCFCycles','MaxDIISCycles','MaxChargeIterations','ConjugateMaxIterations','MaxIterations',
  'TrajectoryFrequency','ReducedTrajectoryFrequency','DataFrequency','ProductionSteps',
  'EquilibrationSteps','CouplingParameterSteps','BlockAverageFrameWidth','BlockAverageFrameInterval',
  'NumberBiasedTorsionSteps','NumberBiasedHeadSegmentSteps','NumberChemicalPotentialSteps',
  'OptimizeCellSteps','NumberQSTCycles','MaximumCGSteps','PathPoints','TSPathPoints',
  'MEPPathCycles','MEPPathImageMax','MEPNEBNumImages','MEPNEBNumCycles',
  'MEPBFGSSteps','MEPBFGSMinSteps','MEPLBFGSMemory','TransmissionSteps','PotentialSteps',
  'NumberOfElectrodeKpoints','OpticalLevels','OptimizeExcitedState','NoseChainLength',
  'EmptyBands','DIISHistory','NumBasisPoints','NMRMaxSteps','NumTDDFTExcitations',
  'ElectronicConvergenceWindow','TotalSpinOptimizationDelay','DampingRecalculationFrequency',
  'ParameterA','ParameterB','ParameterC' // custom k-point grid, unlike the fractional OriginA/B/C
])
function flowParamInteger(k,d){
  if(d?.unit&&!['次','帧','步','个分箱'].includes(d.unit))return false
  return flowCountKeys.has(k)||/(?:NumberOfBins|NumberFramesPerBlock|FrameOriginStep|NumExtraBands|SmoothedWidth)$/.test(k)
}

function flowParamProblem(k,d,v){
  if(v===undefined)return ''
  const kind=flowParamKind(d)
  if(kind==='number'){
    if(!Number.isFinite(v))return '请输入有效数字'
    if(flowParamInteger(k,d)&&!Number.isSafeInteger(v))return '请输入整数'
    const {min,max,above,below}=flowParamBounds(d)
    if(v<min||v>max||above&&v===min||below&&v===max)return '允许范围为 '+d.values.replace(' to ',' 至 ')+(d.unit?' '+d.unit:'')
    return ''
  }
  if(kind==='enum'||kind==='boolean'){
    const name=typeof v==='boolean'?(v?'Yes':'No'):String(v)
    return d.values.split('|').some(item=>item.trim()===name)?'':'请从列表选择有效值'
  }
  if(typeof v!=='string'||/[\x00-\x1f]/.test(v))return '请填写单行文本'
  if(k==='ParameterFile'&&/[\\/:]/.test(v))return '只填写文件名'
  if(k==='CurrentForcefield'&&(/[\\:]/.test(v)||v.split('/').includes('..')))return '请使用力场名称或项目内引用'
  if(k==='ActiveDocumentFrameRange'&&v!=='All'&&!/^\d+(?:-\d+)?(?:,\d+(?:-\d+)?)*$/.test(v))return '请填写 All 或帧号，例如 1,3,5-12'
  return ''
}

function flowFitAttrs(reason,focus=false){
  if(!reason)return ''
  const note=esc(reason)
  return ' data-ms-reason="'+note+'" title="'+note+'" aria-description="'+note+'"'+(focus?' tabindex="0"':'')
}

function flowParamStatus(step,key,value){
  const {module,task}=step
  const status=window.msFit?.task(module,task)
  if(status?.state==='unsupported')return status
  return window.msFit?.param(module,task,key,value)
}

function flowParamLocal(step,k,d){
  const local=window.msFit?.setting(step.module,step.task,k)
  if(!local||local.default==null||local.default==='')return d
  return {...d,default:local.default}
}

function flowParamError(step,catalog){
  const spec=catalog?.[step.module]?.[step.task]
  if(!spec?.settings)return '未找到该任务的参数目录'
  for(const [k,v] of Object.entries(step.settings||{})){
    if(!Object.hasOwn(spec.settings,k))return '此任务不支持参数 '+k
    const msg=flowParamProblem(k,spec.settings[k],v)
    if(msg)return flowParamLabel(k)+'（'+k+'）'+msg
  }
  return ''
}

function flowParamDefault(d){
  if(d.default==null||d.default==='')return '未列明'
  return {'Quality dependent':'随精度变化','IsMetal dependent':'由金属性决定'}[d.default]??d.default
}

// Editable forcefields are text, not enums. A native datalist filters by the
// current value, hiding the rest of the task's catalog on a prefilled step.
function forcefieldControl(step,attrs,options,value,placeholder,id,locked){
  const list=id+'-list'
  const native=typeof HTMLElement.prototype.showPopover==='function'&&typeof HTMLElement.prototype.hidePopover==='function'
  const items=options.filter(s=>s&&!s.includes('<')).map((name,i)=>{
    const fit=flowParamStatus(step,'CurrentForcefield',name)
    const disabled=fit?.state==='unsupported'
    return '<span role="option" id="'+list+'-'+i+'"'+(disabled?' aria-disabled="true" title="'+esc(fit.reason)+'" aria-description="'+esc(fit.reason)+'"':'')+'>'+esc(name)+'</span>'
  })
  return '<div class="ffPicker"><input '+attrs+' role="combobox" autocomplete="off" aria-autocomplete="none" aria-expanded="false" aria-controls="'+list+'" value="'+esc(value)+'" placeholder="'+esc(placeholder)+'">'+
    '<button type="button" tabindex="-1" class="ffArrow" aria-label="展开力场列表" title="展开力场列表，也可直接输入名称" aria-controls="'+list+'"'+(locked?' disabled':'')+'></button>'+
    '<div class="ffList" role="listbox" id="'+list+'" hidden'+(native?' popover="manual"':'')+' aria-label="力场">'+items.join('')+'</div></div>'
}

;(()=>{
  const openList=()=>document.querySelector('.ffList:not([hidden])')
  function followScroll(e){
    const list=openList()
    if(!list)window.removeEventListener('scroll',followScroll,true)
    else if(e.target!==list&&e.target.contains?.(list))place(list)
  }
  function hide(){
    window.removeEventListener('scroll',followScroll,true)
    const list=openList()
    if(!list)return
    const input=list.parentElement.querySelector('input')
    if(list.hasAttribute('popover'))list.hidePopover()
    list.hidden=true
    input.setAttribute('aria-expanded','false')
    input.removeAttribute('aria-activedescendant')
  }
  function highlight(list,item){
    list.querySelector('.ffActive')?.classList.remove('ffActive')
    if(!item)return
    item.classList.add('ffActive')
    list.parentElement.querySelector('input').setAttribute('aria-activedescendant',item.id)
    item.scrollIntoView({block:'nearest'})
  }
  function place(list){
    const rect=list.parentElement.getBoundingClientRect()
    const pane=list.closest('.work')?.getBoundingClientRect()
    if(rect.top>=(pane?.bottom??innerHeight)||rect.bottom<=(pane?.top??0))return hide()
    // The inline fallback stays inside the editor's scroll area.
    const native=list.hasAttribute('popover')
    const bounds=native?null:pane
    const below=(bounds?.bottom??innerHeight)-rect.bottom,above=rect.top-(bounds?.top??0)
    const flip=below<320&&above>below
    list.style.maxHeight=Math.max(48,(flip?above:below)-12)+'px'
    if(!native){
      list.style[flip?'top':'bottom']='auto'
      list.style[flip?'bottom':'top']='calc(100% + 5px)'
      return
    }
    const width=Math.min(innerWidth-16,Math.max(224,rect.width))
    Object.assign(list.style,{
      width:width+'px',left:Math.max(8,Math.min(rect.left,innerWidth-width-8))+'px',
      bottom:flip?innerHeight-rect.top+5+'px':'auto',top:flip?'auto':rect.bottom+5+'px'
    })
  }
  function show(input,up=false){
    hide()
    input.focus({preventScroll:true})
    const list=input.parentElement.querySelector('.ffList')
    for(const item of list.children)item.setAttribute('aria-selected',String(item.textContent===input.value))
    list.hidden=false
    if(list.hasAttribute('popover'))list.showPopover()
    input.setAttribute('aria-expanded','true')
    place(list)
    if(list.hidden)return
    window.addEventListener('scroll',followScroll,true)
    const enabled=list.querySelectorAll('[role="option"]:not([aria-disabled])')
    highlight(list,[...enabled].find(el=>el.textContent===input.value)||enabled[up?enabled.length-1:0])
  }
  function choose(item){
    if(!item||item.hasAttribute('aria-disabled'))return
    const input=item.closest('.ffPicker').querySelector('input')
    hide()
    if(input.value===item.textContent)return
    // Keep focus on the text box, but undo each selection separately.
    delete input.dataset.snapshot
    input.value=item.textContent
    input.dispatchEvent(new Event('input',{bubbles:true}))
    delete input.dataset.snapshot
    input.dispatchEvent(new Event('change',{bubbles:true}))
  }
  document.addEventListener('mousedown',e=>{
    if(e.target.closest('.ffArrow,.ffList'))e.preventDefault()
  })
  document.addEventListener('click',e=>{
    if(e.target.matches('.ffArrow')){
      const input=e.target.parentElement.querySelector('input')
      if(input.getAttribute('aria-expanded')==='true')hide()
      else show(input)
    }else if(e.target.matches('.ffList [role="option"]'))choose(e.target)
  })
  document.addEventListener('keydown',e=>{
    if(!e.target.matches?.('.ffPicker input')||e.isComposing||e.keyCode===229)return
    const list=openList(),{key}=e
    const arrow=key==='ArrowDown'||key==='ArrowUp'
    if(!list&&!arrow)return
    if(key==='Tab'){hide();return}
    if(!arrow&&!['Home','End','Escape','Enter'].includes(key))return
    e.preventDefault()
    e.stopPropagation()
    if(!list)return show(e.target,key==='ArrowUp')
    if(key==='Escape')return hide()
    const active=list.querySelector('.ffActive')
    if(key==='Enter')return choose(active)
    const items=[...list.querySelectorAll('[role="option"]:not([aria-disabled])')]
    const i=items.indexOf(active)
    const next=key==='Home'?0:key==='End'?items.length-1:i+(key==='ArrowUp'?-1:1)
    highlight(list,items[next]||active)
  })
  for(const event of ['input','focusout'])document.addEventListener(event,e=>{
    if(e.target.matches('.ffPicker input'))hide()
  })
  window.addEventListener('resize',hide)
  window.addEventListener('blur',hide)
})()

// Only describe explicit settings. The input structure's periodicity and
// the engine's resolved defaults are not known at this point.
const flowParamLinks={
  Ensemble3D:['Temperature','Pressure','Thermostat','Barostat'],
  UseMultipleTimeSteps:['ElectrostaticKSpaceTimeStep'],
  UseMaxForce:['MaxForce'],UseMaxStress:['MaxStress'],UseMaxEnergy:['MaxEnergy'],UseMaxDisplacement:['MaxDisplacement']
}
const flowParamHintKeys=new Set(Object.values(flowParamLinks).flat())
function flowParamHint(step,key){
  if(step.module!=='Forcite')return ''
  const s=step.settings||{},off=v=>v==='No'||v===false
  if(step.task==='GeometryOptimization'&&off(s['Use'+key]))return '已关闭此收敛条件，阈值仍保留。'
  if(step.task!=='Dynamics')return ''
  if(key==='ElectrostaticKSpaceTimeStep'&&off(s.UseMultipleTimeSteps))return '已关闭多重时间步，此项仅在开启时适用。'
  const e=s.Ensemble3D
  if((e==='NVE'||e==='NPH')&&(key==='Temperature'||key==='Thermostat')){
    return '三维 '+e+' 不控温。'+(key==='Temperature'?'随机生成初速度时仍会用到温度。':'')
  }
  if((e==='NVE'||e==='NVT')&&(key==='Pressure'||key==='Barostat'))return '三维 '+e+' 不控压。'
  return ''
}

function flowParamField(step,spec,k){
  const d=flowParamLocal(step,k,spec.settings[k]),{label,unit,values,note,group}=flowParamMeta(step,k,d)
  const state=flowParamStatus(step,k),locked=state?.state==='unsupported'
  const kind=flowParamKind(d),value=step.settings?.[k],preset=spec.preset?.[k]
  const rendered=typeof value==='boolean'?(value?'Yes':'No'):String(value??'')
  const linked=spec.settings.Quality&&flowParamQualityLinked(step,k)
  const fallback=preset!==undefined?'预设 · '+preset:linked?'随精度调整':d.default!=null&&d.default!==''?'默认 · '+flowParamDefault(d):'MS 默认'
  const picked=value!==undefined?flowParamStatus(step,k,value):null
  const blockedTask=locked&&window.msFit?.task(step.module,step.task)?.state==='unsupported'
  const error=blockedTask?'':picked?.state==='unsupported'?picked.reason:flowParamProblem(k,d,value)
  const id='flowField-'+k,refused=[]
  const linkedHint=!locked&&step.module==='Forcite'&&flowParamHintKeys.has(k)
  const attrs=(locked?'disabled ':'')+'id="'+id+'" data-flow-setting="'+esc(k)+'" aria-invalid="'+Boolean(error)+'" aria-describedby="'+id+'-help '+id+'-error'+(linkedHint?' '+id+'-hint':'')+'"'
  const opts=values.split('|').map(s=>s.trim())
  const choice=kind==='enum'||kind==='boolean'
  let control
  if(choice){
    const names={Yes:'是 · Yes',No:'否 · No','If requested':'按作业请求','Atom based':'按原子 · Atom based','Group based':'按电荷组 · Group based'}
    const list=rendered&&!opts.includes(rendered)?[rendered,...opts]:opts
    const choices=list.map(opt=>{
      const check=!locked&&flowParamStatus(step,k,opt)
      const reason=check?.state==='unsupported'?check.reason:''
      if(reason)refused.push(opt)
      return '<option value="'+esc(opt)+'"'+(rendered===opt?' selected':'')+(reason?' disabled'+flowFitAttrs(reason):'')+'>'+
        esc(names[opt]||opt)+(reason?' · 本机不可用':'')+'</option>'
    })
    control='<select '+attrs+'><option value="">'+esc(fallback)+'</option>'+choices.join('')+'</select>'
  }else if(k==='CurrentForcefield'){
    control=forcefieldControl(step,attrs,opts,rendered,fallback,id,locked)
  }else{
    const numeric=kind==='number'
    let extra=''
    if(numeric){
      const {min,max,above,below}=flowParamBounds(d)
      extra=' type="number" step="'+(flowParamInteger(k,d)?'1':'any')+'"'
      if(min!==undefined&&!above)extra+=' min="'+min+'"'
      if(max!==undefined&&!below)extra+=' max="'+max+'"'
    }
    control='<input '+attrs+extra+' autocomplete="off" value="'+esc(rendered)+'" placeholder="'+esc(fallback)+'">'
  }
  const range=values.replace(' to ',' 至 ').replace('For example, ','例如 ').replace('filename','文件名').replace('Electrode name from document','结构内的电极名称')
  const reason=locked?state.reason:refused.length?'本机帮助未列出以下取值 · '+refused.join('、'):state?.state==='unknown'?state.reason:''
  const details=[preset!==undefined?'任务预设 '+preset:'',(d===spec.settings[k]?'参考默认 ':'本机文档默认 ')+flowParamDefault(d),
    range?'取值 '+range:'',flowParamInteger(k,d)?'仅限整数':'',unit?'单位 '+unit:'',reason].filter(Boolean).join(' · ')
  const searchable=[label,k,group,note,values,unit,d.default,preset].join(' ').toLowerCase()
  const remove=locked&&!blockedTask&&value!==undefined
  const reset='恢复默认 · '+label+'（'+fallback+'）'
  return '<div class="fpEntry'+(locked?' fpUnavailable':'')+(value!==undefined?' fpChanged':'')+'" data-fp-find="'+esc(searchable+(locked?' 不可用':''))+'">'+
    '<label for="'+id+'">'+esc(label)+'</label>'+
    '<div class="fpControl'+(choice?' fpChoice':'')+'"'+flowFitAttrs(reason,locked)+'>'+control+(unit?'<em>'+esc(unit)+'</em>':'')+'</div>'+
    '<div class="fpError" id="'+id+'-error" role="alert">'+esc(error)+'</div>'+
    (linkedHint?'<div class="fpHint" id="'+id+'-hint">'+esc(flowParamHint(step,k))+'</div>':'')+
    (locked?'':'<button type="button" class="fpReset" aria-label="'+esc(reset)+'" title="'+esc(reset)+'">↺</button>')+
    (remove?btn('wf:clear:'+k,'移除参数','fpClear'):'')+
    '<details class="fpHelp"><summary aria-label="'+esc(label+' 参数说明')+'" title="'+esc(k+'\n'+details+(note?'\n'+note:''))+'">i</summary>'+
    '<div id="'+id+'-help"><code>'+esc(k)+'</code><p>'+esc(details)+'</p>'+(note?'<p>'+esc(note)+'</p>':'')+'</div></details>'+
    '<code class="fpKey">'+esc(k)+'</code></div>'
}

function flowParams(step,catalog){
  const spec=catalog?.[step.module]?.[step.task]
  if(!spec?.settings)return '<section class="flowParams">未找到该任务的参数目录。</section>'
  const common=flowParamCommon(step,spec),groups=new Map([['常用参数',common]])
  for(const key of Object.keys(spec.settings)){
    if(common.includes(key))continue
    const name=flowParamGroup(step,key)
    if(!groups.has(name))groups.set(name,[])
    groups.get(name).push(key)
  }
  const order=['常用参数','收敛阈值','静电相互作用','范德华相互作用']
  const priority=g=>order.includes(g)?order.indexOf(g):order.length
  const total=Object.keys(spec.settings).length
  const items=[...groups].sort(([a],[b])=>priority(a)-priority(b)).map(([group,keys],i)=>{
    const count='<small class="fpGroupCount">'+keys.length+'</small>'
    return '<details class="fpGroup"'+(!i?' open':'')+'><summary>'+esc(group)+count+'</summary>'+
      '<div class="fpGrid">'+keys.map(k=>flowParamField(step,spec,k)).join('')+'</div></details>'
  }).join('')
  return '<section class="flowParams" data-fp-owner="'+esc(step.id)+'">'+
    '<div class="fpToolbar"><label class="fpSearch"><svg width="15" height="15" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><circle cx="7.5" cy="7.5" r="5.4"/><path d="m11.5 11.5 4.3 4.3" stroke-linecap="round"/></svg>'+
    '<input type="search" id="flowSearch" placeholder="搜索中文名、MS 原名或单位" autocomplete="off" aria-label="搜索本步参数">'+
    '<output aria-live="polite">'+total+' 项</output></label>'+
    '<button type="button" class="fpModified" aria-pressed="false" title="只看本步已指定的参数，包括与默认值相同的设置">只看已修改 <span>'+Object.keys(spec.settings).filter(k=>step.settings?.[k]!==undefined).length+'</span></button></div>'+
    '<p class="fpEmpty" hidden>没有匹配的参数，请更换关键词。</p>'+items+'</section>'
}

// One index per mounted set of fields. Undo or redo may replace individual
// controls (including their validation and local compatibility messages).
const flowParamIndex=new WeakMap()
function flowParamSync(root,step,key,changed){
  for(const dependent of flowParamLinks[key]||[]){
    const hint=root.querySelector('#flowField-'+dependent+'-hint')
    if(!hint)continue
    const message=flowParamHint(step,dependent)
    if(hint.textContent!==message)hint.textContent=message
  }
  if(!changed)return
  const button=root.querySelector('.fpModified')
  button.querySelector('span').textContent=root.querySelectorAll('.fpChanged').length
  if(button.getAttribute('aria-pressed')==='true')flowParamFilter(root,root.querySelector('#flowSearch').value,false)
}

function flowParamRefresh(root,step,spec,key){
  const row=root.querySelector('#flowField-'+CSS.escape(key))?.closest('.fpEntry')
  if(!row||!Object.hasOwn(spec.settings,key))return false
  const template=document.createElement('template')
  template.innerHTML=flowParamField(step,spec,key)
  const next=template.content.firstElementChild
  next.hidden=row.hidden
  next.querySelector('.fpHelp').open=row.querySelector('.fpHelp').open
  row.replaceWith(next)
  flowParamIndex.delete(root)
  flowParamSync(root,step,key,row.classList.contains('fpChanged')!==next.classList.contains('fpChanged'))
  return true
}

function flowParamFilter(root,raw,scroll=true){
  const query=raw.trim().toLowerCase().replace(/\s+/g,' ')
  const modified=root.querySelector('.fpModified').getAttribute('aria-pressed')==='true'
  const searching=!!query||modified,wasSearching=root.classList.contains('fpSearching')
  let index=flowParamIndex.get(root)
  if(!searching&&!wasSearching)return
  if(!index){
    const groups=Array.from(root.querySelectorAll('.fpGroup'),section=>{
      const rows=Array.from(section.querySelectorAll('.fpEntry'),row=>({row,text:row.dataset.fpFind}))
      return {section,rows,counter:section.querySelector('.fpGroupCount')}
    })
    index={groups,total:groups.reduce((n,g)=>n+g.rows.length,0)}
    flowParamIndex.set(root,index)
  }
  // Keep the search field under the pointer. A short result list can clamp
  // scrollTop, so save the original position before hiding any rows.
  const pane=root.closest('.work')
  if(scroll&&searching&&pane){
    if(!wasSearching)root.dataset.fpScroll??=String(pane.scrollTop)
    if(pane.scrollTop){
      const offset=root.getBoundingClientRect().top-pane.getBoundingClientRect().top
      if(offset < -1)pane.scrollTop+=offset
    }
  }
  const terms=query.split(' '),narrow=!modified&&!index.modified&&index.query&&query.startsWith(index.query)
  if(searching!==wasSearching)root.classList.toggle('fpSearching',searching)
  let count=0
  for(const group of index.groups){
    const {section,rows,counter}=group
    // While appending characters only the previous matches can still qualify.
    // Deletions, replacements and IME corrections consider every field again.
    const candidates=narrow?group.matches:rows
    const matches=[]
    for(const entry of candidates){
      entry.hit=(!modified||entry.row.classList.contains('fpChanged')||entry.row.classList.contains('fpEditing'))&&
        (!query||terms.every(t=>entry.text.includes(t)))
      if(entry.hit)matches.push(entry)
    }
    group.matches=matches
    const n=matches.length,visible=n>0
    count+=n
    // One hidden group hides all its children. If it becomes visible again
    // a broader query will have evaluated every child, including old misses.
    if(visible&&(!narrow||n!==candidates.length)){
      for(const {row,hit} of candidates)if(row.hidden===hit)row.hidden=!hit
      if(counter.textContent!==String(n))counter.textContent=n
    }
    if(section.hidden===visible)section.hidden=!visible
    if(searching){
      if(!wasSearching)section.dataset.fpOpen=String(section.open)
      if(section.open!==visible)section.open=visible
    }else{
      section.open=section.dataset.fpOpen==='true'
      delete section.dataset.fpOpen
    }
  }
  index.query=query
  index.modified=modified
  const output=root.querySelector('output'),empty=root.querySelector('.fpEmpty')
  const label=searching?count+' / '+index.total:index.total+' 项'
  if(output.textContent!==label)output.textContent=label
  if(!count)empty.textContent=modified?(query?'已修改的参数中没有匹配项。':'本步还没有已修改的参数。'):'没有匹配的参数，请更换关键词。'
  if(empty.hidden!==!!count)empty.hidden=!!count
  if(!searching&&pane&&root.dataset.fpScroll!==undefined){
    pane.scrollTop=Number(root.dataset.fpScroll)
    delete root.dataset.fpScroll
  }
}

function flowParamInput(target,step,catalog){
  const root=target.closest?.('.flowParams')
  if(root&&root.dataset.fpOwner!==String(step.id))return false
  if(target.id==='flowSearch'){
    if(root)flowParamFilter(root,target.value)
    return true
  }
  const k=target.dataset?.flowSetting,spec=catalog?.[step.module]?.[step.task]
  if(!k||!spec?.settings||!Object.hasOwn(spec.settings,k))return false
  if(target.disabled||flowParamStatus(step,k)?.state==='unsupported')return false
  const d=spec.settings[k],numeric=flowParamKind(d)==='number'
  const settings=step.settings??={}
  // Browsers expose a partial number such as "1e-" as an empty string.
  // Keep that draft invalid instead of silently falling back to the preset.
  if(numeric&&target.validity?.badInput)settings[k]=''
  else if(!target.value.trim())delete settings[k]
  else if(numeric)settings[k]=Number.isFinite(+target.value)?+target.value:target.value
  else settings[k]=target.value
  if(root){
    const fit=flowParamStatus(step,k,settings[k])
    const message=fit?.state==='unsupported'?fit.reason:flowParamProblem(k,d,settings[k])
    const invalid=String(Boolean(message))
    if(target.getAttribute('aria-invalid')!==invalid)target.setAttribute('aria-invalid',invalid)
    const row=target.closest('.fpEntry'),error=row.querySelector('.fpError')
    if(error.textContent!==message)error.textContent=message
    const changed=settings[k]!==undefined,flip=row.classList.contains('fpChanged')!==changed
    if(flip){
      row.classList.toggle('fpChanged',changed)
      // Allow clearing a number or name before typing its replacement.
      row.classList.toggle('fpEditing',!changed&&target===document.activeElement&&target.tagName==='INPUT'&&
        !!root.querySelector('.fpModified[aria-pressed=true]'))
    }
    flowParamSync(root,step,k,flip)
  }
  return true
}

document.addEventListener('focusout',e=>{
  const row=e.target.closest?.('.fpEditing')
  if(!row)return
  row.classList.remove('fpEditing')
  const root=row.closest('.flowParams')
  function finish(){
    if(root.querySelector('.fpModified[aria-pressed=true]'))flowParamFilter(root,root.querySelector('#flowSearch').value,false)
  }
  // Do not move the next control out from under a pointer between down and click.
  if(!root.matches(':active'))return finish()
  const cancel=new AbortController()
  function release(){
    cancel.abort()
    requestAnimationFrame(finish)
  }
  for(const type of ['pointerup','pointercancel','blur'])window.addEventListener(type,release,{signal:cancel.signal})
})
document.addEventListener('click',e=>{
  const button=e.target.closest('.fpModified,.fpReset')
  if(!button)return
  const root=button.closest('.flowParams'),search=root.querySelector('#flowSearch')
  if(button.classList.contains('fpModified')){
    button.setAttribute('aria-pressed',String(button.getAttribute('aria-pressed')!=='true'))
    return flowParamFilter(root,search.value)
  }
  const field=button.closest('.fpEntry').querySelector('[data-flow-setting]')
  if(field.disabled||!field.closest('.fpChanged'))return
  // Use the normal input path for validation, undo and the duration preview.
  delete field.dataset.snapshot
  field.value=''
  field.dispatchEvent(new Event('input',{bubbles:true}))
  delete field.dataset.snapshot
  // Leave Ctrl+Z with the workbench, not the input's private edit history.
  const focus=field.closest('[hidden]')?root.querySelector('.fpModified'):field.closest('.fpEntry').querySelector('.fpHelp summary')
  focus.focus({preventScroll:true})
})


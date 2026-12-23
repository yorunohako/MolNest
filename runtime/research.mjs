import path from 'node:path'
import {isDeepStrictEqual} from 'node:util'
import fs from 'node:fs'
import {groupModes,parseGroups,parseRecipe} from './MS-MCP/src/trajectoryGroups.js'
const fields={
 selectionA:['原子集合 A','',null],selectionB:['原子集合 B','',null],
 cutoff:['截断距离 (Å)',10,.02,1000],binWidth:['分箱宽度 (Å)',.1,.0001,1000],
 hb:['氢到受体距离上限 (Å)',2.5,.01,10],minAngle:['供体–氢–受体角下限 (°)',90,0,180],
 forcefields:['力场名称，用逗号分隔','COMPASSIII, Universal',null],
 threshold:['受力阈值 (kcal/mol/Å)',15,0],
 atomA:['固定原子编号',1,1,2147483647],atomB:['移动原子编号',2,1,2147483647],
 start:['起始距离 (Å)',2,.0001],end:['终止距离 (Å)',4,.0001],intervals:['区间数',10,1,10000],
 surfaceZ:['表面高度 Z (Å)',0,-1e8],radius:['水滴半径 (Å)',15,.01],gap:['底部间距 (Å)',2,0],layer:['分层厚度 (Å)',2,.01]
}
const sets=['selectionA','selectionB','cutoff','binWidth']
import {capacity} from './capacity.mjs'
export const catalog={
 trajectory:{tool:'ms_trajectory_analysis',label:'轨迹分析',results:'.std',items:{
 RDF:['径向分布 RDF',sets,'同时指定 A、B，或均选全体系。双组结果默认打开 A–B 表，同时保留两组各自的 RDF。'],
 MSD:['均方位移 MSD',['selectionA'],'按所选原子统计位移。选择整个组分时，结果也不等同于分子质心位移。'],
 Diffusion:['扩散系数',['selectionA'],'需至少 7 个等时间间隔的帧。7 至 12 帧使用 100% 最大滞后范围，仅供流程检查。更长轨迹沿用 MS 默认，请核对单位和 MSD 线性区间。'],
 Coordination:['配位数',sets,'恒体积用 RDF 积分，变体积 P1 轨迹逐帧统计每个 A 周围的 B，排除自身。变体积时截断距离最多为各帧最小晶胞高度的一半。第一配位层请参考同组 RDF 第一谷。'],
 HydrogenBonds:['氢键统计',['selectionA','selectionB','hb','minAngle'],'可逐帧计数全体系氢键，或按供体与受体重原子统计 A、B 之间的氢键。每组供体–氢–受体编号只计一次。']
 }},
 force:{tool:'ms_force_check',label:'力场验证',results:'.csv',items:{
 Compare:['多力场对比',['forcefields'],'对同一结构分别求值。不同力场的能量零点不同，请结合参考数据判断。'],
 Forces:['异常受力',['forcefields','threshold'],'按给定阈值检查原子受力，保留原始力场参数。'],
 Scan:['配位扫描',['forcefields','atomA','atomB','start','end','intervals'],'编号从 1 开始。沿 A 到 B 方向移动 B，其余原子固定。使用笛卡尔距离，请先检查周期边界。']
 }},
 wet:{tool:'ms_wetting',label:'界面模拟',results:'.csv',items:{
 Droplet:['构建水滴',['surfaceZ','radius','gap'],'基底平行于 XY 面，水滴放在 +Z 侧。选择含完整水分子的水盒。生成后请检查接触，再用 Forcite 做动力学。'],
 ContactAngle:['接触角',['surfaceZ','layer'],'选择含水滴和基底的 XSD 快照。按水氧分布拟合，须核实水滴轮廓和基底高度。单帧估算不能代替平衡统计。']
 }},
 restraints:{tool:'ms_structure_restraints',label:'结构约束',results:'.xsd',items:{Restraints:['谐和距离约束',[],'为原子对设置目标距离和力常数。']}}
}
export const definitions={catalog,fields,groupModes}
export function groupSummary(parameters,result){
 return Object.entries(result.groupCounts||{}).map(([side,count])=>{
   const arg=parameters['selection'+side]
   const kind=parameters['group'+side]||'Set'
   let label
   if(kind==='Recipe'){
     const {key,formula,element}=parseRecipe(arg)
     label=path.basename(key).replace(/\.xsd$/i,'')+' · '+formula+' · '+(element?'仅 '+element:'整个组分')+
       (/^[A-Z][a-z]?$/.test(formula)?'':' · '+result.recipeCounts[side].toLocaleString()+' 个分子')
   }else label=groupModes[kind][0]+(arg?' '+arg:'')
   return side+' 组 '+label+' · '+count.toLocaleString()+' 个原子'
 }).join('，')
}
export function researchArgs(module,r){
 if(!Object.hasOwn(catalog,module)||!r)throw Error('请先设置分析模块')
 const entry=catalog[module],task=r.analysis
 if(!Object.hasOwn(entry.items,task))throw Error('请选择分析任务')
 const parameters={analysis:task}
 for(const key of entry.items[task][1]){
   const [title,initial,min,max]=fields[key],v=r[key]??initial
   if(min===null){
     if(typeof v!=='string'||/[\0\r\n]/.test(v))throw Error('请检查'+title)
     if(key==='forcefields'){
       const names=[...new Set(v.split(/[,，]/).map(x=>x.trim()).filter(Boolean))]
       if(names.length<(task==='Compare'?2:1)||names.length>16||names.some(n=>!/^[A-Za-z][A-Za-z0-9_-]{0,63}$/.test(n)))throw Error('请检查力场名称和数量，对比至少需要两个不同力场')
       parameters.forcefields=names
     }else{
       const group='group'+key.slice(-1)
       if(r[group]===undefined&&v&&!v.trim())throw Error('请填写集合名称，或明确选择全体系')
       if(r[group]!==undefined)parameters[group]=r[group]
       if(v.trim())parameters[key]=v.trim()
     }
   }else{
     if(!Number.isFinite(v)||v<min||(max!=null&&v>max)||(['atomA','atomB','intervals'].includes(key)&&!Number.isInteger(v)))throw Error('请检查'+title)
     parameters[key==='hb'?'cutoff':key==='layer'?'binWidth':key]=v
   }
 }
 if(module==='trajectory')parseGroups(parameters)
 if(task==='Scan'&&(parameters.atomA===parameters.atomB||parameters.start===parameters.end))throw Error('请选择两个不同原子和两个不同距离')
 if(task==='RDF'||task==='Coordination'){
   if(parameters.binWidth>parameters.cutoff)throw Error('分箱宽度不能大于截断距离')
 }
 const components=[{inputDocument:r.source}]
 if(task==='Droplet')components.push({inputDocument:r.water})
 return {module,kind:'research',tasks:[{task}],parameters,components}
}
export const maxAnalysisItems=64
function indexed(items,fn){
 if(!Array.isArray(items)||items.length<1||items.length>maxAnalysisItems)throw Error('分析列表需要 1 至 '+maxAnalysisItems+' 项')
 return items.map((item,i)=>{
  try{return fn(item)}
  catch(e){throw Error('第 '+(i+1)+' 项 · '+e.message)}
 })
}
export function trajectoryBatchArgs(m){
 const source=m.research?.trajectory?.source
 const tasks=indexed(m.trajectoryPlan?.items,item=>{
  const {parameters}=researchArgs('trajectory',item)
  return {task:parameters.analysis,parameters}
 })
 // The editor shows research.trajectory at the active row. Refuse a
 // divergent externally edited .molp rather than running an unseen selection.
 const active=m.trajectoryPlan.active
 if(active!=null){
  const editor=m.research?.trajectory
  if(!editor?.analysis)throw Error('未找到当前分析类型，请重新选择并保存当前项')
  const {parameters}=researchArgs('trajectory',editor)
  if(!isDeepStrictEqual(parameters,tasks[active]?.parameters))throw Error('当前分析与组合列表不一致，请重新核对并保存当前项')
 }
 return {kind:'research',module:'trajectory',batch:true,tasks,components:[{inputDocument:source}]}
}
export function checkResearch(p,staged){
 const entry=Object.hasOwn(catalog,p.module)&&catalog[p.module]
 const task=p.parameters?.analysis
 if(p.batch){
   if(p.module!=='trajectory'||p.batch!==true||p.components?.length!==1||p.parameters!=null)throw Error('组合分析请求无效')
   indexed(p.tasks,({task,parameters:args})=>{
    const draft=task==='HydrogenBonds'?{...args,hb:args?.cutoff}:args
    const {parameters}=researchArgs('trajectory',draft)
    if(task!==parameters.analysis||!isDeepStrictEqual(args,parameters))throw Error('分析设置不匹配')
   })
 }else if(!entry||!Object.hasOwn(entry.items,task)||p.tasks?.length!==1||p.tasks[0].task!==task||p.components?.length!==(task==='Droplet'?2:1))throw Error('分析请求无效')
 for(const {inputDocument:f} of p.components){
   if(typeof f!=='string'||!path.isAbsolute(f)||path.extname(f).toLowerCase()!==(p.module==='trajectory'?'.xtd':'.xsd'))throw Error('输入文件格式不匹配')
 }
 if(p.module==='trajectory'){
  if(!p.batch)parseGroups(p.parameters)
  const trj=p.components[0].inputDocument.slice(0,-4)+'.trj'
  const stat=fs.statSync(trj,{throwIfNoEntry:false})
  if(!stat?.isFile()||!stat.size)throw Error('需要与 XTD 同目录、同名的非空 TRJ 轨迹')
  const disk=fs.statfsSync(path.parse(p.resultsDir).root)
  const copies=p.tasks.length+(staged?0:1)
  const required=(stat.size+fs.statSync(p.components[0].inputDocument).size)*copies
  if(disk.bavail*disk.bsize<required)throw Error('输出盘空间不足，'+copies+' 份轨迹副本约需 '+capacity(required))
 }
}

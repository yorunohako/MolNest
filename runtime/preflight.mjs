import fs from 'node:fs'
import {reviewInstalledHelp} from './msHelpCheck.mjs'
import os from 'node:os'
import {capacity} from './capacity.mjs'
import path from 'node:path'
import crypto from 'node:crypto'
import {execFileSync} from 'node:child_process'
const digest=x=>crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex')
export function recipeStamp(m){
 const fields=[m.components.map(c=>[c.hash,c.count]).sort(),m.boxMode,m.boxMode==='density'?m.density:m.box,m.forcefield,m.quality]
 // Default projects must keep the fingerprints recorded before advanced options existed.
 const options=Object.entries(m.packOptions||{}).sort(([a],[b])=>a<b?-1:a>b?1:0)
 if(options.length)fields.push(options)
 return digest(fields)
}
function reviewPacking(options,lines,warnings){
 const names={OptimizeGeometry:'装填后几何优化',CheckCloseContacts:'近接触检查',CloseContactvdWScale:'范德华半径缩放系数',CheckEnergies:'装填时能量检查'}
 const changes=Object.entries(options).map(([k,v])=>names[k]+' '+(v==='Yes'?'开':v==='No'?'关':v))
 lines.push('高级装填 · '+(changes.length?changes.join(' · '):'使用 MS 默认值'))
 if(options.CheckEnergies==='No'||options.OptimizeGeometry==='No')warnings.push('已跳过能量检查或几何优化。装填结果仅供初始化，请核对近接触和能量，再完成必要的优化与平衡。')
 if(options.CheckCloseContacts==='No'&&options.CheckEnergies==='No')warnings.push('近接触和能量检查均已关闭，初始结构可能出现原子重叠。')
}
// Stream large packed boxes. Only retain the unfinished XML tag across chunk boundaries.
export function inspectModel(file,versions){
 const hash=crypto.createHash('sha256'),fd=fs.openSync(file,'r')
 const counts=new Map()
 let formulaKnown=true
 let tail='',atoms=0,charge=0,unknown=false,start=false,end=false,symmetry=false,cell='',metal=false,hasRestraints=false
 try{
  const buf=Buffer.alloc(512*1024)
  for(;;){
   const n=fs.readSync(fd,buf)
   if(!n)break
   hash.update(buf.subarray(0,n))
   const text=tail+buf.toString('latin1',0,n)
   const part=text.lastIndexOf('>')+1
   tail=text.slice(part)
   if(tail.length>4*1024*1024)throw Error('结构文件标签过长')
   const s=text.slice(0,part)
   if(/<!DOCTYPE(?!\s+XSD\s*(?:\[\s*\]\s*)?>)|<!ENTITY/i.test(s))throw Error('不支持的 XSD 结构')
   if(!start&&versions){
    const v=/<XSD\b[^>]*\bVersion\s*=\s*["'](\d{1,2}\.\d{1,2})["']/i.exec(s)?.[1]
    if(v)versions.add(v)
   }
   start||=/<XSD\b/i.test(s);end||=/<\/XSD>/i.test(s)
   symmetry||=/<(SymmetrySystem|SpaceGroup)\b/i.test(s)
   hasRestraints||=/<HarmonicRestraint\b/.test(s)
   cell||=/<SpaceGroup\b[^>]*>/i.exec(s)?.[0]||''
   for(const [tag] of s.matchAll(/<Atom3d\b[^>]*>/g)){
    const element=/\bComponents="([^"]+)"/.exec(tag)?.[1]
    if(!element)continue
    metal||=/^(Ca|Mg|Fe|Zn|Cu|Al)$/.test(element)
    if(!symmetry&&formulaKnown){
     if(!/^[A-Z][a-z]?$/.test(element))formulaKnown=false
     else counts.set(element,(counts.get(element)||0)+1)
    }
    atoms++
    const m=/\bFormalCharge="(-?\d+(?:\.\d+)?)(?:\/(\d+))?"/.exec(tag)
    if(m&&Number(m[2]??1)>0)charge+=Number(m[1])/Number(m[2]??1)
    else unknown=true
   }
  }
 }finally{fs.closeSync(fd)}
 if(!start||!end)throw Error('不支持的 XSD 结构')
 if(!atoms)throw Error('未识别到原子')
 const formula=!symmetry&&formulaKnown?[...counts.keys()].sort().map(el=>el+(counts.get(el)===1?'':counts.get(el))).join(''):''
 return {atoms,...(formula?{formula}:{}),charge:unknown?null:charge,cell3d:['A','B','C'].every(k=>cell.includes(k+'Vector=')),symmetry,periodic:/AVector=/.test(cell),metal,hash:hash.digest('hex'),...(hasRestraints?{hasRestraints:true}:{})}
}
function activePrograms(){
 if(process.platform!=='win32')return null
 try{
  const output=execFileSync(path.join(process.env.SystemRoot,'System32','tasklist.exe'),['/fo','csv','/nh'],{encoding:'latin1',windowsHide:true,timeout:2200,maxBuffer:4*1024*1024})
  return [...new Set([...output.matchAll(/^"((?:g16|g09|castep[^"]*|dmol3[^"]*|forcite[^"]*|sorption[^"]*|amorphous[^"]*|acserver|mesocite|discover|MatServer)\.exe)"/gim)].map(m=>m[1]))]
 }catch{return null}
}
// Use local documentation for estimates only, never as submitted settings.
function withLocalDefaults(catalog,defaults){
 const result={...catalog}
 for(const [id,values] of defaults){
  const [module,task]=id.split('.')
  const ref=catalog[module]?.[task]
  if(!ref)continue
  const settings={...ref.settings}
  for(const [key,value] of Object.entries(values)){
   if(Object.hasOwn(settings,key))settings[key]={...settings[key],default:value}
  }
  result[module]={...result[module],[task]:{...ref,settings}}
 }
 return result
}
function dynamics(settings,catalog,lines,warnings,atoms){
 const value=k=>settings[k]??catalog.Forcite.Dynamics.settings[k].default
 const n=Number(value('NumberOfSteps')),dt=Number(value('TimeStep')),stride=Number(value('TrajectoryFrequency'))
 if(!Number.isInteger(n)||n<1||!Number.isFinite(dt)||dt<=0||!Number.isInteger(stride)||stride<0)throw Error('请核对步数、时间步长与轨迹保存间隔')
 lines.push('动力学 · '+n+' 步 × '+dt+' fs = '+Number((n*dt/1000).toPrecision(8))+' ps · '+value('Ensemble3D')+'（三维周期）')
 const count=stride?Math.floor(n/stride):0
 lines.push(stride?'轨迹 · 每 '+stride+' 步保存，计划 '+count+' 个保存间隔（不计初始帧）':'未启用定期轨迹保存')
 if(count<7)warnings.push('计划保存间隔很少，请先核对后续扩散分析需要的带时间帧数。')
 const bytes=count*atoms*3*8
 if(bytes>100*1024*1024)warnings.push('按每坐标 8 字节估算，单份坐标约 '+capacity(bytes)+'，未计速度、附加文件与副本。')
 return bytes
}
function reviewWorkflow(m,a,models,{officialCatalog,lines,warnings,output}){
 const origins=new Map(),hosts=new Set(),stamps=new Set()
 let extraBytes=0,stale=false
 const currentRecipe=recipeStamp(m)
 for(const [i,step] of a.tasks.entries()){
   const {module,task,source,settings:s={},guests=[]}=step
   const prior=source.step&&origins.get(source.step)
   const index=prior?prior.index:source.input
   const host=models[index]
   origins.set(step.id,{index,number:i+1})
   const name='第 '+(i+1)+' 步 '+module+' '+task
   const label=prior?'步骤 '+prior.number:'输入 '+(index+1)
   lines.push(name+' · 来自'+label)
   if(!hosts.has(index)){
     hosts.add(index)
     const key=a.inputKeys[index]
     const parent=key?.startsWith('result/')?output(key):null
     const ref=m.input&&(key===m.input.key||!key&&host.hash===m.input.hash)?m.input:null
     if(ref&&ref.hash!==host.hash)throw Error('项目输入结构已更改，请重新选择')
     const stamp=parent?.recipeStamp??ref?.recipeStamp
     stamps.add(stamp)
     if(stamp&&stamp!==currentRecipe)stale=true
     if(host.atoms){
       lines.push('输入 '+(index+1)+' · '+(host.cell3d?'三维晶胞':'结构')+' · '+host.atoms.toLocaleString()+' 个原子记录 · 形式电荷 '+
         (host.charge==null?'未确定':Number(host.charge.toFixed(6))+' e'))
       if(host.charge==null||Math.abs(host.charge)>1e-6)warnings.push('输入 '+(index+1)+' 的形式电荷未确定或不为零，请确认电荷和中和方案。')
       if(host.metal)warnings.push('输入 '+(index+1)+' 含金属元素，请核实配位与力场适用性。')
     }
   }
   if(module==='Sorption'){
     if(!prior&&!host.cell3d)throw Error(name+' 的骨架需要三维周期晶胞')
     for(const g of guests){
       if(models[g.input].symmetry)throw Error(name+' 的吸附质需要非周期单分子结构')
       if(task==='AdsorptionIsotherm'&&g.endKPa<=g.startKPa)throw Error(name+' 的终止逸度须大于起始逸度')
     }
     lines.push('吸附质 · '+guests.length+' 种')
   }
   if(module==='Forcite'||module==='Sorption'){
     const spec=officialCatalog[module][task].settings
     const defaults=['CurrentForcefield','Quality'].filter(k=>spec[k]).map(k=>s[k]??(spec[k].default||'由 MS 决定')+'（文档默认）')
     if(defaults.length)lines.push(defaults.join(' · '))
     if(host.hasRestraints&&module==='Forcite')warnings.push(name+' 的原始结构含谐和约束，请确认是否启用及其参数。')
     if(task==='Dynamics'){
       extraBytes+=dynamics(s,officialCatalog,lines,warnings,host.atoms||0)
       if(!host.atoms)warnings.push(name+' 使用轨迹输入，原子数未知，未估算新增轨迹大小。')
       if(host.atoms&&!host.cell3d&&s.Ensemble3D)warnings.push(name+' 未识别三维周期晶胞，Ensemble3D 可能不适用。')
     }
     if(!prior&&host.pairBytes&&module==='Forcite'&&officialCatalog[module][task].structure)extraBytes+=host.pairBytes
   }
   if(module==='CASTEP'&&host.atoms&&!host.cell3d)warnings.push(name+' 未识别三维周期晶胞，请核对输入。')
   if(task==='Dynamics'&&module!=='Forcite'){
     const spec=officialCatalog[module][task].settings
     const n=Number(s.NumSteps??spec.NumSteps.default),dt=Number(s.TimeStep??spec.TimeStep.default)
     lines.push('动力学 · '+n+' 步 × '+dt+' fs = '+Number((n*dt/1000).toPrecision(8))+' ps')
     warnings.push(name+' 的量子计算中间文件与轨迹未计入空间估算。')
   }
 }
 return {extraBytes,stale,sourceStamp:stamps.size===1?[...stamps][0]:undefined}
}
// Inspect only the requested settings. A help-page match cannot verify a licence or a numerical result.
export async function installedTasks(request){
 const {kind,quality,forcefield,parameters:p}=request
 let tasks
 if(kind==='pack')tasks=[{module:'AmorphousCell',task:'Construction',settings:{
   Quality:quality,CurrentForcefield:forcefield,TargetDensity:request.targetDensity??(request.boxLengths?'computed':undefined),...request.packOptions,
   ...(request.boxLengths?{LatticeType:'Orthorhombic',LengthA:request.boxLengths[0],LengthB:request.boxLengths[1]}:{})
 }}]
 else if(kind==='adsorption'){
  const iso=request.tasks[0].task==='AdsorptionIsotherm'
  tasks=[{module:iso?'Sorption':'AdsorptionLocator',task:request.tasks[0].task,settings:{
    Quality:quality,CurrentForcefield:forcefield,...(iso?{Temperature:p.temperatureK,NumFugacitySteps:p.intervals,UseFugacityLogScale:p.logScale,
     NumEquilibrationSteps:p.equilibrationSteps,NumProductionSteps:p.productionSteps}:{NumberCycles:p.cycles})
  }}]
 }else if(kind==='research'){
   if(request.module==='force')return (p.forcefields||[]).map(field=>({module:'Forcite',task:'Energy',settings:{CurrentForcefield:field,AssignForcefieldTypes:true,ChargeAssignment:'Forcefield assigned'}}))
   if(request.module!=='trajectory')return []
   if(request.batch){
    const entries=await Promise.all(request.tasks.map(t=>installedTasks({kind,module:'trajectory',parameters:t.parameters})))
    return entries.flat()
   }
   const grouped=(p.groupA??(p.selectionA?'Set':'All'))!=='All'
   if(['MSD','Diffusion'].includes(p.analysis))return [{module:'Analysis',task:'MeanSquareDisplacement',settings:{ActiveDocumentFrameRange:'All',...(grouped?{MSDSetA:'set'}:{})}}]
   if(['RDF','Coordination'].includes(p.analysis))return [{module:'Analysis',task:'RadialDistributionFunction',settings:{ActiveDocumentFrameRange:'All',RDFCutoff:p.cutoff,RDFBinWidth:p.binWidth,...(grouped?{RDFSetA:'set',RDFSetB:'set'}:{})}}]
   return []
 }else{
   const legacy=kind==='compute'?(await import('./history.mjs')).effectiveSettings:null
   tasks=(request.tasks||[]).map(t=>({module:t.module||request.module,task:t.task,settings:legacy?legacy(request,t.settings):t.settings}))
 }
 return tasks
}
async function checkVersion(env,request,versions,catalog,lines,warnings,localDefaults){
 const c=env.compatibility
 if(!c)return
 const version=c.version
 const label=version?'MS '+version+(c.source==='directory'?'（目录推断）':''):'MS 版本未识别'
 lines.push(label+' · 参数目录参考 MS 23.1')
 const newer=[...versions].filter(value=>{
  if(!/^\d{1,2}\.\d+$/.test(version))return true
  const [major,minor]=value.split('.').map(Number),[a,b]=version.split('.').map(Number)
  return major>a||major===a&&minor>b
 })
 if(newer.length)warnings.push('输入含 XSD '+newer.join('、')+'。请先在目标 MS 中试打开。若提示 Unknown format，请用目标版本可读取的结构副本，勿只改版本号。')
 if(c.level!=='reference')warnings.push(label+' 与参考目录的兼容性尚未验证。请核对模块、参数取值和许可，建议先用小模型运行单步。不会自动替换力场或省略设置。')
 const tasks=await installedTasks(request)
 if(!tasks.length){warnings.push('当前专项脚本无法通过本机任务目录核实。请先查阅对应版本的 MaterialsScript 帮助。');return}
 const report=reviewInstalledHelp(env.installRoot,tasks,catalog,{strict:true,localDefaults})
 lines.push(...report.lines)
 warnings.push(...report.warnings)
}
export async function preflight(m,a,inputs,{inspect,resolve,output,officialCatalog,compute,data,preview,unsaved}){
 const lines=[],warnings=[],fingerprints={},identities=[],models=[],versions=new Set()
 const pack=a.kind==='pack'
 const workflow=a.kind==='workflow'
 if(pack)reviewPacking(m.packOptions||{},lines,warnings)
 let verifyHarmonics=false
 let bytes=0,atoms=0,total=0,uncertain=false,metal=false,sourceStamp,stale=false,periodic=false
 for(const [i,{inputDocument:f,count}] of inputs.entries()){
  const stat=fs.statSync(f)
  bytes+=stat.size
  if(/\.xtd$/i.test(f)){
   const trj=fs.statSync(f.slice(0,-4)+'.trj')
   if(!trj.size)throw Error('轨迹文件为空')
   bytes+=trj.size
   if(workflow)models[i]={pairBytes:stat.size+trj.size}
   identities.push([f,stat.size,stat.mtimeMs,trj.size,trj.mtimeMs])
   lines.push('已找到 XTD 和同名 TRJ · '+capacity(trj.size))
   continue
  }
  const model=inspectModel(f,versions)
  fingerprints[f]=model.hash
  identities.push([f,model.hash])
  if(workflow){models[i]=model;continue}
  const ref=pack?m.components[i]:i===0&&m.input&&(a.kind==='compute'||a.kind==='adsorption'||a.kind==='official'&&m.official.libraryInput)&&resolve(m.input.key)===f?m.input:null
  if(ref&&ref.hash!==model.hash)throw Error('结构已变更，请重新选择 '+ref.key)
  if(!i){
   periodic=model.cell3d
   verifyHarmonics=a.kind==='compute'&&a.module==='Forcite'&&model.hasRestraints===true
   if(verifyHarmonics||a.kind==='official'&&a.module==='Forcite'&&model.hasRestraints)warnings.push('输入结构含谐和约束（HarmonicRestraint），请核对约束对象、目标值和力常数，以及本次 Forcite 任务是否启用约束。')
   if(!pack)sourceStamp=ref?.recipeStamp
   if(a.kind==='research'&&a.module==='restraints'&&model.hash===m.input?.hash)sourceStamp=m.input.recipeStamp
  }
  if(a.kind==='official'&&a.module==='Sorption'){
   if(!i&&!model.cell3d)throw Error('Sorption 骨架需要三维周期晶胞')
   if(i&&model.symmetry)throw Error('吸附质需要非周期单分子结构')
  }
  if(pack||i===0){
   atoms+=model.atoms*(pack?count:1)
   if(model.charge==null)uncertain=true
   else total+=model.charge*(pack?count:1)
  }
  metal||=model.metal
 }
 if(preview){
  const env=await compute('connect',{readHelp:false},data)
  if(!env.available)throw Error(env.error||'MS 或 MCP 未连接')
  const defaults=new Map()
  await checkVersion(env,a,versions,officialCatalog,lines,warnings,defaults)
  officialCatalog=withLocalDefaults(officialCatalog,defaults)
 }
 const stagedBytes=bytes
 if(a.batch){
  bytes*=a.tasks.length+1
  lines.push('共用 1 条轨迹 · 依次运行 '+a.tasks.length+' 项 · 输入与原生副本约 '+capacity(bytes)+'，另需为结果预留空间')
  lines.push('已核对每项参数和分组格式。实际匹配的原子数以 MS 运行时读回为准。')
  if(a.tasks.some(t=>t.task==='HydrogenBonds'))warnings.push('氢键统计使用 MaterialsScript，需在运行时核实。')
 }
 if(workflow){
  const plan=reviewWorkflow(m,a,models,{officialCatalog,lines,warnings,output})
  sourceStamp=plan.sourceStamp
  stale=plan.stale
  bytes+=plan.extraBytes
  lines.push('输入暂存 '+capacity(stagedBytes)+' · 含可估算轨迹共约 '+capacity(bytes)+'，未计报告和求解器中间文件')
 }
 if(atoms){
  lines.push((pack?'配方合计':periodic?'三维晶胞 · 输入':'输入结构')+' · '+atoms.toLocaleString()+' 个原子记录 · 形式电荷 '+(uncertain?'未确定':Number(total.toFixed(6))+' e'))
  if(uncertain||Math.abs(total)>1e-6)warnings.push(uncertain?'部分原子缺少形式电荷，请核实电离及赋电荷方案。':'输入形式电荷不为零，请确认中和方案或带电体系设置。')
  if(metal)warnings.push('含金属元素，需核实配位、赋电荷与力场适用性。')
  if(a.module==='CASTEP'&&!pack&&!periodic)warnings.push('未识别三维周期晶胞，请核对 CASTEP 输入。')
 }
 if(stale||sourceStamp&&sourceStamp!==recipeStamp(m)){
  stale=true
  const original=workflow&&sourceStamp&&['Coarse','Medium','Fine'].find(quality=>recipeStamp({...m,quality})===sourceStamp)
  warnings.push(original?'原结构的装填精度为 '+original+'，当前项目为 '+m.quality+'。沿用此结构不会重新装填。':
    '当前结构对应的组分、数量、模拟盒或装填设置已变化。更改配方不会重建模型。')
 }
 if(!pack&&m.components.length&&m.input&&a.kind==='compute'){
  const parts=m.components.map(x=>inspect(x.key))
  if(parts.some((x,i)=>x.hash!==m.components[i].hash))warnings.push('部分配方引用已失效，无法比对。仅使用当前计算结构。')
  else{
   const expected=parts.reduce((n,x,i)=>n+x.atoms*m.components[i].count,0)
   if(expected!==atoms)warnings.push('配方预计 '+expected+' 个原子，选中结构含 '+atoms+' 个原子记录。请核对输入及对称性。')
  }
 }
 for(const t of a.tasks||[]){
  if(a.module!=='Forcite')continue
  const s=a.kind==='compute'?{Quality:a.quality,CurrentForcefield:a.forcefield,...t.settings}:t.settings||{}
  const spec=officialCatalog.Forcite[t.task]?.settings
  if(!spec)continue
  const value=k=>s[k]??(spec[k]?.default||'由 MS 决定')+'（文档默认）'
  lines.push(t.task+' · '+value('CurrentForcefield')+' · '+value('Quality'))
  if(t.task==='Dynamics'){
   bytes+=dynamics(s,officialCatalog,lines,warnings,atoms)
   if(!periodic&&atoms&&s.Ensemble3D)warnings.push('未识别三维周期晶胞，Ensemble3D 可能不适用。')
   if((s.TrajectoryRestart===true||s.TrajectoryRestart==='Yes')&&!/\.xtd$/i.test(inputs[0].inputDocument))throw Error('轨迹续算要求 XTD 和同名 TRJ，不能从静态快照续算')
  }
  for(const k of Object.keys(s))if(!Object.hasOwn(spec,k))warnings.push('参数 '+k+' 不在内置 23.1 的 '+t.task+' 目录中，请核对。')
 }
 if(!unsaved){
  const target=path.dirname(a.resultsDir)
  const st=fs.statfsSync(target)
  if(st.bsize*st.bavail<stagedBytes)throw Error('输出盘空间不足，无法暂存输入')
 }
 const plan=a.batch?['trajectory',a.tasks]:workflow?[a.kind,a.tasks,a.inputKeys,m.workflow.auto,m.logMode]:a.tasks?.map(x=>x.task)
 const checks={stale,sourceStamp,lines,warnings,fingerprints,verifyHarmonics,...((workflow||a.batch)&&{estimatedBytes:bytes}),
  checkId:digest([identities,plan,sourceStamp,recipeStamp(m),a.cores,a.kind==='research'?a.parameters:undefined])}
 if(!preview)return checks
 const q=await compute('queue',{action:'info'},data)
 if(a.cores>q.maxCores)throw Error('请求 '+a.cores+' 核，超过队列上限 '+q.maxCores+' 核，请修改核数或任务中心的限制。')
 lines.unshift('已找到 MS 运行脚本，内置 MCP 已响应 · '+a.cores+' 核 · 串行队列')
 if(q.active||q.blocked||q.waiting)warnings.push('已有任务或需要核对的作业，本次将进入等待队列。')
 if(unsaved)lines.push('首次保存后按实际输出磁盘复查空间')
 else{
  const target=path.dirname(a.resultsDir)
  const st=fs.statfsSync(target)
  const free=st.bsize*st.bavail
  lines.push('输出盘可用 '+capacity(free)+' · 空闲内存 '+capacity(os.freemem()))
  if(free<bytes*2)warnings.push('输出盘可能不足以容纳模型、轨迹和副本。')
 }
 const busy=activePrograms()
 if(busy?.length)warnings.push('检测到其他程序进程 '+busy.join('、')+'，请核对 CPU 和许可证占用。')
 if(busy===null)warnings.push('未能读取外部进程，请自行核对资源占用。')
 return checks
}

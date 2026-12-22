import fs from 'node:fs'
import path from 'node:path'
import {isDeepStrictEqual as same} from 'node:util'
import {history,digest,write} from './queue.mjs'
import {recipeStamp} from './preflight.mjs'
import {researchArgs,trajectoryBatchArgs} from './research.mjs'
import {describeOutputs,resultFile,trajectoryStamp} from './outputs.mjs'
import {assertInside} from './MS-MCP/src/config.js'
export {trajectoryStamp}

const read=f=>JSON.parse(fs.readFileSync(f,'utf8'))
const matches=(a,b)=>!!a&&!!b&&path.relative(a,b)===''
const resultId=key=>/^result\/([a-f0-9]{16})\//i.exec(key||'')?.[1]
const unique=values=>[...new Set(values.filter(Boolean))]

// Use the very same overrides for execution, the audit record and comparison.
export function effectiveSettings(p,settings){
 return {
   ...(p.quality && {Quality:p.quality}),
   ...(p.module==='Forcite' && p.forcefield && {CurrentForcefield:p.forcefield}),
   ...(p.module==='DMol3' && {GeometryOptimizationQuality:settings?.Quality || p.quality,
     TheoryLevel:'GGA',Charge:0,UseSymmetry:'No'}),
   ...settings
 }
}
function parameters(p){
 const {forcefield,quality}=p
 if(p.kind==='pack')return {forcefield,quality,packOptions:p.packOptions||{},
   ...(p.boxLengths?{boxLengths:p.boxLengths}:{targetDensity:p.targetDensity})}
 if(p.kind==='workflow')return {tasks:p.tasks.map(({id,module,task,settings={},source,guests=[]})=>({id,module,task,settings,source,guests}))}
 if(p.kind==='compute')return {tasks:p.tasks.map(({task,settings})=>({task,settings:effectiveSettings(p,settings)}))}
 if(p.kind==='adsorption')return {forcefield,quality,...p.parameters}
 if(p.kind==='research')return p.batch?{tasks:p.tasks}:p.parameters
 return {tasks:p.tasks,components:p.components.slice(1).map(({inputDocument,...options})=>options)}
}
function ownerOf(f,jobs){
 return jobs.find(j=>{
   if(matches(j.outputDocument,f)||j.steps?.some(s=>matches(s.outputDocument,f)||matches(s.trajectory,f)))return true
   if(!j.workDir||!/\.(xtd|xsd)$/i.test(f))return false
   const relative=path.relative(j.workDir,f)
   return !path.isAbsolute(relative)&&!relative.startsWith('..')
 })?.id
}

// This lives next to status.json so an offline output disk cannot erase provenance.
// The normal polling path never reads the input files or these parameter records.
export async function recordSubmission(record,p,rows){
 const jobs=history(path.dirname(record)).filter(j=>j.id!==path.basename(record))
 const inputs=[]
 for(const [i,{inputDocument:f,count}] of rows.entries()){
   const key=p.retryOf?null:p.inputKeys?.[i]||null
   const upstreamId=p.retryOf||resultId(key)||ownerOf(f,jobs)
   const input={path:f,key,count,upstreamId}
   if(/\.xtd$/i.test(f))input.trajectory=trajectoryStamp(f)
   else input.hash=p.fingerprints?.[f]||await digest(f)
   inputs.push(input)
 }
 const snapshot={inputs,parameters:parameters(p),warnings:p.preflightWarnings||[],advancedIsotherm:p.advancedIsotherm===true}
 await write(path.join(record,'history.json'),snapshot)
 return inputs
}
export function checkTrajectory(input){
 if(input.trajectory&&!same(input.trajectory,trajectoryStamp(input.path)))throw Error('暂存期间轨迹文件已变化，请重新检查')
}

function adsorption(m,module){
 const a=m.adsorption,iso=module==='Sorption'
 const options={forcefield:m.forcefield,quality:m.quality}
 return iso?{...options,temperatureK:a.temperatureK,startKPa:a.startKPa,endKPa:a.endKPa,intervals:a.intervals,
   logScale:a.scale==='log',equilibrationSteps:a.equilibrationSteps,productionSteps:a.productionSteps}:
   {...options,cycles:a.cycles}
}
function isotherm(m){
 const a=m.adsorption
 const settings={Quality:m.quality,CurrentForcefield:m.forcefield,...m.settings['Sorption.AdsorptionIsotherm'],
   Temperature:a.temperatureK,NumFugacitySteps:a.intervals,UseFugacityLogScale:a.scale==='log',
   NumEquilibrationSteps:a.equilibrationSteps,NumProductionSteps:a.productionSteps}
 return {tasks:[{task:'AdsorptionIsotherm',settings}],components:[{startKPa:a.startKPa,endKPa:a.endKPa}]}
}

function compareWorkflow(j,steps,byId){
 const {parameters:{tasks},inputs,reviewReasons:review}=j
 const active=new Map(steps.map(s=>[s.id,s]))
 // Independent drafts and single-step runs share a project. Compare only the recorded identities.
 const ids=new Set(tasks.map(s=>s.id).filter(id=>active.has(id)))
 if(!same([...ids],steps.filter(s=>ids.has(s.id)).map(s=>s.id)))review.push('流程步骤顺序已变化')
 for(const [i,s] of tasks.entries()){
   const now=active.get(s.id)
   if(!now)continue
   const label='步骤 '+(i+1)+' · '+s.module+' '+s.task
   if(s.module!==now.module||s.task!==now.task||!same(s.settings,now.settings||{}))
     review.push(label+' 的计算参数已变化')
   const next=now.source,src=inputs[s.source.input]
   if(next?.step){
     const upstream=s.source.step||byId.get(src?.upstreamId)?.outputs.find(o=>o.key===src.key)?.stepId
     if(upstream!==next.step)review.push(label+' 的上游步骤已变化')
   }else if(next&&(!src||next.key&&next.key!==src.key||next.path&&!matches(next.path,src.path)||
      next.hash&&next.hash!==src.hash||next.trajectoryStamp&&!same(next.trajectoryStamp,src.trajectory))){
     review.push(label+' 的输入已更换')
   }
   const guests=now.guests||[]
   if(s.guests.length!==guests.length||s.guests.some(({input,...values},i)=>{
     const {inputDocument,...options}=guests[i]
     const guest=inputs[input]
     return !guest||(guest.key!==inputDocument&&!matches(guest.path,inputDocument))||!same(values,options)
   }))review.push(label+' 的吸附质或装载设置已变化')
 }
}

function compareConfiguration(j,m,continued,byId){
 const {inputs,parameters:p,reviewReasons:review}=j
 const differs=(a,b,text)=>{if(!same(a,b))review.push(text)}
 function ref(r,i,label){
   const src=inputs[i]
   if(i===0&&continued)return
   if(!src||!r||src.hash!==r.hash||src.key&&src.key!==r.key)review.push(label+'已更换或缺失')
 }
 if(j.recipeStamp&&j.recipeStamp!==recipeStamp(m))review.push('装填配方、组分数量、盒尺寸、密度或装填设置已变化')
 if(j.kind==='pack'){
   const active=parameters({kind:'pack',...m,...(m.boxMode==='length'?{boxLengths:m.box}:{targetDensity:m.density})})
   differs(p,active,'装填参数已变化')
   const rows=a=>a.map(c=>[c.hash,c.count]).sort()
   differs(rows(m.components),rows(inputs),'装填组分或数量已变化')
 }else if(j.kind==='workflow'){
   compareWorkflow(j,m.workflow?.steps||[],byId)
 }else if(j.kind==='compute'){
   if(!j.retryOf)ref(m.input,0,'计算输入')
   for(const {task,settings} of p.tasks){
     const next=effectiveSettings({...m,module:j.module},m.settings[j.module+'.'+task])
     differs(settings,next,task+' 的计算参数已变化')
   }
   const tasks=p.tasks.map(s=>s.task)
   const order=m.choices?.[j.module]?.filter(t=>tasks.includes(t))||[]
   if(order.length===tasks.length)differs(tasks,order,'计算步骤顺序已变化')
 }else if(j.kind==='research'){
   const r=m.restraints
   const current=j.module==='restraints'?{components:[{inputDocument:r.source}],parameters:{analysis:'Restraints',pairs:r.pairs}}:
     j.batch?trajectoryBatchArgs(m):researchArgs(j.module,m.research[j.module])
   if(j.batch)differs(p.tasks,current.tasks,'组合分析的项目、顺序或参数已变化')
   else differs(p,current.parameters,'分析或约束参数已变化')
   if(current.components.length!==inputs.length||current.components.some((c,i)=>!matches(inputs[i].path,c.inputDocument)))
     review.push('分析或约束输入已更换')
   if(j.module==='restraints'&&r.hash!==inputs[0].hash)review.push('约束源模型已变化')
 }else if(j.kind==='adsorption'||j.advancedIsotherm){
   ref(m.input,0,'吸附剂')
   const iso=j.module==='Sorption'
   if(iso)ref(m.adsorption.guest,1,'吸附质')
   else{
     const guests=rows=>rows.map(({hash,count})=>[hash,count]).sort()
     differs(guests(m.adsorption.guests),guests(inputs.slice(1)),'吸附质或装载数量已变化')
   }
   const advanced=iso&&!!Object.keys(m.settings['Sorption.AdsorptionIsotherm']||{}).length
   if(advanced!==j.advancedIsotherm||!same(p,advanced?isotherm(m):adsorption(m,j.module)))review.push('吸附设置已变化')
 }else if(j.kind==='official'){
   const o=m.official
   if(o.module!==j.module||o.task!==j.task){review.push('项目当前单次任务与原任务不同');return}
   const rows=[{inputDocument:o.inputDocument},...o.components]
   if(rows.length!==inputs.length)review.push('单次任务输入数量已变化')
   rows.forEach((c,i)=>{
     if(i===0&&o.libraryInput)ref(m.input,i,'计算输入')
     else if(i===1&&o.libraryGuest)ref(m.adsorption.guest,i,'吸附质')
     else if(!matches(inputs[i]?.path,c.inputDocument))review.push('单次任务输入已更换')
   })
   differs(p,parameters({kind:'official',tasks:[{task:o.task,settings:o.settings}],components:rows}),'单次任务参数已变化')
 }
}

function belongs(j,m,file){
 if(j.projectId)return j.projectId===m.projectId
 if(!file)return false
 if(j.projectFile)return matches(file,j.projectFile)
 const dir=path.join(m.outputRoot||path.dirname(file),path.parse(file).name+'_Results')
 return j.jobDir&&matches(path.dirname(j.jobDir),dir)
}
function legacy(j,jobs){
 const p=read(assertInside(j.jobDir,path.join(j.jobDir,'request.json')))
 const rows=p.kind==='compute'?[p]:p.components
 return {parameters:parameters(p),inputs:rows.map(({inputDocument:f,count},i)=>({path:f,count,key:p.inputKeys?.[i],
   hash:p.fingerprints?.[f],upstreamId:resultId(p.inputKeys?.[i])||ownerOf(f,jobs)}))}
}
function statusRecord(root,j,jobs){
 const reasons=[]
 let saved={inputs:[],parameters:{}}
 try{
   const f=path.join(root,j.id,'history.json')
   if(!j.projectId&&!j.projectFile)reasons.push('旧任务仅按结果目录关联，项目归属需核实')
   if(fs.existsSync(f))saved=read(f)
   else{
     reasons.push('缺少提交时的完整记录')
     saved=legacy(j,jobs)
   }
   if(!Array.isArray(saved.inputs)||!saved.inputs.length||!saved.parameters)throw Error('记录不完整')
 }catch{
   reasons.push('无法读取任务参数或输入记录')
   saved={inputs:[],parameters:{}}
 }
 const warnings=unique([...(Array.isArray(saved.warnings)?saved.warnings:[]),...(j.verification||[]).flatMap(v=>v.notes||[]),j.alert,j.error])
 if(saved.inputs.some(s=>s.trajectory)||j.steps?.some(s=>s.trajectory))warnings.push('轨迹只比对 XTD 和 TRJ 的大小及修改时间。')
 return {...j,inputs:saved.inputs,parameters:saved.parameters,advancedIsotherm:!!saved.advancedIsotherm,
   upstreamIds:unique([j.retryOf,...saved.inputs.map(x=>x.upstreamId)]),downstreamIds:[],
   reviewReasons:reasons,warnings}
}

async function checkFiles(j,resolve,hash){
 const review=j.reviewReasons
 for(const input of j.inputs){
   const label=input.key||path.basename(input.path)
   try{
     const f=input.key&&resolve?resolve(input.key):input.path
     if(input.trajectory){
       if(!same(input.trajectory,trajectoryStamp(f)))review.push('轨迹已变化 · '+label)
     }else if(!input.hash||await hash(f)!==input.hash)review.push('输入内容已变化或无法比对 · '+label)
   }catch{review.push('输入文件不可用 · '+label)}
 }
 const outputs=(j.steps||[]).filter(s=>s.status==='completed')
 if(j.batch){
   const tasks=j.parameters.tasks
   if(!Array.isArray(tasks)||!tasks.length||!same(tasks,j.batchTasks)||!matches(j.inputs[0].path,j.batchSource))
     review.push('组合分析记录与提交时的任务或轨迹不符')
   else{
     if(j.status==='completed'&&outputs.length!==tasks.length)review.push('组合分析结果不完整')
     for(const [i,s] of (j.steps||[]).entries()){
       if(s.step!==i+1||s.task!==tasks[i]?.task||!same(s.parameters,tasks[i]?.parameters))
         review.push('第 '+(i+1)+' 项分析与提交记录不符')
     }
   }
 }else if(j.status==='completed'&&(!j.outputDocument||!matches(j.outputDocument,outputs.at(-1)?.outputDocument)))
   review.push('最终输出记录不完整')
 for(const step of outputs){
   if(j.status==='completed'||j.kind==='workflow'&&['cancelled','failed','stopped'].includes(j.status)){
     const has=type=>j.outputs.some(o=>o.step===step.step&&o.type===type)
     if(step.trajectory&&!has('trajectory'))review.push('轨迹已变化或无法核对 · '+step.base)
     if(j.kind==='workflow'&&/\.xsd$/i.test(step.outputDocument)&&!has('structure'))review.push('末态结构无法核对 · '+step.base)
     if(j.kind==='official'&&step.task==='GeometryOptimization'&&!has('structure')&&!has('trajectory'))review.push('优化末态无法核对')
   }
   const label=j.batch?'第 '+step.step+' 项 · '+step.task:step.task
   try{
     const f=resultFile(j,step)
     if(j.batch&&path.basename(f)!==String(step.step).padStart(2,'0')+'-'+step.task+'.std')
       review.push('结果文件与分析项不符 · '+label)
     else if(!step.outputHash||await hash(f)!==step.outputHash)review.push('结果已变化或无法比对 · '+label)
   }catch{review.push('结果文件不可用 · '+label)}
 }
}

export async function projectHistory(data,{project:m,file,resolve}){
 const root=path.resolve(data,'compute')
 const jobs=history(root)
 const rows=jobs.filter(j=>belongs(j,m,file)).map(j=>statusRecord(root,describeOutputs(j),jobs))
 const byId=new Map(rows.map(j=>[j.id,j]))
 for(const j of rows)for(const id of j.upstreamIds)byId.get(id)?.downstreamIds.push(j.id)
 // Selecting an output for the next step is a normal continuation of its ancestry.
 const lineage=new Set()
 function mark(id){
   if(!id||lineage.has(id))return
   lineage.add(id)
   byId.get(id)?.upstreamIds.forEach(mark)
 }
 mark(resultId(m.input?.key))
 for(const step of m.workflow?.steps||[])mark(resultId(step.source?.key))
 const hashes=new Map()
 for(const j of rows)for(const o of j.outputs)if(o.hash)hashes.set(path.resolve(o.path),o.hash)
 const hash=f=>{
   const key=path.resolve(f)
   if(!hashes.has(key))hashes.set(key,digest(key))
   return hashes.get(key)
 }
 for(const j of rows){
   if(!j.inputs.length)continue
   try{compareConfiguration(j,m,lineage.has(j.id),byId)}
   catch{j.reviewReasons.push('当前设置不完整，无法核对原任务')}
   await checkFiles(j,resolve,hash)
 }
 // Follow dependencies even when multiple jobs were submitted within the same millisecond.
 const seen=new Set()
 function finish(j){
   if(seen.has(j.id))return
   seen.add(j.id)
   for(const id of j.upstreamIds){
     const parent=byId.get(id)
     if(parent)finish(parent)
     if(!parent)j.reviewReasons.push('上游任务不在本项目记录中 · '+id)
     else if(parent.reviewReasons.length||parent.status!=='completed'&&id!==j.retryOf)
       j.reviewReasons.push('上游任务需复核 · '+id)
   }
   j.reviewReasons=unique(j.reviewReasons)
   j.validity=j.status!=='completed'?'incomplete':j.reviewReasons.length?'review':'current'
 }
 rows.forEach(finish)
 return rows
}

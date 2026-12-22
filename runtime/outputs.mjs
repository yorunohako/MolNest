import fs from 'node:fs'
import path from 'node:path'
import {createHash} from 'node:crypto'
import {isDeepStrictEqual as same} from 'node:util'
import {assertInside} from './MS-MCP/src/config.js'
import {convergenceStatus} from './MS-MCP/src/observations.js'
import {inspectModel} from './preflight.mjs'
import {supplementVerification} from './verification.mjs'

const check=(ok,reason)=>{if(!ok)throw Error(reason)}
const matches=(a,b)=>!!a&&!!b&&path.relative(a,b)===''
const sha=/^[a-f0-9]{64}$/
const fileStamp=f=>{
 const st=fs.statSync(f)
 check(st.isFile()&&st.size,'轨迹文件无效')
 return {size:st.size,mtimeMs:st.mtimeMs}
}
export const trajectoryStamp=f=>[fileStamp(f),fileStamp(f.slice(0,-4)+'.trj')]

// A status entry is not authority to follow a renamed directory, junction or file link.
function file(root,f){
 check(root&&f&&path.isAbsolute(root)&&path.isAbsolute(f),'结果路径不完整')
 const full=assertInside(root,f)
 const st=fs.lstatSync(full)
 check(st.isFile()&&st.size&&st.nlink===1&&matches(full,fs.realpathSync.native(full)),'结果文件为空、链接或位置已变化')
 return full
}
function text(root,f,limit=1024*1024){
 const source=file(root,f)
 check(fs.statSync(source).size<=limit,'原生项目记录过大，无法核对')
 return fs.readFileSync(source,'utf8')
}
function workRoot(j){
 const {jobDir,workDir}=j
 check(jobDir&&workDir&&path.isAbsolute(workDir),'原始工作目录缺失')
 if(!['Raw','原始输出'].includes(path.relative(jobDir,workDir))){
   const external=path.basename(workDir)===j.id&&path.basename(path.dirname(workDir))==='MolNest_Work'
   check(external&&matches(text(jobDir,path.join(jobDir,'MS-workdir.txt'),4096).trim(),workDir),'独立工作目录与任务不符')
 }
 return workDir
}
function nativeStep(j,s){
 const native=s.nativeDir||path.dirname(s.outputDocument)
 const root=workRoot(j)
 check(matches(path.dirname(native),path.join(root,'ms')),'本步原生目录与任务不符')
 if(s.project)check(matches(path.dirname(s.project),native),'原生项目与步骤不符')
 return assertInside(root,native)
}
export function resultFile(j,s){
 const f=s.outputDocument
 if(['official','workflow'].includes(j.kind)&&/\.(stp|txt)$/i.test(f)){
   const dir=nativeStep(j,s)
   check(matches(path.dirname(f),dir),'原生项目与步骤不符')
   return file(dir,f)
 }
 check(matches(path.dirname(f),j.jobDir),'结果不在任务目录顶层')
 return file(j.jobDir,f)
}
function marker(log,name){
 const rows=log.split(/\r?\n/).filter(line=>line.startsWith(name+'='))
 return rows.length===1?rows[0].slice(name.length+1):null
}
function convergence(s,v,log){
 if(s.task!=='GeometryOptimization')return
 const saved=v?.rows?.find(r=>r[0]==='几何收敛')?.[2]
 check(log!=null?convergenceStatus(log)===1&&(!saved||saved==='已收敛'):saved==='已收敛',
    '几何优化未收敛或缺少收敛依据')
}
function digestModel(f,expected,poll){
 if(expected!=null)check(sha.test(expected),'结构指纹无效')
 // The polling RPC starts a new process each time. Re-read contents only on use or explicit history review.
 if(poll)return expected
 const {hash}=inspectModel(f)
 check(!expected||expected===hash,'结构已变化')
 return hash
}
function energyMatches(f,energy){
 if(!energy||!Number.isFinite(Number(energy)))return false
 // MS writes the final system properties in the XSD header, before the atom list.
 const fd=fs.openSync(f,'r'),b=Buffer.alloc(128*1024)
 try{
   const head=b.toString('latin1',0,fs.readSync(fd,b))
   const value=head.match(/<Properties\b[^>]*\bPotentialEnergy="([^"]+)"/)?.[1]
   return !!value&&Number(value)===Number(energy)
 }finally{fs.closeSync(fd)}
}

// Old official jobs recorded the project, not the XSD. Never enumerate Raw for a lookalike.
function official(j,s,v){
 const stp=resultFile(j,s)
 const native=path.dirname(stp)
 check(path.basename(stp).toLowerCase()==='official.stp','缺少本步 MS 原生项目')
 const project=text(native,stp,8*1024*1024)
 check(!s.outputHash||createHash('sha256').update(project).digest('hex')===s.outputHash,'原生项目已变化')
 const manager=project.match(/<DocumentManager\b[^>]*>([\s\S]*?)<\/DocumentManager>/)?.[1]
 check(manager,'MS 项目缺少文档记录')
 const urls=[...manager.matchAll(/<URL>([^<]+)<\/URL>/g)].map(m=>m[1].trim().replace(/^\.([\\/])/,''))
 const log=text(native,path.join(native,'official.pl.out'))
 check(marker(log,'OFFICIAL_OK')==='1','原生任务未确认成功')
 convergence(s,v,log)
 const docs=assertInside(native,path.join(native,'official_Files','Documents'))
 function registered(name,ext){
   check(name&&path.basename(name)===name&&!/[\\/:]/.test(name)&&path.extname(name).toLowerCase()===ext&&
     urls.filter(u=>u.toLowerCase()===name.toLowerCase()).length===1,'MS 项目未唯一登记结果文档')
   return file(docs,path.join(docs,name))
 }
 let model,trajectory
 if(marker(log,'MN_STRUCTURE')==='result.xsd'){
   model=registered('result.xsd','.xsd')
 }else if(j.module==='Forcite'&&['Energy','GeometryOptimization','Dynamics'].includes(s.task)&&marker(log,'MN_POTENTIAL')!=null){
   check(urls.filter(u=>/\.xsd$/i.test(u)).length===1,'项目含多份结构，无法唯一确定末态')
   model=registered('input1.xsd','.xsd')
   check(energyMatches(model,marker(log,'MN_POTENTIAL')),'结构势能与本步末态不符')
 }
 // The legacy status fingerprint protects the STP only. A subsequently edited XSD has no stored fingerprint.
 if(model)check(!(Math.trunc(fs.statSync(model).mtimeMs)>Date.parse(s.finishedAt||j.finishedAt)),'原生模型在计算结束后已修改')
 const movie=marker(log,'MN_TRAJECTORY')
 if(movie)trajectory=registered(movie,'.xtd')
 return {model,trajectory,verification:supplementVerification(v,native,docs)}
}
function stepName(s){
 const name=String(s.step).padStart(2,'0')+'-'+s.task
 check(/^[A-Za-z0-9_-]+$/.test(s.task)&&(!s.base||s.base===name),'步骤编号与结果文件名不符')
 return name
}
function archived(j,s){
 const f=resultFile(j,s)
 const name=j.kind==='pack'?'packed':j.kind==='adsorption'?'lowest':stepName(s)
 check(path.basename(f)===name+'.xsd','结构文件名与步骤不符')
 return f
}
function paired(j,s,f){
 const top=matches(path.dirname(f),j.jobDir)
 const root=top?j.jobDir:nativeStep(j,s)
 if(top)check(path.basename(f)===stepName(s)+'.xtd','轨迹文件名与步骤不符')
 check(/\.xtd$/i.test(f),'轨迹格式无效')
 file(root,f)
 file(root,f.slice(0,-4)+'.trj')
 const stamp=trajectoryStamp(f)
 check(!s.trajectoryStamp||same(stamp,s.trajectoryStamp),'轨迹已变化')
 return stamp
}

export function describeOutputs(job,{poll=false}={}){
 const j={...job,outputs:[]}
 for(const k of ['modelKey','modelDocument','trajectoryKey','trajectoryDocument','outputReason'])delete j[k]
 // Trajectory batches have one independent study table per item, no shared final model.
 if(j.batch===true&&j.kind==='research'&&j.module==='trajectory')return j
 const partial=j.kind==='workflow'&&['failed','cancelled','stopped'].includes(j.status)
 if(j.status!=='completed'&&!partial)return j
 const unavailable=[]
 try{
   check(/^[a-f0-9]{16}$/.test(j.id),'任务编号无效')
   let steps=j.steps?.length?j.steps:[{...j,step:1}]
   if(partial){
     const stop=steps.findIndex(s=>s.status!=='completed')
     if(stop>=0)steps=steps.slice(0,stop)
   }else{
     check(!j.totalSteps||steps.length===j.totalSteps,'任务步骤不完整')
     check(matches(steps.at(-1).outputDocument,j.outputDocument),'任务最终输出记录不完整')
   }
   check(steps.every((s,i)=>s.status==='completed'&&s.step===i+1),'任务输出记录不完整')
   for(const [i,s] of steps.entries()){
     const v=j.verification?.[i],module=s.module||j.module
     const meta={step:s.step,module,task:s.task,...(j.kind==='workflow'&&s.id&&{stepId:s.id})}
     const add=(type,f,name,extra)=>{
       const key='result/'+j.id+'/'+name
       check(!j.outputs.some(o=>o.key===key),'结果引用重名')
       j.outputs.push({...meta,type,path:f,key,...extra})
       const prefix=type==='structure'?'model':'trajectory'
       j[prefix+'Key']=key
       j[prefix+'Document']=f
     }
     const native=j.kind==='official'&&/\.stp$/i.test(s.outputDocument)
     if(!native&&!/\.xsd$/i.test(s.outputDocument)&&!s.trajectory)continue
     let model,trajectory
     try{
       if(j.kind==='workflow')check(['Forcite','DMol3','CASTEP'].includes(module),'本模块没有可续算的输出')
       if(native){
         const info=official(j,s,v)
         model=info.model
         trajectory=info.trajectory
         if(info.verification!==v){
           j.verification=[...j.verification]
           j.verification[i]=info.verification
           if(j.summary===v.summary)j.summary=info.verification.summary
         }
       }else{
         convergence(s,v)
         if(/\.xsd$/i.test(s.outputDocument))model=archived(j,s)
         trajectory=s.trajectory
       }
       if(model)add('structure',model,path.basename(model),{hash:digestModel(model,native?undefined:s.outputHash,poll)})
     }catch(e){
       delete j.modelKey
       delete j.modelDocument
       if(s.trajectory){
         delete j.trajectoryKey
         delete j.trajectoryDocument
       }
       unavailable.push('步骤 '+s.step+' 的末态不可用。'+e.message)
       continue
     }
     if(trajectory)try{
       add('trajectory',trajectory,stepName(s)+'.xtd',{trajectoryStamp:paired(j,s,trajectory)})
     }catch(e){
       delete j.trajectoryKey
       delete j.trajectoryDocument
       unavailable.push('步骤 '+s.step+' 的轨迹不可用。'+e.message)
     }
   }
 }catch(e){unavailable.push(e.message)}
 if(unavailable.length)j.outputReason=unavailable.join(' ')
 else if(!j.outputs.length)j.outputReason='没有可核实的末态结构或轨迹，请查看原生结果。'
 return j
}

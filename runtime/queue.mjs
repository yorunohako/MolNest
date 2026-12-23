import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import {capacity} from './capacity.mjs'
import {createHash} from 'node:crypto'
import {setTimeout as delay} from 'node:timers/promises'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {assertInside} from './MS-MCP/src/config.js'

const runtime=import.meta.dirname
const file=path.join
const iso=()=>new Date().toISOString()
const read=f=>JSON.parse(fs.readFileSync(f,'utf8'))
const check=(ok,message)=>{if(!ok)throw Error(message)}
const available=()=>Math.min(os.availableParallelism(),256)
const running=j=>['running','submitted'].includes(j.status)
const queued=j=>j.status==='queued'
const unresolved=j=>j.status==='unknown'
const statusFile=(root,id)=>file(root,id,'status.json')

export async function digest(f){
 const hash=createHash('sha256')
 for await(const chunk of fs.createReadStream(f))hash.update(chunk)
 return hash.digest('hex')
}
export async function write(p,data){
 const tmp=p+'.'+process.pid+'.tmp'
 fs.writeFileSync(tmp,JSON.stringify(data,null,2))
 // Bounded retries for a Windows read lock, never retry a submitted computation.
 for(let i=0;;i++){
   try{fs.renameSync(tmp,p);return}
   catch(e){
     if(!['EPERM','EBUSY','EACCES'].includes(e.code)||i>=6)throw e
     await delay(20*2**i)
   }
 }
}

// Independent CLI instances and workers share one OS-released SQLite writer lock.
// Keep slow file staging, hashing and native calculations outside the transaction.
export async function exclusive(root,operation){
 fs.mkdirSync(root,{recursive:true})
 const {DatabaseSync}=await import('node:sqlite')
 const db=new DatabaseSync(file(root,'scheduler.sqlite'))
 try{
   for(let i=0;;i++){
     try{db.exec('BEGIN IMMEDIATE');break}
     catch(e){
       if(e.errcode!==5||i>=80)throw e
       await delay(50)
     }
   }
   return await operation()
 }finally{db.close()}
}

function preferences(root){
 const f=file(root,'queue.json')
 const v=fs.existsSync(f)?read(f):{}
 const maxCores=Math.min(v.maxCores??available(),available())
 check(Number.isInteger(maxCores)&&maxCores>0,'队列核心数上限无效')
 return {maxCores,order:v.order||[]}
}
function alive(pid){
 if(!Number.isSafeInteger(pid)||pid<1)return false
 try{process.kill(pid,0);return true}catch(e){return e.code!=='ESRCH'}
}
function inspect(root,id){
 const f=statusFile(root,id)
 try{
   let j=read(f)
   check(j.id===id&&typeof j.submittedAt==='string','任务记录不匹配')
   if((running(j)||j.status==='preparing')&&!alive(j.pid)){
     if(!j.pid&&Date.now()-Date.parse(j.dispatchedAt||j.submittedAt)<30000)return j
     j=read(f)
     if((running(j)||j.status==='preparing')&&!alive(j.pid)){
       if(j.status==='preparing')return {...j,status:'failed',error:'输入暂存被中断，未提交计算'}
       return {...j,status:'unknown',error:'后台进程已失联，请核实原生作业，避免重复提交。'}
     }
   }
   return j
 }catch(e){
   return {id,name:id,status:'unknown',error:e.message,stage:'未能读取任务记录',jobDir:path.dirname(f),submittedAt:fs.statSync(path.dirname(f)).birthtime.toISOString(),unreadable:true}
 }
}
function nativeActivity(j){
 let t=Date.parse(j.progressAt||j.startedAt||j.submittedAt)
 if(!j.workDir)return t
 try{
   const ms=file(j.workDir,'ms')
   const names=fs.readdirSync(ms,{withFileTypes:true}).filter(e=>e.isDirectory()&&!e.isSymbolicLink()).map(e=>e.name).sort()
   const latest=names.at(-1)
   if(!latest)return t
   const dir=file(ms,latest)
   // Metadata only. A stale Initializing label does not prove a hung solver.
   for(const item of fs.readdirSync(dir,{withFileTypes:true})){
     if(item.isFile()&&/\.(out|log|txt|htm|castep|outmol)$/i.test(item.name))
       t=Math.max(t,fs.statSync(file(dir,item.name)).mtimeMs)
     if(item.isDirectory()&&item.name.endsWith('_Files')){
       const doc=file(dir,item.name,'Documents')
       if(!fs.existsSync(doc))continue
       for(const f of fs.readdirSync(doc,{withFileTypes:true})){
         if(f.isFile()&&/\.(txt|trj|xtd|xcd|out|log|htm|castep|outmol)$/i.test(f.name))t=Math.max(t,fs.statSync(file(doc,f.name)).mtimeMs)
       }
     }
   }
 }catch{/* During creation, archival or disconnection the last known progress remains valid. */}
 return t
}
function stoppable(j){
 return j.status==='running'&&(['compute','workflow'].includes(j.kind)||j.kind==='research'&&j.module==='trajectory'&&j.batch===true)&&j.step>0&&j.step<j.totalSteps
}
export function history(root,prefs=preferences(root)){
 if(!fs.existsSync(root))return []
 const jobs=fs.readdirSync(root,{withFileTypes:true}).filter(e=>e.isDirectory()&&/^[a-f0-9]{16}$/.test(e.name))
   .map(e=>inspect(root,e.name)).sort((a,b)=>b.submittedAt.localeCompare(a.submittedAt))
 const ranks=new Map(prefs.order.map((id,i)=>[id,i]))
 const waiting=jobs.filter(queued).sort((a,b)=>(ranks.get(a.id)??Infinity)-(ranks.get(b.id)??Infinity)||a.submittedAt.localeCompare(b.submittedAt)||a.id.localeCompare(b.id))
 const blocker=jobs.find(unresolved)
 waiting.forEach((j,i)=>{
   j.queuePosition=i+1
   if(blocker)j.alert='存在失联作业，请先核实状态'
   else if(j.cores>prefs.maxCores)j.alert='请求 '+j.cores+' 核超过上限 '+prefs.maxCores+' 核，请提高上限或调整队列'
   else if(i===0&&!jobs.some(running))j.alert='等待调度，可恢复队列'
 })
 for(const j of jobs){
   if(j.startedAt)j.elapsedSeconds=Math.max(0,Math.round(((Date.parse(j.finishedAt)||Date.now())-Date.parse(j.startedAt))/1000))
   if(running(j)){
     const t=nativeActivity(j)
     j.progressAt=new Date(t).toISOString()
     if(Date.now()-t>=1800000)j.alert='超过 30 分钟未观察到阶段或原生输出变化，请核实 MS 作业。未自动停止。'
   }
   j.stopRequested=stoppable(j)&&fs.existsSync(file(root,j.id,'stop.request'))
   j.canStop=stoppable(j)&&!j.stopRequested
   j.canRelease=unresolved(j)&&!j.unreadable
   j.canReconnect=j.canRelease&&['pack','adsorption'].includes(j.kind)&&!!j.jobId
   j.canRetry=j.status==='failed'&&((j.kind==='pack'&&!!j.requestDigest)||(j.kind==='compute'&&!!j.steps?.some(s=>s.step===j.step&&s.status==='failed'&&s.inputHash)))&&
     !jobs.some(other=>other.retryOf===j.id&&other.status!=='cancelled')
 }
 return jobs
}
export function queueSnapshot(root){
 const prefs=preferences(root),jobs=history(root,prefs)
 const info={availableCores:available(),maxCores:prefs.maxCores,freeMemory:capacity(os.freemem()),
   waiting:jobs.filter(queued).length,active:jobs.find(running)?.id||null,blocked:jobs.find(unresolved)?.id||null}
 return {jobs,info}
}

export function admit(root,p){
 const jobs=history(root)
 if(!p.queue)check(!jobs.some(j=>running(j)||queued(j)||j.status==='preparing'||unresolved(j)),'已有 MolNest 任务正在运行或待核实，请等待其结束')
 if(p.retryOf)check(jobs.find(j=>j.id===p.retryOf)?.canRetry,'该失败步骤已重试或状态已改变')
 check(p.cores<=preferences(root).maxCores,'请求核心数超过队列上限，请调整任务或队列上限')
}

async function launch(root,id,reconnect=false){
 const f=statusFile(root,id),record=path.dirname(f),job=read(f)
 const state={...job,status:'submitted',stage:reconnect?'重连原任务':'启动后台任务',pid:undefined,
   dispatchedAt:iso(),finishedAt:undefined,error:undefined,reconnecting:reconnect}
 await write(f,state)
 try{
   const stderr=fs.openSync(file(job.workDir,'worker.log'),'a')
   try{
     const worker=spawn(process.execPath,[file(runtime,'compute.mjs'),'--compute-worker',record],{
       detached:true,windowsHide:true,stdio:['ignore','ignore',stderr],cwd:runtime,
       env:{...process.env,...(job.installRoot?{MS_INSTALL_ROOT:job.installRoot}:{})}
     })
     await once(worker,'spawn')
     worker.unref()
   }finally{fs.closeSync(stderr)}
 }catch(e){
   await write(f,{...state,status:reconnect?'unknown':'failed',error:e.message,finishedAt:iso()})
   throw e
 }
}

// The caller holds the writer lock. Every transition re-reads durable state.
export async function dispatch(root){
 const jobs=history(root)
 if(jobs.some(j=>running(j)||unresolved(j)))return
 const next=jobs.find(j=>j.queuePosition===1)
 if(!next||next.cores>preferences(root).maxCores)return
 await launch(root,next.id)
}

// Called under the scheduler lock. Targets always come from the stored job, never from the UI.
async function purgeJob(root,jobs,j,p){
 check(j&&/^[a-f0-9]{16}$/.test(j.id)&&!j.unreadable&&['completed','cancelled','failed','released','stopped'].includes(j.status),'只能删除已结束的任务')
 const record=file(root,j.id)
 const direct=f=>path.isAbsolute(f)&&!path.relative(f,fs.realpathSync.native(f))&&!fs.lstatSync(f).isSymbolicLink()
 check(direct(record)&&fs.readdirSync(record,{withFileTypes:true}).every(e=>e.isFile()&&['status.json','history.json','stop.request'].includes(e.name)),'记录目录包含未知文件或链接，已保留')
 const same=(a,b)=>!!a&&!!b&&!path.relative(a,b)
 const inside=(dir,f)=>{
   if(!dir||typeof f!=='string'||!path.isAbsolute(f))return false
   const r=path.relative(dir,f)
   return !path.isAbsolute(r)&&r!=='..'&&!r.startsWith('..'+path.sep)
 }
 const belongs=f=>inside(j.jobDir,f)||inside(j.workDir,f)
 const refers=v=>typeof v==='string'?v.startsWith('result/'+j.id+'/')||belongs(v):
   v&&typeof v==='object'&&Object.values(v).some(refers)
 for(const other of jobs){
   if(other.id===j.id)continue
   const meta=file(root,other.id,'history.json')
   const inputs=fs.existsSync(meta)?read(meta).inputs:[]
   check(other.retryOf!==j.id&&!inputs.some(x=>x.upstreamId===j.id||refers(x.path)||refers(x.key)),
     '任务 '+path.basename(other.jobDir)+' 依赖这条记录，请先处理下游任务。')
 }
 const dirs=[]
 let reason=''
 const {jobDir,workDir}=j
 try{
   check(jobDir&&workDir&&(fs.existsSync(jobDir)||fs.existsSync(workDir)),'未找到原任务目录。')
   check(!refers(p.project)&&!(j.projectFile&&fs.existsSync(j.projectFile)&&refers(read(j.projectFile))),'项目仍引用这项结果。')
   check(direct(jobDir)&&direct(workDir)&&/^\d{3,9}_[\p{L}\d_-]+$/u.test(path.basename(jobDir)),'目录已变化。')
   const req=file(workDir,'request.json')
   check(j.requestDigest&&direct(req)&&await digest(req)===j.requestDigest,'原始请求无法核验。')
   const args=read(req)
   check(args.kind===j.kind&&same(args.resultsDir,path.dirname(jobDir))&&args.projectId===j.projectId&&
    (args.components||[args]).some(c=>inside(workDir,c.inputDocument)),'无法确认目录归属。')
   const external=!inside(jobDir,workDir)
   if(external){
     check(path.basename(workDir)===j.id&&path.basename(path.dirname(workDir))==='MolNest_Work'&&
       same(fs.readFileSync(file(jobDir,'MS-workdir.txt'),'utf8').trim(),workDir),'独立工作目录不匹配。')
   }else check(['Raw','原始输出'].includes(path.relative(jobDir,workDir)),'工作目录不匹配。')
   check(!belongs(root)&&!belongs(j.projectFile)&&!jobs.some(o=>o.id!==j.id&&
     (o.unreadable||o.status==='preparing'||belongs(o.jobDir)||belongs(o.workDir)||belongs(o.projectFile)||inside(o.jobDir,jobDir)||inside(o.workDir,workDir))),
     '有其他任务正在准备或目录被共用。')
   dirs.push(jobDir)
   if(external)dirs.push(workDir)
 }catch(e){reason='只能删除本机记录。'+e.message}
 if(p.action==='purgePreview')return {dirs,reason}
 check(p.confirmed===true&&p.submittedAt===j.submittedAt&&['record','files'].includes(p.scope),'请重新确认删除范围')
 if(p.scope==='files'){
   check(dirs.length&&JSON.stringify(dirs)===JSON.stringify(p.dirs),reason||'目录已变化，请重新确认')
   for(const dir of dirs)for(const e of fs.readdirSync(dir,{recursive:true,withFileTypes:true})){
     check(!e.isSymbolicLink()&&!/\.molp$/i.test(e.name)&&!/_Results$/i.test(e.name),'目录内有链接或其他项目，请先移出再删除。')
   }
   for(const dir of dirs)fs.rmSync(dir,{recursive:true})
 }
 for(const name of ['history.json','stop.request','status.json']){
   const f=file(record,name)
   if(fs.existsSync(f))fs.unlinkSync(f)
 }
 fs.rmdirSync(record)
 return {id:j.id}
}

export async function control(root,p,submit){
 if(p.action==='info')return queueSnapshot(root).info
 if(p.action==='retry'){
   const job=history(root).find(j=>j.id===p.id)
   check(job?.canRetry,'此步骤无法重跑')
   const request=assertInside(job.workDir,file(job.workDir,'request.json'))
   if(job.requestDigest)check(await digest(request)===job.requestDigest,'原任务参数已变化，请重新建立任务')
   const previous=read(request)
   if(job.kind==='pack'){
     check(previous.kind==='pack'&&Array.isArray(previous.components)&&previous.components.length,'缺少装填配方')
     const fingerprints={}
     for(const [i,c] of previous.components.entries()){
       const key='input'+(i+1)+'.xsd'
       const src=assertInside(job.workDir,file(job.workDir,key))
       const expected=previous.snapshots?.[key]
       check(c.inputDocument===src&&expected&&await digest(src)===expected,'装填快照缺失或已变更，请从配方重新提交')
       fingerprints[src]=expected
     }
     return submit(root,{...previous,queue:true,retryOf:job.id,retryStep:1,fingerprints})
   }
   const i=job.step-1,step=job.steps[i]
   const src=assertInside(i===0?job.workDir:job.jobDir,i===0?previous.inputDocument:job.steps[i-1].outputDocument)
   check(previous.kind==='compute'&&previous.tasks[i].task===step.task&&/\.xsd$/i.test(src),'未找到原步骤的结构快照')
   check(await digest(src)===step.inputHash,'结构快照已变化，无法按原输入重跑')
   return submit(root,{...previous,queue:true,inputDocument:src,tasks:previous.tasks.slice(i),retryOf:job.id,retryStep:job.step,
     fingerprints:{[src]:step.inputHash}})
 }
 return exclusive(root,async()=>{
   const jobs=history(root),prefs=preferences(root),j=jobs.find(v=>v.id===p.id)
   if(p.action==='purge'||p.action==='purgePreview')return purgeJob(root,jobs,j,p)
   const ids=jobs.filter(queued).sort((a,b)=>a.queuePosition-b.queuePosition).map(v=>v.id)
   const i=ids.indexOf(p.id)
   if(p.action==='limit'){
     check(Number.isInteger(p.maxCores)&&p.maxCores>=1&&p.maxCores<=available(),'核心数上限须在 1 到 '+available()+' 之间')
     await write(file(root,'queue.json'),{maxCores:p.maxCores,order:ids})
   }else if(p.action==='up'||p.action==='down'){
     const to=i+(p.action==='up'?-1:1)
     check(i>=0&&to>=0&&to<ids.length,'队列已变化，请刷新')
     ids.splice(to,0,...ids.splice(i,1))
     await write(file(root,'queue.json'),{...prefs,order:ids})
   }else if(p.action==='cancel'){
     check(i>=0,'仅可取消未启动的排队任务')
     const f=statusFile(root,p.id)
     await write(f,{...read(f),status:'cancelled',stage:'已取消，未启动',finishedAt:iso()})
   }else if(p.action==='stop'){
     check(p.confirmed===true&&j?.canStop,'仅能确认停止本软件多步任务的后续步骤')
     fs.writeFileSync(file(root,p.id,'stop.request'),iso(),{flag:'wx'})
   }else if(p.action==='reconnect'){
     check(j?.canReconnect&&!jobs.some(running),'无法重连，先检查原生作业状态')
     await launch(root,j.id,true)
     return {id:j.id}
   }else if(p.action==='release'){
     check(j?.canRelease&&p.confirmed===true,'请先确认原生作业已经结束')
     const f=statusFile(root,p.id)
     await write(f,{...read(f),status:'released',stage:'已手动确认作业结束并解除占位',finishedAt:iso()})
   }else check(p.action==='resume','未知队列操作')
   await dispatch(root)
   return p.action==='limit'?queueSnapshot(root).info:{id:p.id||null}
 })
}

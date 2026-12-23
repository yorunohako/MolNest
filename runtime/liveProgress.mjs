import fs from 'node:fs'
import path from 'node:path'
import {createHash} from 'node:crypto'
import {assertInside} from './MS-MCP/src/config.js'
import {convergenceStatus} from './MS-MCP/src/observations.js'
import {parseCastepConvergence} from './MS-MCP/src/castepConvergence.js'

const file=path.join
const equal=(a,b)=>path.relative(a,b)===''
const direct=f=>equal(f,fs.realpathSync.native(f))
const positive=n=>Number.isSafeInteger(n)&&n>0?n:null
const number=s=>s!=null&&/^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eEdD][+-]?\d+)?$/.test(s.trim())?
 Number(s.replace(/[dD]/,'e')):NaN

// Take a bounded snapshot. Never follow a junction, file link or alternate data stream.
function read(dir,name,limit,tail=false){
 if(!dir||path.basename(name)!==name||name.includes(':'))return
 const f=assertInside(dir,file(dir,name))
 const st=fs.lstatSync(f,{throwIfNoEntry:false})
 if(!st?.isFile()||st.nlink!==1||!direct(f))return
 if(st.size>limit&&!tail)return {cut:true}
 const fd=fs.openSync(f,'r')
 try{
   const before=fs.fstatSync(fd)
   if(before.ino!==st.ino||before.size!==st.size||before.nlink!==1||!before.isFile())return
   const offset=Math.max(0,st.size-limit),bytes=Buffer.alloc(st.size-offset)
   if(fs.readSync(fd,bytes,0,bytes.length,offset)!==bytes.length)return
   const after=fs.fstatSync(fd)
   if(after.size!==before.size||after.mtimeMs!==before.mtimeMs)return
   const raw=bytes.toString('utf8')
   // A tail may begin halfway through a record. Never complete it from a previous poll.
   const text=offset?raw.slice(raw.indexOf('\n')<0?raw.length:raw.indexOf('\n')+1):raw
   return {text,bytes:bytes.length,mtime:after.mtimeMs,cut:offset>0}
 }finally{fs.closeSync(fd)}
}

function entries(dir){
 if(!fs.existsSync(dir))return []
 if(!direct(dir))throw Error('目录已变化')
 const stream=fs.opendirSync(dir),list=[]
 try{
   for(let e;(e=stream.readSync());){
     if(list.length>=256)throw Error('目录内容过多')
     if(!e.isSymbolicLink())list.push(e)
   }
   return list
 }finally{stream.closeSync()}
}

// compute.runJob stores step.nativeDir only after the blocking call returns.
// While it runs, identify exactly one newJobDir created for this step. job.nativeDir
// can still refer to the preceding task, including another copy of the same task.
function invocation(job,step,stem){
 const {jobDir,workDir}=job
 if(!path.isAbsolute(jobDir)||!path.isAbsolute(workDir)||!direct(jobDir)||!direct(workDir))return
 if(!['Raw','原始输出'].includes(path.relative(jobDir,workDir))){
   if(path.basename(workDir)!==job.id||path.basename(path.dirname(workDir))!=='MolNest_Work')return
   const pointer=read(jobDir,'MS-workdir.txt',4096)?.text?.trim()
   if(!pointer||!path.isAbsolute(pointer)||!equal(pointer,workDir))return
 }
 const ms=file(workDir,'ms')
 const used=job.steps.filter(s=>s!==step&&s?.nativeDir)
 const unique=d=>!used.some(s=>equal(d,s.nativeDir))
 if(step.nativeDir){
   const d=step.nativeDir
   return path.isAbsolute(d)&&equal(path.dirname(d),ms)&&unique(d)&&direct(d)?d:null
 }
 if(step.status!=='running'||!Number.isFinite(Date.parse(step.startedAt)))return
 const prefix=new Date(step.startedAt).toISOString().replace(/[:.]/g,'-')
 const candidates=entries(ms).filter(e=>{
   if(!e.isDirectory())return false
   const row=/^(\d{4}-\d\d-\d\dT\d\d-\d\d-\d\d-\d{3}Z)_([a-zA-Z0-9_-]+)_[a-f0-9]{6}$/.exec(e.name)
   return row&&row[1]>=prefix&&row[2]===stem&&unique(file(ms,e.name))
 })
 if(candidates.length>1)throw Error('无法区分本步的原生作业')
 if(candidates.length===1)return file(ms,candidates[0].name)
}

// Keep extrema and both endpoints, always using observed (x,y) pairs.
function preview(points){
 if(points.length<=256)return points
 const result=[points[0]]
 for(let i=0;i<127;i++){
   const a=1+Math.floor(i*(points.length-2)/127),b=1+Math.floor((i+1)*(points.length-2)/127)
   let lo=a,hi=a
   for(let j=a+1;j<b;j++){
     if(points[j][1]<points[lo][1])lo=j
     if(points[j][1]>points[hi][1])hi=j
   }
   result.push(points[Math.min(lo,hi)])
   if(lo!==hi)result.push(points[Math.max(lo,hi)])
 }
 result.push(points.at(-1))
 return result
}

function latest(points){
 // A later iteration can be written before its force row. Keep the last
 // measured force until another value really arrives, without bridging gaps.
 let gap=false
 const kept=[]
 for(const [x,y] of points){
   if(x<kept.at(-1)?.[0])kept.length=0
   if(!Number.isFinite(x)||!Number.isFinite(y)){gap=true;continue}
   if(gap)kept.length=0
   if(x===kept.at(-1)?.[0])kept.pop()
   kept.push([x,y])
   gap=false
 }
 return kept
}

function chart(xml,name,index,add){
 const attr=(tag,key)=>tag?.match(new RegExp('\\b'+key+'="([^"<>]{1,160})"'))?.[1]?.trim()
 const axes=xml.match(/<CARTESIAN_AXES_2D\b[^<>]{0,4096}>/g)
 if(axes?.length!==1)return
 const x=attr(axes[0],'XLabel'),y=attr(axes[0],'YLabel')
 if(!x||!y)return
 // File order and point data can change between polls. Keep the source name
 // local and count only identical series names, including ones awaiting data.
 const occurrences=new Map()
 let label,points,ordinal
 const finish=()=>{
   if(points?.length){
     const key=createHash('sha256').update(JSON.stringify([name,x,y,label,ordinal])).digest('base64url')
     add('xcd-'+key,label,y,x,points,'MS 原生图表 '+(index+1)+(ordinal>1?' · 同名曲线 '+ordinal:''))
   }
   points=null
 }
 // The axes may precede or follow the data. Only complete tags count, including
 // while a SERIES_2D is still open. Its X coordinate is not a completion count.
 for(const [tag] of xml.matchAll(/<\/?(?:SERIES_2D|POINT_2D)\b[^<>]{0,4096}>/g)){
   if(tag.startsWith('<SERIES_2D')){
     finish()
     label=attr(tag,'Name')||y
     ordinal=(occurrences.get(label)||0)+1
     occurrences.set(label,ordinal)
     points=[]
   }else if(tag.startsWith('</SERIES_2D'))finish()
   else if(points&&tag.startsWith('<POINT_2D')){
     const pair=attr(tag,'XY')?.split(',')
     points.push(pair?.length===2?pair.map(number):[NaN,NaN])
   }
 }
 finish()
}

function castep(raw,add){
 // parseCastepConvergence indexes geometry by iteration. Split before parsing
 // so a restart at step 1 cannot retain steps 2..N from the previous attempt.
 const text=raw.slice(0,raw.lastIndexOf('\n')+1)
 let start=0,last=-1
 for(const m of text.matchAll(/(?:LBFGS|BFGS):\s*finished iteration\s+(\d+)\s+with enthalpy=/gi)){
   const n=Number(m[1])
   if(n<=last)start=m.index
   last=n
 }
 const segment=text.slice(start)
 const {geometry,scf}=parseCastepConvergence(segment)
 const block=[...segment.matchAll(/SCF loop\s+Energy.*<--\s*SCF/gi)].length
 const current=scf.filter(p=>p.scfBlock===block)
 const rows=(arr,x,y)=>arr.map(p=>[p[x],number(p[y])])
 const trace=(key,label,unit,column)=>add(key,label,unit,'几何迭代',rows(geometry,'geometryIteration',column),'CASTEP · BFGS')
 trace('enthalpy','焓','eV','enthalpyEV')
 trace('maxForce','最大受力','eV/Å','maxForceEVPerA')
 trace('energyChange','每离子能量变化','eV','energyChangePerIonEV')
 trace('displacement','最大位移','Å','maxDisplacementA')
 add('scfEnergy','自洽能量','eV','SCF 循环',rows(current,'scfCycle','energyEV'),'CASTEP · SCF')
}

export function liveProgress(root,p={}){
 if(typeof p?.id!=='string'||!/^[a-f0-9]{16}$/.test(p.id)||Object.keys(p).some(k=>!['id','mini'].includes(k))||
   (p.mini!==undefined&&typeof p.mini!=='boolean'))throw Error('无效的进度请求')
 let job
 try{
   const dir=assertInside(root,file(root,p.id))
   job=JSON.parse(read(dir,'status.json',2*1024*1024).text)
   if(job.id!==p.id||typeof job.submittedAt!=='string'||typeof job.status!=='string')throw Error()
 }catch{throw Error('无法核对本机任务记录，请刷新队列')}
 const step=positive(job.step),totalSteps=positive(job.totalSteps)
 const state={id:job.id,status:job.status,step,totalSteps,stage:String(job.stage||'').slice(0,256),
   updatedAt:null,iteration:null,converged:null,series:[],note:'',truncated:false}
 const current=step&&job.steps?.[step-1]
 const module=current?.module||job.module,task=current?.task
 if(!current||current.step!==step||!['running','completed','failed'].includes(job.status)||
    !['compute','official','workflow'].includes(job.kind)||!['Forcite','CASTEP','DMol3'].includes(module)||
    typeof task!=='string'||!/^[A-Za-z0-9_-]{1,80}$/.test(task)||
    !(module==='CASTEP'||task==='GeometryOptimization'||module==='Forcite'&&task==='Dynamics')){
   state.note='当前步骤暂无可读取的收敛曲线。'
   return state
 }
 const stem=job.kind==='compute'?module.toLowerCase()+'_'+task:'official'
 const active=job.status==='running'
 let updated=0
 const stamp=r=>{updated=Math.max(updated,r.mtime)}
 const consume=(r,parse)=>{
   if(r?.cut)state.truncated=true
   if(!r?.text)return
   const before=state.series.length
   parse((key,label,unit,xLabel,raw,source)=>{
     if(!raw.length)return
     const points=latest(raw)
     if(!points.length)return
     if(state.series.length>=12){state.truncated=true;return}
     if(points.length!==raw.length||points.length>256)state.truncated=true
     state.series.push({key,label,unit,xLabel,source,points:p.mini?points.slice(-1):preview(points)})
   })
   if(state.series.length>before)stamp(r)
 }
 try{
   const native=invocation(job,current,stem)
   if(native){
     const docs=assertInside(native,file(native,stem+'_Files','Documents'))
     const names=entries(docs).filter(e=>e.isFile()).map(e=>e.name).sort()
     if(task==='GeometryOptimization'){
       const status=read(docs,'Status.txt',32768,true)
       const value=status?.text?.matchAll(/^[ \t]*Iteration[ \t]*:[ \t]*(\d+)[ \t]*\r?\n/gim)
       const n=Number(value&&[...value].at(-1)?.[1])
       if(Number.isSafeInteger(n)){state.iteration=n;stamp(status)}
       const log=read(native,stem+'.pl.out',128*1024)
       if(log?.text?.endsWith('\n')){
         const c=convergenceStatus(log.text)
         const finished=stem==='official'?/^OFFICIAL_OK=1$/m.test(log.text):/^MOLNEST_SAVED=1$/m.test(log.text)
         if(c===0||c===1&&finished&&job.status!=='failed'&&current.status!=='failed'){
           state.converged=c===1
           stamp(log)
         }
       }
     }
     if(module==='CASTEP'){
       const limit=p.mini?64*1024:512*1024
       const files=names.filter(f=>/\.castep$/i.test(f))
       const report=read(native,'report.castep',limit,true)||read(docs,'report.castep',limit,true)||
         (files.length===1&&read(docs,files[0],limit,true))
       consume(report,add=>castep(report.text,add))
     }
     let budget=p.mini?256*1024:2*1024*1024
     const charts=names.filter(f=>/\.xcd$/i.test(f))
     if(charts.length>12)state.truncated=true
     for(const [index,name] of charts.slice(0,12).entries()){
       const r=read(docs,name,budget)
       budget-=r?.bytes||0
       consume(r,add=>chart(r.text,name,index,add))
     }
   }
 }catch{
   state.note='暂时无法核对本步原生输出，请查看 MS 项目。'
 }
 if(updated)state.updatedAt=new Date(updated).toISOString()
 if(!state.note&&!state.series.length)state.note=active?'等待 MS 写入可核对的曲线数据。':'本步未读到可核对的原生曲线。'
 if(state.truncated)state.note+='仅预览可读取的最新一段或抽样数据。'
 return state
}

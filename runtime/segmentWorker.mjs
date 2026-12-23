// Offline trajectory work has its own state and lock; it never enters the MS queue.
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {createHash,randomBytes} from 'node:crypto'
import {isDeepStrictEqual as same} from 'node:util'
import {exclusive} from './queue.mjs'

const join=path.join
const check=(ok,message)=>{if(!ok)throw Error(message)}
const digest=text=>createHash('sha256').update(text).digest('hex')
const exists=f=>fs.lstatSync(f,{throwIfNoEntry:false})
const stamp=s=>[s.size,s.mtimeMs,s.ctimeMs,s.ino]
const code=()=>randomBytes(8).toString('hex')
const reason=e=>String(e.message||e).slice(0,1000)

function direct(f,dir=false){
  check(typeof f==='string'&&path.isAbsolute(f)&&!/[\x00-\x1f]/.test(f)&&
    (process.platform!=='win32'||(/^[A-Za-z]:[\\/]/.test(f)&&!/[<>:"|?*]/.test(f.slice(2)))),'请选择本机绝对路径')
  const s=exists(f)
  check(s&&(dir?s.isDirectory():s.isFile()&&s.nlink===1&&s.size>0)&&
    !path.relative(f,fs.realpathSync.native(f)),(dir?'目录不可用或被重定向':'文件缺失、为空或为链接')+' · '+f)
  return s
}
function subdir(parent,child,create){
  direct(parent,true)
  const f=join(parent,child)
  if(create&&!exists(f)){
    try{fs.mkdirSync(f)}catch(e){if(e.code!=='EEXIST')throw e}
  }
  direct(f,true)
  return f
}
function jobRoot(data,create=false){
  const root=subdir(data,'segment-jobs',create)
  // exclusive() opens SQLite only in this separate directory.
  if(create)for(const suffix of ['','-journal','-wal','-shm']){
    const db=join(root,'scheduler.sqlite'+suffix)
    const stat=exists(db)
    if(stat)check(stat.isFile()&&stat.nlink===1,'分段分析锁文件不安全')
  }
  return root
}
function read(f){
  check(direct(f).size<=16*1024*1024,'分段记录过大')
  return JSON.parse(fs.readFileSync(f,'utf8'))
}
function save(f,obj){
  direct(path.dirname(f),true)
  if(exists(f))direct(f)
  const tmp=f+'.'+code()+'.tmp'
  fs.writeFileSync(tmp,JSON.stringify(obj),{flag:'wx'})
  try{
    // A brief Windows read lock should not invalidate a long-running analysis.
    for(let i=0;;i++){
      try{fs.renameSync(tmp,f);break}
      catch(e){
        if(i===4||!['EPERM','EBUSY','EACCES'].includes(e.code))throw e
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,20*2**i)
      }
    }
  }finally{if(exists(tmp))fs.unlinkSync(tmp)}
}
function setup(project,file){
  check(typeof file==='string'&&/\.molp$/i.test(file),'请先保存项目')
  direct(file)
  const plan=project.segments
  check(Array.isArray(plan?.segments)&&plan.segments.length>0&&plan.segments.length<=512,'请提供 1 至 512 段轨迹')
  const sources=[],seen=new Set()
  for(const s of plan.segments){
    const f=s?.path
    check(typeof f==='string'&&/\.xtd$/i.test(f),'请指定 XTD 轨迹')
    const key=projectKey(f)
    check(!seen.has(key),'同一轨迹不可重复添加')
    seen.add(key)
    for(const [k,positive] of [['offsetPs',false],['stepPs',true]]){
      const v=s[k]
      check(v===undefined||v===''||Number.isFinite(v)&&(positive?v>0:v>=0),'请检查分段起点和帧间隔')
    }
    sources.push(stamp(direct(f)),stamp(direct(f.slice(0,-4)+'.trj')))
  }
  const bridges=plan.bridges??[]
  check(Array.isArray(bridges)&&bridges.length<=1024,'钙桥清单无效或超过 1024 座')
  if(bridges.length)check(Number.isFinite(plan.cutoff)&&plan.cutoff>0,'请明确指定钙桥截断距离')
  for(const b of bridges){
    check(Array.isArray(b?.left)&&b.left.length===2&&Array.isArray(b?.right)&&b.right.length===2&&
      [b.ca,...b.left,...b.right].every(n=>Number.isSafeInteger(n)&&n>0),'钙桥需要五个有效原子编号')
  }
  const parent=project.outputRoot||path.dirname(file)
  direct(parent,true)
  return {sources,parent}
}
function projectKey(file){
  const f=path.resolve(file)
  return process.platform==='win32'?f.toLowerCase():f
}
const slot=(root,file)=>join(root,digest(projectKey(file))+'.active.json')
function validId(id){
  check(typeof id==='string'&&/^[0-9a-f]{16}$/.test(id),'无效分段任务编号')
}
function alive(pid){
  try{process.kill(pid,0);return true}catch(e){return e.code!=='ESRCH'}
}
function stateAt(root,id){
  validId(id)
  const state=read(join(subdir(root,id,false),'state.json'))
  check(state.id===id&&['running','completed','failed'].includes(state.state)&&
    Number.isSafeInteger(state.pid)&&state.pid>0,'分段任务记录不匹配')
  return state
}
function locations(outDir,plan){
  direct(outDir,true)
  const files={index:join(outDir,'frame-index.csv'),summary:join(outDir,'summary.json')}
  if(plan.bridges?.length)files.details=join(outDir,'calcium-bridges.csv')
  if(plan.stats?.length)files.contacts=join(outDir,'contacts.csv')
  return {files,stamps:Object.values(files).map(f=>stamp(direct(f)))}
}
function requestFor(root,id,checksum){
  const input=join(root,id,'request.json')
  check(direct(input).size<=16*1024*1024,'任务文件过大')
  const raw=fs.readFileSync(input,'utf8')
  check(digest(raw)===checksum,'分析请求已变化')
  return JSON.parse(raw)
}
function resultDir(p,id){
  return join(p.outputRoot,path.parse(p.file).name+'_Results','Segments',id)
}
function status(root,id,project,file){
  let s=stateAt(root,id)
  if(s.state==='running'&&!alive(s.pid)){
    // Recheck in case the process exited immediately after its final rename.
    s=stateAt(root,id)
    if(s.state==='running')return {id,state:'failed',error:'后台分析已中断，未确认完成。请检查输入后重新分析。'}
  }
  const {state,progress,error}=s
  try{
    const p=requestFor(root,id,s.checksum)
    if(project!==undefined||file!==undefined){
      check(typeof file==='string'&&path.isAbsolute(file)&&projectKey(file)===projectKey(p.file)&&
        project?.projectId===p.projectId,'该分析属于其他项目')
      check(project?.segments&&same(JSON.parse(JSON.stringify(project.segments)),p.segments),'分段设置已变化，请重新分析')
    }
    if(state!=='completed')return {id,state,progress,error}
    if(project)check(same(setup(p,p.file).sources,p.sources),'原始轨迹已变化，请重新分析')
    const {outDir}=s
    check(outDir===resultDir(p,id),'输出位置与任务不符')
    const {files,stamps}=locations(outDir,p.segments)
    check(same(stamps,s.stamps),'分析结果文件已变化')
    const summary=read(files.summary)
    check(Number.isSafeInteger(summary.frames)&&summary.frames>0&&Number.isFinite(summary.durationPs),'汇总信息不完整')
    return {id,state,progress,summary,outDir,files}
  }catch(e){return {id,state:'failed',error:'无法核对分段结果 · '+reason(e)}}
}

export async function segmentStatus(id,data,project,file){
  validId(id)
  return status(jobRoot(data),id,project,file)
}

export async function startSegments(project,file,data){
  const {sources,parent}=setup(project,file)
  if(project.segments.stats!==undefined){
    const {parseStats}=await import('./contacts.mjs')
    parseStats(project.segments.stats)
  }
  const root=jobRoot(data,true),active=slot(root,file)
  return exclusive(root,async()=>{
    if(exists(active)){
      const prev=read(active)
      const prior=stateAt(root,prev.id)
      check(prior.state!=='running'||!alive(prior.pid),'该项目已有分段分析正在运行，请勿重复提交')
    }
    const id=code()
    const jobs=subdir(subdir(parent,path.parse(file).name+'_Results',true),'Segments',true)
    const outDir=join(jobs,id),local=join(root,id)
    fs.mkdirSync(outDir)
    fs.mkdirSync(local)
    direct(local,true)
    const payload=JSON.stringify({file,projectId:project.projectId,outputRoot:parent,segments:project.segments,sources})
    check(Buffer.byteLength(payload)<=16*1024*1024,'分段请求过大')
    fs.writeFileSync(join(local,'request.json'),payload,{flag:'wx'})
    const checksum=digest(payload),env={...process.env}
    delete env.NODE_OPTIONS
    delete env.NODE_PATH
    const child=spawn(process.execPath,[import.meta.filename,'--segment-worker',data,id,checksum],{
      detached:true,windowsHide:true,stdio:'ignore',cwd:import.meta.dirname,env
    })
    await once(child,'spawn')
    child.unref()
    // The worker must acquire this lock and prove ownership before reading trajectories.
    save(join(local,'state.json'),{id,pid:child.pid,state:'running',checksum})
    save(active,{id})
    return {id}
  })
}

async function work(data,id,checksum){
  validId(id)
  os.setPriority(0,os.constants.priority.PRIORITY_LOW)
  const root=jobRoot(data,true),local=subdir(root,id,false),record=join(local,'state.json')
  const state=await exclusive(root,async()=>{
    const s=stateAt(root,id)
    check(s.state==='running'&&s.pid===process.pid&&s.checksum===checksum,'分段任务已领取或已结束')
    return s
  })
  try{
    const p=requestFor(root,id,checksum)
    check(read(slot(root,p.file)).id===id,'任务已失去运行资格')
    const verify=()=>check(same(setup(p,p.file).sources,p.sources),'轨迹已变化，请重新选择后分析')
    verify()
    const outDir=resultDir(p,id)
    direct(outDir,true)
    check(!fs.readdirSync(outDir).length,'结果目录不是空目录')
    let last=0
    const onProgress=progress=>{
      state.progress=progress
      if(Date.now()-last<750)return
      save(record,state)
      last=Date.now()
    }
    const {analyzeSegments}=await import('./segments.mjs')
    const result=await analyzeSegments(p.segments,{outDir,onProgress})
    verify()
    const {files,stamps}=locations(outDir,p.segments)
    check(result.summary?.frames>0&&same(read(files.summary),JSON.parse(JSON.stringify(result.summary))),'未生成完整分析汇总')
    save(record,{...state,state:'completed',outDir,details:!!files.details,stamps})
  }catch(e){
    save(record,{...state,state:'failed',error:reason(e)})
  }
}

if(import.meta.main&&process.argv[2]==='--segment-worker'){
  await work(...process.argv.slice(3))
}

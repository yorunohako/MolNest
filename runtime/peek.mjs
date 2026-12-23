import fs from 'node:fs'
import path from 'node:path'
import {inspectModel} from './preflight.mjs'
import {readTopology} from './xtdTopology.mjs'
import {readTrj} from './trjReader.mjs'

const MB=1024*1024
const check=(valid,message)=>{if(!valid)throw Error(message)}

// Previews never follow links from project contents or load a path mentioned in XML.
function local(file){
 check(typeof file==='string'&&path.isAbsolute(file),'请选择本地文件')
 if(process.platform==='win32')check(/^[a-z]:[\\/]/i.test(file),'请选择本地磁盘文件')
 let current=path.parse(file).root,stat
 for(const part of file.slice(current.length).split(/[\\/]/)){
  check(part&&!/[<>:"|?*\x00-\x1f]|[. ]$/.test(part)&&
   !/^(?:CON|PRN|AUX|NUL|CONIN\$|CONOUT\$|COM[\d¹²³]|LPT[\d¹²³]) *(?:\.|$)/i.test(part),'文件路径无效')
  current=path.join(current,part)
  stat=fs.lstatSync(current)
  check(!stat.isSymbolicLink(),'预览不能经过符号链接或目录联接')
 }
 return stat
}
function size(file,max){
 const st=local(file)
 check(st?.isFile()&&st.size,'文件为空或不可用')
 check(st.size<=max,'文件超过 '+max/MB+' MB，已跳过快速预览')
 return st.size
}
function json(file,bytes){
 const fd=fs.openSync(file,'r')
 try{
  const buf=Buffer.alloc(bytes)
  check(fs.readSync(fd,buf)===bytes&&fs.fstatSync(fd).size===bytes,'记录已变化，请重试')
  return JSON.parse(buf.toString().replace(/^\uFEFF/,''))
 }finally{fs.closeSync(fd)}
}

// Read saved status only. Queue inspection probes running processes and project
// history verifies the actual outputs, both inappropriate for a quick look.
function history(data,file,id){
 const root=path.join(data,'compute'),records=[]
 let partial=false,count=0,budget=8*MB,dir
 try{
  if(!fs.existsSync(root))return {records,partial}
  local(root)
  dir=fs.opendirSync(root)
  for(let entry; (entry=dir.readSync());){
   if(++count>256){partial=true;break}
   if(!entry.isDirectory()||!/^[a-f0-9]{16}$/.test(entry.name))continue
   try{
    const status=path.join(root,entry.name,'status.json')
    const bytes=size(status,MB)
    budget-=bytes
    if(budget<0){partial=true;break}
    const j=json(status,bytes)
    if(j.id!==entry.name||!Number.isFinite(Date.parse(j.submittedAt))){partial=true;continue}
    if(j.projectId?j.projectId!==id:!j.projectFile||path.relative(j.projectFile,file))continue
    const {kind,module,task,submittedAt,totalSteps,batch,partial:part}=j
    records.push({kind,module,task,submittedAt,totalSteps,batch,partial:part,status:j.status})
   }catch{partial=true}
  }
 }catch{partial=true}
 finally{dir?.closeSync()}
 records.sort((a,b)=>Date.parse(b.submittedAt)-Date.parse(a.submittedAt))
 return {records:records.slice(0,3),partial}
}

function trajectory(file){
 check(typeof file==='string'&&/\.xtd$/i.test(file),'请选择 XTD 轨迹')
 size(file,8*MB)
 const top=readTopology(file)
 const meta={atoms:top.atoms,frames:top.frameCount}
 const trj=file.slice(0,-4)+'.trj'
 try{
  const bytes=size(trj,64*MB)
  if(top.frameCount>5000)return {...meta,issue:'帧数超过 5000，未读取 TRJ 时间'}
  let startPs,endPs
  for(const frame of readTrj(trj,top)){
   startPs??=frame.timePs
   endPs=frame.timePs
  }
  check(fs.statSync(trj).size===bytes,'TRJ 文件已变化，请重试')
  return {...meta,startPs,endPs}
 }catch(e){
  return {...meta,issue:e.code==='ENOENT'?'缺少同名 TRJ，无法核对时间':e.message}
 }
}

export function peek(p,{recent,resolve,projectFile,project,data}){
 if(p.kind==='trajectory')return trajectory(p.path)
 if(p.kind==='component'){
  check(typeof p.key==='string'&&/^(?:builtin|personal|project)\/.+\.xsd$/i.test(p.key),'请选择组分库中的 XSD')
  const file=resolve(p.key)
  size(file,8*MB)
  return inspectModel(file)
 }
 check(p.kind==='recent'&&recent.includes(p.file),'请选择最近打开的项目')
 const file=projectFile(p.file)
 const raw=json(file,size(file,8*MB))
 // Validate only values displayed here. Paths in portable projects may be relative.
 const parsed=project.pick({version:true,projectId:true,name:true,components:true,goal:true,
  forcefield:true,quality:true}).safeParse(raw)
 check(parsed.success,'无法识别这个项目的配方')
 const {name,goal,components,projectId,forcefield,quality}=parsed.data
 return {name,goal,forcefield,quality,count:components.length,
  components:components.slice(0,32).map(({key,count})=>({key,count})),
  ...history(data,file,projectId)}
}

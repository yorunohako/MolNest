// External jobs are evidence only: this reader never creates a queue entry, imports
// a project into MS, executes a script, or writes into the directory being scanned.
import fs from 'node:fs'
import path from 'node:path'
import {createHash} from 'node:crypto'
import {convergenceStatus} from './MS-MCP/src/observations.js'

const {join,basename,dirname,extname}=path
const lower=p=>process.platform==='win32'?p.toLowerCase():p
const idOf=key=>createHash('sha256').update(lower(key)).digest('hex').slice(0,24)
const text=v=>typeof v==='string'?v.replace(/[\x00-\x1f]/g,' ').trim().slice(0,240):''
const fileType=f=>extname(f).toLowerCase()
const byTime=(a,b)=>a.at.localeCompare(b.at)||a.id.localeCompare(b.id)
const jobPattern=/^(\d{4}-\d\d-\d\dT\d\d)-(\d\d)-(\d\d)-(\d{3})Z_[\w.-]+_[a-f0-9]{6,32}$/i
const canDisplay=/\.(?:xsd|xtd|stp|std|txt|out|log|err|md|csv|xcd|castep|outmol|jsonl?)$/i
const inDir=(root,f)=>{
 const p=path.relative(root,f)
 return p!=='..'&&!p.startsWith('..'+path.sep)&&!path.isAbsolute(p)
}
function parseJSON(str){
 try{const obj=JSON.parse(str);if(obj&&typeof obj==='object'&&!Array.isArray(obj))return obj}catch{}
 return {}
}
function csv(line){
 // Only the single-line index formats emitted by the controller are accepted.
 return Array.from((line+',').matchAll(/(?:("(?:""|[^"\r\n])*")|([^,"\r\n]*)),/g),
  ([,quoted,plain])=>quoted?quoted.slice(1,-1).replaceAll('""','"'):plain.trim())
}
const nonconvergence=/(?:^MOLNEST_CONVERGED=0\b|convergence criteria (?:are |were )?not satisfied|(?:optimization|geometry) (?:was |has )?(?:not converged|failed to converge)|^Converged\s*[:=]\s*(?:no|false)\b)/im
const convergence=/(?:convergence criteria (?:are |were )?satisfied|(?:optimization|geometry) (?:has )?converged\b|^Converged\s*[:=]\s*(?:yes|true)\b)/im
function assessment({res,state,task,report,markers,verdict}){
 const code=text(res.status||state.status).toLowerCase()
 const marker=convergenceStatus(markers)
 if(res.execute===false||res.preview===true)return ['unknown','预览文件，未执行']
 const failed=res.timedOut===true||Number.isInteger(res.code)&&res.code!==0||
  /^(?:failed|cancelled|stopped|error|aborted|timeout)$/.test(code)||/^(?:FATAL ERROR|ERROR TERMINATION|[^\n]{0,60}aborted at |Cannot operate upon |Missing (?:MS )?completion marker|Coordination cutoff exceeds half cell height|(?:OFFICIAL_OK|MOLNEST_SAVED)=0)/im.test(markers)
 const no=res.converged===false||code==='unconverged'||verdict==='未通过'||nonconvergence.test(report+'\n'+markers)
 if(failed||((res.ok===false||state.ok===false)&&!no))return ['failed',text(res.error||state.error||res.stderr)||'外部记录明确报告执行失败或中断']
 if(no)return ['unconverged',verdict==='未通过'?'优化历程记录为未通过':'报告或原始输出明确标记未收敛']
 if(/^(running|submitted|queued|preparing)$/.test(code))return ['running','外部记录显示尚未结束，未核实进程']
 if(/^MOLNEST_CONVERGED=/m.test(markers)&&marker==null)return ['unknown','收敛标记不明确，请核对原始报告']
 if(marker===1||res.converged===true||verdict==='通过'||convergence.test(report+'\n'+markers))
   return ['completed',verdict==='通过'?'优化历程记录为通过':'外部报告明确标记收敛']
 if(/geometryoptimization/i.test(task))return ['unknown','没有明确的几何收敛证据，需核对原始报告']
 if(/^(?:OFFICIAL_OK|RESTRAINTS_SAVED|TRAJECTORY_SAVED|ADSORPTION_SAVED|WETTING_SAVED)=1\s*$/m.test(markers))
   return ['completed','外部脚本已返回完成标记']
 if(/^PACKED_ATOMS=[1-9]\d*\s*$/m.test(markers)&&res.savedBox===true)return ['completed','装填脚本已记录原子数并保存结构']
 if(/^MOLNEST_SAVED=1\s*$/m.test(markers)&&res.savedStructure===true)return ['completed','脚本返回保存标记并已找到末态结构']
 if(code==='completed'||res.ok===true&&(res.execute===true||res.structureDocument||res.outputDocument||res.trajectoryDocument))
   return ['completed','外部作业记录标记已完成']
 if(/^Forcite \w+ completed for /m.test(markers))return ['completed','外部 Forcite 脚本返回完成标记']
 return ['unknown','缺少完成凭据，请核对原始报告']
}

export async function scanArchive(input){
 if(typeof input!=='string'||!path.isAbsolute(input)||/[\x00-\x1f]/.test(input)||
    process.platform==='win32'&&(!/^[A-Z]:[\\/]/i.test(input)||input.slice(2).includes(':')))
   throw Error('请指定本机外部作业文件或文件夹的绝对路径')
 const selected=path.resolve(input)
 const warnings=[],records=new Map(),indices=new Map(),verdicts=new Map(),visited=new Set(),aliases=new Map()
 const counts={entries:0,bytes:0}
 const warn=m=>{if(warnings.length<60&&!warnings.includes(m))warnings.push(m)}
 const checkedDirs=new Set()
 function stat(f){
   try{
     // Reject junctions and links in any ancestor as well as at the leaf.
     const p=dirname(f)
     if(p!==f&&!checkedDirs.has(p)){
       if(!stat(p)?.isDirectory())return
       checkedDirs.add(p)
     }
     const s=fs.lstatSync(f,{throwIfNoEntry:false})
     if(!s)return
     if(s.isSymbolicLink()||s.isFile()&&s.nlink>1){warn('跳过链接：'+basename(f));return}
     return s
   }catch{warn('不能读取：'+basename(f))}
 }
 const start=stat(selected)
 if(!start||!(start.isDirectory()||start.isFile()))throw Error('外部路径不存在、不可读或为链接')
 const selectionDir=start.isDirectory()?selected:dirname(selected)
 if(selectionDir===path.parse(selectionDir).root&&start.isDirectory())throw Error('请选择具体作业文件夹')
 const dataFile=f=>{const st=stat(f);return st?.isFile()&&st.size>0}
 function read(f,max=256*1024){
   const s=stat(f)
   if(!s?.isFile()||!s.size)return ''
   if(counts.bytes+Math.min(max,s.size)>48*1024*1024)throw Error('单次读取的报告过多，请缩小扫描范围')
   counts.bytes+=Math.min(max,s.size)
   let fd
   try{
     if(s.size<=max){
       fd=fs.openSync(f,'r')
       const buf=Buffer.alloc(s.size)
       return buf.toString('utf8',0,fs.readSync(fd,buf,0,s.size,0)).replace(/^\uFEFF/,'')
     }
     if(/\.json$|\.csv$/i.test(f)){warn('索引文件过大，已跳过：'+basename(f));return ''}
     const first=Buffer.alloc(max/2),last=Buffer.alloc(max/2)
     fd=fs.openSync(f,'r');fs.readSync(fd,first,0,first.length,0)
     fs.readSync(fd,last,0,last.length,s.size-last.length)
     return first.toString()+'\n'+last.toString()
   }catch{warn('读取失败：'+basename(f));return ''}
   finally{if(fd!=null)fs.closeSync(fd)}
 }
 function list(d){
   if(!stat(d)?.isDirectory())return []
   let handle
   const items=[]
   try{
     handle=fs.opendirSync(d)
     for(let item;(item=handle.readSync());){
       if(++counts.entries>24000)throw Error('扫描目录过大，请指定较小的作业目录')
       if(item.isSymbolicLink()){warn('跳过链接：'+item.name);continue}
       if(item.isDirectory()||item.isFile())items.push(item)
     }
   }catch(e){if(counts.entries>24000)throw e;warn('目录不可读：'+basename(d))}
   finally{if(handle)handle.closeSync()}
   return items.sort((a,b)=>a.name.localeCompare(b.name))
 }
 function fileInfo(f,allowModel=true){
   const source=stat(f)
   if(!source?.isFile()||!source.size)return
   const label=basename(f),ext=fileType(f)
   let type='other'
   if(ext==='.xsd'||ext==='.xtd'){
     if(!allowModel)return
     const trj=ext==='.xtd'?stat(f.slice(0,-4)+'.trj'):null
     if(ext==='.xtd'&&(!trj?.isFile()||!trj.size)){
       warn(label+' 缺少同名非空 TRJ，不能作为轨迹');return
     }
     type=ext==='.xsd'?'structure':'trajectory'
     const stamp=({size,mtimeMs})=>({size,mtimeMs})
     return {path:f,type,label,stamp:stamp(source),...(trj?{trjStamp:stamp(trj)}:{})}
   }else if(ext==='.stp'){
     if(!stat(f.slice(0,-4)+'_Files')?.isDirectory()){warn(label+' 缺少配套的 _Files 文件夹');return}
     type='project'
   }else if(/\.(?:log|out|err|jsonl)$/i.test(f))type='log'
   else if(/\.(?:txt|outmol|castep|std|csv|md)$/i.test(f))type='report'
   return {path:f,type,label}
 }
 function save(record){
   if(Buffer.byteLength(JSON.stringify(record))>512*1024)throw Error('外部记录路径过长，请选择更小的目录')
   if(records.size>=600&&!records.has(record.id))throw Error('外部记录超过 600 条，请按批次导入')
   records.set(record.id,record)
 }
 function standalone(f){
   const item=fileInfo(f)
   if(!item)return
   const id=idOf('file:'+f),name=basename(f)
   save({id,dir:dirname(f),at:stat(f).mtime.toISOString(),name,status:'unknown',module:'MS',
    task:({structure:'Structure',trajectory:'Trajectory',project:'Project'})[item.type]||'Document',
    evidence:'独立文件，没有作业状态凭据',standalone:true,files:[item]})
 }

 // Only follow controller paths within the selection or its adjacent, known
 // MS-MCP-Workspace tree. Untrusted index entries cannot name arbitrary files.
 function linkedJob(raw,from){
   if(typeof raw!=='string'||!raw||/[\x00-\x1f]/.test(raw)||/^[\\/]{2}/.test(raw)||
      process.platform==='win32'&&raw.replace(/^[a-z]:/i,'').includes(':'))return
   const absolute=path.resolve(from,raw)
   const jobName=basename(absolute)
   if(inDir(selectionDir,absolute)&&inDir(from,absolute)&&stat(absolute)?.isDirectory())return absolute
   if(jobPattern.test(jobName)&&inDir(selectionDir,absolute)&&stat(absolute)?.isDirectory())return absolute
   if(!jobPattern.test(jobName))return
   const bits=raw.split(/[\\/]/),i=bits.lastIndexOf('MS-MCP-Workspace')
   if(i<0||bits.length-i>8||bits.slice(i).some(s=>!s||/^[. ]+$|[. ]$/.test(s)))return
   for(let d=from,n=0;n<5&&dirname(d)!==d;n++,d=dirname(d)){
     const f=join(d,...bits.slice(i))
     if(stat(f)?.isDirectory())return f
   }
 }
 const loadedIndices=new Set()
 function loadIndex(d){
   if(loadedIndices.has(d))return
   loadedIndices.add(d)
   const index=join(d,'原始作业索引.csv')
   const lines=read(index,1024*1024).trim().split(/\r?\n/)
   if(lines.length>601)throw Error('外部记录超过 600 条，请按批次导入')
   for(const line of lines.slice(1)){
     if(!line.trim())continue
     const [stage,at,task,,jobDir]=csv(line)
     if(!stage||!jobDir||/[\\/:\x00-\x1f]|[. ]$/.test(stage)){warn('作业索引存在无效行');continue}
     const folder=join(d,'runs',stage)
     const entry={index,stage,at,task,jobDir,folder}
     indices.set(lower(folder),entry)
     if(jobPattern.test(basename(jobDir)))indices.set(lower(basename(jobDir)),entry)
   }
   const report=join(d,'优化历程.csv')
   const rows=read(report,1024*1024).trim().split(/\r?\n/)
   const fields=csv(rows[0]),col=fields.indexOf('Forcite几何收敛'),dest=fields.indexOf('末态结构')
   if(col<0||dest<0)return
   for(const line of rows.slice(1)){
     const row=csv(line)
     const jobName=row[dest]?.split(/[\\/]/).find(s=>jobPattern.test(s))
     if(jobName&&['通过','未通过'].includes(row[col]))verdicts.set(lower(jobName),{value:row[col],file:report})
   }
 }
 function inspect(folder,idx,listed){
   if(visited.has(lower(folder)))return
   visited.add(lower(folder))
   const local=folder
   const input=parseJSON(read(join(local,'input.json')))
   const args=input.arguments||input
   const primary=parseJSON(read(join(local,'result.json')))
   const envelope=Object.keys(primary).length?{}:parseJSON(read(join(local,'raw.json')))
   const result=Array.isArray(envelope.content)?parseJSON(envelope.content.find(x=>x?.type==='text')?.text):primary
   if(envelope.isError===true)result.ok=false
   const output=parseJSON(read(join(local,'output.json')))
   const state=parseJSON(read(join(local,'status.json')))
   const request=parseJSON(read(join(local,'request.json')))
   const source=result.jobDir||idx?.jobDir
   const raw=linkedJob(source,local)
   const dir=raw||local
   const name=basename(dir),key=source&&jobPattern.test(basename(String(source)))?basename(String(source)):name
   const link=idx||indices.get(lower(key))
   const verdict=verdicts.get(lower(key))
   const identity=jobPattern.test(key)?key:path.resolve(dir)
   const id=idOf('job:'+identity)
   if(records.has(id)&&dir===local&&!idx&&!Object.keys(result).length)return
   if(source&&!raw&&basename(String(source))!==basename(local))warn(basename(local)+' 的外部作业目录不可用，保留本地证据')
   const items=dir===local&&listed?listed:list(dir)
   // Native background workers publish their terminal JSON after the wrapper
   // has already returned "submitted". Never probe a PID to guess the outcome.
   const has=name=>items.some(x=>x.isFile()&&x.name===name)
   const packed=has('packing.json')||has('pack.pl')
   const native=packed?'packing.json':'finished.json'
   if(has(native))Object.assign(result,parseJSON(read(join(dir,native))))
   const trajectory=has('trajectory.json')?parseJSON(read(join(dir,'trajectory.json'))):{}
   const ads=has('adsorption.json')?parseJSON(read(join(dir,'adsorption.json'))):{}
   const [adsModule,adsTask]=text(ads.task).split('->')
   if(ads.opts?.execute===false)result.preview=true
   const paths=new Set()
   for(const x of items){
     const p=join(dir,x.name)
     if(x.isFile()&&canDisplay.test(x.name))paths.add(p)
     if(x.isDirectory()&&/_Files$/i.test(x.name)){
       const docs=join(p,'Documents')
       for(const file of list(docs))if(file.isFile()&&canDisplay.test(file.name))paths.add(join(docs,file.name))
     }
   }
   for(const f of ['result.json','output.json','input.json','status.json','request.json','raw.json','run.log']){
     const p=join(local,f)
     if(dataFile(p))paths.add(p)
   }
   if(verdict)paths.add(verdict.file)
   if(link)paths.add(link.index)
   if(paths.size>240)throw Error('单个作业包含过多文件，请单独选择所需文件')
   const all=[...paths]
   const sourceScript=items.find(x=>x.isFile()&&/\.pl$/i.test(x.name))
   const script=sourceScript?read(join(dir,sourceScript.name),65536):''
   const match=/Modules->(\w+)->(?:(Analysis)->)?(\w+)(?:->Run)?\(/.exec(script)
   const module=text(args.module||request.module||result.module||adsModule||(trajectory.analysis?'Analysis':packed?'AmorphousCell':'')||match?.[2]||match?.[1]||(/_forcite_/i.test(key)?'Forcite':'MS'))
   const task=text(args.task||args.analysis||link?.task||result.runTask||adsTask||result.task||request.task||request.tasks?.[0]?.task||trajectory.analysis||(packed?'Packing':'')||match?.[3]||
     (/_forcite_(\w+)_\w+$/i.exec(key)?.[1])||(/restraints/i.test(key)?'Restraints':'Job'))
   const rawOutput=all.filter(f=>/\.pl\.out$/i.test(f)).map(f=>read(f)).join('\n')
   const detailed=rawOutput||(typeof result.scriptLog==='string'?result.scriptLog:'')
   const markers=[detailed,...all.filter(f=>/\.(?:log|err)$/i.test(f)).map(f=>read(f))].join('\n')
   const report=all.filter(f=>/\.(?:txt|outmol|castep)$/i.test(f)&&!/(?: Data|Status)\.txt$/i.test(f)).map(f=>read(f)).join('\n')
   const geometry=/geometryoptimization/i.test(task)
   result.savedStructure=all.some(f=>/^result\.xsd$/i.test(basename(f))&&dataFile(f))&&
     items.some(x=>x.isFile()&&/^(?:forcite|dmol3|castep)_\w+\.pl(?:\.out)?$/i.test(x.name))
   result.savedBox=packed&&all.some(f=>/^packed\.xsd$/i.test(basename(f))&&dataFile(f))
   const [status,evidence]=assessment({res:result,state,task,report,markers,verdict:geometry?verdict?.value:null})
   const explicit=new Set([output.file,output.trajectory,result.outputDocument,result.structureDocument,result.trajectoryDocument,
    ...Array.from(markers.matchAll(/^MN_(?:STRUCTURE|TRAJECTORY)=([^\r\n]+)$/gm),m=>m[1])]
    .filter(f=>typeof f==='string').map(f=>lower(path.basename(f.trim()))))
   const isOutput=f=>{
     const label=basename(f),docs=/[\\/]([^\\/]+)_Files[\\/]Documents[\\/]/i.test(f)
     if(/\.xtd$/i.test(label)&&module==='Analysis')return false
     if(!docs&&all.some(p=>p!==f&&lower(basename(p))===lower(label)&&/[\\/]([^\\/]+)_Files[\\/]Documents[\\/]/i.test(p)))return false
     if(!docs&&[input.source,args.inputDocument,result.inputDocument].some(p=>typeof p==='string'&&lower(basename(p))===lower(label)))return false
     if(docs&&task==='Restraints'&&/^input\.xsd$/i.test(label)&&/^RESTRAINTS_SAVED=1\s*$/m.test(markers))return true
     if(explicit.has(lower(label))&&(docs||!/^input\d*\./i.test(label)))return true
     if(/^input\d*\.|^source\.|^initial\.|^seed\./i.test(label))return false
     if(/^(?:result|output|packed|optimized|final|relaxed|lowest|droplet)\.xsd$/i.test(label))return true
     if(docs&&/\.xsd$/i.test(label)&&task==='GeometryOptimization'&&/---- Final structure ----/i.test(report))
       return dataFile(f.slice(0,-4)+'.txt')
     return false
   }
   const files=all.map(f=>fileInfo(f,!/\.(?:xsd|xtd)$/i.test(f)||isOutput(f))).filter(Boolean)
   if(!files.length&&!idx&&!source)return
   const startTime=key.replace(jobPattern,'$1:$2:$3.$4Z')
   const at=[input.time,link?.at,state.submittedAt,request.submittedAt,ads.createdAt,jobPattern.test(key)?startTime:null,result.time,output.time].find(v=>typeof v==='string'&&Number.isFinite(Date.parse(v)))
   const row={id,name:text(link?.stage||state.name||request.name||(dir!==local?basename(local):key)),status,module,task,dir,
     at:at?new Date(at).toISOString():stat(dir)?.mtime.toISOString()||stat(dirname(local))?.mtime.toISOString()||start.mtime.toISOString(),
     evidence,files}
   if(verdict&&!geometry)row.summary='几何核验'+verdict.value+'（独立于本项计算状态）'
   if(task==='Dynamics'){
     const duration=Number(/^\s*Duration\s*:\s*([0-9.eE+-]+)\s*ps\b/im.exec(report)?.[1])
     const ensemble=/^\s*Ensemble\s*:\s*(NVT|NPT|NVE|NPH)\b/im.exec(report)?.[1]?.toUpperCase()
     if(Number.isFinite(duration)&&duration>0&&status==='completed')row.durationPs=duration
     if(ensemble)row.ensemble=ensemble
     if(ensemble||row.durationPs)row.summary=[ensemble,row.durationPs&&row.durationPs+' ps'].filter(Boolean).join(' · ')
   }
   const retried=text(result.retryOf||state.retryOf||input.retryOf||request.retryOf)
   if(retried)row.retryOf=jobPattern.test(basename(retried))?idOf('job:'+basename(retried)):basename(retried)
   for(const value of [state.id,result.id,result.jobId,request.jobId,request.id]){
     const alias=text(value)
     if(!alias)continue
     aliases.set(alias,aliases.has(alias)&&aliases.get(alias)!==id?null:id)
   }
   save(row)
 }

 const controls=/^(?:input|output|request|result|status|raw|trajectory|packing|adsorption|finished)\.json$|\.pl\.out$/i
 const supportedFolder=d=>!/(?:_Files|_inputs|\.git)$/i.test(d)&&!/^(?:inputs?|node_modules|__pycache__|scratch|temp)$/i.test(d)
 function walk(d,depth=0){
   if(depth>8){warn('已跳过深于 8 层的子目录，请单独选择');return}
   const items=list(d)
   const hasIndex=items.some(x=>x.isFile()&&x.name==='原始作业索引.csv')
   if(hasIndex)loadIndex(d)
   if(hasIndex||/^runs$/i.test(basename(d))){
     const root=hasIndex?d:dirname(d)
     loadIndex(root)
     let found=false
     for(const idx of new Set(indices.values())){
       if(dirname(idx.index)!==root)continue
       inspect(idx.folder,idx)
       found=true
     }
     if(found){
       // Include new/failed runs that have not made it into the index yet.
       const runs=join(root,'runs')
       for(const x of hasIndex?list(runs):items)
         if(x.isDirectory()&&supportedFolder(x.name)&&!visited.has(lower(join(runs,x.name))))
           walk(join(runs,x.name),depth+1)
       return
     }
   }
   if(/^runs$/i.test(basename(dirname(d))))loadIndex(dirname(dirname(d)))
   const entry=indices.get(lower(d))
   if(entry||jobPattern.test(basename(d))||items.some(x=>x.isFile()&&controls.test(x.name))){
     inspect(d,entry,items);return
   }
   const sub=items.filter(x=>x.isDirectory()&&supportedFolder(x.name))
   for(const x of sub)walk(join(d,x.name),depth+1)
   // Free-standing documents have no implicit completion status. Avoid making
   // a wrapper's input copies and progress logs look like additional jobs.
   if(sub.length&&items.some(x=>x.isFile()&&/\.py$/i.test(x.name)))return
   for(const x of items)if(x.isFile()&&canDisplay.test(x.name)&&
     !/\.jsonl?$|^(?:input\d*|source|initial|seed)\.(?:xsd|xtd)$/i.test(x.name))standalone(join(d,x.name))
 }
 if(start.isDirectory())walk(selected)
 else if(basename(selected)==='原始作业索引.csv'){
   loadIndex(selectionDir)
   for(const entry of new Set(indices.values()))inspect(entry.folder,entry)
 }else if(controls.test(basename(selected))||
   (fileType(selected)==='.stp'&&dataFile(selected.slice(0,-4)+'.pl.out')&&
    list(selectionDir).filter(x=>x.isFile()&&/\.stp$/i.test(x.name)).length===1)){
   if(/^runs$/i.test(basename(dirname(selectionDir))))loadIndex(dirname(dirname(selectionDir)))
   inspect(selectionDir,indices.get(lower(selectionDir)))
 }else if(fileType(selected)==='.trj')standalone(selected.slice(0,-4)+'.xtd')
 else if(canDisplay.test(selected))standalone(selected)
 else throw Error('请选择 XSD、XTD、STP、外部作业记录或报告')
 const rows=[...records.values()].sort(byTime)
 for(const row of rows)if(row.retryOf){
   const direct=aliases.get(row.retryOf)
   if(direct&&direct!==row.id){row.retryOf=direct;continue}
   const prior=rows.filter(item=>item.id!==row.id&&item.name===row.retryOf)
   if(prior.length===1)row.retryOf=prior[0].id
 }
 if(!rows.length)warn('没有可读取的作业或文件')
 return {records:rows,warnings}
}

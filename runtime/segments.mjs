import fs from 'node:fs'
import path from 'node:path'
import {readTopology} from './xtdTopology.mjs'
import {readTrj} from './trjReader.mjs'
import {createContacts} from './contacts.mjs'
import {createCalcium,makeMinimumImage} from './calcium.mjs'

const check=(ok,message)=>{if(!ok)throw Error(message)}
const optional=x=>x==null||x===''
const timeTol=1e-8, positionTol=1e-6 // ps and Å
const sameTime=(a,b)=>Math.abs(a-b)<=timeTol
const validTime=t=>Number.isFinite(t)&&t>=0

// Timestamps alone cannot distinguish a repeated endpoint from a new run.
// Only the first frame of a new segment is eligible for removal.
function overlap(previous,current,calcium,contacts){
 const {cell,xyz}=previous
 check(cell.every((v,i)=>Math.abs(v-current.cell[i])<=positionTol),'同一时刻的两帧晶胞不同，未去重')
 const distance=makeMinimumImage(cell)
 let maxAtomDelta=0
 for(let i=0;i<xyz.length;i+=3){
  const d=distance(xyz[i]-current.xyz[i],xyz[i+1]-current.xyz[i+1],xyz[i+2]-current.xyz[i+2])
  if(!(d<=positionTol))throw Error('同一时刻的第 '+(i/3+1)+' 个原子位置不一致，未去重。请检查分段顺序和起始时间')
  maxAtomDelta=Math.max(maxAtomDelta,d)
 }
 const evidence={maxAtomDelta}
 const pairDelta=(analysis,label)=>{
  const a=analysis.probe(previous),b=analysis.probe(current)
  const max=Math.max(...a.map((v,j)=>Math.abs(v-b[j])))
  check(max<=positionTol,'同一时刻的 '+label+' 距离不一致，未去重')
  return max
 }
 if(calcium)evidence.maxPairDelta=pairDelta(calcium,'Ca–O')
 if(contacts)evidence.maxContactDelta=pairDelta(contacts,'原子对')
 for(const [key,limit,title] of [['temperatureK',.02,'温度'],['potential',.2,'势能']]){
  if(previous[key]==null||current[key]==null)continue
  const delta=Math.abs(previous[key]-current[key])
  // Strict bounds: a subtraction rounded just below the limit is
  // insufficient evidence for dropping an endpoint (300.02 − 300 K).
  const roundoff=Number.EPSILON*(Math.abs(previous[key])+Math.abs(current[key])+limit)
  check(delta+roundoff<limit,'同一时刻的两帧'+title+'不一致，未去重')
  evidence[key+'Delta']=delta
 }
 return evidence
}

// Readers are lazy. Acquire each segment only after the preceding one has
// finished. Keep its final frame for the boundary check, never a frame list.
function* readSources(segments){
 const seen=new Set()
 for(const [i,{path:f,offsetPs,stepPs}] of segments.entries()){
  try{
   check(typeof f==='string'&&path.isAbsolute(f)&&/\.xtd$/i.test(f),'请选择绝对路径下的 XTD 轨迹')
   const trj=f.slice(0,-4)+'.trj'
   const stamps=()=>[f,trj].map(file=>{
    const stat=fs.statSync(file,{throwIfNoEntry:false,bigint:true})
    check(stat?.isFile()&&stat.size>0n,'缺少非空 XTD 与同名 TRJ，请检查 '+file)
    return [stat.dev,stat.ino||fs.realpathSync.native(file),stat.size,stat.mtimeNs,stat.ctimeNs].join('/')
   })
   const before=stamps()
   check(!seen.has(before[1]),'同一条轨迹不能重复添加')
   seen.add(before[1])
   const topology=readTopology(f)
   const {atoms,cell,frameCount,currentFrame,xyz}=topology
   yield {path:f,offsetPs,stepPs,topology,frames:readTrj(trj,{atoms,cell,frameCount,currentFrame,xyz})}
   check(stamps().every((s,j)=>s===before[j]),'分析时原始轨迹发生变化，请等待文件写入完成后重新选择')
  }catch(error){
   error.sourceIndex=i+1
   throw error
  }
 }
}

// Also used by other consumers that need actual, ordered Cartesian frames.
// The iterator's return value is the summary, including provenance per segment.
export function* mergeFrames(sources,{count,bridges=[],cutoff,stats,onProgress}={}){
 const parts=[]
 let atoms,signature,calcium,contacts,prior,frames=0,duplicates=0
 let segment=0
 check(Array.isArray(bridges),'钙桥设置无效')
 try{
  for(const source of sources){
   segment++
   const {topology:t,path:file,offsetPs,stepPs}=source
   check(optional(offsetPs)||validTime(offsetPs),'首帧目标时间必须是非负数（ps）')
   check(optional(stepPs)||Number.isFinite(stepPs)&&stepPs>timeTol,'保存帧间隔应为正数（ps）')
   check(Number.isSafeInteger(t.atoms)&&t.atoms>0&&typeof t.signature==='string'&&t.signature,'缺少可核验的轨迹拓扑')
   if(segment===1){
    atoms=t.atoms;signature=t.signature
    contacts=createContacts(stats,t)
    if(bridges.length)calcium=createCalcium({bridges,cutoff},t)
   }else check(t.atoms===atoms&&signature===t.signature,'原子数量、身份、顺序或化学键与首段不同，拒绝拼接')
   const part={path:file,frames:0,kept:0,duplicates:0,stepPs:optional(stepPs)?null:stepPs}
   let lastRaw,gap
   for(const data of source.frames){
    const raw=data.timePs
    check(validTime(raw),'缺少有效的原始帧时间')
    check(data.xyz?.length===3*atoms&&data.cell?.length===9,'轨迹坐标或晶胞与拓扑不匹配')
    const frame=++part.frames
    if(frame===1){
     part.sourceStartPs=raw
     part.startPs=!optional(offsetPs)?offsetPs:prior&&sameTime(raw,0)?prior.timePs:raw
    }else{
     const dt=raw-lastRaw
     check(dt>timeTol,'第 '+frame+' 帧时间不递增，段内不允许重复帧')
     part.stepPs??=dt
     check(sameTime(dt,part.stepPs),'第 '+frame+' 帧间隔与本段的保存帧间隔不符')
    }
    lastRaw=raw
    const timePs=part.startPs+(raw-part.sourceStartPs)
    check(validTime(timePs),'时间超出范围')
    part.endPs=timePs
    if(frame===1&&prior){
     gap=timePs-prior.timePs
     check(gap>=-timeTol,'与前段的时间重叠，请核对轨迹顺序及本段首帧时间')
     if(sameTime(gap,0)){
      part.boundary=overlap(prior,data,calcium,contacts)
      part.duplicates=1;duplicates++
      continue
     }
    }
    if(gap>timeTol&&part.stepPs!=null){
     check(sameTime(gap,part.stepPs),'分段时间不连续，请核对起始时间、保存间隔和缺失帧')
     gap=0
    }
    part.kept++;frames++
    const item={...data,segment,frame,index:frames,sourceTimePs:raw,timePs}
    if(calcium){
     item.measurements=calcium.sample(data)
     item.labels=calcium.headers
    }
    if(contacts){
     item.contactValues=contacts.sample(data)
     item.contactLabels=contacts.headers
    }
    if(frame===1||frame===t.frameCount||frames%10===0)
     onProgress?.({segment,segments:count,frame,frames,duplicates,timePs})
    prior=item
    yield item
   }
   check(part.kept>0,'本段没有新增的轨迹帧')
   if(gap>timeTol)check(sameTime(gap,parts.at(-1).stepPs??NaN),'单帧分段无法核实时间连续性，请填写保存帧间隔')
   if(t.frameCount!=null)check(t.frameCount===part.frames,'XTD 标记的帧数与 TRJ 实际帧数不一致')
   parts.push(part)
  }
 }catch(e){
  throw Error('轨迹分段 '+(e.sourceIndex||segment||1)+' · '+e.message,{cause:e})
 }
 check(frames>0,'请至少选择一段轨迹')
 const startPs=parts[0].startPs,endPs=prior.timePs
 return {atoms,frames,duplicates,startPs,endPs,durationPs:endPs-startPs,segments:parts,calcium:calcium?.summary()??null,
  ...(contacts?{contacts:contacts.summary()}:{})}
}

export function* joinedFrames(segments,options={}){
 check(Array.isArray(segments)&&segments.length,'请至少选择一段 XTD 轨迹')
 return yield* mergeFrames(readSources(segments),{...options,count:segments.length})
}

const csvLine=row=>row.join(',')+'\r\n'
export async function analyzeSegments({segments,bridges,cutoff,stats},{outDir,onProgress}){
 check(typeof outDir==='string'&&path.isAbsolute(outDir)&&fs.lstatSync(outDir).isDirectory(),'请使用独立的轨迹分析目录')
 const files={},opened=[]
 const create=(key,name)=>{
  const dest=path.join(outDir,name)
  const fd=fs.openSync(dest,'wx')
  files[key]=dest;opened.push(fd)
  return fd
 }
 const close=()=>{while(opened.length)fs.closeSync(opened.pop())}
 const stream=joinedFrames(segments,{bridges,cutoff,stats,onProgress})
 try{
  const header=['累计帧','时间_ps','来源段','段内帧','原始时间_ps']
  const index=create('index','frame-index.csv')
  fs.writeFileSync(index,'\uFEFF'+csvLine([...header,'温度_K','势能_kcal_mol']))
  function table(key,name){
   let fd
   return (row,labels,values)=>{
    if(!values)return
    if(fd===undefined){
     fd=create(key,name)
     fs.writeFileSync(fd,'\uFEFF'+csvLine([...header,...labels]))
    }
    fs.writeFileSync(fd,csvLine([...row,...values]))
   }
  }
  const contacts=table('contacts','contacts.csv'),calcium=table('details','calcium-bridges.csv')
  for(;;){
   const {done,value:f}=stream.next()
   if(done){
    const output=create('summary','summary.json')
    fs.writeFileSync(output,JSON.stringify(f,null,2)+'\n')
    close()
    return {summary:f,files}
   }
   const row=[f.index,f.timePs,f.segment,f.frame,f.sourceTimePs]
   fs.writeFileSync(index,csvLine([...row,f.temperatureK,f.potential]))
   contacts(row,f.contactLabels,f.contactValues)
   calcium(row,f.labels,f.measurements)
  }
 }catch(error){
  close()
  for(const file of Object.values(files))fs.unlinkSync(file)
  throw error
 }finally{stream.return()}
}

import fs from 'node:fs'
import path from 'node:path'
import { assertInside } from './MS-MCP/src/config.js'
import { convergenceError, convergenceStatus } from './MS-MCP/src/observations.js'

// Job histories are reloaded while polling. Store only a short envelope per curve;
// native .xcd documents and the .pl.out frame samples remain alongside the report.
const number=s=>s!=null&&/^[-+]?(?:\d+\.?\d*|\.\d+)(?:[Ee][-+]?\d+)?$/.test(String(s).trim())&&Number.isFinite(Number(s))?Number(s):null
const fmt=x=>typeof x==='number'?String(+x.toPrecision(7)):x??'未确认'
const atom=(text,key)=>number(text.match(new RegExp('^MN_'+key+'=([^\\r\\n]+)$','m'))?.[1])
const tidy=s=>String(s||'').slice(0,96).replace(/[\x00-\x1f]/g,' ')
function load(dir,file,max=1024*1024) {
  if(!dir)return ''
  const f=assertInside(dir,path.join(dir,file))
  const st=fs.statSync(f,{throwIfNoEntry:false})
  if(!st?.isFile())return ''
  const size=Math.min(max,st.size),fd=fs.openSync(f,'r')
  try{
    const b=Buffer.alloc(size)
    return b.subarray(0,fs.readSync(fd,b,0,size,st.size-size)).toString('utf8')
  }finally{fs.closeSync(fd)}
}
function compact(pts){
  if(pts.length<=48)return pts
  const out=[pts[0]]
  for(let i=0;i<22;i++){
    const start=1+Math.floor(i*(pts.length-2)/22),end=1+Math.floor((i+1)*(pts.length-2)/22)
    let min=start,max=start
    for(let k=start+1;k<end;k++){
      if(pts[k][1]<pts[min][1])min=k
      if(pts[k][1]>pts[max][1])max=k
    }
    out.push(pts[Math.min(min,max)])
    if(min!==max)out.push(pts[Math.max(min,max)])
  }
  out.push(pts.at(-1))
  return out
}
const attr=(s,k)=>tidy(s?.match(new RegExp('\\b'+k+'="([^"]*)"'))?.[1])
function nativeCurves(doc,add,notes) {
  if(!doc||!fs.existsSync(doc))return
  let total=0
  for(const ent of fs.readdirSync(doc,{withFileTypes:true})){
    if(!ent.isFile()||!/\.xcd$/i.test(ent.name))continue
    const f=assertInside(doc,path.join(doc,ent.name))
    const size=fs.statSync(f).size
    if(size>8e6||total+size>16e6){
      if(!notes.some(s=>s.startsWith('大型')))notes.push('大型图表未预览。请打开原生项目查看。')
      continue
    }
    total+=size
    const xml=fs.readFileSync(f,'utf8')
    const axes=xml.match(/<CARTESIAN_AXES_2D\b[^>]*>/)?.[0]
    const x=attr(axes,'XLabel')||'X',y=attr(axes,'YLabel')
    for(const item of xml.matchAll(/<SERIES_2D\b([^>]*)>([\s\S]*?)<\/SERIES_2D>/g)){
      const name=attr(item[1],'Name')||y||ent.name
      const pts=[]
      for(const m of item[2].matchAll(/<POINT_2D\b[^>]*\bXY="([^,"]+),([^"]+)"/g)){
        const a=number(m[1]),b=number(m[2])
        if(a!=null&&b!=null)pts.push([a,b])
      }
      if(pts.length)add(name,x,y,pts,ent.name)
    }
  }
}
const metrics=[
  ['温度','K',/^(?:temperature|温度)$/i],
  ['势能','kcal/mol',/^(?:potential energy|势能)$/i],
  ['总能','kcal/mol',/^(?:total energy|总能)$/i],
  ['压力','GPa',/^(?:pressure|压力)$/i],
  ['密度','g/cm³',/^(?:density|密度)$/i]
]

// RunMatScript with a project can export into the project's Documents folder.
function nativeReport(native,docs){
  return load(native,'report.txt')||load(docs,'report.txt')
}
const forcefield=report=>tidy(report.match(/^[ \t]*Forcefield[ \t]*:[ \t]*([^\r\n]+)/im)?.[1])||null
// Neither Status.txt (a progress snapshot) nor the chart index counts completed iterations.
const iterations=report=>number(report.match(/^[ \t]*(?:Number of iterations performed|Iterations completed)[ \t]*:[ \t]*(\d+)[ \t]*$/im)?.[1])
const unknownCount=rows=>rows.filter(r=>r[2]==='未确认').length
function summaryFor(rows){
  const n=unknownCount(rows)
  return n?n+' 项未确认':'已读回'
}

// Old verification files remain immutable. Only fill gaps from this step's own report.
export function supplementVerification(saved,native,docs){
  if(!saved?.rows?.length||!unknownCount(saved.rows))return saved
  const report=nativeReport(native,docs)
  const values={'力场':forcefield(report),'迭代上限 / 实际迭代数':iterations(report)}
  const rows=saved.rows.map(([label,request,actual,unit])=>
    [label,request,actual==='未确认'&&Object.hasOwn(values,label)?fmt(values[label]):actual,unit])
  if(unknownCount(rows)===unknownCount(saved.rows))return saved
  return {...saved,rows,summary:summaryFor(rows),notes:[...(saved.notes||[]),'本次从 MS 原生报告补读了核验值，原始核验文件保持不变。']}
}

function inspect({request:p,task,settings={},result:r,dir,workDir,base}){
  const pack=p.kind==='pack',geom=task==='GeometryOptimization',md=task==='Dynamics'&&p.module==='Forcite'
  const name=pack?'Amorphous Cell':p.module+' · '+task
  const {jobDir}=r
  const native=jobDir?assertInside(workDir||dir,jobDir):null
  const stem=pack?'pack':p.kind==='official'?'official':String(p.module).toLowerCase()+'_'+task
  const raw=load(native,stem+'.pl.out')||String(r.scriptLog||'')
  const docs=native&&assertInside(native,path.join(native,stem+'_Files','Documents'))
  const report=nativeReport(native,docs)
  const rows=[],notes=[],plots=[]
  let block=''
  const row=(label,wanted,value,unit='')=>rows.push([label,wanted==null?'—':fmt(wanted),fmt(value),unit])
  const add=(title,xLabel,yLabel,pts,source)=>{
    if(plots.length>=12){
      if(!notes.includes('预览前 12 条曲线。完整数据见原生文件。'))notes.push('预览前 12 条曲线。完整数据见原生文件。')
      return
    }
    if(pts.length>1)plots.push({title,xLabel,yLabel,points:compact(pts),n:pts.length,source})
  }
  const failed=r.ok===false||r.status==='failed'
  if(failed)notes.push('本步未成功，已取得的数据仅供排查。')
  if(pack){
    const requested=p.components.reduce((sum,c)=>sum+c.count,0)
    const a=atom(raw,'EXPECTED_ATOMS'),actual=atom(raw,'ACTUAL_ATOMS')??number(r.atomCount)
    row('原子总数',a,actual)
    row('组分份数 / MS 分子数',requested,atom(raw,'MOLECULES'))
    notes.push('MS 的分子识别可能与配方计数不同。离子及各组分数量仍需逐种核实。')
    row('密度',p.targetDensity,atom(raw,'DENSITY'),'g/cm³')
    row('晶胞边长',p.boxLengths?.map(fmt).join(' × '),r.lengths?.map(fmt).join(' × '),'Å')
    if(a!=null&&actual!=null&&a!==actual)block='装填后原子总数与配方不符。'
  }
  if(geom){
    const state=convergenceStatus(raw)
    row('几何收敛','收敛',state===1?'已收敛':state===0?'未收敛':null)
    const frames=raw.match(/^MN_GEOMETRY_FRAMES=(\d+),(\d+),(\d+)$/m)
    if(frames)notes.push('共 '+frames[1]+' 帧，其中 '+frames[2]+' 帧未收敛，'+frames[3]+' 帧无法核实。')
    if(!failed)block=convergenceError(task,raw)
    row('迭代上限 / 实际迭代数',settings.MaxIterations,iterations(report))
  }
  if(['Energy','GeometryOptimization','Dynamics'].includes(task)&&p.module==='Forcite'){
    row('末态势能',null,atom(raw,'POTENTIAL'),'kcal/mol')
    const ff=settings.CurrentForcefield??(p.kind==='compute'?p.forcefield:null)
    row('力场',ff,forcefield(report))
  }
  if(md||geom||p.kind==='official'){
    try{nativeCurves(docs,add,notes)}catch{notes.push('原生图表读取不完整，请在 MS 中查看。')}
  }
  if(md){
    const frames=atom(raw,'FRAMES')
    const samples=[...raw.matchAll(/^MN_FRAME=([^\r\n]+)$/gm)].map(m=>m[1].split(',').map(number)).filter(a=>a.length===8&&a[0]>0&&a[0]<=frames)
    const start=samples.find(a=>a[0]===1),end=samples.find(a=>a[0]===frames)
    const step=end?.[2]>0?end[2]*1000:null
    const time=number(settings.TimeStep),steps=number(settings.NumberOfSteps)
    const done=number(report.match(/^[ \t]*(?:Steps completed|Number of steps completed|Number of steps performed)[ \t]*:[ \t]*(\d+)[ \t]*$/im)?.[1])
    row('运行步数',steps,done)
    row('步长',time,step,'fs')
    row('计划时长 / 轨迹跨度',time&&steps?time*steps/1000:null,
      end?.[1]!=null&&start?.[1]!=null?end[1]-start[1]:null,'ps')
    row('输出帧数',null,frames)
    if(settings.TrajectoryFrequency!=null)row('写帧间隔',settings.TrajectoryFrequency,null,'步')
    row('首帧时间',null,start?.[1],'ps')
    row('末帧时间',null,end?.[1],'ps')
    row('系综',settings.Ensemble3D,tidy(report.match(/^[ \t]*Ensemble[ \t]*:[ \t]*(NVE|NVT|NPT|NPH)\b/im)?.[1])||null)
    for(const [k,[title,unit,pattern]] of metrics.entries()){
      if(title!=='势能')row((k===0?'目标 / ':'')+'末帧'+title,k===0?settings.Temperature:null,end?.[k+3],unit)
      const usable=samples.filter(a=>a[k+3]!=null)
      const useTime=usable.every(a=>a[1]!=null)
      if(!plots.some(q=>pattern.test(q.title)))add(title,useTime?'时间 (ps)':'帧序号',unit,usable.map(a=>[a[useTime?1:0],a[k+3]]),'轨迹抽样')
    }
    if(steps&&done!=null&&steps!==done)block='报告完成的步数与请求不一致，请核对续算和终止原因。'
    if(done==null)notes.push('轨迹可能不含首尾步或包含续算数据，不用帧数和跨度推断完成步数。')
    if(!frames||!end||raw.includes('MN_OBSERVATION_ERROR='))notes.push('轨迹未完整核实，请检查原生 XTD 和 TRJ。')
    notes.push('末帧温度并非时间平均值。曲线仅供诊断，不能据此判断已平衡。')
  }
  if(!rows.length){
    row('运行状态','完成',failed?'失败':r.ok||r.status==='completed'?'引擎已返回':null)
    notes.push('仅核对任务返回状态，分析值与物理适用性请查看原始结果。')
  }
  if(block)notes.unshift(block)
  const summary=failed||block?'需检查':summaryFor(rows)
  const overview={name,summary,rows,plots,notes}
  const dest=assertInside(dir,path.join(dir,base+'-verification.json'))
  try{
    fs.writeFileSync(dest,JSON.stringify(overview,null,2),{flag:'wx'})
    overview.file=path.basename(dest)
  }catch{notes.push('无法另存核验文件，当前记录已保留在任务中心。')}
  return {summary,report:overview,block}
}

export function verifyStep(input){
  try{return inspect(input)}
  catch(e){
    const summary='未确认'
    const block=input.task==='GeometryOptimization'&&input.result?.ok?'无法核验几何优化收敛性，已停止后续步骤。':''
    return {summary,block,report:{name:input.task,summary,rows:[],plots:[],notes:[block||'未能读取核验数据。',tidy(e.message)]}}
  }
}

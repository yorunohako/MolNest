import fs from 'node:fs'

// The MS-MCP forcecheck writer emits unquoted, numeric ASCII rows in request order.
// Keep a single partial row plus one accumulator per requested force field.
const headers={
 Compare:'forcefield,atoms,potential_kcal_mol,RMS_force_kcal_mol_A,max_force_kcal_mol_A,max_atom_index',
 Forces:'forcefield,atom_index,element,Fx,Fy,Fz,magnitude_kcal_mol_A,threshold_kcal_mol_A,exceeds_threshold',
 Scan:'forcefield,atom_A,atom_B,distance_A,potential_kcal_mol,delta_from_start_kcal_mol'
}
const maxBytes=128*1024*1024
const maxLine=1024
const unit='kcal/mol/Å'
const fmt=n=>String(Number(n.toPrecision(8)))
function check(ok){if(!ok)throw Error('Unexpected force check report')}
function number(s){
 check(/^[+-]?(?:\d+\.?\d*|\.\d+)(?:[Ee][+-]?\d+)?$/.test(s)&&Number.isFinite(Number(s)))
 return Number(s)
}
function index(s){
 const n=number(s)
 check(Number.isSafeInteger(n)&&n>0)
 return n
}
function near(a,b,scale=1){
 return Number.isFinite(b)&&Math.abs(a-b)<=1e-10*Math.max(scale,Math.abs(a),Math.abs(b))
}

function accept(row,g,p){
 const [,a,b,c,d,e,f,h,flag]=row
 if(p.analysis==='Compare'){
   check(!g.count&&row.length===6)
   g.count=index(a)
   g.energy=number(b)
   g.rms=number(c)
   g.max=number(d)
   g.peak=index(e)
   check(g.rms>=0&&g.max>=g.rms&&g.peak<=g.count)
 }else if(p.analysis==='Forces'){
   check(row.length===9&&index(a)===g.count+1&&/^[A-Z][a-z]?$/.test(b))
   const force=number(f),threshold=number(h)
   check(force>=0&&near(force,Math.hypot(number(c),number(d),number(e))))
   check(threshold>=0&&near(threshold,p.threshold)&&flag===(force>threshold?'1':'0'))
   g.count++
   if(flag==='1')g.above++
   if(force>g.max){g.max=force;g.peak=g.count;g.element=b}
 }else{
   check(row.length===6&&index(a)===p.atomA&&index(b)===p.atomB&&g.count<=p.intervals)
   const distance=number(c),energy=number(d),delta=number(e)
   const expected=p.start+(p.end-p.start)*g.count/p.intervals
   check(distance>0&&Math.abs(distance-expected)<=1e-5+1e-12)
   if(!g.count)g.first=energy
   check(near(delta,energy-g.first,Math.max(1,Math.abs(energy),Math.abs(g.first))))
   if(!g.count||energy<g.energy){
     g.distance=distance;g.energy=energy;g.delta=delta;g.ties=1
   }else if(energy===g.energy)g.ties++
   g.count++
 }
}

function describe(g,p){
 if(p.analysis==='Scan'){
   const tie=g.ties>1?'（'+g.ties+' 个采样点并列，列出首个）':''
   return g.field+' · 原子 '+p.atomA+'–'+p.atomB+' 的 '+g.count+' 个扫描采样点中，最低势能 '+
     fmt(g.energy)+' kcal/mol，距离 '+fmt(g.distance)+' Å'+tie+'，较起点变化 '+fmt(g.delta)+' kcal/mol'
 }
 const peak='最大受力 '+fmt(g.max)+' '+unit+'（原子 '+g.peak+(g.element?' '+g.element:'')+'）'
 if(p.analysis==='Forces')return g.field+' · CSV 中 '+g.count+' 个原子有 '+g.above+' 个受力超过 '+fmt(p.threshold)+' '+unit+'，'+peak
 return g.field+' · '+g.count+' 个原子，势能 '+fmt(g.energy)+' kcal/mol，均方根受力 '+fmt(g.rms)+' '+unit+'，'+peak
}

// A diagnostic preview must never change the outcome of the underlying job.
export async function forceSummary(file,p){
 try{
   const {analysis,forcefields}=p
   check(Object.hasOwn(headers,analysis)&&Array.isArray(forcefields)&&forcefields.length>0&&forcefields.length<=16)
   check(new Set(forcefields).size===forcefields.length&&forcefields.every(s=>/^[A-Za-z][A-Za-z0-9_-]{0,63}$/.test(s)))
   const groups=forcefields.map(field=>({field,count:0,max:-1,above:0}))
   let current=0,header=false,tail=''
   const line=s=>{
     check(s.length<=maxLine)
     if(!header){
       check(s.replace(/^\uFEFF/,'')===headers[analysis])
       header=true
       return
     }
     const row=s.split(',')
     if(row[0]!==groups[current].field)current++
     check(groups[current]?.field===row[0])
     accept(row,groups[current],p)
   }
   // Stop at the byte cap even if a producer is still appending to the file.
   let bytes=0
   for await(const chunk of fs.createReadStream(file,{highWaterMark:64*1024,end:maxBytes})){
     bytes+=chunk.length
     check(bytes<=maxBytes)
     const lines=(tail+chunk.toString('utf8')).split('\n')
     tail=lines.pop()
     check(tail.length<=maxLine)
     for(const row of lines)line(row.endsWith('\r')?row.slice(0,-1):row)
   }
   if(tail)line(tail)
   const count=analysis==='Scan'?p.intervals+1:groups[0].count
   check(header&&count>0&&groups.every(g=>g.count===count))
   return groups.map(g=>describe(g,p))
 }catch{
   return ['结果数据未能核实，请核对原始 CSV。']
 }
}

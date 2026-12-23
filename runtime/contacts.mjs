import {makeMinimumImage,withinContact} from './calcium.mjs'

const check=(ok,message)=>{if(!ok)throw Error(message)}

// Validate the request before dispatch. Topology size is only known when
// opening the first trajectory, so that check stays in the worker.
export function parseStats(stats=[],atoms=Number.MAX_SAFE_INTEGER){
 check(Array.isArray(stats)&&stats.length<=1024,'通用统计最多 1024 项')
 let pairCount=0
 const reserve=n=>{
  check(n<=4096-pairCount,'通用统计合计最多 4096 个原子对，请缩小范围')
  pairCount+=n
 }
 return stats.map((s,i)=>{
  const prefix='第 '+(i+1)+' 项统计 · '
  const atom=(n,label)=>{
   check(Number.isSafeInteger(n)&&n>0,prefix+label+'应为从 1 开始的原子序号')
   check(n<=atoms,prefix+label+'序号 '+n+' 超出轨迹的 '+atoms+' 个原子')
   return n
  }
  const group=(text,label)=>{
   check(typeof text==='string'&&text.trim(),prefix+label+'至少需要一个原子')
   check(text.length<=8192,prefix+label+'最多 8192 个字符')
   const ids=new Set()
   for(const token of text.trim().split(/[\s,，、;；]+/)){
    const match=/^(\d+)(?:-(\d+))?$/.exec(token)
    check(match,prefix+label+'请填写原子序号或范围，如 2,4-6')
    const start=atom(Number(match[1]),label),end=atom(Number(match[2]??match[1]),label)
    check(start<=end,prefix+label+'范围应从小到大')
    reserve(end-start+1) // bound expansion even for very large input numbers
    for(let n=start;n<=end;n++){
     check(n!==s.center,prefix+label+'不能包含中心原子 '+n)
     check(!ids.has(n),prefix+label+'原子序号 '+n+' 重复')
     ids.add(n)
    }
   }
   return ids
  }
  const kind=s?.kind
  check(kind==='pair'||kind==='bridge',prefix+'请选择原子对或桥接类型')
  const optional=kind==='pair'&&(s.cutoff===undefined||s.cutoff==='')
  check(optional||Number.isFinite(s.cutoff)&&s.cutoff>0,prefix+'距离上限须为正数（Å）')
  const cutoff=optional?null:s.cutoff
  if(kind==='pair'){
   const a=atom(s.a,'原子 A'),b=atom(s.b,'原子 B')
   check(a!==b,prefix+'请选择两个不同的原子')
   reserve(1)
   return {kind,a,b,cutoff}
  }
  const center=atom(s.center,'中心原子')
  const left=group(s.left,'左侧'),right=group(s.right,'右侧')
  for(const n of left)check(!right.has(n),prefix+'左右组交叉，均包含原子 '+n)
  return {kind,center,left:[...left],right:[...right],cutoff}
 })
}

export function createContacts(stats,topology){
 const items=parseStats(stats,topology.atoms)
 if(!items.length)return
 const headers=[],pairs=[],byAtoms=new Map()
 let pairCount=0
 let frames=0
 const entries=items.map((item,i)=>{
  const prefix='统计'+(i+1)+'_',bridge=item.kind==='bridge'
  const a=bridge?item.center:item.a
  const targets=bridge?[...item.left,...item.right]:[item.b]
  const group=targets.map((b,k)=>{
   const side=bridge?(k<item.left.length?'左侧':'右侧'):''
   const label=prefix+side+a+'-'+b
   headers.push(label+'_Å')
   if(item.cutoff!==null)headers.push(label+'_接触')
   // Multiple cutoffs and bridges can refer to the same physical pair.
   const key=Math.min(a,b)+'/'+Math.max(a,b)
   if(!byAtoms.has(key)){
    byAtoms.set(key,pairs.length)
    pairs.push({a,b})
   }
   pairCount++
   const pair={a,b,index:byAtoms.get(key),min:Infinity,max:-Infinity,sum:0,contacts:item.cutoff===null?null:0}
   return pair
  })
  const counts=bridge?{leftCount:0,rightCount:0,bothCount:0,strictCount:0}:null
  if(bridge)for(const name of ['左侧接触','右侧接触','双侧桥接','全部接触'])headers.push(prefix+name)
  return {item,group,counts}
 })
 function probe({xyz,cell}){
  check(xyz?.length===3*topology.atoms,'轨迹坐标数与拓扑不一致')
  const distance=makeMinimumImage(cell)
  return pairs.map(({a,b})=>{
   const i=3*(a-1),j=3*(b-1)
   return distance(xyz[i]-xyz[j],xyz[i+1]-xyz[j+1],xyz[i+2]-xyz[j+2])
  })
 }
 function sample(frame){
  const distances=probe(frame),row=[]
  for(const {item,group,counts} of entries){
   let left=false,right=false,all=true
   for(let k=0;k<group.length;k++){
    const pair=group[k],d=distances[pair.index]
    pair.min=Math.min(pair.min,d);pair.max=Math.max(pair.max,d);pair.sum+=d
    row.push(d)
    if(item.cutoff===null)continue
    const hit=withinContact(d,item.cutoff,frame,pair.a,pair.b)
    row.push(+hit)
    if(hit)pair.contacts++
    if(counts){
     if(k<item.left.length)left||=hit
     else right||=hit
     all&&=hit
    }
   }
   if(counts){
    const both=left&&right
    counts.leftCount+=+left;counts.rightCount+=+right
    counts.bothCount+=+both;counts.strictCount+=+all
    row.push(+left,+right,+both,+all)
   }
  }
  frames++
  return row
 }
 function summary(){
  check(frames>0,'没有可统计的轨迹帧')
  const summarize=({sum,index,...p})=>({...p,mean:sum/frames,rate:p.contacts===null?null:p.contacts/frames})
  const results=entries.map(({item,group,counts})=>{
   if(!counts)return {...item,...summarize(group[0])}
   return {...item,...counts,leftRate:counts.leftCount/frames,rightRate:counts.rightCount/frames,
    bothRate:counts.bothCount/frames,strictRate:counts.strictCount/frames,pairs:group.map(summarize)}
  })
  return {frames,unit:'Å',pairCount,items:results,
   note:'原子按轨迹顺序从 1 编号。每帧按晶胞最短镜像计算距离。'+
    (items.some(s=>s.cutoff!==null)?'距离不超过本项上限计为接触，比例按去重后的帧数计算。':'')+
    (items.some(s=>s.kind==='bridge')?'同一帧中心与左右两侧各至少一个原子接触计为桥接，全部原子同时接触另计。':'')+
    '几何距离不能证明化学成键或自发交联。'}
 }
 return {headers,probe,sample,summary}
}

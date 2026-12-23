// Each row follows the same Ca and four ligand atoms, even if another Ca
// subsequently comes closer. Atom numbers are one-based topology positions.
const check=(ok,message)=>{if(!ok)throw Error(message)}
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2]
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]]
const norm=a=>Math.hypot(...a)
const unit=a=>{const n=norm(a);return a.map(v=>v/n)}
const wrap=(v,span)=>v-span*Math.round(v/span)

// Return the true closest periodic distance for Cartesian displacements in Å.
// Rounding fractional components separately fails in a skew cell. QR reduces
// the search to two bounded integer loops and one nearest integer on axis A.
export function makeMinimumImage(cell){
 check(cell?.length===9&&Array.from(cell).every(Number.isFinite),'晶胞需要三个有效的三维向量')
 const [ax,ay,az,bx,by,bz,cx,cy,cz]=cell
 const [a,b,c]=[[ax,ay,az],[bx,by,bz],[cx,cy,cz]].sort((u,v)=>norm(u)-norm(v))
 const av=norm(a),bv=norm(b),cv=norm(c),ab=cross(a,b)
 check(av>0&&Number.isFinite(av*bv*cv)&&Math.abs(dot(ab,c))>1e-10*av*bv*cv,'晶胞退化，无法计算周期最短距离')
 const valid=(x,y,z)=>check(Number.isFinite(x)&&Number.isFinite(y)&&Number.isFinite(z)&&
   Math.max(Math.abs(x),Math.abs(y),Math.abs(z))/av<Number.MAX_SAFE_INTEGER,'坐标无效或超出晶胞计算精度')
 if(ay===0&&az===0&&bx===0&&bz===0&&cx===0&&cy===0){
  return (x,y,z)=>{valid(x,y,z);return Math.hypot(wrap(x,ax),wrap(y,by),wrap(z,cz))}
 }
 const qa=unit(a),qc=unit(ab),qb=cross(qc,qa)
 const ba=dot(b,qa),bb=dot(b,qb),ca=dot(c,qa),cb=dot(c,qb),cc=Math.abs(dot(c,qc))
 if(dot(c,qc)<0)for(let k=0;k<3;k++)qc[k]*=-1
 return (x,y,z)=>{
  valid(x,y,z)
  const d=[x,y,z],u=dot(qa,d),v=dot(qb,d),w=dot(qc,d)
  const nc=Math.round(w/cc),nb=Math.round((v-cb*nc)/bb)
  let best=Math.hypot(wrap(u-ca*nc-ba*nb,av),v-cb*nc-bb*nb,w-cc*nc)
  // Bound work explicitly for nearly singular or numerically unusable cells.
  const lo=Math.ceil((w-best)/cc),hi=Math.floor((w+best)/cc)
  let budget=100000-(hi-lo+1)
  check(Number.isSafeInteger(lo)&&Number.isSafeInteger(hi)&&budget>=0,'晶胞过于倾斜，无法可靠核验最短距离')
  for(let k=lo;k<=hi;k++){
   const dz=w-cc*k
   if(Math.abs(dz)>=best)continue
   const r=Math.sqrt(Math.max(0,(best-dz)*(best+dz))),dv=v-cb*k
   const first=Math.ceil((dv-r)/bb),last=Math.floor((dv+r)/bb)
   budget-=Math.max(0,last-first+1)
   check(Number.isSafeInteger(first)&&Number.isSafeInteger(last)&&budget>=0,'晶胞过于倾斜，无法可靠核验最短距离')
   for(let j=first;j<=last;j++){
    const dx=wrap(u-ca*k-ba*j,av),dy=dv-bb*j
    best=Math.min(best,Math.hypot(dx,dy,dz))
   }
  }
  return best
 }
}

// Wrapping can subtract values much larger than the contact distance.
// Keep the raw distance for export. Only absorb round-off at an inclusive
// cutoff, capped at 1e-10 Å even for very large unwrapped coordinates.
export function withinContact(d,cutoff,{xyz,cell},a,b){
 if(d<=cutoff)return true
 if(d-cutoff>1e-10)return false
 const i=3*(a-1),j=3*(b-1)
 let scale=Math.max(4*cutoff,Math.abs(xyz[i]),Math.abs(xyz[i+1]),Math.abs(xyz[i+2]),
  Math.abs(xyz[j]),Math.abs(xyz[j+1]),Math.abs(xyz[j+2]))
 for(const v of cell)scale=Math.max(scale,Math.abs(v))
 return d-cutoff<=4*Number.EPSILON*scale
}

function verifyBridges(bridges,{atoms,elements,chainIds,carboxylCarbons}){
 check(Array.isArray(bridges)&&bridges.length,'请添加需要追踪的钙桥')
 check(Number.isSafeInteger(atoms)&&atoms>0&&[elements,chainIds,carboxylCarbons].every(xs=>xs?.length===atoms),
  '缺少可核对的原子、连通链或羧基信息')
 const seen=new Set()
 return bridges.map((bridge,i)=>{
  const {ca,left,right}=bridge||{}
  const prefix='第 '+(i+1)+' 座钙桥'
  const isAtom=(n,symbol)=>Number.isInteger(n)&&n>=1&&n<=atoms&&elements[n-1]===symbol
  check(isAtom(ca,'Ca'),prefix+'的钙原子编号无效或不对应 Ca，请核对从 1 开始的原子顺序')
  check([left,right].every(side=>Array.isArray(side)&&side.length===2),prefix+'的每侧应指定两个氧')
  const oxygens=[...left,...right]
  check(oxygens.every(n=>isAtom(n,'O'))&&new Set(oxygens).size===4,prefix+'需四个不同且有效的氧原子编号')
  const ligand=([a,b])=>{
   const carbon=carboxylCarbons[a-1],chain=chainIds[a-1]
   check(isAtom(carbon,'C')&&carbon===carboxylCarbons[b-1],prefix+'的 O'+a+' 和 O'+b+' 不属于同一个可识别的羧基')
   check(Number.isInteger(chain)&&chain>=1&&chain<=atoms&&chain===chainIds[b-1]&&chain===chainIds[carbon-1],
    prefix+'无法核对羧基的成键连通关系')
   return {chain,carbon}
  }
  const l=ligand(left),r=ligand(right)
  check(l.chain!==r.chain,prefix+'两侧必须来自不同的成键连通链')
  const id=[ca,Math.min(l.carbon,r.carbon),Math.max(l.carbon,r.carbon)].join('/')
  check(!seen.has(id),prefix+'与已有钙桥重复')
  seen.add(id)
  return {ca,left:[...left],right:[...right],leftChain:l.chain,rightChain:r.chain,
   leftCarbon:l.carbon,rightCarbon:r.carbon,oxygens}
 })
}

export function createCalcium({bridges,cutoff},topology){
 check(Number.isFinite(cutoff)&&cutoff>0,'请明确指定大于 0 的 Ca–O 接触阈值（Å）')
 const groups=verifyBridges(bridges,topology)
 const headers=groups.flatMap(({ca,oxygens},i)=>{
  const prefix='桥'+(i+1)+'_Ca'+ca+'_'
  return [...oxygens.map(o=>'O'+o+'_Å'),'左侧接触','右侧接触','双侧保持','四氧均接触'].map(k=>prefix+k)
 })
 const stats=groups.map(g=>({leftCount:0,rightCount:0,bothCount:0,strictCount:0,
  pairs:g.oxygens.map(o=>({o,min:Infinity,max:-Infinity,sum:0,contacts:0}))}))
 let frames=0
 const probe=({xyz,cell})=>{
  check(xyz?.length===3*topology.atoms,'钙桥轨迹坐标数与拓扑不一致')
  const distance=makeMinimumImage(cell)
  return groups.flatMap(({ca,oxygens})=>{
   const i=3*(ca-1)
   return oxygens.map(o=>{
    const j=3*(o-1)
    return distance(xyz[i]-xyz[j],xyz[i+1]-xyz[j+1],xyz[i+2]-xyz[j+2])
   })
  })
 }
 const sample=frame=>{
  const distances=probe(frame),row=[]
  for(const [i,s] of stats.entries()){
   const ds=distances.slice(4*i,4*i+4)
   const hits=ds.map((d,k)=>{
    const pair=s.pairs[k],contact=withinContact(d,cutoff,frame,groups[i].ca,pair.o)
    pair.sum+=d;pair.min=Math.min(d,pair.min);pair.max=Math.max(d,pair.max)
    if(contact)pair.contacts++
    return contact
   })
   const left=hits[0]||hits[1],right=hits[2]||hits[3]
   const both=left&&right,strict=hits.every(Boolean)
   s.leftCount+=+left;s.rightCount+=+right;s.bothCount+=+both;s.strictCount+=+strict
   row.push(...ds,+left,+right,+both,+strict)
  }
  frames++
  return row
 }
 const summary=()=>{
  check(frames>0,'没有可统计的钙桥轨迹帧')
  const pairCount=groups.length*4
  const entries=groups.map(({oxygens,...g},i)=>{
   const {pairs,...counts}=stats[i]
   return {...g,...counts,leftRate:counts.leftCount/frames,rightRate:counts.rightCount/frames,
    bothRate:counts.bothCount/frames,strictRate:counts.strictCount/frames,
    pairs:pairs.map(({sum,...p})=>({...p,mean:sum/frames,rate:p.contacts/frames}))}
  })
  return {frames,cutoff,unit:'Å',pairCount,bridges:entries,
   meanDistance:stats.reduce((n,g)=>n+g.pairs.reduce((s,p)=>s+p.sum,0),0)/(pairCount*frames),
   note:'探索性分析。编号按轨迹拓扑中的原子顺序从 1 开始。以每帧晶胞的最短镜像 Ca–O 距离不超过指定阈值为接触。固定同一钙和两侧羧基，每侧任一氧接触且同帧双侧接触计为桥保持，四氧同时接触另行统计。比例按去重后的帧数计算。受约束轨迹的保持比例不能证明自发成桥或交联率。'}
 }
 return {headers,probe,sample,summary}
}

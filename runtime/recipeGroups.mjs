import path from 'node:path'
import {createHash} from 'node:crypto'
import {trajectoryStamp} from './outputs.mjs'
import {readRecipeGraph} from './xtdTopology.mjs'
import {parseRecipe} from './MS-MCP/src/trajectoryGroups.js'

const manual='可改用原子编号或已有 MS 集合。'
const unavailable=reason=>({choices:[],signature:'',warning:reason+'。'+manual})

// Partition by the actual bonds. Neither XML order nor the order in which
// components were added to the recipe tells us where a molecule is in a box.
function fragments({elements,bonds,chainIds,formalCharges}){
 const nodes=elements.map((element,i)=>({element,formal:formalCharges[i],links:new Map()}))
 for(const [i,j,type] of bonds){
  const a=nodes[i-1],b=nodes[j-1]
  a.links.set(b,type)
  b.links.set(a,type)
 }
 const groups=new Map()
 chainIds.forEach((id,i)=>{
  if(!groups.has(id))groups.set(id,[])
  groups.get(id).push(nodes[i])
 })
 return [...groups.values()].map(nodes=>{
  const counts={}
  for(const {element} of nodes)counts[element]=(counts[element]||0)+1
  const elements=Object.keys(counts).sort()
  const formula=elements.map(e=>e+(counts[e]===1?'':counts[e])).join('')
  return {nodes,counts,elements,formula}
 })
}

// A formula match alone can substitute a constitutional isomer. Walk outwards
// from a bonded atom, trying only unused neighbors of an already mapped parent.
// Check every edge and degree. Bound ambiguous searches on highly symmetric graphs.
function sameGraph(model,actual){
 const start=model.reduce((a,b)=>a.links.size>=b.links.size?a:b)
 const parents=new Map([[start,null]])
 for(const node of parents.keys()){
  for(const other of node.links.keys())if(!parents.has(other))parents.set(other,node)
 }
 const order=[...parents.keys()],assigned=new Map(),used=new Set(),stack=[actual.values()]
 let checks=0
 while(stack.length){
  const {value:candidate,done}=stack.at(-1).next()
  if(done){
   stack.pop()
   if(stack.length){
    const previous=order[stack.length-1]
    used.delete(assigned.get(previous))
    assigned.delete(previous)
   }
   continue
  }
  if(++checks>1000000)throw Error('成键拓扑过于复杂，无法确认组分')
  const node=order[assigned.size]
  if(used.has(candidate)||node.element!==candidate.element||node.links.size!==candidate.links.size)continue
  if(node.formal!=null&&candidate.formal!=null&&node.formal!==candidate.formal)continue
  let ok=true
  for(const [other,type] of node.links){
   if(assigned.has(other)&&candidate.links.get(assigned.get(other))!==type){ok=false;break}
  }
  if(!ok)continue
  // Equal terminal atoms on this parent are interchangeable. Permuting the
  // hydrogens of each repeat unit would make a reversed chain exponential.
  if(node.links.size===1&&assigned.size&&[...parents.get(node).links.keys()].every(other=>
   other.links.size!==1||other.element!==node.element||other.formal===node.formal))stack[stack.length-1]=[].values()
  assigned.set(node,candidate)
  used.add(candidate)
  if(assigned.size===order.length)return true
  stack.push(assigned.get(parents.get(order[assigned.size])).links.keys())
 }
 return false
}

function candidate(ref,resolve,byFormula){
 const {key,hash,count}=ref
 const row={key,hash,count,name:path.basename(key).replace(/\.xsd$/i,''),formula:'',elements:[],matched:0,atoms:0,elementCounts:{}}
 try{
  if(!/\.xsd$/i.test(key))throw Error('请选择 XSD 组分')
  // Resolve through the same library boundary as inspectModel. Hash and parse
  // the very same buffer rather than reopening a potentially changed XSD.
  const graph=readRecipeGraph(resolve(key),true)
  if(graph.hash!==hash)throw Error('组分文件已变化，请重新选择')
  const molecules=fragments(graph)
  if(molecules.length!==1)throw Error('组分文件中有多个不相连的片段')
  const {formula,elements,nodes,counts}=molecules[0]
  const matches=byFormula.get(formula)||[]
  Object.assign(row,{formula,elements,matched:matches.length,atoms:matches.length*nodes.length})
  for(const e of elements)row.elementCounts[e]=matches.length*counts[e]
  if(!matches.length)throw Error('轨迹未找到该组分')
  if(matches.length!==count)throw Error('配方为 '+count+' 个，轨迹匹配 '+matches.length+' 个')
  if(!matches.every(group=>sameGraph(nodes,group.nodes)))throw Error(nodes.length===1?
   '单原子组分的形式电荷与轨迹不一致':'同式分子的成键拓扑或形式电荷与组分不一致')
  if(nodes.length===1&&(nodes[0].formal==null||matches.some(g=>g.nodes[0].formal==null)))
   row.warning='组分或轨迹缺少单原子形式电荷，形式电荷未核对'
 }catch(e){
  row.error=e.code?'无法读取配方组分，请检查文件':e.message.replace(/^XTD /,'组分 XSD ')
 }
 return row
}

export function recipeChoices(m,{resolve}){
 if(!m.components?.length)return unavailable('项目暂无配方组分')
 const source=m.research?.trajectory?.source
 if(!source)return unavailable('请先选择轨迹')
 if(typeof source!=='string'||!path.isAbsolute(source)||!/\.xtd$/i.test(source))return unavailable('请选择本机 XTD 轨迹')
 let stamp,graph
 try{
  stamp=trajectoryStamp(source)
  graph=readRecipeGraph(source)
  if(JSON.stringify(stamp)!==JSON.stringify(trajectoryStamp(source)))return unavailable('读取期间轨迹已变化，请重新选择')
 }catch(e){
  return unavailable(e.code?'请检查 XTD 和配套 TRJ 文件是否可读':e.message)
 }
 const byFormula=new Map()
 for(const group of fragments(graph)){
  if(!byFormula.has(group.formula))byFormula.set(group.formula,[])
  byFormula.get(group.formula).push(group)
 }
 const choices=m.components.map(ref=>candidate(ref,resolve,byFormula))
 const seen=new Set(),duplicate=new Set()
 for(const {formula} of choices){
  if(seen.has(formula))duplicate.add(formula)
  seen.add(formula)
 }
 for(const row of choices){
  if(row.formula&&duplicate.has(row.formula))row.error='多个组分的分子式相同，无法区分'
 }
 const warnings=choices.flatMap((c,i)=>c.error||c.warning?['第 '+(i+1)+' 项 '+c.name+' · '+(c.error||c.warning)]:[])
 // A missing second file must not silently turn two indistinguishable
 // components into one supposedly unique match.
 const missing=choices.findIndex(c=>!c.formula)
 if(missing!==-1){
  const c=choices[missing]
  const reason='配方第 '+(missing+1)+' 项 '+c.name+' 无法核对分子式，不能排除同式冲突'
  for(const row of choices)row.error??=reason
  warnings.push('请先核对缺失的分子式，以排除同式冲突')
 }
 // The selected count is checked against the saved choice separately. An unrelated
 // count mismatch should be reported without invalidating a verified selection.
 const recipe=m.components.map(c=>[c.key,c.hash]).sort()
 const signature=createHash('sha256').update(JSON.stringify([recipe,path.resolve(source),stamp,graph.hash])).digest('hex')
 if([...byFormula.keys()].some(f=>!seen.has(f)))warnings.push('轨迹含配方外的连通组分')
 return {choices,signature,stamp,sourceHash:graph.hash,...(warnings.length?{warning:warnings.join('。')+'。'+manual}:{})}
}

export function validateRecipeGroups(m,batch,deps){
 const items=batch?m.trajectoryPlan?.items:[m.research?.trajectory]
 let result
 for(const [i,item] of (items||[]).entries()){
  for(const side of ['MSD','Diffusion'].includes(item?.analysis)?['A']:['A','B']){
   if(item?.['group'+side]!=='Recipe')continue
   try{
    const selected=parseRecipe(item['selection'+side])
    result??=recipeChoices(m,deps)
    if(!result.choices.length)throw Error(result.warning)
    const choice=result.choices.find(row=>row.key===selected.key)
    if(choice?.error)throw Error(choice.name+' · '+choice.error+'。'+manual)
    if(!choice||selected.signature!==result.signature||choice.hash!==selected.hash||
       choice.formula!==selected.formula||choice.count!==selected.count||
       selected.element&&!choice.elements.includes(selected.element))throw Error('配方或轨迹已变化，请重新选择组分')
   }catch(e){
    throw Error((batch?'第 '+(i+1)+' 项 · ':'')+'分组 '+side+' · '+e.message)
   }
  }
 }
 return result
}

// Installation-specific information lives only in the active connection.
;(()=>{
 const idle={state:'idle',reason:''}
 const unknown={state:'unknown',reason:'本机帮助没有足够信息核实此项。'}
 const available={state:'available',reason:''}
 const blocked=reason=>({state:'unsupported',reason})
 const catalog=()=>typeof env==='object'&&env.available&&env.support?.tasks
 const read=(mod,name)=>catalog()?.[mod]?.[name]
 const ms=()=>env.compatibility?.version?'MS '+env.compatibility.version:'本机 MS'
 const val=x=>x===true?'Yes':x===false?'No':String(x)
 function task(mod,name){
   const t=read(mod,name)
   if(!t)return catalog()?unknown:idle
   if(t.state==='unsupported')return blocked(ms()+' · '+mod+' '+name+'。'+t.reason)
   const preset=typeof officialCatalog==='object'?officialCatalog?.[mod]?.[name]?.preset:null
   if(t.state==='available'&&!t.unknownSettings&&preset){
    for(const [key,value] of Object.entries(preset)){
     if(t.missing?.includes(key)||t.keys?.length&&!t.keys.includes(key)||t.choices?.[key]?.length&&!t.choices[key].includes(val(value)))
      return blocked(ms()+' 的 '+mod+' 帮助未列出此任务所需的预设 '+key+' = '+val(value)+'。')
    }
   }
   return t
 }
 function group(mod){
   const list=Object.keys(catalog()?.[mod]||{}).map(name=>task(mod,name))
   if(!list.length)return catalog()?unknown:idle
   if(list.every(x=>x.state==='unsupported'))return blocked(ms()+' 的帮助中未列出 MolNest 可调用的 '+mod+' 任务。')
   return list.some(x=>x.state==='available')?available:unknown
 }
 function setting(mod,name,key){
   const t=read(mod,name)
   if(!t||t.state!=='available'||t.unknownSettings)return {}
   return {default:t.defaults?.[key],choices:t.choices?.[key]}
 }
 function param(mod,name,key,v){
   const t=task(mod,name)
   if(t.state!=='available')return t
   if(t.unknownSettings)return {state:'unknown',reason:t.reason}
   if(t.missing?.includes(key)||t.keys?.length&&!t.keys.includes(key))
    return blocked(ms()+' 的 '+mod+' '+name+' 参数表没有 '+key+'。请移除该项，或连接支持它的 MS 版本。')
   const options=t.choices?.[key]
   if(v!=null&&v!==''&&options?.length&&!options.includes(val(v)))
    return blocked(ms()+' 的 '+key+' 不支持 “'+val(v)+'”。本机可选 '+options.join('、')+'。')
   return available
 }
 function problem(mod,name,settings){
   const t=task(mod,name)
   if(t.state==='unsupported')return t.reason
   const preset=typeof officialCatalog==='object'?officialCatalog?.[mod]?.[name]?.preset:null
   for(const [k,v] of Object.entries({...preset,...settings})){
    const status=param(mod,name,k,v)
    if(status.state==='unsupported')return status.reason
   }
   return ''
 }
 window.msFit={task,module:group,param,problem,setting}
})()

// Keep the overview short. A documented method may still lack settings or a required preset.
function supportOverview(){
 const matrix=env.support?.tasks
 if(!matrix||!env.available)return ''
 const groups=[],attention=[]
 let listed=0,total=0
 for(const [mod,items] of Object.entries(matrix)){
  const label=({Analysis:'Forcite 分析',DMol3:'DMol³',AmorphousCell:'分子装填',AdsorptionLocator:'位点搜索'})[mod]||mod
  const records=Object.entries(items),issues=new Map()
  const count=records.filter(([,entry])=>entry.state==='available').length
  listed+=count
  total+=records.length
  for(const [key,entry] of records){
   const info=window.msFit.task(mod,key)
   const issue=info.state==='unsupported'?'任务已禁用 · '+info.reason:
    info.state==='unknown'?'方法待核实，仍可选 · '+info.reason:
    entry.unknownSettings?'参数待核实，仍可选 · '+entry.reason:
    entry.missing?.length?'未列出的参数已禁用 · '+entry.missing.join('、'):''
   if(!issue)continue
   const name=(typeof officialTasks==='object'&&officialTasks[key])||({Construction:'分子装填',SimulatedAnnealing:'位点搜索'})[key]||key
   if(!issues.has(issue))issues.set(issue,[])
   issues.get(issue).push(name)
  }
  for(const [issue,names] of issues)attention.push(hint(label+' · '+names.join('、')+'　'+issue))
  groups.push(row(label,count+'/'+records.length+' 项'))
 }
 if(!total)return ''
 return '<details class="msSummary"><summary>本机帮助列出 '+listed+'/'+total+' 项方法</summary>'+
  (attention.length?'<div class="msAttention"><b>需关注</b>'+attention.join('')+'</div>':'')+
  '<div><b>按模块统计</b>'+hint('仅统计 MolNest 已接入的方法。方法已列出时，部分参数仍可能需要核实。')+groups.join('')+'</div></details>'
}
;(()=>{
 let target,timer,note,leave
 function hide(){
  clearTimeout(timer)
  clearTimeout(leave)
  note?.remove()
  target=note=null
 }
 function show(node,delay){
  clearTimeout(leave)
  if(target===node&&node?.dataset.msReason)return
  hide()
  if(!node?.dataset.msReason)return
  target=node
  timer=setTimeout(()=>{
   if(!node.isConnected||!node.dataset.msReason)return hide()
   const rect=node.getBoundingClientRect()
   note=document.createElement('div')
   note.setAttribute('role','tooltip')
   note.className='msReason'
   note.textContent=node.dataset.msReason
   ;(node.closest('dialog[open]')||document.body).append(note)
   const x=Math.min(innerWidth-note.offsetWidth-12,Math.max(12,rect.left+(rect.width-note.offsetWidth)/2))
   const top=rect.bottom+8
   note.style.left=x+'px'
   note.style.top=Math.max(8,top+note.offsetHeight+10<innerHeight?top:rect.top-note.offsetHeight-8)+'px'
  },delay)
 }
 const inside=node=>target?.contains(node)||note?.contains(node)
 document.addEventListener('pointerover',e=>{
  if(note?.contains(e.target)){clearTimeout(leave);return}
  const node=e.target.closest?.('[data-ms-reason]')
  if(!node)return
  // Suppress the browser popup for this hover only. Keep aria-description and any subsequent title changes.
  if(node.title){
   const title=node.title
   node.title=''
   node.addEventListener('pointerleave',()=>{if(node.getAttribute('title')==='')node.title=title},{once:true})
  }
  show(node,240)
 },true)
 document.addEventListener('pointerout',e=>{
  if(!inside(e.target)||inside(e.relatedTarget))return
  if(!note)return hide()
  leave=setTimeout(hide,180)
 },true)
 document.addEventListener('focusin',e=>show(e.target.closest?.('[data-ms-reason]'),0),true)
 document.addEventListener('focusout',e=>{if(target?.contains(e.target)&&!inside(e.relatedTarget))hide()},true)
 window.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&!e.isComposing&&note?.isConnected&&target?.isConnected){
   e.preventDefault()
   e.stopPropagation()
  }
  hide()
 },true)
 for(const event of ['scroll','resize','pointerdown','blur'])window.addEventListener(event,hide,event!=='blur')
 document.addEventListener('close',hide,true)
})()

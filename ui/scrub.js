;(()=>{
 // Project-wide cores in the workflow footer are outside step history.
 const selector='input[type=number]:is([data-flow-setting],[data-count],.field>[data-key])'
 const reduce=matchMedia('(prefers-reduced-motion: reduce)')
 const shell=document.querySelector('.shell')
 let drag,history
 // Return only a declared numeric default. Linked presets, invalid drafts and
 // unresolved defaults must never turn into explicit zeroes by accident.
 function range(input){
  if(input.validity.badInput||input.readOnly||input.disabled)return
  const {flowSetting:key,count}=input.dataset
  let value=input.valueAsNumber,min=input.min?+input.min:-Infinity,max=input.max?+input.max:Infinity
  if(count!=null)max=2147483647
  if(key){
   const id=input.closest('.flowParams')?.dataset.fpOwner
   const step=m.workflow?.steps.find(item=>String(item.id)===id)
   const spec=step&&officialCatalog?.[step.module]?.[step.task]
   if(!spec?.settings[key])return
   const d=flowParamLocal(step,key,spec.settings[key])
   if(input.value===''){
    const linked=spec.settings.Quality&&flowParamQualityLinked(step,key)
    const fallback=spec.preset?.[key]??(linked?null:d.default)
    if(fallback==null||!String(fallback).trim())return
    value=Number(fallback)
   }
   const {above,below,min:low,max:high}=flowParamBounds(d)
   if(above)min=low
   if(below)max=high
   if(!Number.isFinite(value)||flowParamProblem(key,d,value))return
   return {value,min,max,above,below,d}
  }
  if(Number.isFinite(value)&&input.validity.valid){
   if(/^adsorption\.(start|end)KPa$/.test(input.dataset.key))return {value,min,max,above:true}
   return {value,min,max}
  }
 }
 function scale(input,start){
  const {flowSetting,key,count}=input.dataset
  const name=flowSetting||key?.split('.').at(-1)
  const unit=input.parentElement.querySelector('em')?.textContent||
   (count!=null?'个':key?.startsWith('box.')?'Å':key==='density'?'g/cm³':
    input.labels?.[0]?.textContent.match(/\(([^)]+)\)/)?.[1]||'')
  let step
  if(/^(NumberOfSteps|NumSteps|(?:Num)?(?:Equilibration|Production)Steps)$/i.test(name))step=100
  else if(/^(TrajectoryFrequency|ReducedTrajectoryFrequency|DataFrequency|MaxIterations)$/.test(name))step=10
  else if(input.step!=='any')step=Number(input.step)||1
  else if(unit==='K'||name==='minAngle')step=1
  else if(unit==='GPa')step=.0001
  else if(unit==='fs'||unit==='Å'&&name!=='binWidth')step=.1
  else if(key==='density'||name==='CloseContactvdWScale'||name==='binWidth')step=.01
  else step=10**(Math.floor(Math.log10(Math.abs(start)||1))-2)
  return {unit,step,fine:input.step==='any'?step/10:1}
 }
 function decorate(input){
  if(!input.matches(selector))return
  let grip=input.nextElementSibling
  if(!grip?.matches('.mnScrub')){
   grip=document.createElement('span')
   grip.className='mnScrub'
   grip.setAttribute('aria-hidden','true')
   grip.title='左右拖动调值 · Shift 微调 · Ctrl 粗调 · Esc 取消 · 双击编辑'
   if(!input.dataset.flowSetting)input.parentElement.classList.add('mnScrubHost')
   input.after(grip)
  }
  const hidden=!range(input)
  if(grip.hidden!==hidden)grip.hidden=hidden
 }
 function setup(root){
  if(root.matches(selector))decorate(root)
  for(const el of root.querySelectorAll(selector))decorate(el)
 }
 function apply(input,value){
  input.value=value
  if(input.dataset.count!=null)input.dispatchEvent(new Event('change',{bubbles:true}))
  else {
   // A scrub is separate from any previous or subsequent typing checkpoint.
   delete input.dataset.snapshot
   input.dispatchEvent(new Event('input',{bubbles:true}))
   delete input.dataset.snapshot
  }
 }
 // Workflow controls have an existing project-level undo stack. Elsewhere
 // retain only consecutive scrubs on this mounted page, never text edits.
 function commit({input,start,value,raw}){
  if(value===start)return
  const workflow=!!input.dataset.flowSetting
  if(workflow)history=null
  else if(history?.version!==editVersion)history={undo:[],redo:[]}
  apply(input,value)
  if(!workflow&&input.isConnected){
   history.undo.push({input,before:raw,after:input.value})
   if(history.undo.length>40)history.undo.shift()
   history.redo=[]
   history.version=editVersion
  }
 }
 function replay(e){
  if(!history||!e.ctrlKey||e.altKey||busy||dialog.open||e.target!==document.body)return
  const key=e.key.toLowerCase()
  if(key!=='z'&&key!=='y')return
  const reverse=key==='z'&&!e.shiftKey
  const from=reverse?history.undo:history.redo,to=reverse?history.redo:history.undo
  const edit=from.at(-1)
  if(!edit||history.version!==editVersion||!edit.input.isConnected||edit.input.disabled||
     edit.input.value!==(reverse?edit.after:edit.before))return
  e.preventDefault()
  e.stopImmediatePropagation()
  apply(edit.input,reverse?edit.before:edit.after)
  history.version=editVersion
  to.push(from.pop())
 }
 function begin(e){
  const grip=e.target.closest('.mnScrub')
  if(!grip||drag||!e.isPrimary||e.button!==0||dialog.open||busy)return
  e.preventDefault()
  const input=grip.previousElementSibling
  document.activeElement.blur()
  if(!input.isConnected||dialog.open||busy)return
  const limits=range(input)
  if(!limits)return
  const start=limits.value
  const readout=document.createElement('div')
  readout.className='mnScrubReadout'
  readout.setAttribute('aria-hidden','true')
  readout.append(document.createElement('span'),document.createElement('small'))
  const r=grip.getBoundingClientRect()
  readout.style.left=Math.max(110,Math.min(innerWidth-110,r.x+r.width/2))+'px'
  readout.style.top=(r.top>54?r.top-43:r.bottom+9)+'px'
  grip.setPointerCapture(e.pointerId)
  drag={...limits,...scale(input,start),readout,grip,input,start,raw:input.value,
   pointer:e.pointerId,x:e.clientX,remaining:0,version:editVersion}
  grip.classList.add('active')
  document.documentElement.classList.add('mnScrubbing')
 }
 function places(n){
  const [part,exp]=String(n).split('e')
  return (part.split('.')[1]?.length||0)-Number(exp||0)
 }
 function move(e){
  if(!drag||e.pointerId!==drag.pointer)return
  const a=drag,dx=e.clientX-a.x
  if(!dx)return
  a.x=e.clientX
  const step=Number((e.shiftKey?a.fine:e.ctrlKey?a.step*10:a.step).toPrecision(6))
  const pixels=e.shiftKey&&a.fine===a.step?24:6
  if(a.pixels!==pixels){a.remaining=0;a.pixels=pixels}
  a.remaining+=dx
  const ticks=Math.trunc(a.remaining/pixels)
  if(!ticks)return
  a.remaining-=ticks*pixels
  const precision=Math.max(0,Math.min(100,Math.max(places(a.value),places(step))))
  const next=Number((a.value+ticks*step).toFixed(precision))
  if(!Number.isFinite(next))return
  // For a strict bound stop at the nearest legal tick. A coarse drag must
  // neither land on an excluded endpoint nor jump back to the start.
  const min=a.above?Math.min(a.value,Number((a.min+a.fine).toPrecision(14))):a.min
  const max=a.below?Math.max(a.value,Number((a.max-a.fine).toPrecision(14))):a.max
  const candidate=Math.min(max,Math.max(min,next))
  if(!a.d||!flowParamProblem(a.input.dataset.flowSetting,a.d,candidate))a.value=candidate
  const suffix=a.unit?' '+a.unit:''
  a.readout.firstChild.textContent=a.value+suffix
  a.readout.lastChild.textContent=(e.shiftKey?'微调':e.ctrlKey?'粗调':'步长')+' '+step
  if(!a.readout.isConnected)document.body.append(a.readout)
 }
 function finish(save=false){
  if(!drag)return
  const a=drag
  drag=null
  if(a.grip.hasPointerCapture(a.pointer))a.grip.releasePointerCapture(a.pointer)
  a.grip.classList.remove('active')
  document.documentElement.classList.remove('mnScrubbing')
  a.readout.remove()
  if(save&&!busy&&!dialog.open&&a.input.isConnected&&a.version===editVersion&&
     a.input.value===a.raw&&range(a.input)?.value===a.start)commit(a)
 }
 shell.addEventListener('pointerdown',begin)
 document.addEventListener('pointermove',move)
 document.addEventListener('pointerup',e=>{
  if(drag?.pointer!==e.pointerId)return
  move(e)
  finish(true)
 })
 for(const type of ['pointercancel','lostpointercapture'])document.addEventListener(type,e=>{
  if(drag?.pointer===e.pointerId)finish()
 })
 document.addEventListener('keydown',e=>{
  if(!drag)return replay(e)
  if(e.key==='Shift'||e.key==='Control')return
  finish()
  if(e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation()}
 },true)
 window.addEventListener('blur',()=>finish())
 document.addEventListener('visibilitychange',()=>{if(document.hidden)finish()})
 shell.addEventListener('click',e=>{
  if(e.target.closest('.mnScrub'))e.preventDefault() // suppress implicit label click
 })
 shell.addEventListener('dblclick',e=>{
  const input=e.target.closest('.mnScrub')?.previousElementSibling||e.target
  if(!input.matches(selector)||input.disabled)return
  e.preventDefault()
  input.focus({preventScroll:true})
  input.select()
 })
 // A quantity that fails validation is restored by the application's change
 // handler; check its grip after the original value is visible again.
 for(const type of ['input','change'])document.addEventListener(type,e=>{
  if(e.target.matches(selector)&&shell.contains(e.target))decorate(e.target)
 })
 // Compare summaries within the same project and page, across full redraws.
 // Animate the actual final text only, never an intermediate scientific value.
 let owner,view,previous=new Map()
 function metrics(){
  if(owner!==m||view!==page){owner=m;view=page;previous.clear();history=null}
  const next=new Map()
  function show(key,el){
   if(!el)return
   const value=el.textContent
   next.set(key,value)
   if(reduce.matches||!previous.has(key)||previous.get(key)===value||!/\d/.test(value))return
   el.classList.add('mnMetricChange')
  }
  if(page===2||page===3){
   for(const el of shell.querySelectorAll('.prop .stat>b')){
    const key=el.previousElementSibling?.textContent
    if(['总原子数','总形式电荷','组分种类'].includes(key))show(key,el)
   }
  }else if(page===4){
   show('steps',shell.querySelector('.wfTotal span:first-child b'))
   show('time',shell.querySelector('.wfTotal span:nth-child(2) b'))
   show('selected',shell.querySelector('[data-wf-time]'))
  }
  previous=next
 }
 for(const event of ['animationend','animationcancel'])shell.addEventListener(event,e=>{
  if(e.animationName==='mnMetricArrive')e.target.classList.remove('mnMetricChange')
 })
 new MutationObserver(records=>{
  if(drag&&!drag.grip.isConnected)finish()
  let changed=false
  for(const {target,addedNodes,type} of records){
   if(type==='attributes'){if(target.matches(selector))decorate(target);continue}
   if(target.matches('.content,.prop,[data-overview="totals"],[data-overview="preview"],[data-wf-time]'))changed=true
   for(const node of addedNodes){
    if(node.nodeType===1&&node.isConnected&&(node.tagName==='INPUT'||node.childElementCount))setup(node)
   }
  }
  if(changed)metrics()
 }).observe(shell,{subtree:true,childList:true,attributes:true,attributeFilter:['disabled','readonly']})
 setup(shell)
 metrics()
})()

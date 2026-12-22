// Widths are per desktop profile. The editor gets the remaining space.
// A smaller window constrains the visible layout without changing the saved preference.
const paneLayout=(()=>{
 const key='molnest.paneWidths.v1'
 const limits={nav:[180,360],steps:[156,440],inspector:[230,520]}
 const labels={nav:'调整导航栏宽度',steps:'调整计算步骤栏宽度',inspector:'调整右侧概览宽度'}
 const clamp=(x,lo,hi)=>Math.min(hi,Math.max(lo,x))
 let saved={},split=false,width=0,sizes,drag
 const handles={}
 const shell=document.querySelector('.shell')
 try{
  const data=JSON.parse(localStorage.getItem(key))
  for(const [id,[min,max]] of Object.entries(limits)){
   const n=data?.[id]
   if(Number.isFinite(n)&&n>=min&&n<=max)saved[id]=n
  }
 }catch{} // A disabled or corrupt WebView store must not prevent opening a project.
 function persist(){
  try{
   if(Object.keys(saved).length)localStorage.setItem(key,JSON.stringify(saved))
   else localStorage.removeItem(key)
  }catch{toast('栏宽已调整，本机未能保存。')}
 }
 function defaults(){
  return {nav:width<=1140?184:220,steps:clamp(width*.159,158,250),
   inspector:width<=1140?244:clamp(width*.23,250,332)}
 }
 // Reserve the same space for both outer panes on all pages.
 const editorMin=()=>width<=1140?332:364
 const centerMin=()=>editorMin()+limits.steps[0]
 function fit(preferred){
  const s={...defaults(),...preferred}
  const extra=s.nav+s.inspector+centerMin()-width
  if(extra>0){
   const navRoom=s.nav-limits.nav[0],rightRoom=s.inspector-limits.inspector[0]
   const ratio=Math.min(1,extra/(navRoom+rightRoom||1))
   s.nav-=navRoom*ratio
   s.inspector-=rightRoom*ratio
  }
  s.steps=clamp(s.steps,limits.steps[0],Math.max(limits.steps[0],width-editorMin()-s.nav-s.inspector))
  return s
 }
 function range(id,s){
  const [lo,hi]=limits[id]
  if(id==='nav')return [lo,Math.min(hi,width-s.inspector-(split?s.steps+editorMin():centerMin()))]
  if(id==='steps')return [lo,Math.min(hi,width-s.nav-s.inspector-editorMin())]
  return [lo,Math.min(hi,width-s.nav-centerMin())]
 }
 // Move one boundary. The two panes on the right trade space until a limit is reached.
 function resize(id,before,target){
  const after={...before,[id]:clamp(target,...range(id,before))}
  if(split&&id==='inspector')after.steps=clamp(before.steps+before.inspector-after.inspector,...range('steps',after))
  return after
 }
 function paint(s){
  sizes=s
  for(const [id,el] of Object.entries(handles)){
   shell.style.setProperty('--pane-'+id,s[id]+'px')
   el.hidden=id==='steps'&&!split
   if(el.hidden)continue
   const [lo,hi]=range(id,s)
   const edge=id==='nav'?0:width-(id==='steps'?s.inspector:0)
   const x=n=>Math.round(id==='nav'?n:edge-n)
   el.setAttribute('aria-valuemin',x(id==='nav'?lo:hi))
   el.setAttribute('aria-valuemax',x(id==='nav'?hi:lo))
   el.setAttribute('aria-valuenow',x(s[id]))
   el.setAttribute('aria-valuetext',Math.round(s[id])+' 像素')
  }
 }
 function commit(id,before,after,reset=false){
  // When a narrow window has already compressed a neighbour, keep its
  // visible width too. Restoring its larger preference here would move the
  // divider again on pointer-up. Window resize alone never calls commit.
  if(!reset&&Math.abs(after[id]-before[id])<.01)return
  const baseline=defaults()
  for(const name of Object.keys(limits)){
   if(name==='steps'&&!split)continue
   if((reset&&name===id)||Math.abs(after[name]-baseline[name])<.01)delete saved[name]
   else saved[name]=after[name]
  }
  persist()
  paint(fit(saved))
  layoutSelection()
 }
 function reset(id){
  const next=resize(id,sizes,defaults()[id])
  commit(id,sizes,next,true)
 }
 function start(e){
  if(drag||e.button!==0||!e.isPrimary)return
  const el=e.currentTarget
  e.preventDefault()
  el.setPointerCapture(e.pointerId)
  drag={id:el.dataset.divider,pointer:e.pointerId,x:e.clientX,before:sizes,el}
  el.classList.add('dragging')
  shell.classList.add('resizing')
 }
 function move(e){
  if(!drag||drag.pointer!==e.pointerId)return
  const {id,before,x}=drag
  const delta=(e.clientX-x)*(id==='nav'?1:-1)
  const next=resize(id,before,before[id]+delta)
  if(next[id]===sizes[id])return
  paint(next)
  layoutSelection()
 }
 function finish(accept){
  if(!drag)return
  const {id,before,el,pointer}=drag
  drag=null
  el.classList.remove('dragging')
  shell.classList.remove('resizing')
  if(el.hasPointerCapture(pointer))el.releasePointerCapture(pointer)
  if(accept&&Math.abs(sizes[id]-before[id])>.01)commit(id,before,sizes)
  else{paint(before);layoutSelection()}
 }
 function keyboard(e){
  if(drag||e.altKey||e.metaKey||e.ctrlKey)return
  const id=e.currentTarget.dataset.divider
  if(e.key==='Enter'){e.preventDefault();reset(id);return}
  const direction={ArrowLeft:-1,ArrowRight:1,Home:-Infinity,End:Infinity}[e.key]
  if(!direction)return
  e.preventDefault()
  const delta=direction*(e.shiftKey?1:8)*(id==='nav'?1:-1)
  commit(id,sizes,resize(id,sizes,sizes[id]+delta))
 }
 function mount(){
  for(const [id,label] of Object.entries(labels)){
   const el=document.createElement('div')
   handles[id]=el
   el.className='paneDivider'
   el.tabIndex=0
   el.dataset.divider=id
   el.setAttribute('role','separator')
   el.setAttribute('aria-orientation','vertical')
   el.setAttribute('aria-label',label)
   el.title=label+' · 拖动调整，双击复位'
   el.addEventListener('pointerdown',start)
   el.addEventListener('pointermove',move)
   el.addEventListener('pointerup',e=>{if(drag?.pointer===e.pointerId){move(e);finish(true)}})
   for(const type of ['pointercancel','lostpointercapture'])el.addEventListener(type,e=>{
    if(drag?.pointer===e.pointerId)finish(false)
   })
   el.addEventListener('dblclick',()=>reset(id))
   el.addEventListener('keydown',keyboard)
   shell.querySelector(id==='nav'?'.panel':'footer').before(el)
  }
  window.addEventListener('blur',()=>finish(false))
  window.addEventListener('keydown',e=>{if(drag&&e.key==='Escape'){e.preventDefault();finish(false)}})
  window.addEventListener('resize',()=>{sync(split);layoutSelection()})
 }
 function sync(next){
  if(!handles.nav)mount()
  const available=shell.clientWidth
  if(available===width&&split===next&&sizes)return
  finish(false)
  width=available
  split=next
  paint(fit(saved))
 }
 return {sync}
})()

// Widths are per desktop profile. The editor gets the remaining space.
// A smaller window constrains the visible layout without changing the saved preference.
const paneLayout=(()=>{
 const key='molnest.paneWidths.v1'
 const limits={nav:[180,360],steps:[156,440],inspector:[230,520]}
 const labels={nav:'调整导航栏宽度',steps:'调整计算步骤栏宽度',inspector:'调整右侧概览宽度'}
 const clamp=(x,lo,hi)=>Math.min(hi,Math.max(lo,x))
 // Let the browser size the two automatic columns in the viewport's own
 // layout pass. The same numbers drive the drag limits and saved widths.
 function fluid(min,vw,max){
  return {pixels:()=>clamp(width*vw/100,min,max),css:'clamp('+min+'px,'+vw+'vw,'+max+'px)'}
 }
 const auto={steps:fluid(158,15.9,250),inspector:fluid(250,23,332)}
 let saved={},split=false,width=0,sizes,drag,frame=0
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
  return {nav:width<=1140?184:220,steps:auto.steps.pixels(),
   inspector:width<=1140?244:auto.inspector.pixels()}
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
  const viewport=width===window.innerWidth
  for(const [id,el] of Object.entries(handles)){
   const responsive=viewport&&auto[id]&&saved[id]===undefined&&s[id]===auto[id].pixels()
   const name='--pane-'+id,value=responsive?auto[id].css:s[id]+'px'
   if(shell.style.getPropertyValue(name)!==value)shell.style.setProperty(name,value)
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
  stopLanding()
  const next=resize(id,sizes,defaults()[id])
  commit(id,sizes,next,true)
 }
 // A second reading position, only when it fits and is distinct from the
 // default. Both positions stay fixed for the whole gesture.
 const radius=8
 function stops(id,s){
  const [lo,hi]=range(id,s)
  const normal=defaults()[id]
  // One sixth for navigation, 2:1 editor to adjacent column, or 2:3
  // steps to overview when moving their shared boundary.
  const reading=Math.round(id==='nav'?width/6:id==='steps'?(width-s.nav-s.inspector)/3:
   split?(s.steps+s.inspector)*.6:(width-s.nav)/3)
  const targets=Math.abs(normal-reading)>2*radius?[normal,reading]:[normal]
  return targets.filter(n=>lo<=n&&n<=hi)
 }
 function stopLanding(){
  if(shell.classList.contains('paneLanding')){
   shell.classList.remove('paneLanding')
   layoutSelection()
  }
 }
 function start(e){
  if(drag||e.button!==0||!e.isPrimary)return
  stopLanding()
  const el=e.currentTarget,id=el.dataset.divider
  e.preventDefault()
  el.setPointerCapture(e.pointerId)
  drag={id,pointer:e.pointerId,x:e.clientX,before:sizes,next:sizes,el,
   stops:stops(id,sizes),last:e.clientX,time:e.timeStamp,slow:false}
  el.classList.add('dragging')
 }
 function position(alt,up=false){
  const {id,before,x,last}=drag
  const raw=before[id]+(last-x)*(id==='nav'?1:-1)
  drag.snap=false
  // Keep short adjustments free, including the first movement away from a stop.
  if(Math.abs(last-x)>radius)drag.armed=true
  if(alt||!drag.armed||!drag.slow)return resize(id,before,raw)
  for(const stop of drag.stops){
   const gap=stop-raw
   if(Math.abs(gap)>radius)continue
   // Leave the pointer in control. The pull peaks below two pixels and
   // fades to zero at the edges. Only release commits the exact width.
   drag.snap=Math.abs(gap)<=6
   const pull=.75*(1-(gap/radius)**2)**2
   return resize(id,before,up?(drag.snap?stop:raw):raw+gap*pull)
  }
  return resize(id,before,raw)
 }
 function sample(e,up=false){
  // A stationary pointerup must not turn a fast crossing into a slow one.
  if(e.clientX!==drag.last){
   const dt=Math.min(60,e.timeStamp-drag.time)
   drag.slow=Math.abs(e.clientX-drag.last)<.32*dt
   drag.last=e.clientX
   drag.time=e.timeStamp
  }
  return position(e.altKey,up)
 }
 // Apply only the latest position in each frame, even during window changes.
 // Keep the pending position on the gesture so cancellation discards it.
 function schedule(){
  if(frame)return
  frame=requestAnimationFrame(()=>{
   frame=0
   if(!drag)return
   drag.el.classList.toggle('magnetic',drag.snap)
   if(drag.next[drag.id]===sizes[drag.id])return
   paint(drag.next)
   layoutSelection()
  })
 }
 function move(e){
  if(!drag||drag.pointer!==e.pointerId)return
  drag.next=sample(e)
  schedule()
 }
 function release(){
  if(!drag)return
  const {el,pointer}=drag
  drag=null
  el.classList.remove('dragging','magnetic')
  if(el.hasPointerCapture(pointer))el.releasePointerCapture(pointer)
 }
 function finish(up){
  if(!drag)return
  // A quick release can precede the next frame or arrive past the last move.
  const {id,before}=drag
  const next=up?sample(up,true):before
  const distance=Math.abs(sizes[id]-next[id])
  const land=up&&drag.snap&&!reducedMotion.matches&&distance>.01&&distance<=radius
  release()
  if(land)shell.classList.add('paneLanding')
  if(Math.abs(next[id]-before[id])>.01)commit(id,before,next)
  else if(sizes[id]!==before[id]){paint(before);layoutSelection()}
  if(land){
   const transitions=shell.getAnimations().filter(a=>a.transitionProperty?.startsWith('--pane-'))
   Promise.allSettled(transitions.map(a=>a.finished)).then(stopLanding)
  }
 }
 function keyboard(e){
  if(drag||e.altKey||e.metaKey||e.ctrlKey)return
  const id=e.currentTarget.dataset.divider
  if(e.key==='Enter'){e.preventDefault();reset(id);return}
  const direction={ArrowLeft:-1,ArrowRight:1,Home:-Infinity,End:Infinity}[e.key]
  if(!direction)return
  e.preventDefault()
  stopLanding()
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
   el.title=label+' · 慢拖吸附，按住 Alt 自由拖动，双击复位'
   el.addEventListener('pointerdown',start)
   el.addEventListener('pointermove',move)
   el.addEventListener('pointerup',e=>{if(drag?.pointer===e.pointerId)finish(e)})
   for(const type of ['pointercancel','lostpointercapture'])el.addEventListener(type,e=>{
    if(drag?.pointer===e.pointerId)finish()
   })
   el.addEventListener('dblclick',()=>reset(id))
   el.addEventListener('keydown',keyboard)
   shell.querySelector(id==='nav'?'.panel':'footer').before(el)
  }
  window.addEventListener('blur',()=>finish())
  for(const type of ['keydown','keyup'])window.addEventListener(type,e=>{
   if(!drag||e.key!=='Alt'||e.repeat)return
   drag.next=position(e.altKey)
   schedule()
  })
  window.addEventListener('keydown',e=>{if(drag&&e.key==='Escape'){e.preventDefault();finish()}})
  // Viewport resize is already batched by the browser. Align the selection
  // immediately with responsive button geometry, before the next paint.
  window.addEventListener('resize',()=>{sync(split);layoutSelection()})
 }
 function sync(next){
  if(!handles.nav)mount()
  const available=shell.clientWidth
  if(available===width&&split===next&&sizes)return
  stopLanding()
  release()
  width=available
  split=next
  paint(fit(saved))
 }
 return {sync}
})()

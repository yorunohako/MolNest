// Capture old geometry at the edit boundary (after any confirmation). Both
// editors render synchronously. The microtask reads their final scroll offsets.
;(()=>{
 const active=new Map()
 let token=0,choice
 const dragging=()=>document.documentElement.classList.contains('mn-step-dragging')
 const enabled=()=>!document.hidden&&!dragging()&&window.mnMotion?.duration('local')>0
 function stop(){
  token++
  for(const [animation,end] of active){animation.cancel();end()}
 }
 function play(node,frames,kind='local',cleanup){
  const animation=window.mnMotion.animate(node,frames,kind)
  if(!animation){cleanup?.();return}
  const end=()=>{if(active.delete(animation))cleanup?.()}
  active.set(animation,end)
  animation.finished.then(end,end)
 }
 const reduced=matchMedia('(prefers-reduced-motion: reduce)')
 reduced.addEventListener('change',stop)
 window.addEventListener('resize',stop)
 document.addEventListener('visibilitychange',stop)
 window.addEventListener('pointerdown',e=>{
  if(active.size&&e.target.closest('.wfPick'))stop()
 },true)
 // The picker leaves the top layer before its answer is applied. Keep only
 // label geometry, scoped to this click, never a copy of the dialog or form.
 document.addEventListener('click',e=>{
  choice=null
  if(active.size)stop()
  if(!dialog.open||!enabled())return
  const label=e.target.closest('[data-wf-task]')?.querySelector('b')||
   (page===8&&e.target.closest('#yes')&&dialog.querySelector('select[data-key="task"]'))
  if(label)choice=measure(label,dialog.getBoundingClientRect())
 },true)
 function measure(node,clip){
  if(!node)return
  const box=node.getBoundingClientRect()
  if(!box.width||box.bottom<=clip.top||box.top>=clip.bottom||box.right<=clip.left||box.left>=clip.right)return
  const css=getComputedStyle(node)
  return {x:box.left+(node.tagName==='SELECT'?parseFloat(css.paddingLeft):0),
   y:box.top+box.height/2,size:parseFloat(css.fontSize)}
 }
 function title(){
  const work=document.querySelector('.work')
  const head=work?.querySelector(':scope > .wfEditor > .wfHead h1')
  if(!work)return
  const clip=work.getBoundingClientRect()
  if(head){
   const id=document.querySelector('.wfDrafts .wfCurrent')?.dataset.wfId
   const step=id&&m.workflow.steps.find(s=>s.id===id)
   return {head,point:measure(head,clip),key:step&&'wf:quick:'+step.module+':'+step.task}
  }
  const cards=work.querySelector('.wfStart')
  if(cards)return {cards:new Map([...cards.querySelectorAll('button')].map(button=>{
   const node=button.querySelector('b')
   return [button.dataset.op,{node,point:measure(node,clip)}]
  }))}
 }
 function share(previous,current,picked){
  const target=current?.head?current:current?.cards?.get(previous?.key)
  const node=target?.head||target?.node,to=target?.point
  const from=picked||(current?.head?previous?.cards?.get(current.key):previous)?.point
  if(!node||!from||!to)return
  node.classList.add('mn-travel')
  play(node,[{transform:'translate('+(from.x-to.x)+'px,'+(from.y-to.y)+'px) scale('+from.size/to.size+')'},
   {transform:'none'}],'page',()=>node.classList.remove('mn-travel'))
 }
 function visible(ta){
  const list=document.querySelector('.wfRail .wfList')
  if(!list||!!list.closest('.taRail')!==ta)return
  const rows=(ta?list:list.querySelector('.wfDrafts')).children
  const count=rows[0]?.classList.contains('wfStep')?rows.length:0
  const clip=list.getBoundingClientRect(),entries=[]
  // Heights can vary when a long calculation name wraps in a narrow pane.
  let lo=0,hi=count
  while(lo<hi){
   const mid=(lo+hi)>>1
   if(rows[mid].getBoundingClientRect().bottom<=clip.top)lo=mid+1
   else hi=mid
  }
  for(let i=lo;i<count;i++){
   const node=rows[i],box=node.getBoundingClientRect()
   if(box.top>=clip.bottom)break
   entries.push({node,box,key:ta?i:node.dataset.wfId})
  }
  return {count,entries,clip}
 }
 function exit({node,box},clip){
  // A noninteractive label survives removal. No buttons, duplicated IDs,
  // data-op attributes, listeners or focusable descendants leave the rail.
  const ghost=document.createElement('div')
  ghost.className='mn-row-exit'
  ghost.inert=true
  ghost.setAttribute('aria-hidden','true')
  const label=node.querySelector('.wfPick')
  ghost.append(label.querySelector('i').cloneNode(true),label.querySelector('span').cloneNode(true))
  Object.assign(ghost.style,{top:box.top+'px',left:box.left+'px',width:box.width+'px',height:box.height+'px',
   clipPath:'inset('+Math.max(0,clip.top-box.top)+'px 0 '+Math.max(0,box.bottom-clip.bottom)+'px 0)'})
  document.body.append(ghost)
  play(ghost,[{opacity:1,transform:'none'},{opacity:0,transform:'translateX(-10px) scale(.95)'}],'quick',()=>ghost.remove())
 }
 function move(old,next,ta,{at,remove=0,from,to,rows}){
  // Calculation IDs survive undo. Trajectory items have no persisted ID,
  // so match by the exact splice or arrow, even for identical analyses.
  const delta=next.count-old.count
  const before=new Map(old.entries.map(row=>[row.key,row]))
  // A multi-step undo can replace IDs without changing the row count.
  // Consult model IDs only when a row enters or leaves the visible range.
  const after=new Set(next.entries.map(row=>row.key))
  const oldIds=!ta&&next.entries.some(row=>!before.has(row.key))&&new Set(rows?.map(r=>r.s.id))
  const keptIds=!ta&&old.entries.some(row=>!after.has(row.key))&&new Set(m.workflow.steps.map(s=>s.id))
  for(const row of old.entries){
   if(ta?row.key>=at&&row.key<at+remove:keptIds&&!keptIds.has(row.key))exit(row,old.clip)
  }
  for(const {key,node,box} of next.entries){
   let origin=key,enter=false
   if(!ta)enter=oldIds&&!oldIds.has(key)
   else if(from!=null)origin=key===to?from:key===from?to:key
   else if(key>=at){enter=key<at+delta+remove;origin=key-delta}
   if(enter){
    play(node,[{opacity:0,transform:'translateY(-6px) scale(.97)'},{opacity:1,transform:'none'}])
    continue
   }
   const prior=before.get(origin)
   const dy=prior&&prior.box.top-box.top
   if(Math.abs(dy)>.5)play(node,[{transform:'translateY('+dy+'px)'},{transform:'none'}])
  }
 }
 function before(kind,change){
  const ta=kind==='ta'
  if(!enabled()||page!==(ta?8:4))return
  stop()
  const id=token,owner=m,picked=choice
  choice=null
  const intro=!ta&&document.querySelector('.work')?.firstElementChild?.classList.contains('wfIntro')
  const source=(change.view||intro)&&title(),old=!change.view&&visible(ta)
  queueMicrotask(()=>{
   if(id!==token||owner!==m||!enabled()||page!==(ta?8:4))return
   if(old){
    const next=visible(ta)
    if(next)move(old,next,ta,change)
   }
   if(picked||source?.cards||change.view)share(source,title(),picked)
  })
 }
 window.mnContinuity={before}
})()

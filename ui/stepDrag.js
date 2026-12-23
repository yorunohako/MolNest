// Both rails use zero-based visible draft indices. History and row controls
// are deliberately outside the drag handle.
;(()=>{
 const root=document.documentElement
 const clamp=(v,lo,hi)=>Math.max(lo,Math.min(v,hi))
 const rowsOf=list=>[...list.querySelectorAll('.wfStep')]
 const settling=new Set()
 let drag,suppress
 function current(d){
  return !busy&&!dialog.open&&d.owner===m&&d.row.isConnected&&page===d.page
 }
 function lift(d){
  d.pick.setPointerCapture(d.pointer)
  suppress=d.pointer
  const {list,from,rows}=d
  const boxes=rows.map(el=>el.getBoundingClientRect()),origin=boxes[from]
  const rail=list.getBoundingClientRect()
  // An insertion can follow a tall wrapped row. Compare possible landing
  // positions in untransformed content coordinates, independent of easing.
  d.slots=boxes.map((box,i)=>i<=from?box.top:box.bottom-origin.height)
  d.pitch=origin.height+boxes[1].top-boxes[0].bottom
  d.top=origin.top
  d.start=list.scrollTop
  d.rail=rail
  d.last=boxes.at(-1).bottom
  d.limit=clamp(Math.ceil(d.last-rail.bottom+d.start+3),0,list.scrollHeight-list.clientHeight)
  d.note=document.createElement('div')
  d.note.className='mnDropNote'
  d.note.setAttribute('role','status')
  d.note.style.top=rail.top+'px'
  d.note.style.left=clamp(rail.right+14,8,innerWidth-273)+'px'
  document.body.append(d.note)
  root.classList.add('mn-step-dragging')
  list.classList.add('mnReordering')
  d.row.classList.add('mnLift')
 }
 function preview(d,dt=0){
  const {rail,list,x,y,slots,from}=d
  const inside=x>=rail.left&&x<=rail.right&&y>=rail.top&&y<=rail.bottom
  const edge=Math.min(40,rail.height/4)
  const speed=inside?clamp((y-clamp(y,rail.top+edge,rail.bottom-edge))/edge,-1,1):0
  if(speed&&dt)list.scrollTop=clamp(list.scrollTop+speed*.65*dt,0,d.limit)
  const scroll=list.scrollTop-d.start
  const top=clamp(d.top+y-d.y0+scroll,slots[0],slots.at(-1))
  const valid=inside&&y<=d.last-scroll+6
  let to=from
  if(valid){
   while(to+1<slots.length&&top>(slots[to]+slots[to+1])/2)to++
   while(to>0&&top<(slots[to]+slots[to-1])/2)to--
  }
  if(to!==d.to||valid!==d.valid){
   d.to=to
   d.valid=valid
   d.note.textContent=!valid?'松开取消':to===from?'拖动排序 · Esc 取消':d.page===8?
    '移到第 '+(to+1)+' 项 · Esc 取消':'移到第 '+(to+1)+' 步 · 输入继承可能改变'
   d.rows.forEach((row,i)=>{
    if(i===from)return
    const shift=i>from&&i<=to?-d.pitch:i<from&&i>=to?d.pitch:0
    row.style.setProperty('--mn-shift',shift+'px')
   })
  }
  d.row.style.setProperty('--mn-shift',(top-d.top)+'px')
  return speed<0?list.scrollTop>0:speed>0&&list.scrollTop<d.limit
 }
 function frame(time){
  const d=drag
  d.frame=0
  if(!current(d))return finish()
  const elapsed=d.time?clamp(time-d.time,1,32):16
  d.time=time
  if(preview(d,elapsed))d.frame=requestAnimationFrame(frame)
 }
 function settle(d,before,moved,shadow){
  const list=document.querySelector('.wfRail .wfList')
  if(!list||page!==d.page||m!==d.owner||!moved&&d.list!==list)return
  if(!moved)list.scrollTop=d.start
  if(!mnMotion.duration('local'))return
  const rows=rowsOf(list)
  if(rows.length!==before.length)return
  if(moved)before.splice(d.to,0,...before.splice(d.from,1))
  const boxes=rows.map(row=>row.getBoundingClientRect())
  boxes.forEach((box,i)=>{
   if(box.bottom<d.rail.top||box.top>d.rail.bottom)return
   const delta=before[i]-box.top,source=i===(moved?d.to:d.from)
   if(!source&&Math.abs(delta)<.5||Math.abs(delta)>d.rail.height)return
   const start={translate:'0 '+delta+'px'}
   if(source)start.boxShadow=shadow
   const a=mnMotion.animate(rows[i],[start,{}])
   if(!a)return
   settling.add(a)
   const end=()=>settling.delete(a)
   a.finished.then(end,end)
  })
 }
 async function finish(drop=false){
  if(!drag)return
  const d=drag
  drag=null
  if(!d.note)return
  cancelAnimationFrame(d.frame)
  if(d.pick.hasPointerCapture(d.pointer))d.pick.releasePointerCapture(d.pointer)
  const commit=drop&&current(d)&&d.rows.every(el=>el.isConnected)
  if(commit)preview(d)
  d.note.remove()
  const before=d.rows.map(el=>el.getBoundingClientRect().top)
  const shadow=getComputedStyle(d.row).boxShadow
  let moved=false
  try{
   if(commit&&d.from!==d.to){
    // The workflow owns validation and the detailed source-change dialog.
    // The project remains untouched until that confirmation succeeds.
    const ui=d.page===8?trajectoryUI:flowUI
    await guard(async()=>{moved=await ui.reorder(d.from,d.to)})
   }
  }finally{
   d.row.classList.remove('mnLift')
   d.list.classList.remove('mnReordering')
   for(const row of d.rows)row.style.removeProperty('--mn-shift')
   root.classList.remove('mn-step-dragging')
   settle(d,before,moved,shadow)
  }
 }
 document.addEventListener('pointerdown',e=>{
  if(!e.isPrimary||e.button!==0||drag)return
  suppress=null
  const pick=e.target.closest('.wfStep > .wfPick')
  if(!pick||busy||dialog.open||e.pointerType==='touch'&&!e.target.closest('i'))return
  const row=pick.parentElement,list=row.closest('.wfRail .wfList')
  if(!list||page!==4&&page!==8)return
  const rows=rowsOf(list),from=rows.indexOf(row)
  if(rows.length<2||from<0)return
  for(const a of settling)a.cancel()
  drag={pointer:e.pointerId,pick,list,row,rows,from,page,owner:m,x0:e.clientX,y0:e.clientY}
 })
 document.addEventListener('pointermove',e=>{
  const d=drag
  if(d?.pointer!==e.pointerId)return
  if(!current(d)||!(e.buttons&1))return finish()
  d.x=e.clientX
  d.y=e.clientY
  if(!d.note){
   if(Math.hypot(d.x-d.x0,d.y-d.y0)<5)return
   lift(d)
  }
  if(!d.frame)d.frame=requestAnimationFrame(frame)
 })
 document.addEventListener('pointerup',e=>{
  if(drag?.pointer!==e.pointerId)return
  drag.x=e.clientX
  drag.y=e.clientY
  finish(true)
 })
 // A captured pointer can still produce a click after Esc or a cancelled
 // confirmation. Never let it pick the next row, or suppress a keyboard click.
 document.addEventListener('click',e=>{
  if(suppress!==e.pointerId||!e.detail)return
  suppress=null
  e.preventDefault()
  e.stopImmediatePropagation()
 },true)
 for(const type of ['pointercancel','lostpointercapture'])document.addEventListener(type,e=>{
  if(drag?.pointer===e.pointerId&&(type==='pointercancel'||e.target===drag.pick))finish()
 })
 document.addEventListener('scroll',e=>{
  if(drag?.note&&e.target===drag.list&&!drag.frame)drag.frame=requestAnimationFrame(frame)
 },true)
 document.addEventListener('keydown',e=>{
  if(!drag||['Control','Shift','Alt','Meta'].includes(e.key))return
  if(e.key==='Escape'){e.stopImmediatePropagation();e.preventDefault()}
  finish()
 },true)
 for(const type of ['resize','blur'])window.addEventListener(type,()=>finish())
 matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change',()=>{
  for(const a of settling)a.cancel()
 })
 document.addEventListener('visibilitychange',()=>{if(document.hidden)finish()})
})()

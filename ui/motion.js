// Shared timing and cancellation policy. A transition must never delay the next action.
;(()=>{
 const ms={quick:100,local:180,page:240}
 const easing='cubic-bezier(.2,.8,.2,1)'
 for(const [k,v] of Object.entries(ms))document.documentElement.style.setProperty('--mn-'+k,v+'ms')
 document.documentElement.style.setProperty('--mn-ease',easing)
 const duration=kind=>reducedMotion.matches||document.hidden?0:(ms[kind]??ms.local)
 const animations=new WeakMap()
 function animate(node,frames,kind='local'){
  animations.get(node)?.cancel()
  const t=duration(kind)
  if(!t||!node.isConnected)return null
  const a=node.animate(frames,{duration:t,easing})
  animations.set(node,a)
  return a
 }

 // A stationary, slightly open pen stroke. Only the short inner mark moves.
 const ring='<svg class="mnRing" aria-hidden="true" focusable="false" viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-linecap="round">'+
  '<path class="mnPencil" d="M19.4 3.45C12.6 1.55 5.1 6.3 3.58 13.05C1.64 21.8 8.3 29.1 16.12 28.74C22.9 28.46 28.38 23.48 28.62 16.33C28.84 11.43 26.43 7.08 22.84 5.24"/>'+
  '<path class="mnTrace" d="M4.24 17.8C4.67 22.52 9.15 27.68 15.42 27.94"/>'+
  '<g class="mnOrbit"><path class="mnCursor" d="M13.62 7.46Q16.65 6.53 19.84 8.14"/></g></svg>'
 const check='<svg class="mnCheck" aria-hidden="true" width="16" height="16" viewBox="0 0 16 16"><path d="M2.6 8.2 6.3 12 13.6 4.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" pathLength="1"/></svg>'
 function saveState(state){
  const label=$('header small')
  if(!label||state===label.dataset.state)return
  const icon=state==='saving'?ring:state==='dirty'?'<i class="mnUnsaved" aria-hidden="true"></i>':state==='saved'?check:''
  label.setAttribute('role','status')
  label.dataset.state=state
  label.innerHTML=({saving:'保存中',dirty:'未保存',saved:'已保存',new:'新项目'})[state]+icon
 }
 function connection(button,state){
  if(!button||button.dataset.state===state)return
  button.dataset.state=state
  button.innerHTML=state==='checking'?ring+'检测中':state==='connected'?check+'已连接':state==='failed'?'重新连接':'连接'
  button.title=state==='connected'?'重新检查 Materials Studio 连接':state==='checking'?'正在核对本机环境':'检查 Materials Studio 连接'
  if(state==='failed')animate(button,[{translate:'0'},{translate:'-2px'},{translate:'2px'},{translate:'0'}],'local')
 }
 const inactive=()=>document.documentElement.classList.toggle('mnInactive',!document.hasFocus())
 window.addEventListener('focus',inactive)
 window.addEventListener('blur',inactive)
 window.mnMotion={duration,animate,connection,saveState}

 window.mnUndoToast=(text,undo)=>{
  clearTimeout(timer)
  $('.toast')?.remove()
  const el=document.createElement('div'),message=document.createElement('span'),button=document.createElement('button')
  el.className='toast mnUndoToast'
  message.setAttribute('role','status')
  message.textContent=text
  button.type='button';button.textContent='撤销'
  button.onclick=()=>{
   if(busy||dialog.open||!el.isConnected)return
   clearTimeout(timer)
   el.remove()
   guard(async()=>{if(await undo()===false)toast('步骤已变化，无法撤销这次移除。')})
  }
  const expire=()=>{clearTimeout(timer);timer=setTimeout(()=>{if(!el.matches(':focus-within,:hover'))el.remove()},6500)}
  el.onpointerleave=el.onfocusout=expire
  el.append(message,button)
  $('main').append(el)
  animate(el,[{opacity:0,translate:'0 6px'},{opacity:1,translate:'0 0'}])
  expire()
 }
})()

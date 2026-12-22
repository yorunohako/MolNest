// Place the window controls within the existing sidebar and project toolbar.
;(()=>{
 if(!window.__TAURI_INTERNALS__||!window.__TAURI__?.core?.invoke)return
 const shell=$('.shell'),header=$('.panel header'),strip=document.createElement('div')
 strip.className='glassTitle'
 strip.setAttribute('role','group')
 strip.setAttribute('aria-label','窗口')
 const enter='M3 3h6L3 9zm10 10H7l6-6z',exit='M9 7V1l6 6zM7 9v6L1 9z'
 strip.innerHTML='<div class="windowTools">'+[
  ['close','关闭','M4 4l8 8M4 12l8-8'],
  ['minimize','最小化','M3 8h10'],
  ['toggle_fullscreen','进入全屏',enter]
 ].map(([action,label,d])=>'<button type="button" data-window="'+action+'" aria-label="'+label+'" title="'+label+'"><span><svg aria-hidden="true" width="10" height="10" viewBox="0 0 16 16"><path d="'+d+'"/></svg></span></button>').join('')+'</div>'
 strip.append($('aside .brand'))
 shell.append(strip)
 document.body.classList.add('desktopFrame')
 layoutSelection()
 const toggle=strip.querySelector('[data-window="toggle_fullscreen"]')
 let full=false,seq=0,resizeTimer
 async function act(action){
  const token=++seq
  try{
   const value=await window.__TAURI__.core.invoke('window_action',{action})
   if(token!==seq||!action.endsWith('_fullscreen'))return
   full=action==='leave_fullscreen'?false:!!value
   toggle.title=full?'退出全屏':'进入全屏'
   toggle.setAttribute('aria-label',toggle.title)
   toggle.querySelector('path').setAttribute('d',full?exit:enter)
  }catch(e){if(action!=='is_fullscreen')toast('窗口操作未完成 · '+String(e))}
 }
 for(const area of [strip,header])area.addEventListener('mousedown',e=>{
  if(e.button!==0||e.target.closest('button,.windowTools,input,textarea,select,a'))return
  e.preventDefault()
  if(!full)act(e.detail===2?'toggle_maximize':'drag')
 })
 strip.addEventListener('click',e=>{
  const action=e.target.closest('[data-window]')?.dataset.window
  if(action)act(action)
 })
 window.addEventListener('keydown',e=>{
  if(e.defaultPrevented||e.repeat||document.querySelector('dialog[open]'))return
  if(e.key==='F11'||(full&&e.key==='Escape')){
   e.preventDefault()
   act(e.key==='F11'?'toggle_fullscreen':'leave_fullscreen')
  }
 })
 const focus=()=>strip.classList.toggle('inactive',!document.hasFocus())
 window.addEventListener('focus',focus);window.addEventListener('blur',focus)
 window.addEventListener('resize',()=>{
  clearTimeout(resizeTimer)
  resizeTimer=setTimeout(()=>act('is_fullscreen'),140)
 })
 focus();act('is_fullscreen')
})()

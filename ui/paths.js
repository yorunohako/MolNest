// Keep the exact text in each row. The live job list compares freshly rendered
// cards with the mounted DOM, so decorating cards after a poll would lose focus.
;(()=>{
 const local=/^(?:[a-z]:[\\/]|\\\\[^\\/]+[\\/]|(?:personal|project|builtin|result)\/)/i
 const pathOnly=t=>typeof t==='string'&&local.test(t)&&!(/[\r\n]| · | × \d+$/.test(t))
 const prefix=/^(?:输入轨迹|MS 原生项目|任务输出) · /
 window.mnPathHint=t=>{
  if(typeof t!=='string')return
  const path=t.replace(prefix,'')
  if(!pathOnly(path))return
  const head=Array.from(t).slice(0,t.length-path.length+Math.min(9,Math.ceil(path.length/3))).join('')
  return '<p class="hint"><span class="mnPath" tabindex="0" role="button" aria-label="查看完整路径 '+esc(path)+'">'+
   '<span dir="ltr">'+esc(head)+'</span><bdi dir="ltr">'+esc(t.slice(head.length))+'</bdi></span></p>'
 }

 // Confirmations and deletion previews must keep full text and their original
 // focus order. Discard the optional hints before showModal picks a target.
 $('dialog').addEventListener('beforetoggle',e=>{
  if(e.newState!=='open')return
  close()
  for(const el of e.target.querySelectorAll('.mnPath'))el.replaceWith(el.textContent)
 })
 const targets='.mnPath,.wfSource'
 function pathOf(el){
  if(el.matches('.mnPath'))return el.textContent.replace(prefix,'')
  if(el.dataset.op==='analysisFile:source')return m.research.trajectory?.source
  if(el.dataset.op==='wf:source'){
   const id=$('.wfStep:has(.wfPick[aria-current="step"])')?.dataset.wfId
   const ref=m.workflow?.steps.find(s=>s.id===id)?.source
   return ref?.path||ref?.key
  }
 }
 // A path never becomes a shell argument. Reuse only the same job's existing
 // folder command, rechecking its live ID and path when the user activates it.
 function folderOf(el,path){
  const card=el.closest('[data-job]')
  const button=card?.querySelector('.jobFiles button[data-op^="folder:"]:enabled')
  const index=/^folder:(\d+)$/.exec(button?.dataset.op)?.[1]
  const job=jobs[index]
  if(el.isConnected&&job&&job.id===card.dataset.job&&job.jobDir===path)return button
 }

 let anchor,panel,anchorTop,showTimer,hideTimer,restoring=false
 const watch=new ResizeObserver(()=>{
  if(!anchor?.isConnected||!anchor.offsetWidth)close()
  else position()
 })
 function position(){
  const rect=anchor.getBoundingClientRect(),w=panel.offsetWidth,h=panel.offsetHeight
  anchorTop=rect.top
  const above=rect.bottom+h+14>innerHeight&&rect.top>innerHeight-rect.bottom
  panel.style.left=Math.max(8,Math.min(rect.left,innerWidth-w-8))+'px'
  panel.style.top=Math.max(8,Math.min(above?rect.top-h-5:rect.bottom+5,innerHeight-h-8))+'px'
 }
 function close(restore=false){
  clearTimeout(showTimer);clearTimeout(hideTimer)
  if(!panel)return
  const el=anchor
  watch.disconnect()
  panel.remove()
  anchor=panel=null
  if(restore&&el.isConnected){
   restoring=true
   el.focus({preventScroll:true})
   restoring=false
  }
 }
 function show(el){
  clearTimeout(showTimer);clearTimeout(hideTimer)
  if(anchor===el)return
  close()
  const path=pathOf(el)
  if(dialog.open||!el.isConnected||!pathOnly(path)||el.closest('[inert],dialog'))return
  anchor=el
  const box=panel=document.createElement('section')
  box.className='mnPathPanel'
  box.setAttribute('aria-label','完整路径')
  box.innerHTML='<div class="mnPathText"></div><div class="mnPathTools"><small role="status"></small>'+
   '<button type="button">复制路径</button>'+(folderOf(el,path)?'<button type="button">打开所在文件夹</button>':'')+'</div>'
  box.firstChild.textContent=path
  const [copyButton,folder]=box.querySelectorAll('button')
  const status=box.querySelector('small')
  copyButton.onclick=async()=>{
   try{await navigator.clipboard.writeText(path);status.textContent='已复制'}
   catch{status.textContent='复制失败，请选中文本后按 Ctrl+C'}
  }
  if(folder)folder.onclick=()=>{
   const command=folderOf(el,path)
   if(!command){status.textContent='任务已变更，请刷新';return}
   close(true)
   command.click()
  }
  document.body.append(box)
  if(box.showPopover){
   box.popover='manual'
   box.showPopover({source:el})
  }
  position()
  watch.observe(el)
 }

 const inside=el=>el&&(anchor?.contains(el)||panel?.contains(el))
 document.addEventListener('pointerover',e=>{
  if(inside(e.target)){clearTimeout(hideTimer);return}
  const el=e.target.closest(targets)
  if(!el||el.contains(e.relatedTarget)||panel?.contains(document.activeElement))return
  clearTimeout(showTimer);clearTimeout(hideTimer)
  showTimer=setTimeout(()=>show(el),240)
 })
 document.addEventListener('pointerout',e=>{
  const el=e.target.closest(targets+',.mnPathPanel')
  if(!el||el.contains(e.relatedTarget))return
  clearTimeout(showTimer)
  if(!inside(e.relatedTarget)&&!inside(document.activeElement))hideTimer=setTimeout(close,170)
 })
 document.addEventListener('focusin',e=>{
  if(restoring||panel?.contains(e.target))return
  if(e.target.matches(targets))show(e.target)
  else close()
 })
 document.addEventListener('pointerdown',e=>{if(!inside(e.target))close()})
 document.addEventListener('click',e=>{
  const el=e.target.closest('.mnPath')
  if(el)show(el)
  else if(!panel?.contains(e.target))close()
 })
 document.addEventListener('keydown',e=>{
  if(e.isComposing||e.defaultPrevented)return
  if(e.key==='Escape'&&panel){
   e.preventDefault();e.stopPropagation();close(panel.contains(document.activeElement));return
  }
  if(!e.target.matches('.mnPath')||!['Enter',' '].includes(e.key))return
  e.preventDefault();show(e.target)
  panel?.querySelector('button').focus({preventScroll:true})
 },true)
 window.addEventListener('blur',()=>close())
 window.addEventListener('resize',()=>close())
 // Tab may scroll the row into view before focusin, then notify the scroller
 // after placement. Keep that keyboard reveal until the row actually moves.
 document.addEventListener('scroll',e=>{
  if(panel&&e.target.contains(anchor)&&anchor.getBoundingClientRect().top!==anchorTop)close()
 },true)
})()

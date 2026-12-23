// Both views consume the app's read-only queue snapshot. A worker's current
// step is an ordinal, never a measure of completed work or remaining time.
;(()=>{
 function count(j){
  const total=j.totalSteps??j.batchTasks?.length
  if(!Number.isSafeInteger(total)||total<2||!Array.isArray(j.steps))return
  const done=j.steps.filter(s=>s.status==='completed').length
  if(j.steps.length>total)return
  return {done,total,label:'已完成 '+done+' / '+total+(j.batch?' 项':' 步')}
 }
 function elapsed(j){
  const s=j.elapsedSeconds
  if(Number.isFinite(s)&&s>=0)return '已运行 '+(s<60?Math.floor(s)+' 秒':Math.floor(s/60)+' 分钟')
  return ''
 }
 function meter(c){
  return '<span class="mnPulseMeter" role="progressbar" aria-label="已完成步骤" aria-valuenow="'+c.done+'" aria-valuemax="'+c.total+'" aria-valuetext="'+c.label+'"><i style="transform:scaleX('+c.done/c.total+')"></i></span>'
 }
 function progress(j){
  if(j.status!=='running')return ''
  const c=count(j)
  const time=[j.progressAt&&'最近进展 '+when(j.progressAt),elapsed(j)].filter(Boolean).join(' · ')
  return '<div class="mnProgress">'+(c?'<b>'+c.label+'</b>'+meter(c):'')+(time?'<span>'+esc(time)+'</span>':'')+'</div>'
 }
 function step(j,s,n=s.step){
  const status=stepStatus(j,s)
  const state=status==='running'&&j.alert?'alert':status||'waiting'
  return ' data-mn-step="'+esc(n)+'" data-mn-state="'+esc(state)+'"'
 }

 // Only animate a newly received check mark, never a reread of a finished job.
 function transitions(before){
  if(reducedMotion.matches)return
  for(const old of before){
   if(old.status!=='running'&&old.status!=='submitted')continue
   const card=document.querySelector('[data-job="'+CSS.escape(old.id)+'"]')
   if(!card)continue
   const seen=new Set((old.steps||[]).filter(s=>s.status==='completed').map(s=>String(s.step)))
   for(const el of card.querySelectorAll('[data-mn-state="completed"]')){
    if(seen.has(el.dataset.mnStep))continue
    el.classList.add('mnChecked')
    el.addEventListener('animationend',()=>el.classList.remove('mnChecked'),{once:true})
   }
  }
 }

 async function locate(id){
  // The task can finish while the user is clicking. Resolve by ID after
  // reading the unfiltered list, never by queue position or current status.
  const entering=go(5,true,'all'),owner=pageRead
  await entering
  if(page!==5||pageRead!==owner)return
  const card=document.querySelector('[data-job="'+CSS.escape(id)+'"]')
  if(!card)return toast('任务已不在列表中，请核对任务记录。')
  card.focus({preventScroll:true})
  card.scrollIntoView({block:'start'})
 }

 function update(rows){
  const j=rows?.find(r=>r.status==='running')||rows?.find(r=>r.status==='submitted')
  const aside=$('aside')
  if(!aside)return
  let mini=aside.querySelector('.mnMini')
  if(!j){
   if(!mini)return
   if(document.activeElement===mini)aside.querySelector('.nav.active')?.focus({preventScroll:true})
   mini.remove()
   layoutSelection()
   return
  }
  const c=count(j),state=j.alert?'待核实':statusLabels[j.status]
  const label=jobLabel(j)||jobCaption(j)
  const detail=j.alert?'查看提醒':c?.label||elapsed(j)||'进度未报告'
  const tip=[jobCaption(j),label,state,j.stage,detail,j.alert].filter(Boolean).join(' · ')
  if(!mini){
   mini=document.createElement('button')
   mini.className='mnMini'
   mini.type='button'
   mini.innerHTML='<b></b><span class="mnMiniMeta"><span></span><span></span></span><i class="mnMiniTrack"></i>'
   aside.querySelector('.nav.end').before(mini)
   layoutSelection()
  }
  const op='center:pulse:'+j.id
  if(mini.dataset.op===op&&mini.title===tip)return
  mini.dataset.op=op
  mini.dataset.mnState=j.alert?'alert':j.status
  mini.setAttribute('aria-label','在任务中心查看 · '+tip)
  mini.title=tip
  mini.querySelector('b').textContent=label
  mini.querySelector('.mnMiniMeta>span').textContent=state
  mini.querySelector('.mnMiniMeta>span:last-child').textContent=detail
  const track=mini.querySelector('.mnMiniTrack')
  if(c){
   if(!track.firstChild)track.append(document.createElement('i'))
   track.firstChild.style.transform='scaleX('+c.done/c.total+')'
  }else track.replaceChildren()
 }
 window.mnPulse={update,progress,step,transitions,locate}
})()

// Quick Look is a snapshot. No open/save, queue command, file picker or MS call.
;(()=>{
 const eye='<svg aria-hidden="true" width="17" height="17" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.55"><path d="M1.5 10Q10-3 18.5 10Q10 23 1.5 10Z"/><circle cx="10" cy="10" r="3"/></svg>'
 const label=what=>'预览'+what+'（空格）'
 const button=what=>'<button type="button" class="mnPeek" aria-haspopup="dialog" title="'+esc(label(what))+'" aria-label="'+esc(label(what))+'">'+eye+'</button>'
 window.mnPeek={button}
 const cards='[data-recent-file],[data-library-key],.table:has(>.row[title]),.wfStep[data-wf-index],.taInput,.segRow:has(.segPath)'
 const targets=cards+',[data-job],[data-run-id],.jobOutput,.arcPath'
 const title=(node,selector)=>node.querySelector(selector)?.textContent||''
 const jobFor=node=>jobs.find(j=>j.id===node.closest('[data-job]')?.dataset.job)
 const status=j=>j.batch&&j.partial?'部分完成':statusLabels[j.status]||j.status||'待核实'
 const field=(k,v)=>v!=null&&v!==''?row(k,v):''
 // These paths arrive after showModal; keep them selectable plain text.
 const locationText=path=>'<p class="hint">'+esc(path)+'</p>'

 // Do not decorate queue cards after rendering. The queue preserves unchanged
 // cards by comparing their DOM with freshly rendered markup on every poll.
 function attach(node){
  if(node.querySelector('.mnPeek'))return
  if(node.matches('.taInput')&&!m.research.trajectory?.source)return
  node.tabIndex=-1
  if(node.matches('[data-library-key]')){
   // Reuse the icon column, keeping all library actions aligned at narrow widths.
   const icon=node.querySelector(':scope>svg')
   if(!icon)return
   const el=document.createElement('span')
   el.className='mnPeek'
   el.setAttribute('role','button')
   el.setAttribute('aria-haspopup','dialog')
   el.title=label(nameOf(node.dataset.libraryKey))
   el.setAttribute('aria-label',el.title)
   el.tabIndex=0
   el.innerHTML=eye
   icon.replaceWith(el)
   return
  }
  const host=node.querySelector(':scope>.row,:scope>.segLine')||node
  const name=node.dataset.recentFile?base(node.dataset.recentFile):node.matches('.wfStep')?'第 '+(+node.dataset.wfIndex+1)+' 步':
   node.matches('.table')?'组分':'轨迹'
  host.insertAdjacentHTML('beforeend',button(name))
 }
 const mount=node=>{
  if(node.nodeType!==1||!node.isConnected||node.matches('.mnPeek'))return
  if(node.matches(cards))attach(node)
  if(node.childElementCount)node.querySelectorAll(cards).forEach(attach)
 }
 mount($('.shell'))
 new MutationObserver(changes=>{
  for(const change of changes)change.addedNodes.forEach(mount)
 }).observe($('.shell'),{childList:true,subtree:true})

 async function recent(f){
  const v=await rpc('peek',{kind:'recent',file:f})
  return field('项目',v.name)+field('研究目标',v.goal)+row('装填设置',v.forcefield+' · '+v.quality)+
   '<h3>已保存配方 · '+esc(v.count)+' 种</h3>'+
   v.components.map(c=>row(nameOf(c.key),'× '+c.count)).join('')+
   (v.count>v.components.length?hint('仅显示前 '+v.components.length+' 种'):'')+
   '<h3>本机任务记录 · 最多 3 条</h3>'+v.records.map(j=>row(jobLabel(j),(['completed','failed','cancelled'].includes(j.status)?status(j):'上次记录为'+status(j)+'，请到任务中心核实')+' · '+when(j.submittedAt))).join('')+
   (v.partial?hint('只读到部分记录，请在任务中心核对。'):v.records.length?'':hint('未找到按项目标识或路径匹配的记录。'))+locationText(f)
 }
 async function component(key,ref){
  const v=await rpc('peek',{kind:'component',key})
  if(ref&&v.hash!==ref.hash)return warn('库文件已更改，无法确认配方中的结构。')+locationText(key)
  const q=Number.isFinite(v.charge)?Number(v.charge.toFixed(6))+' e':'未确认'
  return field('分子式',v.formula)+row('原子数',v.atoms)+row('净形式电荷',q)+
   row('结构',v.periodic?'周期结构':'非周期结构')+
   (ref?row('配方数量',ref.count)+row('合计原子数',ref.count*v.atoms):'')+locationText(key)
 }
 async function trajectory(path){
  const v=await rpc('peek',{kind:'trajectory',path})
  const verified=Number.isFinite(v.startPs)&&Number.isFinite(v.endPs)
  return row('原子数',v.atoms)+row(verified?'已核对帧数':'XTD 标注帧数',v.frames)+
   (verified?row('轨迹时间',v.startPs+' – '+v.endPs+' ps')+row('时间跨度',Number((v.endPs-v.startPs).toPrecision(9))+' ps'):
    hint('轨迹时间未核对。'+(v.issue||'')))+locationText(path)
 }
 function step(i,id){
  const list=flowUI.fork().workflow.steps,s=list[i]
  if(!s||s.id!==id)throw Error('步骤已变化，请刷新后重新选择。')
  const src=s.source,upstream=src?.step&&list.findIndex(a=>a.id===src.step)
  const source=src?.path||src?.key||(src?.step?(upstream>=0?'第 '+(upstream+1)+' 步':'指定上游 · 待核对'):'待指定')
  const settings=Object.entries(s.settings)
  return row('模块',s.module)+row('输入来源',source)+row('核心数',m.cores)+
   '<h3>显式参数 · '+settings.length+' 项</h3>'+settings.map(([k,v])=>{
    const {label,unit}=flowParamMeta(s,k,officialCatalog[s.module][s.task].settings[k])
    return row(label||k,String(v)+(unit?' '+unit:''))
   }).join('')+hint('未列出的参数由任务预设或 MS 决定。')
 }
 function job(j){
  return row('项目',jobCaption(j))+row('记录状态',status(j))+field('提交时间',when(j.submittedAt))+
   field('当前阶段',j.stage)+field('摘要',j.summary)+field('核心数',j.cores)+
   (j.steps||[]).map((s,i)=>row((i+1)+' · '+jobLabel(s),statusLabels[stepStatus(j,s)]||s.status||'待核实')).join('')+
   (j.error?warn(j.error):'')+(j.reviewReasons||[]).map(warn).join('')+
   field('输出',j.outputDocument)+field('结果目录',j.jobDir)
 }
 function describe(node){
  const {recentFile,libraryKey,wfIndex,runId}=node.dataset
  if(recentFile)return [base(recentFile),()=>recent(recentFile)]
  if(wfIndex!=null)return ['第 '+(+wfIndex+1)+' 步 · '+title(node,'.wfPick b'),()=>step(+wfIndex,node.dataset.wfId)]
  const key=libraryKey||node.querySelector(':scope>.row[title]')?.title
  if(key){
   const ref=libraryKey?null:m.components.find(c=>c.key===key)
   return [nameOf(key),()=>component(key,ref)]
  }
  let path
  if(node.matches('.taInput'))path=m.research.trajectory?.source
  if(node.matches('.segRow'))path=title(node,'.segPath')
  if(node.matches('.arcPath')){
   const op=node.querySelector('[data-op^="archive:copy:"]')?.dataset.op.split(':')
   const entry=op&&m.archive?.records[+op[2]]?.files[+op[3]]
   if(entry?.type==='trajectory')path=entry.path
  }
  const j=runId?projectRuns.find(r=>r.id===runId):jobFor(node)
  if(j&&node.matches('.jobOutput')){
   const op=node.querySelector('[data-op^="outputUse:"]')?.dataset.op.split(':')
   const out=op&&op[1]===j.id&&j.outputs?.[+op[2]]
   if(out?.type==='trajectory')path=out.path
  }
  if(path)return [base(path),()=>trajectory(path)]
  if(j)return [jobLabel(j),()=>job(j)]
 }
 function show(node){
  if(!node||busy||dialog.open||node.closest('[inert]'))return false
  const preview=describe(node)
  if(!preview)return false
  const [name,read]=preview
  ask('预览 · '+name,'<section class="mnPreview" aria-live="polite">正在读取…</section>','关闭','')
  const body=dialog.querySelector('.mnPreview')
  // A closed or superseded preview cannot replace the next dialog's contents.
  Promise.resolve().then(read).catch(e=>warn(e.message||String(e))).then(html=>{
   if(dialog.open&&body.isConnected)body.innerHTML=html
  })
  return true
 }
 document.addEventListener('click',e=>{
  const button=e.target.closest('.mnPeek')
  if(button)show(button.closest(targets))
 })
 document.addEventListener('keydown',e=>{
  if(e.defaultPrevented||e.isComposing||e.repeat||e.altKey||e.ctrlKey||e.metaKey||e.shiftKey||dialog.open)return
  if(e.target.matches('.mnPeek[role=button]')&&['Enter',' '].includes(e.key)){
   e.preventDefault();e.target.click();return
  }
  if(e.key!==' '||e.target.isContentEditable||
    e.target.closest('input,textarea,select,button,summary,a,[role],dialog,[contenteditable],audio,video'))return
  const focus=e.target.closest(targets)
  const hover=e.target===document.body&&document.querySelector(':hover:not(:has(:hover))')?.closest(targets)
  if(show(focus||hover))e.preventDefault()
 })
})()

// A trajectory is shared by the list. Keep the active item in research.trajectory
// so the original single-analysis route and projects work without conversion.
const trajectoryUI=(()=>{
 const limit=64
 const catalog=()=>definitions.catalog.trajectory.items
 const titleOf=id=>catalog()[id][0]
 const index=()=>m.trajectoryPlan?.active??0
 const source=()=>m.research.trajectory?.source
 const allowed=data=>window.trajectoryIssue?.(data)||''
 const hasB=id=>catalog()[id][1].includes('selectionB')
 const numeric=id=>catalog()[id][1].filter(k=>!k.startsWith('selection'))
 function clean(data={}){
  const analysis=data.analysis||'RDF'
  if(!Object.hasOwn(catalog(),analysis))throw Error('未知轨迹分析 '+analysis)
  const item={analysis}
  for(const k of catalog()[analysis][1]){
   if(data[k]!=null)item[k]=data[k]
   const mode='group'+k.slice(-1)
   if(k.startsWith('selection')&&data[mode]!=null)item[mode]=data[mode]
  }
  return item
 }
 function items(){
  const active=clean(m.research.trajectory)
  return m.trajectoryPlan?m.trajectoryPlan.items.map((v,i)=>i===index()?active:clean(v)):[active]
 }
 function sync(){
  const data=m.research.trajectory
  if(!data)return
  const item=clean(data)
  // Legacy single-task projects keep their inactive tab values. They are
  // filtered by clean()/researchArgs when copied, displayed or submitted.
  if(m.trajectoryPlan)m.research.trajectory={...item,source:data.source}
  if(m.trajectoryPlan?.items.length)m.trajectoryPlan.items[index()]=item
  const el=$('.taRail .wfCurrent .wfPick')
  if(el){
   el.querySelector('small').textContent=pair(item)
   el.title=details(item)
  }
 }
 function restore(path,list,active=0){
  if(list.length>limit||!Number.isInteger(active)||active<0||active>=Math.max(1,list.length))throw Error('请检查分析项数量和位置')
  const rows=list.map(clean)
  m.trajectoryPlan={items:rows,active}
  m.research.trajectory={...rows[active],source:path}
  changed()
 }
 let activePicker,editing
 // Only carry the check across a synchronous editor action. Navigation,
 // opening a project, saving and selecting a file all use ordinary draw().
 function edit(focus){
  const list=$('.taRail .wfList').scrollTop,overview=$('.taOverview').scrollTop,top=$('.work').scrollTop
  editing=activePicker?.state
  try{draw(false)}finally{editing=undefined}
  $('.taRail .wfList').scrollTop=list
  $('.taOverview').scrollTop=overview
  $('.work').scrollTop=top
  const target=focus&&$(focus)
  target?.focus({preventScroll:true})
  if(target?.closest('.taRail'))target.closest('.wfStep')?.scrollIntoView({block:'nearest'})
 }
 function update(list,active=0,focus,change){
  if(change)window.mnContinuity?.before('ta',change)
  restore(source(),list,active)
  edit(focus||(list.length?'.taRail .wfCurrent .wfPick':'[data-op="ta:add"]'))
 }
 function side(data,k,full=false){
  const {kind,label,fieldName}=trajectoryGroup(data,'selection'+k)
  const arg=data['selection'+k]
  if(kind==='Recipe')return recipeLabel(arg,!full)
  if(fieldName)return (full?label+' · ':'')+(arg||'待填写')
  return full?label:label.split(' · ')[0]
 }
 function pair(data){
  const left=side(data,'A')
  if(!hasB(data.analysis)||left==='全体系'&&side(data,'B')==='全体系')return left
  return left+' / '+side(data,'B')
 }
 function details(data){
  const lines=['A　'+side(data,'A',true)]
  if(hasB(data.analysis))lines.push('B　'+side(data,'B',true))
  for(const k of numeric(data.analysis)){
   const [name,value]=definitions.fields[k]
   lines.push(name+'　'+(data[k]??value))
  }
  return lines.join('\n')
 }
 function summary(list){
  return '<div class="taReview">'+hint('共用轨迹 · '+source()+'\n按列表顺序独立分析 · '+m.cores+' 核 · 每项单独输出 STD')+
    list.map((item,i)=>'<section><b>'+(i+1)+' · '+esc(titleOf(item.analysis))+'</b>'+hint(details(item))+'</section>').join('')+'</div>'
 }
 function rowItem(item,i,list){
  const selected=i===index(),reason=allowed(item),name=titleOf(item.analysis)
  const remove='移除第 '+(i+1)+' 项 · '+name
  return '<div class="wfStep'+(selected?' wfCurrent':'')+'" data-ta-index="'+i+'">'+
   '<button class="wfPick" data-op="ta:pick:'+i+'" '+(selected?'aria-current="step"':'')+' title="'+esc(reason||details(item))+'">'+
   '<i class="'+(reason?'wfAlert':'')+'">'+(reason?'!':i+1)+'</i><span><b>'+esc(name)+'</b><small>'+esc(pair(item))+'</small></span></button>'+
   '<button class="wfRemove" data-op="ta:remove:'+i+'" aria-label="'+esc(remove)+'" title="'+esc(remove)+'"><svg aria-hidden="true" width="11" height="11" viewBox="0 0 16 16"><circle cx="8" cy="8" r="8" fill="currentColor"/><path d="M4 8h8" stroke="white" stroke-width="2.2" stroke-linecap="round"/></svg></button>'+
   '<div>'+['up','down'].map((op,k)=>'<button aria-label="'+(k?'下移':'上移')+'第 '+(i+1)+' 项" data-op="ta:'+op+':'+i+'" '+((k?i===list.length-1:!i)?'disabled':'')+'>'+ic(9,15)+'</button>').join('')+'</div></div>'
 }
 function rail(list){
  return '<section class="wfRail taRail" aria-label="分析列表"><div class="wfRailTitle"><h2>分析列表</h2><small>'+list.length+'</small></div>'+
   '<div class="wfAdd">'+btn('ta:add','＋ 添加','soft',list.length>=limit)+btn('ta:combo',ic(1,14)+'组合','soft',list.length>=limit)+'</div>'+
   '<div class="wfList">'+(list.map(rowItem).join('')||hint('添加单项或组合分析。'))+'</div></section>'
 }
 function overview(list){
  const issues=list.map((item,i)=>{const reason=allowed(item);return reason?btn('ta:pick:'+i,'第 '+(i+1)+' 项 · '+esc(reason),'wfIssue'):''}).join('')
  const types=Object.keys(catalog()).map(k=>[k,list.filter(item=>item.analysis===k).length]).filter(([,count])=>count)
  return '<section class="wfInspector taOverview"><div class="wfOverview"><h2>分析概览</h2>'+
   '<div class="wfTotal"><span><b>'+list.length+'</b> 项分析</span><span>依次运行</span></div>'+
   (list.length?'<div class="wfCard">'+types.map(([k,n])=>row(titleOf(k),n+' 项')).join('')+'</div>':'')+
   hint('全部运行时共用一条轨迹，结果归入一条任务记录。')+
   issues+'<div data-ta-recipe-issues></div>'+
   '<h3>运行设置</h3>'+field('cores','CPU 核心数',m.cores,'number','min=1 max=256')+
   (list.length>1?select('logMode','日志方式',m.logMode,logOpts):'')+
   row('输出文件','STD')+hint(outputLocation())+
   fold('使用说明',hint('选择 XTD 后自动查找同名 TRJ。随项目保存绝对路径，迁移项目后请重新选择。提交前检查文件、参数和磁盘空间，实际匹配的原子数见任务日志。')+
    hint('自动识别需要有完整化学键的 P1 轨迹。按分子式会匹配全部同式组分，区分时请用原子编号或已有 MS 集合。')+
    (list.some(item=>item.analysis==='HydrogenBonds')?hint('A-B unique 是两组间的去重数。随后三列依次是仅 A 供氢、仅 B 供氢和同时匹配两个方向的数量。全体系模式保留 MS 总数。'):'')+
    hint('请结合研究目标检查采样长度和统计区间。'))+'</div></section>'
 }
 function view(tabs,settings){
  const {data,analysis,label,note}=analysisPage(),list=items(),n=list.length
  const segmentsButton=btn('goto:13','分段轨迹'+ic(9,13),'taSegments')
  const editor=n?
   '<div class="wfHead row"><div><h1>'+esc(label)+'</h1><small>轨迹分析　/　第 '+(index()+1)+' 项</small></div>'+
   '<div class="wfTools">'+btn('ta:copy','复制','',n>=limit)+btn('ta:remove:'+index(),'移除')+'<span class="sep"></span>'+segmentsButton+'</div></div>'+
   '<div class="taInput"><button class="wfSource" data-op="analysisFile:source" title="'+esc(data.source||'选择轨迹文件')+'">'+ic(3,23)+
   '<span><small>'+(n>1?'共用轨迹':'输入轨迹')+' · XTD + TRJ</small><b>'+esc(data.source?base(data.source):'选择 XTD，自动查找同名 TRJ')+'</b></span>'+(data.source?'更换':'选择')+'</button>'+btn('taHistory','项目轨迹','soft')+'</div>'+
   tabs+hint(note)+'<h3>分组与参数</h3>'+groupingHelp(analysis)+'<div class="analysisFields">'+settings+'</div>':
   '<div class="wfIntro">'+bar('<h1>添加轨迹分析</h1>','<div class="wfTools">'+segmentsButton+'</div>')+hint(source()?'已选轨迹 · '+base(source()):'选择一种分析，或批量组合多项分析。')+
   bar(btn('ta:add','＋ 添加分析','primary'),btn('ta:combo','组合分析','soft'))+'</div>'
  return ['<div class="wfEditor taEditor">'+editor+'</div>',rail(list)+overview(list),
   btn('runAnalysis',n>1?'运行本项':'检查并提交',n>1?'soft':'primary',!data.source||!n)+
   (n>1?btn('runAnalysisAll','检查并运行全部 · '+n+' 项','primary',!data.source||list.some(allowed)):'')]
 }

 async function add(list){
  const available=Object.keys(catalog()).filter(analysis=>!allowed({analysis}))
  if(!available.length)throw Error('当前没有可添加的轨迹分析。请检查 MS 连接。')
  const result=await ask('添加分析',select('task','分析类型',available[0],available.map(k=>[k,titleOf(k)]))+
   hint('新分析使用同一条轨迹。如需沿用分组和参数，请选择「复制」。'),'添加')
  if(result)update([...list,{analysis:result.task}],list.length,null,{at:list.length})
 }
 // Each nonempty line in an A range is a group; commas stay inside that group.
 function argField(key,mode,arg=''){
  if(mode==='Recipe')return recipeUI.field(key,arg)
  const [label,fieldName,example]=definitions.groupModes[mode]
  const multiline=key==='A'&&mode==='Range'
  const attrs='data-ta-arg class="val" aria-label="'+esc(label+' '+key)+'" placeholder="'+esc(multiline?'每行一组，例如 1,5,9,13':example)+'"'
  if(!fieldName)return ''
  return multiline?'<textarea '+attrs+' rows="2">'+esc(arg)+'</textarea>':'<input '+attrs+' value="'+esc(arg)+'">'
 }
 function groupEditor(key,mode,arg=''){
  const options=groupOptions(mode).map(([id,name])=>
   '<option value="'+id+'"'+(id===mode?' selected':'')+'>'+esc(name)+'</option>').join('')
  return '<select class="val" data-ta-mode aria-label="分组 '+key+'">'+options+'</select>'+argField(key,mode,arg)
 }
 function groupA(mode='Range',arg=''){
  return '<div class="taGroupRow"><div data-ta-group="A">'+groupEditor('A',mode,arg)+'</div>'+
    '<button type="button" data-ta-delete aria-label="移除此分组">移除</button></div>'
 }
 function comboItem(id,current){
  const reason=allowed({analysis:id}),on=!reason&&hasB(id)
  const use=current?.analysis===id, B=current&&hasB(current.analysis)?trajectoryGroup(current,'selectionB'):null
  const previous=B?.kind&&B.kind!=='All'
  const mode=previous?B.kind:'Range'
  const fields=numeric(id).map(k=>{
   const [name,v,min,max]=definitions.fields[k]
   return field(k,name,use?current[k]??v:v,'number','required min="'+min+'" max="'+max+'" step="any"')
  }).join('')
  return '<section data-ta-task="'+id+'" title="'+esc(reason)+'"><label><input type="checkbox" '+(on?'checked ':'')+(reason?'disabled':'')+' value="'+id+'">'+esc(titleOf(id))+'</label>'+
   (hasB(id)?'<div data-ta-group="B">'+groupEditor('B',mode,previous?current.selectionB:'')+'</div>':'<small>仅使用分组 A</small>')+
   (fields?'<details><summary>参数</summary><div>'+fields+'</div></details>':'')+'</section>'
 }
 function readGroup(host){
  const mode=host.querySelector('select').value
  if(mode==='Recipe'){
   const side=host.dataset.taGroup
   return [{['group'+side]:mode,['selection'+side]:recipeUI.read(host)}]
  }
  const field=host.querySelector('[data-ta-arg]')
  const parts=field?field.value.split(/\r?\n/).map(v=>v.trim()).filter(Boolean):['']
  if(!parts.length)throw Error('请填写分组 '+host.dataset.taGroup+' 的'+definitions.groupModes[mode][1])
  if(parts.length>limit)throw Error('最多可添加 '+limit+' 项分析')
  const side=host.dataset.taGroup
  return parts.map(text=>({['group'+side]:mode,...(field?{['selection'+side]:text}:{})}))
 }
 function compose(root,existing){
  const groups=[...root.querySelectorAll('[data-ta-group="A"]')].flatMap(readGroup)
  const checked=root.querySelectorAll('[data-ta-task] input[type=checkbox]:checked')
  if(!checked.length)throw Error('请至少选择一种分析')
  if(existing+groups.length*checked.length>limit)throw Error('列表最多容纳 '+limit+' 项分析，请减少分组或分析种类')
  const rows=[]
  for(const box of checked){
   const section=box.closest('section')
   const analysis=box.value
   const B=hasB(analysis)?readGroup(section.querySelector('[data-ta-group="B"]'))[0]:{}
   const params={}
   for(const el of section.querySelectorAll('[type=number]')){
    if(!el.checkValidity())throw Error('请检查'+titleOf(analysis)+'的'+definitions.fields[el.dataset.key][0])
    params[el.dataset.key]=el.valueAsNumber
   }
   if(params.binWidth>params.cutoff)throw Error(titleOf(analysis)+'的分箱宽度不能大于截断距离')
   for(const A of groups){
    if(hasB(analysis)&&(A.groupA==='All')!==(B.groupB==='All'))throw Error(titleOf(analysis)+'的 A、B 须同时分组或均选全体系')
    const item={analysis,...A,...B,...params},issue=allowed(item)
    if(issue)throw Error(titleOf(analysis)+' · '+issue)
    rows.push(item)
   }
  }
  return rows
 }
 async function combo(list){
  const current=list[index()],A=current&&trajectoryGroup(current,'selectionA')
  const use=A?.kind&&A.kind!=='All'
  const empty=list.length===1&&!m.trajectoryPlan&&Object.keys(current).length===1&&current.analysis==='RDF'
  const body='<div class="taCombo"><div class="taCaption"><b>分组 A</b>'+
   (list.length&&!empty?'<label class="taReplace"><input type="checkbox" data-ta-replace>替换当前第 '+(index()+1)+' 项</label>':'')+
   '<button data-ta-more class="soft">＋ 添加分组</button></div>'+
   hint('按原子编号时，每行一组，组内用逗号分隔。每组与下面勾选的分析分别组合。')+
   '<div role="status" class="taRecipeNote"></div>'+
   '<div class="taGroups">'+groupA(use?A.kind:'Range',use?current.selectionA:'')+'</div>'+
   '<div class="taColumns"><b>分析类型</b><b>分组 B</b></div>'+
   ['RDF','Coordination','HydrogenBonds','MSD','Diffusion'].map(id=>comboItem(id,current)).join('')+
   '</div>'
  const answer=ask('组合分析',body,'添加到列表')
  const root=dialog.querySelector('.taCombo'),groups=root.querySelector('.taGroups')
  const confirm=dialog.querySelector('#yes'),status=document.createElement('div')
  status.className='taCount'
  status.setAttribute('role','status')
  confirm.parentElement.prepend(status)
  let entries,replace
  const picker=recipeUI.attach(root,preview,activePicker.state)
  function preview(){
   picker.refresh()
   replace=empty||!!root.querySelector('[data-ta-replace]:checked')
   const keep=list.length-Number(replace)
   for(const button of groups.querySelectorAll('[data-ta-delete]'))button.hidden=groups.childElementCount===1
   root.querySelector('[data-ta-more]').disabled=groups.childElementCount>=limit
   for(const section of root.querySelectorAll('section')){
    const enabled=section.querySelector('[type=checkbox]').checked
    for(const el of section.querySelectorAll('select,input:not([type=checkbox])'))el.disabled=!enabled||!!el.closest('.taRecipe[aria-busy]')
    section.querySelector('details')?.toggleAttribute('hidden',!enabled)
   }
   try{
    entries=compose(root,keep)
    status.textContent=(keep?'保留 '+keep+' 项 · ':'')+'组合后共 '+(keep+entries.length)+' 项'
    confirm.disabled=false
    confirm.textContent=(replace&&!empty?'替换为 ':'添加 ')+entries.length+' 项'
   }catch(e){
    status.textContent=e.message
    confirm.textContent='添加到列表'
    confirm.disabled=true
   }
  }
  root.addEventListener('input',e=>{
   if(e.composedPath().some(el=>el.hasAttribute?.('data-recipe-side')))return
   const select=e.target.closest('[data-ta-mode]')
   if(select){
    const host=select.closest('[data-ta-group]')
    select.nextElementSibling?.remove()
    select.insertAdjacentHTML('afterend',argField(host.dataset.taGroup,select.value))
   }
   preview()
  })
  root.addEventListener('click',e=>{
   if(e.target.closest('[data-ta-more]')){
    groups.insertAdjacentHTML('beforeend',groupA())
    groups.lastElementChild.querySelector('textarea').focus()
   }else if(e.target.closest('[data-ta-delete]')&&groups.childElementCount>1)e.target.closest('.taGroupRow').remove()
   else return
   preview()
  })
  preview()
  root.querySelector('[data-ta-group="A"] [data-ta-arg]')?.focus({preventScroll:true})
  if(!await answer)return
  const position=replace?index():list.length
  list.splice(position,Number(replace),...entries)
  update(list,position,null,{at:position,remove:Number(replace)})
 }

 function reorder(from,to,arrow=false){
  if(page!==8)return
  const list=items(),picked=list[index()]
  if(!Number.isInteger(from)||!Number.isInteger(to)||!list[from]||!list[to]||from===to)return
  list.splice(to,0,...list.splice(from,1))
  const op=to>from?'down':'up'
  const focus=!arrow||to===0||to===list.length-1?'pick':op
  update(list,list.indexOf(picked),'[data-op="ta:'+focus+':'+to+'"]',arrow?{from,to}:null)
  return true
 }
 function action(op){
  if(page!==8)return
  const [key,arg]=op.split(':'),i=Number(arg),list=items(),active=index()
  if(key==='combo')return combo(list)
  if(key==='add')return add(list)
  if(key==='copy'&&list[active]){
   list.splice(active+1,0,{...list[active]})
   return update(list,active+1,null,{at:active+1})
  }
  if(!list[i])return
  if(key==='pick'&&i!==active)return update(list,i)
  if(key==='up'||key==='down')return reorder(i,i+(key==='up'?-1:1),true)
  if(key==='remove'){
   const owner=m,path=source(),legacy=!m.trajectoryPlan,original=m.research.trajectory
   const [removed]=list.splice(i,1)
   const focus=list.length?'[data-op="ta:pick:'+Math.min(i,list.length-1)+'"]':null
   update(list,i<active?active-1:Math.max(0,Math.min(active,list.length-1)),focus,{at:i,remove:1})
   const remaining=m.trajectoryPlan
   window.mnUndoToast?.('已移除第 '+(i+1)+' 项 · '+titleOf(removed.analysis),()=>{
    if(page!==8||owner!==m||remaining!==m.trajectoryPlan||path!==source())return false
    if(legacy){
     // Old single-item projects can also contain inactive tab settings.
     window.mnContinuity?.before('ta',{at:i})
     delete m.trajectoryPlan
     if(original)m.research.trajectory=original
     else delete m.research.trajectory
     changed()
     edit('.taRail .wfCurrent .wfPick')
     return true
    }
    const live=items()
    live.splice(i,0,removed)
    update(live,active,null,{at:i})
    return true
   })
  }
 }
 window.addEventListener('focus',()=>{
  if(activePicker&&page===8&&(!busy||dialog.open&&dialog.querySelector('.taCombo')))activePicker.recheck()
 })
 // Generating a question refreshes the library without remounting the page.
 // Drop stale choices before describing them or checking a submission.
 function reviewPicker(){
  if(!activePicker.state.current())draw(false)
  return activePicker
 }
 function recipeIssue(item){
  const picker=reviewPicker()
  // Questions have no server-side preflight. Hide expired selections while
  // the shared lookup checks for changes at the original file path.
  if(picker.state.expired())picker.recheck()
  return picker.issue(clean(item))
 }
 function check(batch){
  const picker=reviewPicker()
  for(const [i,item] of items().entries()){
   if(!batch&&i!==index())continue
   const reason=allowed(item)||picker.issue(item)
   if(reason)throw Error((batch?'第 '+(i+1)+' 项 · ':'')+reason)
  }
 }
 function mountGroups(){
  const root=$('.taEditor'),run=$('[data-op="runAnalysis"]'),all=$('[data-op="runAnalysisAll"]')
  const pair=root.querySelector('[data-ta-pair]')
  const notify=$('[data-ta-recipe-issues]')
  const picker=activePicker=recipeUI.attach(root,(side,value)=>{
   if(side){
    m.research.trajectory['selection'+side]=value
    sync()
    changed()
   }
   validate()
  },editing)
  function validate(){
   const list=items(),current=list[index()]
   const reasons=list.map(picker.issue)
   if(pair)pair.textContent=allowed(current)
   if(!run.dataset.msReason)run.disabled=!source()||!current||!!allowed(current)||!!reasons[index()]
   if(all)all.disabled=!source()||list.some(allowed)||reasons.some(Boolean)
   notify.innerHTML=picker.state.pending?hint('正在核对配方和轨迹…'):
    reasons.map((reason,i)=>reason?btn('ta:pick:'+i,'第 '+(i+1)+' 项 · '+esc(reason),'wfIssue'):'').join('')
  }
  picker.refresh(items().some(i=>i.groupA==='Recipe'||i.groupB==='Recipe'))
  validate()
 }
 function mount(){
  const rail=$('.taRail')
  mountGroups()
  if(!editing)rail.querySelector('.wfCurrent')?.scrollIntoView({block:'nearest'})
 }
 function leave(){activePicker=undefined}
 return {items,sync,action,reorder,restore,view,summary,mount,check,recipeIssue,edit,leave}
})()

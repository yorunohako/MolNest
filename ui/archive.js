// Only references to external results live in the project. Keep the display
// state separate so sorting, expanding and filtering can never mark it dirty.
const archiveUI=(()=>{
 const labels={completed:'已完成',unconverged:'未收敛',failed:'失败',unknown:'待核实',running:'运行中',unavailable:'来源缺失'}
 const kinds={structure:'结构',trajectory:'轨迹',project:'MS 项目',report:'报告',log:'日志',other:'文件'}
 const states=new WeakMap()
 function view(){
  if(!states.has(m))states.set(m,{open:null,filter:'all',limit:15,expanded:new Set()})
  return states.get(m)
 }
 const expanded=()=>view().open??(page===5)
 const status=r=>r.unavailable?'unavailable':Object.hasOwn(labels,r.status)?r.status:'unknown'
 const records=()=>m.archive?.records||[]
 const norm=p=>String(p||'').replaceAll('/','\\').replace(/\\+$/,'').toLowerCase()
 const text=t=>Array.isArray(t)?t.map(text).join(' · '):t&&typeof t==='object'?JSON.stringify(t):String(t??'')
 const name=r=>r.name||r.task||base(r.dir||'')||'外部记录'
 const badge=r=>'<span class="arcBadge" data-state="'+status(r)+'">'+labels[status(r)]+'</span>'
 const control=(op,label,cl='')=>btn('archive:'+op,label,cl)
 const canUse=(r,f)=>(status(r)==='completed'||(r.standalone===true&&status(r)==='unknown'))&&['structure','trajectory'].includes(f?.type)&&!!f.path
 function meta(r){
  const dt=Date.parse(r.at)
  const time=Number.isFinite(dt)?new Date(dt).toLocaleString('zh-CN',{hour12:false}):''
  const duration=Number.isFinite(r.durationPs)&&r.durationPs>0?r.durationPs+' ps':''
  return [...new Set([r.module,r.task,r.ensemble,duration,time].filter(Boolean))].join(' · ')
 }
 function pathRow(r,i,f,j){
  const op=i+':'+j
  const companion=f.type==='trajectory'&&/\.xtd$/i.test(f.path)?f.path.replace(/\.xtd$/i,'.trj'):
   f.type==='project'&&/\.stp$/i.test(f.path)?f.path.replace(/\.stp$/i,'_Files'):''
  const use=canUse(r,f)?control('use:'+op,f.type==='trajectory'?'使用轨迹':'使用结构','soft'):''
  const label=kinds[f.type]&&f.label&&f.label!==kinds[f.type]?kinds[f.type]+' · '+f.label:f.label||kinds[f.type]||'文件'
  return '<div class="arcPath"><div><b>'+esc(label)+'</b><div>'+esc(f.path)+'</div>'+
   (companion?'<div>配套'+(f.type==='project'?'目录':'轨迹')+'　'+esc(companion)+'</div>':'')+'</div>'+
   '<div class="arcActions">'+control('copy:'+op,'复制路径')+control('reveal:'+op,'所在文件夹')+use+'</div></div>'
 }
 function details(r,i,byId){
  const prev=byId.get(r.retryOf)
  const retry=r.retryOf?'<p>重试自 '+esc(prev?name(prev):r.retryOf)+'</p>':''
  const evidence=text(r.evidence)
  const reason=r.unavailable?warn('未找到对应的外部记录。保留上次核对的资料，来源恢复前无法用作输入。'):''
  const rank={structure:1,trajectory:2,project:3,report:4,log:5,other:6}
  const items=(r.files||[]).map((f,j)=>({f,j})).filter(x=>x.f?.path)
  items.sort((a,b)=>(rank[a.f.type]||7)-(rank[b.f.type]||7))
  const visible=items.length>5?Math.max(3,items.filter(x=>rank[x.f.type]<=3).length):items.length
  const paths=items.map(({f,j})=>pathRow(r,i,f,j))
  const files=paths.slice(0,visible).join('')+(paths.length>visible?
   '<details class="arcExtra"><summary>更多报告与原始文件（'+(paths.length-visible)+'）</summary>'+paths.slice(visible).join('')+'</details>':'')
  const dir=r.dir?pathRow(r,i,{path:r.dir,label:'来源目录'},-1):''
  const summary=text(r.summary)
  return '<div class="arcDetail">'+reason+retry+(summary&&!meta(r).includes(summary)?'<p>'+esc(summary)+'</p>':'')+
   '<p><b>'+(r.unavailable?'上次状态 · '+esc(labels[r.status]||labels.unknown):'判定依据')+'</b>　'+esc(evidence||'缺少可确认状态的证据')+'</p>'+
   (status(r)==='unknown'?hint('当前状态未经确认。使用前请自行核对原始文件。'):'')+dir+files+
   '<div class="arcActions">'+control('unlink:'+i,'解除关联','arcUnlink')+'</div></div>'
 }
 function item(r,i,byId){
  const open=view().expanded.has(r.id)
  const description=meta(r)
  return '<div class="arcRecord"><button class="arcHeading" data-op="archive:toggle:'+i+'" aria-expanded="'+open+'">'+
   '<span class="arcLabel">'+esc(name(r))+(description?'<small>'+esc(description)+'</small>':'')+'</span>'+badge(r)+'</button>'+
   (open?details(r,i,byId):'')+'</div>'
 }
 function list(rows){
  const v=view(),byId=new Map(),counts=new Map()
  rows.forEach(r=>{byId.set(r.id,r);counts.set(status(r),(counts.get(status(r))||0)+1)})
  if(!counts.has(v.filter))v.filter='all'
  const filters=[['all','全部'],...Object.entries(labels).filter(([key])=>counts.has(key))]
  const choices=filters.map(([key,label])=>'<button data-op="archive:filter:'+key+'" aria-pressed="'+(key===v.filter)+'">'+
   label+' '+(counts.get(key)||rows.length)+'</button>').join('')
  const matches=rows.map((r,i)=>[r,i]).filter(([r])=>v.filter==='all'||status(r)===v.filter)
  const more=matches.length>v.limit?control('more','显示更多（剩余 '+(matches.length-v.limit)+'）','arcMore'):''
  return '<div class="arcFilters" role="group" aria-label="按外部记录状态筛选">'+choices+'</div>'+
   matches.slice(0,v.limit).map(([r,i])=>item(r,i,byId)).join('')+more
 }
 function panel(){
  const rows=records(),v=view(),missing=rows.filter(r=>r.unavailable).length
  const done=rows.filter(r=>status(r)==='completed').length
  const title='外部记录 · 只读'
  const heading=rows.length?'<button class="arcHeading" aria-expanded="'+expanded()+'" data-op="archive:open">'+title+'（'+rows.length+'）</button>':'<strong>'+title+'</strong>'
  return '<section class="mnArchive" aria-label="'+title+'"><div class="arcTop">'+heading+'<div class="arcActions">'+
   control('directory','关联目录','soft')+control('file','选择文件','soft')+(rows.length?control('refresh','刷新来源'):'')+'</div></div>'+
   hint(rows.length?'已完成 '+done+' 条。外部记录不进入本机队列，点击「刷新来源」核对变化。':'关联 MS 或 MS-MCP 的原始结果。只保存引用，不会加入队列或改动原件。')+
   (missing?'<p class="arcMissing">'+missing+' 条记录未找到来源，已保留上次资料。</p>':'')+
   (rows.length&&expanded()?list(rows):'')+'</section>'
 }

 function entryDiff(old,r){
  if(!old)return '新增'
  if(r.unavailable)return '来源缺失 · 保留上次资料'
  if(old.unavailable)return '来源已恢复'
  if(old.status!==r.status)return '状态变更'
  if(norm(old.dir)!==norm(r.dir))return '来源变更'
  return '资料变更'
 }
 function snapshot(r){
  return '<span>'+esc([labels[status(r)],meta(r),text(r.evidence),r.dir].filter(Boolean).join(' · '))+'</span>'
 }
 function changedFiles(old,r){
  if(!old||r.unavailable)return ''
  const before=new Map((old.files||[]).map(f=>[norm(f.path),f]))
  const changes=[]
  for(const f of r.files||[]){
   const key=norm(f.path),prev=before.get(key)
   if(!prev)changes.push('新增 '+f.path)
   else {
    if(JSON.stringify(prev.stamp,ordered)!==JSON.stringify(f.stamp,ordered))changes.push('变更 '+f.path)
    if(JSON.stringify(prev.trjStamp,ordered)!==JSON.stringify(f.trjStamp,ordered))changes.push('配套轨迹变更 '+base(f.path))
   }
   before.delete(key)
  }
  for(const f of before.values())changes.push('移除 '+f.path)
  return changes.length?'<span>'+esc(changes.join(' · '))+'</span>':''
 }
 function previewRow({old,r},i,refresh){
  const detail=old&&!r.unavailable?'<span>原记录</span>'+snapshot(old)+'<span>本次扫描</span>':''
  return '<label class="arcChoice"><input type="checkbox" data-arc-check="'+i+'"'+(!old&&!refresh?' checked':'')+'>'+
   '<span><b>'+entryDiff(old,r)+'　'+esc(name(r))+'</b>'+detail+snapshot(r)+changedFiles(old,r)+'</span></label>'
 }
 async function review(changes,warnings,refresh){
  const alerts=warnings.length?'<details class="arcAlerts"'+(warnings.length<=3?' open':'')+'><summary>扫描提示（'+warnings.length+'）</summary>'+
   warnings.map(w=>'<p>'+esc(text(w))+'</p>').join('')+'</details>':''
  if(!changes.length){
   const msg=refresh?'已关联记录没有变化。':'没有新的可关联记录。'
   await ask('扫描结果','<div class="arcPreview">'+hint(msg)+alerts+'</div>','关闭','')
   return []
  }
  const note=(refresh&&changes.some(c=>!c.old)?'新发现或尚未关联的记录可按需勾选。':'')+
   (changes.some(c=>!!c.old)?'勾选已有记录会更新项目中保存的状态、路径和证据。来源缺失的记录只标记缺失。':'原始文件保留在原处。')
  const body='<div class="arcPreview">'+hint(note)+'<label class="arcSelectAll"><input type="checkbox" id="arcAll">全选</label>'+
   '<div class="arcChoices">'+alerts+changes.map((c,i)=>previewRow(c,i,refresh)).join('')+'</div></div>'
  const pending=ask(refresh?'核对来源变化':'关联外部记录',body,'确定')
  const boxes=[...dialog.querySelectorAll('[data-arc-check]')],all=dialog.querySelector('#arcAll'),yes=dialog.querySelector('#yes')
  const selected=()=>changes.filter((_,i)=>boxes[i].checked)
  const sync=()=>{
   const n=selected().length
   all.checked=n===boxes.length;all.indeterminate=n>0&&!all.checked
   yes.disabled=!n;yes.textContent=(refresh?'更新':'关联')+' '+n+' 条'
  }
  all.onchange=()=>{for(const b of boxes)b.checked=all.checked;sync()}
  for(const b of boxes)b.onchange=sync
  sync()
  return await pending?selected():[]
 }
 // Compare snapshots by value. Loading a saved project may reorder object keys.
 const ordered=(_,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v
 function diff(rows,found,refresh){
  const prior=new Map(rows.map(r=>[r.id,r]))
  // Migration changes IDs based on absolute paths. Keep the old project ID
  // only on an unambiguous match to the already-resolved file or work folder.
  const location=r=>r.standalone?'file:'+norm(r.files?.[0]?.path):'dir:'+norm(r.dir)
  const locations=new Map(),aliases=new Map(),byId=new Map()
  for(const r of rows){
   const key=location(r)
   locations.set(key,locations.has(key)?null:r.id)
  }
  for(const r of found)byId.set(r.id,r)
  const seen=new Set()
  for(const r of byId.values()){
   const key=location(r)
   if(seen.has(key))locations.delete(key)
   seen.add(key)
  }
  for(const r of byId.values()){
   const oldId=locations.get(location(r))
   if(oldId&&!prior.has(r.id)&&!byId.has(oldId))aliases.set(r.id,oldId)
  }
  const changes=[],added=[],present=new Set()
  for(const input of byId.values()){
   const id=aliases.get(input.id)||input.id
   const r={...input,id}
   if(aliases.has(r.retryOf))r.retryOf=aliases.get(r.retryOf)
   present.add(id)
   const old=prior.get(id)
   if(!old)added.push({r})
   else if(JSON.stringify(old,ordered)!==JSON.stringify(r,ordered))changes.push({old,r})
  }
  if(refresh)for(const old of rows){
   if(!old.unavailable&&!present.has(old.id))changes.push({old,r:{...old,unavailable:true}})
  }
  return [...changes,...added]
 }
 async function scan(mode){
  const project=m,refresh=mode==='refresh'
  const roots=m.archive?.roots||[]
  const paths=refresh?roots:[mode==='directory'?await invoke('select_folder'):await invoke('pick_file',{kind:'archive'})]
  if(refresh&&!paths[0])return notice('缺少来源路径','请选择原目录或文件重新核对。')
  if(!paths[0]||m!==project)return
  const found=await rpc('archiveScan',{paths})
  if(m!==project)return
  const rows=records(),changes=diff(rows,found.records,refresh)
  const selected=await review(changes,found.warnings||[],refresh)
  if(!selected.length||m!==project)return
  const updated=new Map(selected.map(({r})=>[r.id,r]))
  const added=selected.filter(c=>!c.old).map(c=>c.r)
  const next=[...added,...rows.map(r=>updated.get(r.id)||r)]
  const sources=[...new Map([...roots,...paths].map(p=>[norm(p),p])).values()]
  if(sources.length>256||next.length>5000)throw Error('每个项目最多关联 256 个来源、5000 条记录。本次没有更改，请减少勾选数量或分项目关联。')
  m.archive={...m.archive,roots:sources,records:next}
  const v=view()
  v.open=true;v.limit=15;v.filter='all'
  changed();draw(false);toast('已'+(refresh?'更新':'关联')+selected.length+' 条外部记录，请保存项目')
 }
 async function unlink(r,i){
  const answer=await ask('解除外部记录关联',hint('仅从当前项目移除「'+name(r)+'」的记录。原件及已选用的输入保持不变。'),'解除关联')
  if(!answer||records()[i]!==r)return
  const rows=records().filter((_,j)=>i!==j)
  const roots=m.archive.roots.filter(p=>{
   const root=norm(p)
   const inside=path=>norm(path)===root||norm(path).startsWith(root+'\\')
   return rows.some(row=>inside(row.dir)||row.files?.some(f=>inside(f.path)||
    (f.type==='trajectory'&&inside(f.path.replace(/\.xtd$/i,'.trj')))))
  })
  m.archive={...m.archive,records:rows,roots}
  view().expanded.delete(r.id)
  changed();draw(false);toast('已解除关联，原始文件未改动')
 }
 async function action(op){
  const [,cmd,arg,index]=op.split(':'),v=view()
  if(['file','directory','refresh'].includes(cmd))return scan(cmd)
  if(cmd==='open')v.open=!expanded()
  else if(cmd==='more')v.limit+=15
  else if(cmd==='filter'){v.filter=arg;v.limit=15}
  else {
   const i=Number(arg),r=records()[i]
   if(!r)return
   if(cmd==='unlink')return unlink(r,i)
   if(cmd==='toggle'){
    if(v.expanded.has(r.id))v.expanded.delete(r.id)
    else v.expanded.add(r.id)
   }else {
    const f=index==='-1'?{path:r.dir}:r.files?.[Number(index)]
    if(!f?.path)return
    if(cmd==='copy')return copy(f.path)
    if(cmd==='reveal')return rpc('archiveReveal',{path:f.path})
    if(cmd==='use'&&canUse(r,f))return useArchiveFile(f,r)
    return
   }
  }
  draw(false)
 }
 return {panel,action}
})()
function archivePanel(){return archiveUI.panel()}
function archiveAction(op){return archiveUI.action(op)}

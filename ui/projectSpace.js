// Project-scoped paths are resolved and validated by the file service.
const projectSpaceUI=(()=>{
 const pathKey=p=>String(p||'').replaceAll('\\','/').replace(/\/+$/,'').toLowerCase()
 const rootPath=()=>m.projectRoot||file.slice(0,Math.max(file.lastIndexOf('/'),file.lastIndexOf('\\'))+1)
 const inside=(root,dir)=>pathKey(root)===pathKey(dir)||pathKey(dir).startsWith(pathKey(root)+'/')
 const libraryReadOnly=()=>!!m.projectLibrary&&!inside(rootPath(),m.projectLibrary)
 const personal=r=>r?.key?.startsWith('personal/')
 const canLink=()=>m.components.some(personal)
 const action=(op,label,plain=false)=>btn('space:'+op,label,plain?'':'soft')
 const actions=(...items)=>'<div class="psActions">'+items.join('')+'</div>'
 const pathLabel=(title,path)=>'<div class="psLocation"><b>'+esc(title)+'</b>'+hint(path)+'</div>'
 const setup=()=>actions(action('create','启用项目库'),action('library','选择已有库',true))
 const libraryActions=()=>actions(libraryReadOnly()?'':action('import','复制 XSD 到项目库'),canLink()?action('link','切换配方引用'):'',action('library','更换目录',true))
 function panel(){
  const library=m.projectLibrary
  let html=pathLabel('项目根目录',file?rootPath():'保存后默认使用 .molp 所在文件夹')
  html+=actions(action('root','选择根目录'),m.projectRoot?action('follow','恢复默认',true):'')
  html+=hint('根目录应包含项目文件。根目录内的引用按相对路径保存，迁移时请复制整个目录。')
  if(library){
   html+=pathLabel('项目库'+(libraryReadOnly()?' · 只读':''),library)
   html+=hint(libraryReadOnly()?'位于根目录外，迁移时需要重新指定位置。':'可在组分库中复制 XSD 或切换配方引用。')
   html+=actions(action('library','更换目录'),action('detach','解除关联',true))
  }else{
   html+=pathLabel('项目库','启用后使用根目录下的 Library 文件夹，也可以选择已有目录。')
   html+=setup()
  }
  return fold('项目工作区','<div class="psPanel">'+html+hint('仅随本项目保存，个人库设置保持不变。')+'</div>')
 }
 function tools(){
  const library=m.projectLibrary
  return '<div class="psTools">'+pathLabel('项目库'+(libraryReadOnly()?' · 只读':''),library||'与项目一起保存和迁移。启用后使用根目录下的 Library。')+(library?libraryActions():setup())+'</div>'
 }
 async function commit(patch){
  const previous={...m}
  Object.assign(m,patch)
  try{await refresh()}catch(e){
   for(const k of Object.keys(patch))if(k in previous)m[k]=previous[k];else delete m[k]
   throw e
  }
  changed()
  draw(false)
 }
 const inspect=async(project,keys)=>new Map((await rpc('inspect',{file,project,keys})).map(item=>[item.key,item]))
 const verified=(ref,item)=>!!item&&!item.error&&/^[\da-f]{64}$/i.test(ref.hash)&&ref.hash.toLowerCase()===item.hash?.toLowerCase()
 function projectRefs(){
  const refs=[...m.components,...m.builds,m.input,...m.adsorption.guests,m.adsorption.guest]
  for(const step of m.workflow?.steps||[]){
   refs.push(step.source)
   for(const guest of step.guests||[])refs.push({key:guest.inputDocument})
  }
  return refs.filter(r=>r?.key?.startsWith('project/'))
 }
 async function checkReplacement(candidate,refs){
  const keys=[...new Set(refs.map(r=>r.key))]
  const found=await inspect(candidate,keys)
  // Imported workflow guests may have no stored hash. Compare the current file before switching.
  const oldKeys=[...new Set(refs.filter(r=>!r.hash).map(r=>r.key))]
  const current=oldKeys.length?await inspect(m,oldKeys):new Map()
  const missing=refs.find(r=>!verified(r.hash?r:current.get(r.key)||{},found.get(r.key)))
  if(missing)throw Error('新库中无法核对 '+missing.key+' 的路径和内容。已保留原项目库。')
 }
 async function changeSpace(op){
  let root=m.projectRoot||'',library=m.projectLibrary||''
  if(op==='root'||op==='library'){
   const dir=await invoke('select_folder')
   if(!dir)return
   if(op==='root')root=dir
   else library=dir
  }else if(op==='follow')root=''
  else if(op==='detach')library=''
  else if(op==='create'){
   if(library)return
   const result=await rpc('projectCreate',{file,project:m})
   library=result.library
  }else throw Error('未知的项目工作区操作')
  if(pathKey(root)===pathKey(m.projectRoot)&&pathKey(library)===pathKey(m.projectLibrary))return
  const patch={projectRoot:root,projectLibrary:library},candidate={...m,...patch}
  const refs=projectRefs()
  if(!library&&refs.length)throw Error('当前项目仍在使用项目库。请先更换或移除对应的组分和计算输入，再解除关联。')
  const checked=await rpc('projectCheck',{file,project:candidate})
  if(pathKey(library)!==pathKey(m.projectLibrary)&&refs.length){
   await checkReplacement(candidate,refs)
   if(!await ask('更换项目库？',hint('已核对 '+refs.length+' 处引用。保存项目后将从以下位置读取组分。')+hint(checked.library),'更换目录'))return
   await checkReplacement(candidate,refs)
  }
  await commit(patch)
  toast(!library&&op==='detach'?'已解除关联，原文件保留。请保存项目。':'工作区已更新，请保存项目。')
 }
 async function copy(){
  if(!m.projectLibrary||libraryReadOnly())throw Error('请先选择根目录内可写的项目库。')
  const inputPath=await invoke('pick_file',{kind:'xsd'})
  if(!inputPath)return
  const added=await rpc('projectImport',{file,project:m,inputPath})
  await refresh()
  draw(false)
  toast('已复制到项目库 · '+base(added.key))
 }
 async function matches(){
  const {keys}=await rpc('projectCheck',{file,project:m})
  const available=new Set(keys)
  const occupied=new Set(m.components.map(r=>pathKey(r.key)))
  const items=m.components.flatMap((r,index)=>personal(r)?[{
   index,from:r.key,to:'project/'+r.key.slice('personal/'.length),hash:r.hash,count:r.count
  }]:[])
  const wanted=[...new Set(items.map(r=>r.to).filter(k=>available.has(k)))]
  const found=wanted.length?await inspect(m,wanted):new Map()
  for(const item of items){
   if(!available.has(item.to))item.skip='缺少同路径文件'
   else if(occupied.has(pathKey(item.to)))item.skip='已在配方中'
   else if(!verified(item,found.get(item.to)))item.skip='文件内容不符或无法核实'
   else occupied.add(pathKey(item.to))
  }
  return items
 }
 async function link(){
  if(!m.projectLibrary||!canLink())return
  const items=await matches(),ready=items.filter(item=>!item.skip)
  const rows='<ul class="psLinks">'+items.map(item=>'<li><b>'+esc(item.from)+' × '+esc(item.count)+'</b>'+hint(item.skip?'保留原引用 · '+item.skip:'→ '+item.to)+'</li>').join('')+'</ul>'
  if(!ready.length)return ask('没有可切换的组分',hint('仅切换相对路径和文件内容均一致的组分。请检查项目库和配方。')+rows,'关闭','')
  const summary='将 '+ready.length+' 项配方引用切到项目库。保留原数量、个人库文件和已有任务。'
  if(!await ask('切换配方引用？',hint(summary)+rows,'切换引用'))return
  if(JSON.stringify(items)!==JSON.stringify(await matches()))throw Error('配方或项目库已变化。请重新核对后再切换。')
  const updates=new Map(ready.map(r=>[r.index,r.to]))
  await commit({components:m.components.map((r,index)=>updates.has(index)?{...r,key:updates.get(index)}:r)})
  toast('已切换 '+ready.length+' 项配方引用，请保存项目。')
 }
 async function run(op){
  if(!file&&!await save())return
  if(op==='space:import')return copy()
  if(op==='space:link')return link()
  return changeSpace(op.slice('space:'.length))
 }
 return {panel,tools,run}
})()
function projectSpacePanel(){return projectSpaceUI.panel()}
function projectLibraryTools(){return projectSpaceUI.tools()}
async function spaceAction(op){return projectSpaceUI.run(op)}

const invoke=(cmd,p={})=>window.__TAURI__.core.invoke(cmd,p)
const rpc=(method,params={})=>{
 if(file&&m.projectLibrary&&!params.project&&['init','inspect','flowFile','exportXsd','inputPath','peek'].includes(method))
   params={...params,space:{file,project:{projectLibrary:m.projectLibrary,projectRoot:m.projectRoot}}}
 return invoke('rpc',{method,params})
}
const blank=()=>({version:1,workflow:{auto:true,steps:[]},goal:'',builds:[],official:{},research:{},restraints:{source:'',hash:'',pairs:[]},packOptions:{},outputRoot:'',name:'未命名项目',components:[],input:null,boxMode:'length',box:[30,30,30],density:1,forcefield:'COMPASSIII',quality:'Coarse',module:'Forcite',cores:1,packCores:1,adsorption:{guests:[],guest:null,cycles:3,temperatureK:298,startKPa:.1,endKPa:100,intervals:3,scale:'log',equilibrationSteps:10000,productionSteps:100000},choices:{Forcite:[],CASTEP:[],DMol3:[]},settings:{},logMode:'ask',molecule:{name:'',smiles:'',repeat:1,conformers:10,optimization:'MMFF94'}})
let m=blank(),page=0,file='',revision='',dirty=false,info={},prefs={recent:[]},keys=[],env={},chemState='检测中',jobs=[],busy=false,timer
const dialog=$('dialog')
function toast(t){clearTimeout(timer);$('.toast')?.remove();const el=document.createElement('div');el.className='toast';el.textContent=t;$('main').append(el);timer=setTimeout(()=>el.remove(),3800)}
function ask(head,body,yes='确定',cancel='取消'){
 return new Promise(done=>{
 dialog.innerHTML='<h2>'+esc(head)+'</h2>'+body+bar(cancel?'<button id="no">'+cancel+'</button>':'','<button id="yes" class="primary">'+yes+'</button>')
 dialog.returnValue=''
 dialog.onclose=()=>{const ok=dialog.returnValue==='ok';done(ok?dialog.answers:false)}
 dialog.querySelector('#no')?.addEventListener('click',()=>dialog.close())
 dialog.querySelector('#yes').onclick=()=>{
  const consent=$('#useOld')
  if(consent&&!consent.reportValidity())return
  dialog.answers=Object.fromEntries([...dialog.querySelectorAll('input,select,textarea')].map(e=>[e.dataset.key,e.value]))
  dialog.close('ok')
 }
 dialog.showModal()
 dialog.scrollTop=0
 })
}
const notice=(head,t)=>ask(head,hint(t),'关闭','')
let guarding
async function guard(action,leave=false){
 // Only a direct page read can be superseded. Saves, submissions and actions
 // that attach an input still own the guard until they actually finish.
 const interrupted=leave&&pageRead?.loading?pageRead:null
 if(busy&&!interrupted){
  // A first click can arrive while the two startup probes are in progress.
  // Remember one navigation intent only. Never queue a write or submission.
  if(guarding?.starting&&leave){guarding.next=action;return}
  if(guarding?.checkingMS)toast('本次操作未执行，请在 MS 连接检查完成后重试。')
  return
 }
 if(interrupted){
  leavePageRead()
  if(interrupted.to===4){page=interrupted.from;draw(false)}
 }
 const owner=guarding={starting:action===startup}
 busy=true
 const wait=$('.wait')
 const id=setTimeout(()=>{if(guarding===owner&&!owner.checkingMS&&!saving&&!pageRead?.loading&&!dialog.open)wait.hidden=false},300)
 try{await action()}catch(e){
  owner.next=null
  if(guarding===owner){console.error(e);await notice('操作未完成',e.message||String(e))}
 }finally{
  clearTimeout(id)
  if(guarding===owner){
   wait.hidden=true;busy=false
   if(owner.next)await guard(owner.next)
  }
 }
}
let editVersion=0
let saving=false
function showSaveState(){
 const state=saving?'saving':dirty?'dirty':file?'saved':'new'
 window.mnMotion?.saveState(state)
}
function changed(){editVersion++;dirty=true;showSaveState()}
let libraryVersion=0,sharedQueueRead=false,liveProgressSupported=false
const libraryRefs=(model=m)=>[...model.builds,...model.components,model.input,...model.adsorption.guests,model.adsorption.guest].filter(Boolean).map(r=>r.key)
function applyLibrary(d,items){
 sharedQueueRead=d.queueSnapshot===true
 liveProgressSupported=d.liveProgress===true
 prefs=d.prefs;keys=d.keys;definitions=d.definitions
 if(d.libraryIssue)toast('项目库不可用 · '+d.libraryIssue)
 info=Object.fromEntries(items.map(item=>[item.key,item]))
 markBuilds()
}
// Library checks use the same process and project context as the key list.
// Older desktop helpers don't return items, so use their separate inspect RPC.
async function librarySnapshot(read,refs){
 const d=await read('init',{keys:refs})
 if(!d)return
 const items=d.items??(refs.length?await read('inspect',{keys:refs}):[])
 return {d,items}
}
async function refresh(){
 const version=++libraryVersion
 const {d,items}=await librarySnapshot(rpc,libraryRefs())
 if(version===libraryVersion)applyLibrary(d,items)
}
async function checkMS(){
 const button=$('[data-op=connect]'),status=$('.msStatus'),results=$('.msResults'),pref=$('[data-ms-check]')
 // Keep the button and live region mounted. A user may tab away while the RPC runs.
 guarding.checkingMS=true
 $('.wait').hidden=true
 button.setAttribute('aria-disabled','true')
 button.setAttribute('aria-busy','true')
 window.mnMotion?.connection(button,'checking')
 status.textContent=env.checkedAt?'正在检查连接，下方为上次结果…':'正在检查连接…'
 if(pref)pref.textContent='正在检查'
 const slow=setTimeout(()=>status.classList.add('msSlow'),350)
 try{env=await rpc('connect')}
 catch(e){env={available:false,error:e?.message||String(e),checkedAt:new Date().toISOString()}}
 finally{
  clearTimeout(slow)
  status.classList.remove('msSlow')
  button.removeAttribute('aria-busy')
  button.removeAttribute('aria-disabled')
  guarding.checkingMS=false
 }
 window.mnMotion?.connection(button,env.available?'connected':'failed')
 results.dataset.mnReveal=''
 const open=results.querySelector('.msSummary')?.open
 const focused=results.contains(document.activeElement)?document.activeElement:null
 results.innerHTML=connectionResults()
 const summary=results.querySelector('.msSummary')
 if(open&&summary)summary.open=true
 if(focused){
  const next=focused.matches('summary')?summary?.querySelector('summary'):results.querySelector('button')
  ;(next||button).focus({preventScroll:true})
 }
 status.textContent=connectionState()
 if(pref)pref.textContent=connectionCheck()
 $('footer .number').textContent=footerStatus(totals())
}
let chemProbe=0
function startup(){return load(true)}
async function load(initial=false){
 const probe=++chemProbe
 const [,detected]=await Promise.all([refresh(),rpc('environment')])
 env=detected
 if(initial&&page===0&&$('.msResults')){
  $('.msResults').innerHTML=connectionResults()
  $('.msStatus').textContent=connectionState()
  $('footer .number').textContent=footerStatus(totals())
  showRecent(prefs.recent)
 }else draw()
 // The chemistry probe is independent. Never replace an editable page to
 // update its one status label (the user may be composing or selecting text).
 rpc('chemStatus').catch(()=>({available:false})).then(x=>{
  if(probe!==chemProbe)return
  chemState=x?.available?'RDKit 就绪':'不可用'
  const label=$('[data-chem-state]')
  if(label)label.textContent=chemState
 })
}

let officialCatalog,pageRead,reading=0
function workbenchLoading(){return page===4&&pageRead?.to===4&&!!pageRead.loading}
function leavePageRead(){
 const old=pageRead
 pageRead=null
 for(const request of old?.queue||[])request.resolve()
 old?.finish?.()
}
// Native RPCs already dispatched can't be cancelled. At most two page reads
// are in flight. A second click discards pending reads and owns the next slot.
function pumpReads(){
 while(reading<2&&pageRead?.queue.length){
  const {method,params,resolve,reject}=pageRead.queue.shift()
  reading++
  rpc(method,params).then(resolve,reject).finally(()=>{reading--;pumpReads()})
 }
}
function pageRequest(to,direct,loading=true){
 const owner=pageRead={to,from:page,project:m,file,queue:[],loading:direct&&loading}
 const current=()=>owner===pageRead&&owner.project===m&&owner.file===file
 const read=(method,params)=>new Promise((resolve,reject)=>{
  if(!current())return resolve()
  owner.queue.push({method,params,resolve,reject})
  pumpReads()
 })
 const library=async()=>{
  const version=++libraryVersion,refs=libraryRefs()
  const result=await librarySnapshot(read,refs)
  return ()=>{
   if(!current()||!result||version!==libraryVersion)return false
   const actual=libraryRefs()
   if(refs.length!==actual.length||!refs.every((k,i)=>k===actual[i]))return false
   applyLibrary(result.d,result.items)
   return true
  }
 }
 const history=async()=>{
  try{return {rows:file?await read('history',{file,project:m}):[]}}
  catch(e){return {rows:[],error:e.message||String(e)}}
 }
 return {owner,current,read,library,history}
}
async function enterWorkbench(direct){
 const {owner,current,read,library,history}=pageRequest(4,direct,!officialCatalog||!!file)
 if(owner.loading){page=4;draw()}
 const catalog=officialCatalog||read('officialCatalog')
 const runs=history()
 const inputs=library().then(apply=>apply())
 // The editor needs the catalog and fresh submitted IDs, but waiting for
 // the input picker would needlessly postpone editing.
 if(direct)inputs.catch(e=>{if(current())toast('组分库刷新失败 · '+(e.message||String(e)))})
 try{
  const [tasks,records]=await Promise.all([catalog,runs,direct?null:inputs])
  if(!current())return
  officialCatalog=tasks;projectRuns=records.rows;historyError=records.error||''
  const animate=!owner.loading
  flowUI.leave()
  owner.loading=false;page=4;draw(animate)
 }catch(e){
  if(!current())return
  leavePageRead()
  if(direct){page=owner.from;draw(false)}
  throw e
 }
}

// Keep the current view in place during short file reads. Move the sidebar
// immediately and expose progress only if the wait is noticeable.
function indicateDestination(owner){
 const button=$('aside [data-op="goto:'+owner.to+'"]'),content=$('.content')
 if(!owner.loading||!button||!content)return
 const previous=$('.nav.active'),footer=$('footer')
 button.setAttribute('aria-busy','true')
 content.inert=footer.inert=true
 if(previous!==button)movePlate($('aside'),button,$('aside .plate'))
 content.setAttribute('aria-busy','true')
 owner.finish=()=>{
  button.removeAttribute('aria-busy')
  content.removeAttribute('aria-busy')
  content.inert=footer.inert=false
  if(previous!==button&&page!==owner.to)movePlate($('aside'),previous,$('aside .plate'))
  owner.finish=null
 }
}
async function enterFromDisk(i,direct,filter){
 const {owner,current,read,library,history}=pageRequest(i,direct)
 indicateDestination(owner)
 try{
  if(i===0){
   const recent=await read('recent')
   if(!current())return
   prefs.recent=recent
  }else if(i===5){
   const [snapshot,runs,apply]=await Promise.all([queueSnapshot(read),history(),library()])
   if(!current())return
   apply()
   jobs=snapshot.jobs;queueInfo=snapshot.info
   lastPulse=0
   window.mnPulse?.update(jobs)
   projectRuns=runs.rows;historyError=runs.error||''
   jobFilter=filter??(page===5?jobFilter:'all')
  }else if(i===12){
   const apply=await readRestraints(read)
   if(!current())return
   apply()
  }else{
   const apply=await library()
   if(!current())return
   apply()
  }
  owner.loading=false
  flowUI.leave()
  page=i
  owner.finish?.()
  draw()
  if(direct)resumeView(i)
 }catch(e){
  if(!current())return
  leavePageRead()
  throw e
 }
}

function showRecent(list){
 prefs.recent=list
 const host=$('#recentProjects')
 if(host)host.innerHTML=recentProjectsView()
}
// A file can disappear while Explorer has focus. Refresh only the list, leaving
// the project form and its caret, unsaved edits and scroll position untouched.
let checkingRecent=false
window.addEventListener('focus',async()=>{
 const host=$('#recentProjects')
 if(!host||page!==0||busy||dialog.open||checkingRecent)return
 checkingRecent=true
 try{
  const list=await rpc('recent')
  if(!busy&&!dialog.open&&page===0&&host===$('#recentProjects')&&
   (list.length!==prefs.recent.length||list.some((f,i)=>f!==prefs.recent[i])))showRecent(list)
 }catch(e){if(page===0&&!busy)toast('无法刷新最近打开 · '+(e.message||String(e)))}
 finally{checkingRecent=false}
})
async function openRecent(f){
 const check=async()=>{
  const list=await rpc('recent')
  showRecent(list)
  if(list.includes(f))return true
  toast('项目已移动、删除或暂时不可用，已刷新最近打开。')
  return false
 }
 if(!await check())return
 try{return await openProject(f)}
 catch(e){
  // The user may have removed it while the discard confirmation was visible.
  if(await check())throw e
 }
}
// Store only reading positions for the current model. Never carry a position
// into a newly opened project or replace the focus destination of a deep link.
let viewOwner,positions
function rememberView(){
 if(viewOwner!==m){viewOwner=m;positions=new Map()}
 const work=$('.work'),prop=$('.prop')
 if(!work||!prop||workbenchLoading())return
 if([0,1,2,3,6,7,8,9,10,12].includes(page))positions.set(page,[work.scrollTop,prop.scrollTop])
}
function resumeView(i){
 const position=viewOwner===m&&positions.get(i)
 if(!position||page!==i)return
 $('.work').scrollTop=position[0]
 $('.prop').scrollTop=position[1]
}
let analysisReturn
async function go(i,direct=false,filter){
 if(page===8&&i===13)analysisReturn={project:m,top:$('.work').scrollTop,list:$('.taRail .wfList')?.scrollTop??0,overview:$('.taOverview')?.scrollTop??0}
 const resume=page===13&&i===8&&analysisReturn?.project===m?analysisReturn:null
 if(i!==13)analysisReturn=undefined
 if(i===11)i=4
 rememberView()
 leavePageRead()
 if(i===4)return enterWorkbench(direct)
 // New molecules and trajectory forms already have their inputs in memory.
 // The trajectory picker checks its own file and recipe directly. File-backed
 // pages wait for fresh data before showing selectable rows and job actions.
 const needLibrary=i===6||i===3&&m.components.length||i===1&&m.builds.length
 if(i===0||i===5||i===12&&m.restraints.source||needLibrary){
  return enterFromDisk(i,direct,filter)
 }
 flowUI.leave()
 if(i===12)resetRestraints()
 page=i;draw()
 if(resume){
  $('.taEditor [data-op="goto:13"]')?.focus({preventScroll:true})
  $('.work').scrollTop=resume.top
  $('.taRail .wfList').scrollTop=resume.list
  $('.taOverview').scrollTop=resume.overview
 }else if(i===13)$('.work .mnBack')?.focus({preventScroll:true})
 else if(direct)resumeView(i)
}
function validCountDraft(){
 const count=page===2&&document.activeElement?.matches?.('input[data-count]')&&document.activeElement
 return !count||count.reportValidity()
}
async function save(as=false){
 if(!validCountDraft())return false
 if(page===4&&flowUI.commitActive?.()===false)return false
 let f=file
 if(as||!file)f=await invoke('save_file',{suggested:m.name.replace(/[\\/:*?"<>|]/g,'_')+'.molp'})
 if(!f)return false
 saving=true
 $('.wait').hidden=true
 showSaveState()
 try{return await writeProject(f)}
 finally{saving=false;showSaveState()}
}
async function writeProject(f){
 const first=!file
 if(page===11&&!await prepareUnified('save'))return false
 const fork=!!file&&f.toLowerCase()!==file.toLowerCase()
 if(fork&&m.workflow?.steps.length){
  officialCatalog??=await rpc('officialCatalog');await readProjectRuns()
  if(historyError)throw Error(historyError)
 }
 const sent=editVersion
 const data=await rpc('save',{project:fork&&m.workflow?.steps.length?flowUI.fork():m,file:f,fork,revision:f===file?revision:null})
 // A response acknowledges only the draft sent. Keep edits made while the
 // file was being written. Do not attach them to another project's fork.
 const edited=()=>sent!==editVersion||page===4&&!!$('[data-wf-duration][data-pending-unit]')
 if(fork&&edited()){
  toast('已另存为 '+base(data.file)+' · 后续修改仍在原项目，尚未保存')
  return false
 }
 if(fork){m=data.project;projectRuns=[];historyError=''}
 if(!edited())m.name=data.project.name
 m.projectId=data.project.projectId;file=data.file;revision=data.revision
 if(!edited())dirty=false
 await refresh()
 if(edited()){
  changed()
  toast('已保存上次内容 · 后续修改尚未保存')
  return false
 }
 const field=document.activeElement
 const key=field?.closest?.('.content,footer')&&['data-flow-setting','data-key','data-wf-duration','data-count','id'].find(a=>field.hasAttribute(a))
 draw(false)
 if(key&&!fork){
  const attr=key+'="'+CSS.escape(field.getAttribute(key))+'"'
  const next=$(':is(.content,footer) ['+attr+']')
  if(next&&next.value===field.value){
   next.focus({preventScroll:true})
   if(field.selectionStart!=null)next.setSelectionRange(field.selectionStart,field.selectionEnd,field.selectionDirection)
  }
 }
 if(first||fork)toast('已保存 · '+base(file))
 return true
}
async function openProject(f){
 if(!validCountDraft())return
 if(page===4&&flowUI.commitActive?.()===false)return
 if(dirty&&!await ask('放弃未保存的修改？',hint('可以取消后先保存当前项目。'),'放弃修改'))return
 const before=editVersion
 const next=f?await rpc('open',{file:f}):{project:blank(),file:'',revision:''}
 // Read with the destination's scope. Initialisation failure must not pair the
 // current editor with another project's data or discard the current draft.
 const {projectLibrary,projectRoot}=next.project
 const space=next.file&&projectLibrary?{file:next.file,project:{projectLibrary,projectRoot}}:null
 const snapshot=await librarySnapshot((method,params)=>invoke('rpc',{method,params:{...params,space}}),libraryRefs(next.project))
 if(before!==editVersion||page===4&&$('[data-wf-duration][data-pending-unit]'))throw Error('当前项目有新的修改，已保留原项目。请确认后重新打开。')
 leavePageRead()
 flowUI.leave()
 analysisReturn=undefined
 ++libraryVersion
 file=next.file;revision=next.revision;m=next.project;projectRuns=[];buildProblem=null;historyError='';dirty=false;page=0
 applyLibrary(snapshot.d,snapshot.items)
 draw()
 const err=[...m.components,m.input,...m.adsorption.guests,m.adsorption.guest].filter(r=>r&&bad(r))
 if(err.length)await notice('项目组分需要检查',err.map(r=>r.key+' · '+bad(r)).join('\n')+'\n请恢复对应组分库中的原文件，或重新选择。项目库可在「个人组分库」中切换配方引用。相关任务已禁用。')
 return true
}
async function use(key,asInput,expectedHash){
 const [i]=await rpc('inspect',{keys:[key]})
 if(i.error)throw Error(i.error)
 info[key]=i
 if(expectedHash&&i.hash!==expectedHash)throw Error('入库文件已变化，请重新核对。')
 const ref={key,hash:i.hash}
 if(asInput){const previousInput=m.input;m.input=ref;changed();if(page===4&&flowUI.isLocator())draw(false);else{await go(4);flowUI.attach(ref,{previousInput})}return}
 if(i.periodic)throw Error('此结构已有周期性晶胞，可选择「用于计算」。')
 const r=m.components.find(r=>r.key===key)
 if(r&&bad(r))throw Error('同名文件已变化，请先从配方移除旧引用。')
 if(r?.count>=2147483647)throw Error('数量已达到上限')
 if(r)r.count++;else m.components.push({...ref,count:1})
 changed();await go(2)
}
async function addFile(inputPath,next=false){
 if(!inputPath)return
 const stem=base(inputPath).replace(/\.[^.]+$/,'')
 const suggested=next?stem+'-'+base(inputPath.split(/[\\/]/).slice(-2,-1)[0]):stem
 const v=await ask(next?'将结果存入个人库并设为计算输入':'导入个人组分库',field('name','组分名称',suggested)+hint(inputPath)+(/\.pdb$/i.test(inputPath)?warn('PDB 可能缺失键级或晶胞信息。转换后须核对结构。'):''),'导入')
 if(!v)return
 const i=await rpc('import',{inputPath,name:v.name.trim()})
 await refresh()
 if(i.warning)await notice('转换提示',i.warning)
 if(next){await use(i.key,true);toast('已设为计算输入，请核对任务和参数');return}
 await go(6);toast('已导入 '+nameOf(i.key))
}
async function pickAdsorbate(host){
 await refresh()
 const v=await ask(host?'选择吸附剂':'选择吸附质',select('structure','组分库','',[['','请选择结构'],...keys.map(k=>[k,nameOf(k)+' · '+k])])+hint(host?'选择吸附基底。可在组分库导入 XSD。':'请选择非周期单分子结构。'),'选择')
 if(!v||!v.structure)return
 const key=v.structure
 if(host)return use(key,true)
 const [i]=await rpc('inspect',{keys:[key]})
 if(i.error)throw Error(i.error)
 if(i.symmetry)throw Error('吸附质必须是非周期单分子')
 if(m.input?.hash===i.hash)throw Error('请选择与吸附剂不同的结构')
 const a=m.adsorption,ref={key,hash:i.hash}
 info[key]=i
 if(m.module==='Sorption')a.guest=ref
 else{
  if(a.guests.some(g=>g.hash===i.hash))throw Error('该吸附质已添加，请直接修改分子数')
  a.guests.push({...ref,count:1})
 }
 changed();draw(false)
}
async function submit(kind){
 const mismatch=window.extraFitProblem?.(kind)
 if(mismatch)throw Error(mismatch)
 if(kind!=='pack'&&!await prepareUnified('submit'))return
 if(kind==='compute'&&$('#geometryLimit')&&!$('#geometryLimit').reportValidity())return
 await refresh()
 const isPack=kind==='pack',ads=!isPack&&isAds()
 if(ads){
  const problem=adsorptionProblem()
  if(problem){draw(false);throw Error(problem)}
  const invalid=[...document.querySelectorAll('.content input[type=number]')].find(t=>!t.value||!t.checkValidity())
  if(invalid)throw Error('请检查 '+invalid.closest('label').textContent)
  const a=m.adsorption
  if(m.module==='Sorption'&&!(a.endKPa>a.startKPa&&a.startKPa>0))throw Error('起始逸度须大于零，终止逸度须大于起始逸度')
 }
 const a=m.choices[m.module]||[],summary=ads?adsorptionSummary():isPack?m.components.map(r=>nameOf(r.key)+' × '+r.count).join('、')+'\n'+(m.boxMode==='density'?m.density+' g/cm³':m.box.join(' × ')+' Å')+' · '+m.forcefield+' · '+m.quality:m.module+' · '+m.input.key+'\n'+a.join(' → ')
 if(!env.available)throw Error('请在「我的项目」点击「连接」，检查 MS 安装目录。')
 const gate=await review(kind)
 const v=await ask('提交到 Materials Studio？',gate.html+hint(summary)+hint('MS 输出位置 · '+outputLocation())+(!isPack&&!ads?hint(a.map(t=>t+'  '+JSON.stringify(m.settings[m.module+'.'+t]||{})).join('\n')):'')+warn('将保存当前项目并启动实际计算，使用本机资源和相应许可证。关闭窗口后任务可继续。')+(!isPack&&a.length>1&&m.logMode==='ask'?select('log','日志方式','merged',logOpts.slice(1)):'')+(ads?hint('本次将提交真实吸附计算，请核对模型及采样设置。'):isPack?hint('请求核心数 '+m.packCores+' · 总形式电荷 '+totals().charge+'。请确认组分、配位及电荷方案。'):hint('CPU 核心数 '+m.cores)),'保存并提交')
 if(!v)return
 if((dirty||!file)&&!await save())return
 const r=await rpc('submit',{file,revision,kind,...gate.params,logMode:v.log||'merged'})
 await go(5);toast('已提交 '+r.id)
}
function geometryLimitField(){
 const key='Forcite.GeometryOptimization',value=m.settings[key]?.MaxIterations??''
 const defaultValue=officialCatalog.Forcite.GeometryOptimization.settings.MaxIterations.default
 return '<label class="field">几何优化上限（步）<input class="val" id="geometryLimit" type="number" min="1" step="1" value="'+esc(value)+'" placeholder="MS 默认 · '+esc(defaultValue)+'"></label>'+
  hint('收敛即提前结束。用完步数仍未收敛时停止后续计算。')
}
function editGeometryLimit(t){
 const key='Forcite.GeometryOptimization'
 const edits=m.settings[key]??={}
 if(!t.value&&!t.validity.badInput)delete edits.MaxIterations
 else edits.MaxIterations=t.valueAsNumber
 changed()
}
async function params(k,raw=false,target=m.module){
 if(!raw&&target==='Forcite')return openUnified('Forcite',m.choices.Forcite[k])
 const task=m.choices[target][k],key=target+'.'+task
 const d=await ask('高级设置 · '+task,hint('按 MaterialsScript 设置名填写 JSON。留空对象使用模块默认值；任务设置可能覆盖通用设置。')+'<label class="field">任务参数<textarea class="val" rows="9" data-key="json">'+esc(JSON.stringify(m.settings[key]||{},null,2))+'</textarea></label>')
 if(!d)return
 const o=JSON.parse(d.json)
 if(!o||typeof o!=='object'||Array.isArray(o)||Object.entries(o).some(([k,v])=>!(/^[A-Za-z][A-Za-z0-9_]*$/.test(k)||target==='Forcite'&&/^[23]D/.test(k)&&Object.hasOwn(officialCatalog.Forcite[task].settings,k))||!['number','string','boolean'].includes(typeof v)))throw Error('请使用参数名和单个数字、布尔值或字符串。')
 m.settings[key]=o;changed();draw(false)
}
function copy(t){return navigator.clipboard.writeText(t).then(()=>toast('已复制到剪贴板'))}
async function question(all=false){
 if(page===8&&!trajectoryUI.items().length)throw Error('请先添加分析项，再生成提问。')
 await Promise.all([refresh(),readProjectRuns()])
 const c=env.compatibility
 const detected=c?.version?'检测到的 MS 版本为 '+c.version+(c.source==='directory'?'（根据安装目录推断）':'')+'。':'本机 MS 版本尚未确认。'
 const note='MolNest 的参数目录参考 MS 23.1。'+detected+(c?.level==='reference'?'':'请按实际版本核对模块、参数和输入格式，未核实的项目请明确标注。')
 const q=page===13?segmentsQuestion():note+(env.support?'已按本机 MaterialsScript 帮助核对。不要推荐标为不可用的设置，帮助无法核实的功能请单独注明。':'')+'\n'+(page===4&&!flowUI.isLocator()?flowUI.guide():makeGuidance(historyError?null:projectRuns,page===8&&all))
 const v=await ask(page===8?'生成提问 · '+(all?'全部分析':'当前分析'):'生成提问','<label class="field guidance">复制前可自行编辑，不会自动联网发送<textarea class="val" rows="10" data-key="text">'+esc(q)+'</textarea></label>','复制')
 if(v)await copy(v.text)
}
async function submitOfficial(){
 if(!env.available)throw Error('请先在我的项目中检查连接。')
 const gate=await review('official')
 if(!await ask('提交到 Materials Studio？',gate.html+hint(officialSummary())+hint('MS 输出位置 · '+outputLocation())+warn('将保存项目并启动实际计算，使用本机资源和相应许可证。请核对参数组合和输入模型。'),'提交'))return
 if((dirty||!file)&&!await save())return
 const r=await rpc('submit',{file,revision,kind:'official',...gate.params})
 await go(5);toast('已提交 '+r.id)
}
function externalSources(){
 return (m.archive?.records||[]).filter(r=>!r.unavailable&&(r.status==='completed'||r.status==='unknown'&&r.standalone))
  .flatMap(r=>r.files.filter(f=>['structure','trajectory'].includes(f.type)).map(f=>({item:f,title:(r.standalone?'独立文件 · 待核实 · ':'外部 · 已完成 · ')+r.name+' · '+base(f.path)})))
}
async function useArchiveFile(item,record){
 if(record.unavailable||!(record.status==='completed'||record.standalone&&record.status==='unknown'))throw Error('请先核实外部记录状态')
 const v=await rpc('archiveFile',{item})
 await flowUI.external(v,record)
}
async function chooseAnalysisTrajectory(){
 await readProjectRuns()
 if(historyError)throw Error(historyError)
 const sources=projectRuns.filter(j=>!removedJob(j)).flatMap(j=>(j.outputs||[]).filter(o=>o.type==='trajectory').map(o=>{
  const tag=base(j.jobDir||'').match(/^(\d+)_/)?.[1]
  return [o.key,[tag?'#'+tag:j.name,'第 '+o.step+' 步',officialTasks[o.task]||o.task,base(o.path)].join(' · ')]
 }))
 const outside=externalSources().filter(x=>x.item.type==='trajectory')
 sources.push(...outside.map((x,i)=>['external:'+i,x.title]))
 if(!sources.length)throw Error('本项目暂无可用轨迹。可直接选择 XTD 文件，或先打开包含动力学结果的项目。')
 const choice=await ask('选择项目轨迹',select('key','共用输入',sources[0][0],sources)+hint('全部分析共用此轨迹。更换后请核对原子顺序和分组。'),'选择')
 if(!choice)return
 const v=choice.key.startsWith('external:')?await rpc('archiveFile',{item:outside[Number(choice.key.slice(9))].item}):await rpc('flowFile',{key:choice.key})
 return setAnalysis('source',v.path)
}
async function analysisResultAction(op,button){
 const [,id,n]=op.split(':'),j=jobs[Number(id)]
 const owner=button?.closest('[data-job]')?.dataset.job
 if(!j?.batch||owner&&owner!==j.id)throw Error('列表已更新，请重新选择这条分析记录。')
 if(op.startsWith('taResult:')){
  const index=j.steps?.findIndex(s=>s.step===Number(n)&&s.status==='completed')??-1
  if(index<0)throw Error('尚未生成可用的数据表。')
  return rpc('openResult',{id:j.id,kind:'model',index})
 }
 const failed=new Set((j.steps||[]).filter(s=>s.status==='failed').map(s=>s.step))
 const items=j.batchTasks.filter((_,i)=>n==='all'||(n==='failed'?failed.has(i+1):i+1===Number(n))).map(({task,parameters})=>{
  if(!parameters||task!==parameters.analysis||!Object.hasOwn(definitions.catalog.trajectory.items,task))throw Error('原分析参数不完整，请核对任务记录。')
  if(task!=='HydrogenBonds')return {...parameters}
  const {cutoff,...rest}=parameters
  return {...rest,hb:cutoff}
 })
 if(!items.length||!j.batchSource)throw Error('没有可复制的分析设置。')
 const other=j.projectFile&&(j.projectId?j.projectId!==m.projectId:file.toLowerCase()!==j.projectFile.toLowerCase())
 const target=other?select('target','载入位置','original',[['original','打开来源项目 · '+base(j.projectFile)],['current','当前项目 · '+m.name]]):''
 const choice=await ask('复制 '+items.length+' 项分析到草稿？',target+hint('轨迹 · '+j.batchSource)+
   hint('替换所选项目的轨迹分析草稿，保留原结果。核对分组和参数后再运行。'),'载入草稿')
 if(!choice)return
 if(other&&choice.target==='original'&&!await openProject(j.projectFile))return
 await go(8)
 trajectoryUI.restore(j.batchSource,items)
 changed();draw(false)
 toast('已载入 '+items.length+' 项分析，尚未提交。')
}
async function action(op,button){
 if(page===4&&flowUI.commitActive?.()===false)return
 if(op.startsWith('seg:'))return segmentsAction(op)
 if(op.startsWith('space:'))return spaceAction(op)
 if(op.startsWith('archive:'))return archiveAction(op)
 if(op.startsWith('ta:'))return trajectoryUI.action(op.slice(3))
 if(op.startsWith('taResult:')||op.startsWith('taRetry:'))return analysisResultAction(op,button)
 if(op.startsWith('wf:'))return flowUI.act(op)
 if(op.startsWith('outputUse:')||op.startsWith('outputSave:'))return outputAction(op)
 if(op==='search')return openSearch()
 if(op.startsWith('restraint:'))return restraintAction(op)
 if(op.startsWith('center:'))return centerAction(op)
 if(op.startsWith('queue:'))return queueAction(op)
 if(op.startsWith('official'))return officialAction(op,button)
 const [key,arg]=op.split(':'),k=Number(arg)
 switch(key){
 case 'fold':button.classList.toggle('open');syncFold(button);return
 case 'goto':return go(k,true)
 case 'analysis':return setAnalysis('analysis',arg)
 case 'analysisFile':{
  const f=await invoke('pick_file',{kind:page===8?'trajectory':'xsd'})
  if(f)return setAnalysis(arg,f)
  return
 }
 case 'runAnalysis':return submitAnalysis()
 case 'csv':return notice('CSV 数据预览 · 前 32 KB',await rpc('csv',{id:jobs[k].id}))
 case 'new':return openProject('')
 case 'open':{const f=await invoke('pick_file',{kind:'project'});if(f)await openProject(f);return}
 case 'recent':return openRecent(button.closest('[data-recent-file]').dataset.recentFile)
 case 'save':case 'saveas':return save(key==='saveas')
 case 'import':return addFile(await invoke('pick_file',{kind:'structure'}))
 case 'choose':return go(6,true)
 case 'builtForce':return useForForce(m.builds[k])
 case 'build':return performBuild()
 case 'exportXsd':case 'libraryInfo':case 'add':case 'input':{
  const ref=button.closest('[data-library-key]')?.dataset.libraryKey
  if(!ref||!keys.includes(ref))throw Error('组分库已变化，请刷新后重新选择文件。')
  if(key==='exportXsd')return exportModel(ref)
  if(key==='libraryInfo')return detailsForLibrary(ref)
  return use(ref,key==='input')
 }
 case 'detail':return conformerDetails(m.builds[k])
 case 'runInfo':return runInfo(button.dataset.runId)
 case 'builtAdd':case 'builtInput':return use(m.builds[k].key,key==='builtInput',m.builds[k].hash)
 case 'minus':case 'plus':m.components[k].count=Math.min(2147483647,Math.max(1,m.components[k].count+(key==='plus'?1:-1)));break
 case 'remove':m.components.splice(k,1);break
 case 'box':m.boxMode=k?'density':'length';break
 case 'module':m.module=modId[k];break
 case 'adsPick':return pickAdsorbate(arg==='host')
 case 'adsRemove':if(m.module==='Sorption')m.adsorption.guest=null;else m.adsorption.guests.splice(k,1);break
 case 'params':return params(k)
 case 'unpick':{
  const [task]=m.choices[m.module].splice(k,1)
  const input=[...document.querySelectorAll('[data-task]')].find(el=>el.dataset.task===task)
  if(input)input.checked=false
  changed();return draw(false,true)
 }
 case 'connect':return checkMS()
 case 'preferences':{
  const dir=await invoke('select_folder')
  if(dir){await rpc('preferences',{key:arg,dir});await load();if(arg==='installRoot')await checkMS()}return
 }
 case 'packPreset':return setPackingPreset(arg)
 case 'pack':case 'compute':return submit(key)
 case 'output':{
  const dir=await invoke('select_folder')
  if(!dir)return
  m.outputRoot=dir;break
 }
 case 'resetout':m.outputRoot='';break
 case 'folder':case 'raw':case 'model':case 'project':
  await rpc('openResult',{id:jobs[k].id,kind:key,index:Number(op.split(':')[2]||0)});return
 case 'next':{
  const j=jobs[k]
  if(j.outputs?.length===1)return useFlowOutput(j,j.outputs[0],false)
  if(!await ask('使用这次计算的结构？',hint(j.name+' · '+j.outputDocument)+hint('将结果直接关联到当前项目「'+m.name+'」。请保留原文件。也可单独收藏到个人组分库。'),'设为输入'))return
  const key='result/'+j.id+'/'+base(j.outputDocument)
  await use(key,true)
  if(j.recipeStamp)m.input.recipeStamp=j.recipeStamp
  return
 }
 case 'result':return addFile(jobs[k].outputDocument)
 case 'workbench':return go(4,true)
 case 'currentJobs':return go(5,true,'project')
 case 'jobs':return go(5,true)
 case 'log':return notice('任务日志 · 最近 12,000 字符',await rpc('log',{id:jobs[k].id}))
 case 'copywork':return copy(jobs[k].workDir)
 case 'copydir':return copy(jobs[k].jobDir)
 case 'reload':return load()
 case 'ask':case 'askCurrent':return question()
 case 'askAll':if(page===8)return question(true);return
 case 'taHistory':return chooseAnalysisTrajectory()
 case 'runAnalysisAll':return submitAnalysis(true)
 default:throw Error('未识别的操作')
 }
 changed();draw(false)
}
function analysisMenu(open=false,last=false,restoreFocus=false){
 const menu=$('#taQuestionChoices')
 if(!menu)return
 const trigger=$('[data-ta-menu]')
 if(open&&(busy||trigger.disabled))return
 menu.hidden=!open
 trigger.setAttribute('aria-expanded',String(open))
 if(open)(last?menu.lastElementChild:menu.firstElementChild).focus({preventScroll:true})
 else if(restoreFocus)trigger.focus({preventScroll:true})
}
document.addEventListener('keydown',e=>{
 if(page!==8||dialog.open)return
 const inside=e.target.closest?.('#taQuestionChoices')
 if(!inside&&e.target.closest?.('[data-ta-menu]')&&['ArrowUp','ArrowDown'].includes(e.key)){
  e.preventDefault();analysisMenu(true,e.key==='ArrowUp');return
 }
 if(!inside)return
 if(e.key==='Escape'||e.key==='Tab'){
  if(e.key==='Escape')e.preventDefault()
  analysisMenu(false,false,true)
 }else if(['ArrowUp','ArrowDown','Home','End'].includes(e.key)){
  e.preventDefault()
  analysisMenu(true,e.key==='End'||e.key!=='Home'&&e.target===inside.firstElementChild)
 }
})
document.addEventListener('pointerdown',e=>{
 if(page===8&&!e.target.closest('.taQuestions')&&$('#taQuestionChoices:not([hidden])'))analysisMenu()
})
document.addEventListener('click',e=>{
 if(page===8){
  if(e.target.closest('[data-ta-menu]'))return analysisMenu($('#taQuestionChoices').hidden)
  if($('#taQuestionChoices:not([hidden])'))analysisMenu(false,false,!!e.target.closest('#taQuestionChoices'))
 }
 const b=e.target.closest('[data-op]')
 if(b){
  const op=b.dataset.op
  const destination=op==='workbench'||op==='goto:11'?4:op.startsWith('goto:')?Number(op.slice(5)):null
  if(pageRead?.loading&&pageRead.to===destination)return
  guard(()=>action(op,b),destination!==null||op==='search'||op==='open'||op==='new'||op.startsWith('recent:'))
 }
})
document.addEventListener('input',({target:t})=>{
 if(page===4&&!t.closest('dialog')&&flowUI.input(t))return
 if(t.id==='filter')for(const d of document.querySelectorAll('[data-filter]'))d.style.display=d.dataset.filter.toLowerCase().includes(t.value.toLowerCase())?'':'none'
 if(t.id==='geometryLimit')return editGeometryLimit(t)
 // Keyboard saves and native close can run before the browser emits change.
 if(t.dataset.count!==undefined&&!t.closest('dialog'))return updateQuantity(t,false)
 if(t.closest('dialog')||!t.dataset.key)return
 if(t.dataset.key.startsWith('packOptions.'))return updatePackingOption(t)
 if(t.dataset.key.startsWith('research.')){
   const {module,analysis}=analysisPage()
   m.research[module]??={analysis}
 }
 let a=m,ks=t.dataset.key.split('.'),last=ks.pop()
 for(const k of ks)a=a[k]
 const trajectory=t.dataset.key.startsWith('research.trajectory.')
 if(trajectory&&/^selection[AB]$/.test(last)&&a[last]&&a['group'+last.at(-1)]==null)
  a['group'+last.at(-1)]='Set'
 a[last]=t.type==='number'?(t.value===''&&(ks[0]==='restraints'||trajectory)?'':Number(t.value)):t.value
 if(trajectory)trajectoryUI.sync()
 changed()
})
function updateQuantity(t,commit){
 const r=m.components[Number(t.dataset.count)]
 if(!r||!t.isConnected)return
 const v=t.valueAsNumber
 if(!Number.isSafeInteger(v)||v<1||v>2147483647){
  if(!commit){changed();return}
  t.value=r.count
  toast('数量须为 1 到 2147483647 之间的整数')
  return
 }
 if(commit)t.value=v
 if(v===r.count)return
 r.count=v
 changed()
 t.closest('.table').children[3].textContent=bad(r)||info[r.key].charge==null?'—':info[r.key].charge*r.count
 const prev=beforeDraw()
 $('.prop').innerHTML=recipe()[1]
 afterDraw(prev)
 $('footer .number').textContent='总形式电荷 '+totals().charge
}
document.addEventListener('change',({target:t})=>{
 if(t.closest('dialog'))return
 if(t.id==='geometryLimit')return t.reportValidity()
 if(t.dataset.key?.startsWith('packOptions.'))return finishPackingOption(t)
 if(t.dataset.key&&t.type==='number'&&(!t.checkValidity()||!t.value||(+t.value<=0&&!t.dataset.key.startsWith('research.')&&t.dataset.key!=='adsorption.equilibrationSteps')))toast('数值超出范围，请检查后再保存。')
 if(t.dataset.key==='name')$('header b').textContent=t.value
 if(t.dataset.count!==undefined)return updateQuantity(t,true)
 if(t.dataset.task){
  const a=m.choices[m.module],s=t.dataset.task
  if(t.checked)a.push(s);else if(a.includes(s))a.splice(a.indexOf(s),1)
  changed();draw(false,true)
 }
})
document.addEventListener('keydown',e=>{
 if(dialog.open||!e.ctrlKey)return
 const op={s:e.shiftKey?'saveas':'save',o:'open',n:'new'}[e.key.toLowerCase()]
 if(op){e.preventDefault();guard(()=>action(op),op==='open'||op==='new')}
})
let polling=false,lastPulse=0,pulsePending=false
async function updateMini(){
 if(!liveProgressSupported||document.hidden||busy||page===5||polling||pulsePending)return
 // Refresh frequently for active work, and only occasionally for an idle desktop.
 if(performance.now()-lastPulse<30000&&lastPulse)return
 pulsePending=true
 const view=$('.work')
 try{
  const rows=await rpc('activeJobs')
  if(page!==5&&view===$('.work')&&!busy){
   lastPulse=rows.length?0:performance.now()
   window.mnPulse?.update(rows)
  }
 }catch{
  if(view===$('.work')&&page!==5){lastPulse=performance.now();window.mnPulse?.update(null)}
 }
 finally{pulsePending=false}
}

function readingJob(){
 const selection=window.getSelection()
 return !!$('.content :is(input,select,textarea):focus')||
   (!selection.isCollapsed&&$('.content').contains(selection.anchorNode))
}
setInterval(async()=>{
 if(page!==5)return updateMini()
 if(document.hidden||dialog.open||polling||busy||readingJob())return
 const visit=$('.work')
 polling=true
 try{
  const {jobs:next,info:q}=await queueSnapshot()
  if(page!==5||visit!==$('.work')||busy||dialog.open||readingJob())return
  window.mnPulse?.update(next)
  window.MNLiveChart?.refresh()
  if(['maxCores','availableCores','waiting','active','blocked'].every(k=>q[k]===queueInfo[k])&&JSON.stringify(next)===JSON.stringify(jobs))return updateQueueMemory(q)
  renderQueueUpdate(next,q)
 }
 catch(e){if(page===5&&visit===$('.work'))toast(String(e))}finally{polling=false}
},6000)
draw();guard(startup)

function confirmClose(){
 return new Promise(resolve=>{
  dialog.innerHTML=`<form method="dialog" class="closePrompt">
   <h2>关闭前保存修改？</h2>
   <button value="cancel" class="cancelClose" aria-label="取消关闭" title="取消关闭（Esc）">
    <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 3l10 10M13 3L3 13" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>
   </button>
   <p class="hint">「${esc(m.name||'未命名项目')}」有未保存的修改。<br>已提交的后台任务会继续运行。</p>
   <div class="closeChoices">
    <button value="discard" class="soft">不保存</button>
    <button value="save" class="primary" autofocus>保存</button>
   </div>
  </form>`
  dialog.returnValue=''
  dialog.onclose=()=>resolve(dialog.returnValue)
  dialog.showModal()
 })
}

window.requestClose=async()=>{
 if(busy||dialog.open){toast('请先完成当前操作');return}
 if(page===4&&flowUI.commitActive?.()===false)return
 if(!validCountDraft())return
 if(!dirty)return invoke('close_confirmed')
 await guard(async()=>{
   const choice=await confirmClose()
   if(choice==='discard'||(choice==='save'&&await save()))await invoke('close_confirmed')
 })
}

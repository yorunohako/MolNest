const invoke=(cmd,p={})=>window.__TAURI__.core.invoke(cmd,p)
const rpc=(method,params={})=>invoke('rpc',{method,params})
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
 // A page-only workbench load can be left. Saves, submissions and actions that
 // attach an input or focus a setting still own the guard until they finish.
 const interrupted=leave&&workbenchLoading()?workbenchRead:null
 if(busy&&!interrupted){
  if(guarding?.checkingMS)toast('本次操作未执行，请在 MS 连接检查完成后重试。')
  return
 }
 if(interrupted)leaveWorkbench()
 const owner=guarding={}
 busy=true
 const wait=$('.wait')
 const id=setTimeout(()=>{if(guarding===owner&&!owner.checkingMS&&!workbenchLoading())wait.hidden=false},300)
 try{await action()}catch(e){
  if(guarding===owner){console.error(e);await notice('操作未完成',e.message||String(e))}
 }finally{
  clearTimeout(id)
  if(guarding===owner){
   wait.hidden=true;busy=false
   // An open dialog may have been cancelled, or the destination failed to load.
   if(interrupted&&page===4&&!workbenchRead){page=interrupted.from;draw(false)}
  }
 }
}
function changed(){dirty=true;const el=$('header small');if(el)el.textContent='未保存'}
let libraryVersion=0
const libraryRefs=()=>[...m.builds,...m.components,m.input,...m.adsorption.guests,m.adsorption.guest].filter(Boolean).map(r=>r.key)
function applyLibrary(d,items){
 prefs=d.prefs;keys=d.keys;definitions=d.definitions
 info=Object.fromEntries(items.map(item=>[item.key,item]))
 markBuilds()
}
async function refresh(){
 ++libraryVersion
 const d=await rpc('init'),refs=libraryRefs()
 applyLibrary(d,refs.length?await rpc('inspect',{keys:refs}):[])
}
async function checkMS(){
 const button=$('[data-op=connect]'),status=$('.msStatus'),results=$('.msResults'),pref=$('[data-ms-check]')
 // Keep the button and live region mounted. A user may tab away while the RPC runs.
 guarding.checkingMS=true
 $('.wait').hidden=true
 button.setAttribute('aria-disabled','true')
 button.setAttribute('aria-busy','true')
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
async function load(){
 await refresh()
 env=await rpc('environment')
 draw()
 rpc('chemStatus').then(x=>{chemState=x.available?'RDKit 就绪':'不可用';if(!busy&&[1,7].includes(page)&&!$('input:focus'))draw(false)}).catch(()=>chemState='不可用')
}
let officialCatalog,workbenchRead,reading=0
function workbenchLoading(){return page===4&&!!workbenchRead?.loading}
function leaveWorkbench(){
 const old=workbenchRead
 workbenchRead=null
 for(const request of old?.queue||[])request.resolve()
}
// Native RPCs cannot be aborted after invocation. Keep only the newest page's
// pending reads and at most two in flight, including reads from a previous visit.
function pumpWorkbench(){
 while(reading<2&&workbenchRead?.queue.length){
  const {method,params,resolve,reject}=workbenchRead.queue.shift()
  reading++
  rpc(method,params).then(resolve,reject).finally(()=>{reading--;pumpWorkbench()})
 }
}
async function enterWorkbench(direct){
 const owner=workbenchRead={from:page,project:m,file,queue:[],loading:direct&&(!officialCatalog||!!file)}
 const current=()=>workbenchRead===owner&&owner.project===m&&owner.file===file
 const read=(method,params)=>new Promise((resolve,reject)=>{
  owner.queue.push({method,params,resolve,reject})
  pumpWorkbench()
 })
 const version=++libraryVersion,refs=libraryRefs()
 if(owner.loading){page=4;draw()}
 const catalog=officialCatalog||read('officialCatalog')
 const history=file?read('history',{file,project:m}).then(rows=>({rows}),e=>({rows:[],error:e.message||String(e)})):{rows:[]}
 const library=Promise.all([read('init'),refs.length?read('inspect',{keys:refs}):[]])
 const update=([d,items])=>{
  if(!current()||version!==libraryVersion)return
  const actual=libraryRefs()
  if(refs.length===actual.length&&refs.every((k,i)=>k===actual[i]))applyLibrary(d,items)
 }
 // The editor needs the catalog and a fresh submitted-ID list. Lookup data for
 // the input picker can update in place without replacing fields being edited.
 if(direct)library.then(update).catch(e=>{if(current()&&version===libraryVersion)toast('组分库刷新失败 · '+(e.message||String(e)))})
 try{
  const [tasks,runs]=await Promise.all([catalog,history,direct?null:library.then(update)])
  if(!current())return
  officialCatalog=tasks;projectRuns=runs.rows;historyError=runs.error||''
  const animate=!owner.loading
  owner.loading=false;page=4;draw(animate)
 }catch(e){
  if(!current())return
  leaveWorkbench()
  if(direct){page=owner.from;draw(false)}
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
async function go(i,direct=false){
 if(i===11)i=4
 flowUI.leave()
 leaveWorkbench()
 if(i===4)return enterWorkbench(direct)
 if(i===0)prefs.recent=await rpc('recent')
 if(i===5&&page!==5)jobFilter='all'
 if(i===5)await Promise.all([readQueue(),readProjectRuns(),refresh()])
 if(i===12)await loadRestraintPage()
 if(i===1||i===6||i===3||i===8)await refresh()
 page=i;draw()
}
async function save(as=false){
 let f=file
 if(as||!file)f=await invoke('save_file',{suggested:m.name.replace(/[\\/:*?"<>|]/g,'_')+'.molp'})
 if(!f)return false
 if(page===11&&!await prepareUnified('save'))return false
 const fork=!!file&&f.toLowerCase()!==file.toLowerCase()
 if(fork&&m.workflow?.steps.length){
  officialCatalog??=await rpc('officialCatalog');await readProjectRuns()
  if(historyError)throw Error(historyError)
 }
 const data=await rpc('save',{project:fork&&m.workflow?.steps.length?flowUI.fork():m,file:f,fork,revision:f===file?revision:null})
 if(fork){m=data.project;projectRuns=[];historyError=''}
 m.name=data.project.name;m.projectId=data.project.projectId;file=data.file;revision=data.revision;dirty=false
 await refresh();draw(false);toast('已保存 · '+base(file));return true
}
async function openProject(f){
 if(dirty&&!await ask('放弃未保存的修改？',hint('可以取消后先保存当前项目。'),'放弃修改'))return
 let next=f?await rpc('open',{file:f}):{project:blank(),file:'',revision:''}
 leaveWorkbench()
 file=next.file;revision=next.revision;m=next.project;projectRuns=[];buildProblem=null;historyError='';dirty=false;page=0
 await refresh();draw()
 const err=[...m.components,m.input,...m.adsorption.guests,m.adsorption.guest].filter(r=>r&&bad(r))
 if(err.length)await notice('项目组分需要检查',err.map(r=>r.key+' · '+bad(r)).join('\n')+'\n请恢复个人库中的原文件，或移除后重新选择。相关任务已禁用。')
 return true
}
async function use(key,asInput,expectedHash){
 const [i]=await rpc('inspect',{keys:[key]})
 if(i.error)throw Error(i.error)
 info[key]=i
 if(expectedHash&&i.hash!==expectedHash)throw Error('入库文件已变化，请重新核对。')
 const ref={key,hash:i.hash}
 if(asInput){m.input=ref;changed();if(page===4&&flowUI.isLocator())draw(false);else{await go(4);flowUI.attach(ref)}return}
 if(i.periodic)throw Error('此结构已有周期性晶胞，可选择「用于计算」。')
 const r=m.components.find(r=>r.key===key)
 if(r&&bad(r))throw Error('同名文件已变化，请先从配方移除旧引用。')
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
 const q=note+(env.support?'已按本机 MaterialsScript 帮助核对。不要推荐标为不可用的设置，帮助无法核实的功能请单独注明。':'')+'\n'+(page===4&&!flowUI.isLocator()?flowUI.guide():makeGuidance(historyError?null:projectRuns,page===8&&all))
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
async function chooseAnalysisTrajectory(){
 await readProjectRuns()
 if(historyError)throw Error(historyError)
 const sources=projectRuns.filter(j=>!removedJob(j)).flatMap(j=>(j.outputs||[]).filter(o=>o.type==='trajectory').map(o=>{
  const tag=base(j.jobDir||'').match(/^(\d+)_/)?.[1]
  return [o.key,[tag?'#'+tag:j.name,'第 '+o.step+' 步',officialTasks[o.task]||o.task,base(o.path)].join(' · ')]
 }))
 if(!sources.length)throw Error('本项目暂无可用轨迹。可直接选择 XTD 文件，或先打开包含动力学结果的项目。')
 const choice=await ask('选择项目轨迹',select('key','共用输入',sources[0][0],sources)+hint('全部分析共用此轨迹。更换后请核对原子顺序和分组。'),'选择')
 if(!choice)return
 const v=await rpc('flowFile',{key:choice.key})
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
 case 'recipeHydrogen':return recipeHydrogen()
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
 case 'choose':return go(6)
 case 'builtForce':return useForForce(m.builds[k])
 case 'build':return performBuild()
 case 'exportXsd':return exportModel(keys[k])
 case 'libraryInfo':return detailsForLibrary(keys[k])
 case 'detail':return conformerDetails(m.builds[k])
 case 'runInfo':return runInfo(k)
 case 'builtAdd':case 'builtInput':return use(m.builds[k].key,key==='builtInput',m.builds[k].hash)
 case 'add':case 'input':return use(keys[k],key==='input')
 case 'minus':case 'plus':m.components[k].count=Math.max(1,m.components[k].count+(key==='plus'?1:-1));break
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
 case 'currentJobs':await go(5);jobFilter='project';return draw(false)
 case 'jobs':return go(5)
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
  guard(()=>action(op,b),op==='open'||op==='new'||op.startsWith('recent:')||op.startsWith('goto:')&&op!=='goto:4'&&op!=='goto:11')
 }
})
document.addEventListener('input',({target:t})=>{
 if(page===4&&!t.closest('dialog')&&flowUI.input(t))return
 if(t.id==='filter')for(const d of document.querySelectorAll('[data-filter]'))d.style.display=d.dataset.filter.toLowerCase().includes(t.value.toLowerCase())?'':'none'
 if(t.id==='geometryLimit')return editGeometryLimit(t)
 if(t.closest('dialog')||!t.dataset.key)return
 if(t.dataset.key.startsWith('packOptions.'))return updatePackingOption(t)
 if(t.dataset.key.startsWith('research.')){
   const {module,analysis}=analysisPage()
   m.research[module]??={analysis}
 }
 let a=m,ks=t.dataset.key.split('.'),last=ks.pop()
 for(const k of ks)a=a[k]
 const trajectory=t.dataset.key.startsWith('research.trajectory.')
 a[last]=t.type==='number'?(t.value===''&&(ks[0]==='restraints'||trajectory)?'':Number(t.value)):t.value
 if(trajectory)trajectoryUI.sync()
 changed()
})
document.addEventListener('change',({target:t})=>{
 if(t.closest('dialog'))return
 if(t.id==='geometryLimit')return t.reportValidity()
 if(t.dataset.key?.startsWith('packOptions.'))return finishPackingOption(t)
 if(t.dataset.key&&t.type==='number'&&(!t.checkValidity()||!t.value||(+t.value<=0&&!t.dataset.key.startsWith('research.')&&t.dataset.key!=='adsorption.equilibrationSteps')))toast('数值超出范围，请检查后再保存。')
 if(t.dataset.key==='name')$('header b').textContent=t.value
 if(t.dataset.count!==undefined){
  const v=+t.value,r=m.components[Number(t.dataset.count)]
  if(Number.isSafeInteger(v)&&v>=1&&v<=2147483647){r.count=v;changed()}else toast('数量须为正整数')
  t.value=r.count
  t.closest('.table').children[3].textContent=bad(r)||info[r.key].charge==null?'—':info[r.key].charge*r.count
  const prev=beforeDraw()
  $('.prop').innerHTML=recipe()[1]
  afterDraw(prev)
  $('.number').textContent='总形式电荷 '+totals().charge
 }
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
let polling=false
setInterval(async()=>{
 if(page!==5||document.hidden||dialog.open||polling||busy||$('.prop input:focus'))return
 polling=true
 try{
  const [next,q]=await Promise.all([rpc('jobs'),rpc('queue',{action:'info'})])
  if(page!==5||busy||dialog.open||JSON.stringify(next)===JSON.stringify(jobs)&&q.maxCores===queueInfo.maxCores)return
  // A newly arrived verification panel on an earlier item must not shift the open rows.
  const paths=[...document.querySelectorAll('[data-job] details[open]')].map(el=>{
   const job=el.closest('[data-job]'),row=el.closest('.jobAnalysis')
   const item=row?[...job.querySelectorAll('.jobAnalysis')].indexOf(row):-1
   return [job.dataset.job,item,[...(row||job).querySelectorAll('details')].indexOf(el)]
  })
  jobs=next;queueInfo=q;draw(false)
  const cards=new Map([...document.querySelectorAll('[data-job]')].map(el=>[el.dataset.job,el]))
  for(const [id,index,i] of paths){
   const card=cards.get(id),scope=index<0?card:card?.querySelectorAll('.jobAnalysis')[index]
   const item=scope?.querySelectorAll('details')[i]
   if(item)item.open=true
  }
 }
 catch(e){toast(String(e))}finally{polling=false}
},6000)
draw();guard(load)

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
 if(!dirty)return invoke('close_confirmed')
 await guard(async()=>{
   const choice=await confirmClose()
   if(choice==='discard'||(choice==='save'&&await save()))await invoke('close_confirmed')
 })
}

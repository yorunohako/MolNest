const researchPages=['trajectory','force','wet']
let definitions
function analysisPage(){
 const module=researchPages[page-8]
 const group=definitions.catalog[module]
 const data=m.research[module]||{}
 const analysis=Object.hasOwn(group.items,data.analysis)?data.analysis:Object.keys(group.items)[0]
 const [label,keys,note]=group.items[analysis]
 return {group,module,data,analysis,label,keys,note}
}
async function setAnalysis(key,value){
 const {module,data,analysis}=analysisPage()
 if(module==='trajectory'&&key==='source'&&data.source&&data.source!==value){
  const n=trajectoryUI.items().length
  if(n&&!await ask('更换轨迹？',hint('这会更换 '+n+' 项分析共用的轨迹。请核对新轨迹的原子编号、分组和键连接。')+hint(value),'更换轨迹'))return
 }
 m.research[module]={...data,analysis,[key]:value}
 if(module==='trajectory')trajectoryUI.sync()
 changed()
 if(module==='trajectory'&&key!=='source'){
  const focus=key==='analysis'?'.taEditor .analysisTabs .sel':'[data-key="research.trajectory.group'+key.slice(-1)+'"]'
  trajectoryUI.edit(focus)
 }else draw(false)
}
function trajectoryGroup(data,key){
 const side=key.slice(-1)
 const param='group'+side
 const kind=data[param]??(data[key]?'Set':'All')
 const options=definitions.groupModes
 if(!Object.hasOwn(options,kind))return {label:'无效分组',kind:'',side,param}
 const [label,fieldName,example]=options[kind]
 return {kind,side,param,label,fieldName,example}
}
const structureModes=['Water','WaterO','NonWater','Oxygen','CarboxylO']
function groupOptions(kind,expanded=structureModes.includes(kind)){
 const modes=Object.keys(definitions.groupModes).filter(id=>!structureModes.includes(id))
 if(expanded)modes.push(...structureModes.filter(id=>Object.hasOwn(definitions.groupModes,id)))
 const options=modes.map(id=>[id,definitions.groupModes[id][0]])
 if(!expanded)options.push(['more','更多结构筛选…'])
 if(!kind)options.unshift(['','重新选择分组'])
 return options
}
// Expand just this field. Consume the menu command before either editor can
// change its model, clear an argument or mark the project dirty.
document.addEventListener('input',e=>{
 const target=e.target
 if(!target.matches('select[data-ta-mode],select[data-key^="research.trajectory.group"]'))return
 if(target.value!=='more'){
  target.dataset.previousMode=target.value
  return
 }
 e.stopImmediatePropagation()
 const previous=target.dataset.previousMode??[...target.options].find(o=>o.defaultSelected)?.value
 const expanded=target.cloneNode(false)
 for(const [id,label] of groupOptions(previous,true))expanded.add(new Option(label,id,id===previous,id===previous))
 target.replaceWith(expanded)
 expanded.focus({preventScroll:true})
 if(e.isTrusted&&navigator.userActivation.isActive)expanded.showPicker?.()
},true)
function groupField(data,key){
 const {kind,side,param,fieldName,example}=trajectoryGroup(data,key)
 const options=groupOptions(kind)
 return '<div class="taGroup">'+select('research.trajectory.'+param,'分组 '+side,kind,options)+
 (kind==='Recipe'?recipeUI.field(side,data[key]):fieldName?field('research.trajectory.'+key,fieldName+' '+side,data[key]??'','text','placeholder="'+esc(example)+'"')+hint(example):'')+'</div>'
}
function groupingHelp(analysis){
 const dual=definitions.catalog.trajectory.items[analysis][1].includes('selectionB')
 return hint('按第一帧的固定键连接分组。原子编号从 1 开始，采用 MS UnitCell 顺序。')+
  '<div role="status" class="taRecipeNote"></div>'+
  (dual?'<div role="status" data-ta-pair></div>':'')
}
document.addEventListener('change',({target})=>{
 if(!/^research\.trajectory\.group[AB]$/.test(target.dataset.key||''))return
 setAnalysis('selection'+target.dataset.key.slice(-1),'')
})
function analysisSummary(){
 const {group,data,analysis,label,keys}=analysisPage()
 const params=keys.map(k=>{
  const [name,initial]=definitions.fields[k]
  const value=data[k]??initial
  if(k.startsWith('selection')){
   const {label,kind}=trajectoryGroup(data,k)
   if(kind==='Recipe')return name+'　'+recipeLabel(value)
   return name+'　'+label+(value?' · '+value:'')
  }
  return name+'　'+(value===''?(k==='forcefields'?'未填写':'全体系'):value)
 })
 return [group.label+' · '+label,data.source||'未选输入',...(analysis==='Droplet'?[data.water||'未选水盒']:[]),...params,m.cores+' 核'].join('\n')
}
function researchView(){
 const {group,module,data,analysis,label,keys,note}=analysisPage()
 const traj=module==='trajectory',drop=analysis==='Droplet'
 const fileRow=(k,title)=>'<div class="sheet">'+bar('<strong>'+title+'</strong>',btn('analysisFile:'+k,data[k]?'更换文件':'选择文件','push soft'))+hint(data[k]||'尚未选择')+'</div>'
 const settings=keys.map(k=>{
  if(traj&&k.startsWith('selection'))return groupField(data,k)
  const [name,v,min,max]=definitions.fields[k]
  const integer=['atomA','atomB','intervals'].includes(k)
  return field('research.'+module+'.'+k,name,data[k]??v,min===null?'text':'number',min===null?'placeholder="输入力场名称"':'min="'+min+'" step="'+(integer?'1':'any')+'" '+(max==null?'':'max='+max))
 }).join('')
 const tabs='<div class="tabs analysisTabs">'+Object.entries(group.items).map(([id,[name]])=>btn('analysis:'+id,esc(name),analysis===id?'sel':'')).join('')+'</div>'
 if(traj)return trajectoryUI.view(tabs,settings)
 return [title(group.label)+hint(module==='force'?'Forcite Energy · 比较相同坐标下的计算结果。':'Wetting · 使用轴向对齐的三维正交盒和单个水滴。')+
 tabs+fileRow('source',drop?'含真空层的基底 · XSD':analysis==='ContactAngle'?'水滴快照 · XSD':'待检查结构 · XSD')+
 (drop?fileRow('water','有完整三原子水分子的水盒 · XSD'):'')+
 '<h3>'+esc(label)+'</h3>'+hint(note)+'<div class="analysisFields">'+settings+'</div>',
 '<h2>运行设置</h2>'+field('cores','CPU 核心数',m.cores,'number','min=1 max=256')+
 row('输出文件',drop?'XSD':'CSV')+hint(outputLocation())+
 fold('使用说明',hint('随项目保存输入文件的绝对路径。迁移项目后请重新选择。')+
 hint(module==='force'?'采用力场分配电荷。结果供诊断，不能按绝对能量直接排名。':'先构建水滴，再单独做动力学，最后选取稳定阶段快照估算接触角。')+
 hint('实验功能 · 已验证接口传参，尚未验证真实 MS 数值。'),true),
 btn('runAnalysis','检查并提交','primary',!data.source||(drop&&!data.water))]
}
async function submitAnalysis(batch=false){
 const {module,note}=analysisPage()
 if(!env.available)throw Error('请在我的项目中连接 MS')
 if(batch&&module!=='trajectory')throw Error('批量分析仅适用于轨迹')
 const invalid=[...document.querySelectorAll('.content input[type=number]')].find(el=>!el.value||!el.checkValidity())
 if(invalid)throw Error('请检查 '+invalid.closest('label').textContent)
 const list=batch?trajectoryUI.items():null
 if(module==='trajectory')trajectoryUI.check(batch)
 const gate=await review('research',module,batch?{batch:true}:{})
 const body=batch?trajectoryUI.summary(list):hint(analysisSummary())+hint(note)
 const options=batch&&m.logMode==='ask'?select('logMode','日志方式','merged',logOpts.slice(1)):''
 const confirm=await ask(batch?'提交 '+list.length+' 项轨迹分析？':'提交到 Materials Studio？',gate.html+body+options+hint(outputLocation())+
   warn('将保存项目并启动真实任务，可能使用 MS 许可证。'),'保存并提交')
 if(!confirm)return
 if((dirty||!file)&&!await save())return
 const request=batch?{batch:true,logMode:confirm.logMode||m.logMode}:{}
 const r=await rpc('submit',{file,revision,kind:'research',module,...gate.params,...request})
 await go(5);toast(batch?'已提交 '+list.length+' 项分析，合为一条任务记录':'已提交 '+r.id)
}

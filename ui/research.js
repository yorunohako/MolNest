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
 changed();draw(false)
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
function groupField(data,key){
 const {kind,side,param,fieldName,example}=trajectoryGroup(data,key)
 const options=Object.entries(definitions.groupModes).map(([id,[name]])=>[id,name])
 if(!kind)options.unshift(['','重新选择分组'])
 return '<div style="min-width:0">'+select('research.trajectory.'+param,'分组 '+side,kind,options)+
 (fieldName?field('research.trajectory.'+key,fieldName+' '+side,data[key]??'','text','placeholder="'+esc(example)+'"')+hint(example):'')+'</div>'
}
function trajectoryPresets(analysis){
 if(analysis==='MSD'||analysis==='Diffusion')return [['水氧','WaterO'],['氧分子','Oxygen']]
 if(analysis==='HydrogenBonds')return [['水与非水','Water','NonWater'],['水与羧酸根氧','Water','CarboxylO'],['水与水','Water','Water']]
 return [['钙与羧酸根氧','Element','CarboxylO','Ca'],['钙与水氧','Element','WaterO','Ca'],['水氧与羧酸根氧','WaterO','CarboxylO']]
}
function recipeGroupChoices(){
 return m.components.filter(c=>!bad(c)&&info[c.key]?.formula&&info[c.key].formula!=='H2O').map(c=>{
  const formula=info[c.key].formula
  return [formula,nameOf(c.key)+' · '+formula]
 })
}
async function recipeHydrogen(){
 const result=await ask('选择与水配对的组分',select('formula','配方组分','',[['','请选择'],...recipeGroupChoices()])+
  hint('按完整分子式匹配所有同式的连通组分。若有同分异构体、成键变化或组分文件包含多个分子，请改用原子编号或已有集合。'),'填入分组')
 if(!result?.formula)return
 m.research.trajectory={...m.research.trajectory,analysis:'HydrogenBonds',groupA:'Water',selectionA:'',groupB:'Formula',selectionB:result.formula}
 trajectoryUI.sync();changed();draw(false)
}
function groupingHelp(analysis){
 return '<div class="row" style="flex-wrap:wrap">'+trajectoryPresets(analysis).map(([title],i)=>
 '<button class="soft" type="button" data-group-preset="'+i+'">'+esc(title)+'</button>').join('')+
 (analysis==='HydrogenBonds'&&recipeGroupChoices().length?btn('recipeHydrogen','水与配方组分…','soft'):'')+'</div>'+
 hint('按第一帧的固定键连接分组。编号从 1 开始，采用 MS UnitCell 原子顺序。选择不匹配时任务会报错。')
}
document.addEventListener('change',({target})=>{
 if(!/^research\.trajectory\.group[AB]$/.test(target.dataset.key||''))return
 setAnalysis('selection'+target.dataset.key.slice(-1),'')
})
document.addEventListener('click',({target})=>{
 const preset=target.closest('[data-group-preset]')
 if(!preset||page!==8||busy)return
 const {analysis,data}=analysisPage()
 const [,groupA,groupB,selectionA='']=trajectoryPresets(analysis)[Number(preset.dataset.groupPreset)]
 m.research.trajectory={...data,analysis,groupA,selectionA,...(groupB?{groupB,selectionB:''}:{})}
 trajectoryUI.sync();changed();draw(false)
})
function analysisSummary(){
 const {group,data,analysis,label,keys}=analysisPage()
 const params=keys.map(k=>{
  const [name,initial]=definitions.fields[k]
  const value=data[k]??initial
  if(k.startsWith('selection')){
   const {label}=trajectoryGroup(data,k)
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

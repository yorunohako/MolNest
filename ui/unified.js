// The existing project fields remain the source of truth for shared calculation settings.
// Each single-task editor keeps its own document choices. Browsing alone never selects a step.
const unifiedSteps=['Energy','GeometryOptimization','Dynamics']
const unifiedIso='Sorption.AdsorptionIsotherm'
const unifiedIsoKeys={Temperature:'temperatureK',NumFugacitySteps:'intervals',UseFugacityLogScale:'scale',
 NumEquilibrationSteps:'equilibrationSteps',NumProductionSteps:'productionSteps'}
const officialDrafts=new WeakMap()
function unifiedKey(o){return o.module+'.'+o.task}
function unifiedSupported(o){
 return o.module==='Forcite'&&unifiedSteps.includes(o.task)||unifiedKey(o)===unifiedIso
}
function unifiedProjectSettings(o){
 const settings={Quality:m.quality,CurrentForcefield:m.forcefield}
 if(unifiedKey(o)===unifiedIso){
  for(const [key,prop] of Object.entries(unifiedIsoKeys)){
   settings[key]=prop==='scale'?(m.adsorption.scale==='log'?'Yes':'No'):m.adsorption[prop]
  }
 }
 return settings
}
function unifiedMerged(o){
 return {...unifiedProjectSettings(o),...m.settings[unifiedKey(o)]}
}
function unifiedValue(v){return typeof v==='boolean'?(v?'Yes':'No'):v}
function unifiedDefaults(o){
 const defs=officialCatalog[o.module][o.task].settings
 return Object.fromEntries(Object.keys(unifiedProjectSettings(o)).map(k=>[k,defs[k]?.default]))
}
function unifiedDiff(o){
 if(!unifiedSupported(o)||o.shared!==undefined)return []
 const a=unifiedMerged(o),b=o.settings,defaults=unifiedDefaults(o)
 return [...new Set([...Object.keys(a),...Object.keys(b)])].flatMap(k=>{
  const x=String(unifiedValue(a[k]??defaults[k]??'MS 默认')), y=String(unifiedValue(b[k]??defaults[k]??'MS 默认'))
  return x===y?[]:[k+'　'+x+' / '+y]
 })
}
function unifiedState(){
 if(!officialDrafts.has(m)){
  const saved=m.official?.task?m.official:null
  const tabs=new Map(),last=new Map()
  if(saved){
   tabs.set(unifiedKey(saved),saved)
   last.set(saved.module,saved.task)
  }
  officialDrafts.set(m,{tabs,last,active:saved,legacy:saved&&unifiedSupported(saved)&&saved.shared!==true?saved:null})
 }
 return officialDrafts.get(m)
}
function unifiedSelect(module,task){
 const ui=unifiedState()
 task??=ui.last.get(module)||Object.keys(officialCatalog[module])[0]
 if(!Object.hasOwn(officialCatalog[module],task))throw Error('任务不在本机目录中。')
 const key=module+'.'+task
 if(!ui.tabs.has(key)){
  const o={module,task,inputDocument:'',settings:{},components:[]}
  if(unifiedSupported(o)){
   o.shared=true
   o.libraryInput=!!m.input
  }
  ui.tabs.set(key,o)
 }
 ui.active=ui.tabs.get(key);ui.last.set(module,task)
 return ui.active
}
function unifiedRefresh(o){
 if(o.shared&&unifiedSupported(o)){
  // A template can be opened before packing. Link it when the first input becomes available.
  if(m.input&&!o.inputDocument)o.libraryInput=true
  if(unifiedKey(o)===unifiedIso&&o.libraryGuest===undefined&&m.adsorption.guest&&!o.components.length){
   o.libraryGuest=true
   o.components.push({inputDocument:''})
  }
  const def=officialCatalog[o.module][o.task].settings
  o.settings=Object.fromEntries(Object.entries(unifiedMerged(o)).filter(([k])=>Object.hasOwn(def,k)))
 }
 if(o.libraryGuest&&o.components[0])Object.assign(o.components[0],{startKPa:m.adsorption.startKPa,endKPa:m.adsorption.endKPa})
}
function officialState(){
 const first=m.choices.Forcite.find(t=>unifiedSteps.includes(t))
 const saved=unifiedState().active||(m.module==='Sorption'?unifiedSelect('Sorption','AdsorptionIsotherm'):unifiedSelect('Forcite',first))
 unifiedRefresh(saved)
 return saved
}
function unifiedCommit(o){
 if(unifiedSupported(o)&&o.shared===undefined&&!unifiedDiff(o).length)o.shared=true
 unifiedRefresh(o)
 m.official=o
 changed()
}
function unifiedUnknown(o){
 if(!o.shared)return []
 const spec=officialCatalog[o.module][o.task].settings
 return Object.keys(m.settings[unifiedKey(o)]||{}).filter(k=>!Object.hasOwn(spec,k))
}
function unifiedSet(o,key,value){
 if(o.shared===undefined&&unifiedSupported(o)&&!unifiedDiff(o).length)o.shared=true
 if(o.shared&&unifiedSupported(o)){
  const edits=m.settings[unifiedKey(o)]??={}
  const prop=unifiedKey(o)===unifiedIso?unifiedIsoKeys[key]:null
  if(prop){
   if(value===undefined)value=unifiedDefaults(o)[key]
   m.adsorption[prop]=prop==='scale'?(unifiedValue(value)==='Yes'?'log':'linear'):Number(value)
   delete edits[key]
  }else if(value===undefined)delete edits[key]
  else edits[key]=value
 }else if(value===undefined)delete o.settings[key]
 else o.settings[key]=value
 unifiedCommit(o)
}
function unifiedTiming(s){
 const step=Number(s.TimeStep??1),steps=Number(s.NumberOfSteps??5000),interval=Number(s.TrajectoryFrequency??5000)
 return {step,steps,interval,ps:step*steps/1000}
}
function unifiedFormat(number){return Number(number.toPrecision(12)).toString()}
function unifiedDetails(o){
 const s=o.settings
 const parts=[s.CurrentForcefield,s.Quality]
 if(o.module==='Forcite'&&o.task==='Dynamics'){
  const t=unifiedTiming(s)
  parts.push('三维 '+(s.Ensemble3D||'NVE'),unifiedFormat(t.ps)+' ps',t.steps+' 步','每 '+t.interval+' 步存帧')
 }
 if(s.Temperature!==undefined)parts.push(s.Temperature+' K')
 if(s.MaxIterations!==undefined)parts.push('最多 '+s.MaxIterations+' 次迭代')
 if(unifiedKey(o)===unifiedIso)parts.push(s.NumFugacitySteps+' 个逸度区间')
 return parts.filter(Boolean).join(' · ')
}
function unifiedSummary(module,task){
 const o={module,task}
 return unifiedSupported(o)?unifiedDetails({...o,settings:unifiedMerged(o)}):''
}
function unifiedIsoNote(){
 const extras=m.settings[unifiedIso]
 return extras&&Object.keys(extras).length?warn('已设置等温线高级参数，将使用单次任务接口。请打开 MS 原生项目查看结果。')+hint(JSON.stringify(extras)):''
}
function unifiedConflictView(o){
 const diffs=unifiedDiff(o)
 if(!diffs.length)return ''
 return '<section class="offConflict"><b>旧项目保留了两套设置</b>'+hint('左为组合任务，右为原单次任务。选择后再编辑。')+
  '<pre>'+esc(diffs.join('\n'))+'</pre>'+btn('officialAdopt:common','使用组合设置','primary')+
  btn('officialAdopt:single','使用单次设置','soft')+btn('officialAdopt:separate','保留独立设置')+'</section>'
}
async function unifiedAdopt(o,mode){
 if(mode!=='separate'){
  const title=mode==='common'?'将组合设置用于单次任务？':'将单次设置用于组合任务？'
  if(!await ask(title,hint('仅同步当前任务参数。单次任务文件与组合输入仍可单独选择。')+hint(unifiedDiff(o).join('\n')),'确认同步'))return
  if(mode==='single'){
   const source={...unifiedDefaults(o),...o.settings}
   if(unifiedKey(o)===unifiedIso&&Number(source.NumFugacitySteps)<1)throw Error('组合任务至少需要 1 个逸度区间。可保留独立设置。')
   const next={}
   for(const [key,v] of Object.entries(source)){
    const prop=unifiedKey(o)===unifiedIso?unifiedIsoKeys[key]:null
    if(prop)m.adsorption[prop]=prop==='scale'?(unifiedValue(v)==='Yes'?'log':'linear'):Number(v)
    else if(v!==undefined)next[key]=v
   }
   m.settings[unifiedKey(o)]=next
  }
 }
 o.shared=mode!=='separate'
 unifiedCommit(o)
 draw(false)
}
async function prepareUnified(reason){
 if(page===11&&!unifiedValidate())return false
 const saved=m.official
 if(!saved?.task)return true
 if(!officialCatalog)officialCatalog=await rpc('officialCatalog')
 const editor=unifiedState()
 if(reason==='save'&&editor.legacy&&editor.legacy!==saved&&editor.legacy.shared!==true){
  const prior=editor.legacy
  if(!await ask('替换原来的独立任务？',hint('本项目只保存一个单次任务。保存后，'+officialTasks[prior.task]+' 将由 '+officialTasks[saved.task]+' 替换。取消后仍可切回原任务。')+hint('组合任务及其参数单独保留。'),'保存新任务'))return false
  editor.legacy=null
 }
 if(reason==='submit'&&saved.module===m.module&&
    (m.module==='Sorption'||m.choices.Forcite.includes(saved.task))&&unifiedDiff(saved).length){
  await openUnified(saved.module,saved.task)
  throw Error('旧项目中同一任务有两套设置。请先核对差异，选择同步或保留独立设置。')
 }
 if(saved.shared)unifiedRefresh(saved)
 return true
}
async function openUnified(module,task,key=''){
 if(!officialCatalog)officialCatalog=await rpc('officialCatalog')
 if(module)unifiedSelect(module,task)
 await go(11)
 const area=$('.work')
 if(area)area.scrollTop=0
 if(key)unifiedFocus(key)
}
function unifiedFocus(key){
 const field=Array.from(document.querySelectorAll('[data-off-setting]')).find(t=>t.dataset.offSetting===key)
 if(!field)return
 $('#officialSearch').value=''
 $('#officialOnly').checked=false
 officialFilter()
 const section=field.closest('details')
 if(section)section.open=true
 field.scrollIntoView({block:'center'})
 field.focus({preventScroll:true})
}
function officialSwitch(module,task){
 unifiedSelect(module,task)
 draw(false)
 $('.work').scrollTop=0
}

const unifiedPriority=[
 'CurrentForcefield','Quality','ChargeAssignment','OptimizationAlgorithm','MaxIterations','OptimizeCell',
 'TimeStep','NumberOfSteps','Ensemble3D','Temperature','Thermostat','Pressure','Barostat','TrajectoryFrequency',
 'NumFugacitySteps','UseFugacityLogScale','NumEquilibrationSteps','NumProductionSteps','MonteCarloScheme','ActiveDocumentFrameRange'
]
function unifiedGroup(k){
 if(/Ensemble|Thermostat|Barostat|Temperature|Stress|Pressure|Velocit|TimeStep|Shear|DecayConstant|Compressibility/.test(k))return '系综、温压与积分'
 if(/Trajectory|Frame|Write|Output|Restart|Report|Chart|Plot|Save|Table|Frequency|Sample/.test(k))return '轨迹与输出'
 if(/Optim|Max(Force|Energy|Displacement)|Tolerance|Convergence|Algorithm|Minimiz/.test(k))return '优化与收敛'
 if(/Electrostatic|Ewald|PPPM|Charge|Dielectric/.test(k))return '静电与电荷'
 if(/vdW|HBond|NonPeriodic|Periodic|Truncation|CutOff|Buffer|Summation|Splin/.test(k))return '非键相互作用'
 if(/Metropolis|Bias|Anneal|Loading|Fugacity|Probabilit|Steps|Cycles/.test(k))return '采样与吸附'
 if(/Forcefield|Assign|Bond|Constraint|Atom/.test(k))return '力场与原子'
 return '其他设置'
}
function unifiedGroups(o,spec,blocked){
 const fields=Object.keys(spec.settings)
 const common=unifiedPriority.filter(k=>fields.includes(k))
 if(fields.length<=10)common.push(...fields.filter(k=>!common.includes(k)))
 if(!common.length)common.push(...fields.slice(0,4))
 const groups=new Map([['常用参数',common]])
 for(const k of fields){
  if(common.includes(k))continue
  const group=unifiedGroup(k)
  if(!groups.has(group))groups.set(group,[])
  groups.get(group).push(k)
 }
 const values=o.shared&&unifiedSupported(o)?m.settings[unifiedKey(o)]||{}:o.settings
 const labels=o.shared&&unifiedSupported(o)?unifiedProjectSettings(o):{}
 return '<fieldset class="offGroups" '+(blocked?'disabled':'')+'>'+[...groups.entries()].map(([group,keys],i)=>{
  const rows=keys.map(k=>officialRow(k,spec.settings[k],unifiedValue(values[k]),labels[k],group,o)).join('')
  return '<details class="offGroup" '+(i?'':'open')+'><summary>'+esc(group)+'<small>'+keys.length+'</small></summary>'+rows+'</details>'
 }).join('')+'</fieldset>'
}
function unifiedDuration(o){
 if(o.module!=='Forcite'||o.task!=='Dynamics')return ''
 return '<div class="offDuration"><label>模拟时长<input id="officialDuration" class="val" type="number" min="0" step="any" required value="'+
 unifiedFormat(unifiedTiming(o.settings).ps)+'"></label><label>单位<select id="officialUnit" class="val"><option value="1">ps</option><option value="1000">ns</option><option value="0.001">fs</option></select></label></div>'+
 '<p class="hint" id="officialSchedule">'+unifiedSchedule(o)+'</p>'
}
function unifiedSchedule(o){
 const {steps,step,interval}=unifiedTiming(o.settings)
 const cadence=interval>steps?'保存间隔已超过总步数，请核对轨迹输出。':'每 '+unifiedFormat(step*interval/1000)+' ps 保存一次。'
 return esc(step+' fs × '+steps+' 步 · '+cadence+'修改时长可反算步数。')
}
function unifiedUpdateDuration(o,fromDuration=false){
 const box=$('#officialDuration')
 if(!box)return
 const unit=Number($('#officialUnit').value)
 const steps=$('[data-off-setting="NumberOfSteps"]')
 let t=unifiedTiming(o.settings)
 box.setCustomValidity('')
 if(fromDuration){
  const count=Number(box.value)*unit*1000/t.step
  const n=Math.round(count)
  if(!Number.isFinite(count)||n<1||n>2e9||Math.abs(n-count)>Math.max(1e-9,n*Number.EPSILON*4)){
   const msg='请填写能由当前时间步长整除的时长，步数范围为 1 至 20 亿。'
   box.setCustomValidity(msg)
   $('#officialSchedule').textContent=msg
   return
  }
  steps.value=String(n)
  unifiedSet(o,'NumberOfSteps',n)
 }else box.value=unifiedFormat(t.ps/unit)
 $('#officialSchedule').innerHTML=unifiedSchedule(o)
}
function unifiedValidate(){
 const field=$('.offPage input:invalid,.offSide input:invalid')
 if(!field)return true
 if(field.dataset.offSetting)unifiedFocus(field.dataset.offSetting)
 field.reportValidity()
 return false
}
function unifiedFile(o){
 return o.libraryInput?(m.input?.key||'计算任务尚未选择结构'):o.inputDocument||'尚未选择文件'
}
function unifiedDisclosure(o){
 if(!unifiedSupported(o))return ''
 const unknown=unifiedUnknown(o)
 return (unknown.length?warn('旧版组合参数不在目录中，单次任务无法使用。请在原始 JSON 中核对 '+unknown.join('、')):'')+
 (o.shared===false?hint('旧项目保留了独立设置。这里的修改只用于单次任务。')+btn('officialAdopt:common','改用组合参数','soft'):
  hint('参数与计算任务同步。单次运行只执行当前任务，不改变组合顺序。'))
}
function unifiedFoot(o){
 const i=m.choices.Forcite.indexOf(o.task)
 const add=o.module==='Forcite'&&unifiedSupported(o)&&o.shared!==false&&i<0&&!unifiedDiff(o).length
 return (add?btn('officialJoin','加入组合','soft'):'')+btn('officialSubmit','单次提交','primary')
}
function unifiedIsoReadout(o){
 if(unifiedKey(o)!==unifiedIso||!o.shared)return ''
 return '<div id="officialIsoNote">'+unifiedIsoNote()+'</div>'
}
async function unifiedFiles(o){
 if(o.libraryInput)o.inputDocument=await rpc('inputPath',m.input||{})
 if(o.libraryGuest&&o.components[0])o.components[0].inputDocument=await rpc('inputPath',m.adsorption.guest||{})
}

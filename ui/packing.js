const packingRecommended={OptimizeGeometry:'No',CheckCloseContacts:'Yes',CloseContactvdWScale:0.55,CheckEnergies:'No'}

function packingRisk(options){
 if(options.CheckEnergies==='No'&&options.CheckCloseContacts==='No')return warn('能量和近接触检查均已关闭，可能出现原子重叠。请核对近接触和能量，再做几何优化与平衡。')
 const skipped=[]
 if(options.CheckEnergies==='No')skipped.push('装填时的能量检查')
 if(options.OptimizeGeometry==='No')skipped.push('装填后的几何优化')
 if(skipped.length)return warn('将跳过'+skipped.join('和')+'。结果仅作初始结构，请复查近接触和能量，再完成必要的优化与平衡。')
 return ''
}
function incompatiblePackOptions(){
 if(window.msFit?.task('AmorphousCell','Construction').state==='unsupported')return []
 const invalid=[]
 for(const [key,value] of Object.entries(m.packOptions||{})){
  if(window.msFit?.param('AmorphousCell','Construction',key,value).state==='unsupported')invalid.push(key)
 }
 return invalid
}
function packingDefault(key){
 const chosen=window.msFit?.setting('AmorphousCell','Construction',key)?.default
 if(chosen==null||chosen==='')return 'MS 默认'
 const value=chosen==='Yes'?'开':chosen==='No'?'关':chosen
 return 'MS 默认（'+value+'）'
}
function packingControls(){
 const o=m.packOptions||{}
 const toggle=(key,label)=>select('packOptions.'+key,label,o[key]??'',[['',packingDefault(key)],['Yes','开'],['No','关']])
 return fold('高级装填选项',
  bar(btn('packPreset:recommended','MolNest默认推荐方案','soft'),btn('packPreset:reset','恢复 MS 默认'),
   incompatiblePackOptions().length?btn('packPreset:clearInvalid','移除不兼容的装填选项','soft'):'')+
  hint('仅调整以下四项，保留当前配方、模拟盒、力场、精度和核数。选择默认或留空时沿用 MS 设置。括号中的默认值来自本机帮助。')+
  '<div class="adsFields">'+
  toggle('OptimizeGeometry','装填后几何优化')+
  toggle('CheckEnergies','装填时能量检查')+
  toggle('CheckCloseContacts','近接触检查')+
  field('packOptions.CloseContactvdWScale','范德华半径缩放系数',o.CloseContactvdWScale??'','number',
   'min="0.01" max="1" step="any" placeholder="'+esc(packingDefault('CloseContactvdWScale'))+'" '+(o.CheckCloseContacts==='Yes'?'':'disabled'))+
  '</div>'+hint('开启近接触检查后可设置系数，范围为 0.01 到 1。数值越大，筛查越严格。')+
  '<div id="packRisk" role="status">'+packingRisk(o)+'</div>',Object.keys(o).length>0)
}
function setPackingPreset(which){
 if(which==='clearInvalid'){
  for(const key of incompatiblePackOptions())delete m.packOptions[key]
  if(m.packOptions.CheckCloseContacts!=='Yes')delete m.packOptions.CloseContactvdWScale
 }else m.packOptions=which==='recommended'?{...packingRecommended}:{}
 changed()
 draw(false)
}
function updatePackingOption(t){
 const key=t.dataset.key.split('.')[1],o=m.packOptions??={}
 if(t.type==='number'&&t.validity.badInput)o[key]=null
 else if(t.value==='')delete o[key]
 else o[key]=t.type==='number'?t.valueAsNumber:t.value
 if(key==='CheckCloseContacts'&&o[key]!=='Yes')delete o.CloseContactvdWScale
 changed()
}
function finishPackingOption(t){
 if(t.type==='number'){
  if(!t.checkValidity())toast('范德华半径缩放系数应在 0.01 到 1 之间，可留空使用 MS 默认值。')
  return
 }
 if(t.dataset.key==='packOptions.CheckCloseContacts'){
  const scale=$('[data-key="packOptions.CloseContactvdWScale"]')
  scale.disabled=t.value!=='Yes'||!!scale.dataset.msReason
  if(t.value!=='Yes')scale.value=''
 }
 $('#packRisk').innerHTML=packingRisk(m.packOptions)
}

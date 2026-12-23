// One analysis index can reference several original trajectory files.
// Keep transient state out of .molp, including the untouched empty form.
const segmentUI=(()=>{
 const maxSegments=512,maxBridges=1024,maxStats=1024
 const config=()=>m.segments||{segments:[],bridges:[],cutoff:''}
 const key=p=>p.replaceAll('/','\\').toLowerCase()
 const num=v=>Number.isFinite(v)?String(+v.toFixed(6)):'—'
 const rate=v=>Number.isFinite(v)?(100*v).toFixed(2)+'%':'—'
 const command=(op,text,cl='soft',disabled=false)=>btn('seg:'+op,text,cl,disabled)
 const heading=(name,tools='')=>bar('<h2>'+esc(name)+'</h2>',tools)
 const sourceFiles=()=>{
  const files=new Map()
  for(const r of m.archive?.records||[]){
   if(r.status!=='completed'||r.unavailable)continue
   for(const f of r.files||[])if(f.type==='trajectory'&&f.path&&!files.has(key(f.path))){
    files.set(key(f.path),{path:f.path,name:r.name||r.task||base(f.path)})
   }
  }
  return [...files.values()]
 }
 let current=null,pollTimer
 const active=job=>job&&page===13&&job===current&&m===job.owner&&m.segmentResultId===job.id
 const locked=()=>active(current)&&['checking','running'].includes(current.data.state)
 function reset(){
  clearTimeout(pollTimer)
  current=null
 }
 function schedule(job,delay){
  clearTimeout(pollTimer)
  pollTimer=setTimeout(async()=>{
   if(!active(job)||job.pending)return
   job.pending=true
   let data
   try{data=await rpc('segmentStatus',{id:job.id,file,project:m})}
   catch(e){data={state:'unavailable',error:e.message||String(e)}}
   job.pending=false
   if(!active(job))return
   if(data.state==='completed'&&!complete(data.summary,config()))data={state:'failed',error:'结果摘要不完整，请核对输出文件。',outDir:data.outDir}
   job.data=data
   if(data.state==='running'){
    const pane=$('#segResults')
    if(pane)pane.innerHTML=report(data)
    schedule(job,1500)
   }else draw(false)
  },delay)
 }
 function bindJob(state='checking'){
  reset()
  if(m.segmentResultId){
   current={id:m.segmentResultId,owner:m,data:{state}}
   schedule(current,0)
  }
 }
 function saveEdit(c){
  m.segments=c
  if(m.segmentResultId){
   delete m.segmentResultId
   reset()
   const pane=$('#segResults')
   if(pane)pane.innerHTML=report()
  }
  changed()
 }
 function change(el){
  if(page!==13||!el.dataset.segKey||el.closest('dialog')||locked())return
  const path=el.dataset.segKey.split('.'),last=path.pop(),c=config()
  let obj=c
  for(const k of path)obj=obj[k]
  const value=el.type==='textarea'?el.value:el.value===''?undefined:el.valueAsNumber
  const optional=last==='offsetPs'||last==='stepPs'
  if(value===undefined&&optional){
   if(!(last in obj))return
   delete obj[last]
  }else{
   const next=value??''
   if(obj[last]===next)return
   obj[last]=next
  }
  saveEdit(c)
  if(el.closest('.segStat'))checkStat(el.closest('.segStat'))
 }
 const input=(path,label,value,placeholder='',step='any',min=0,required=false)=>
  '<label class="field">'+esc(label)+'<input type="number" class="val" data-seg-key="'+path+'" step="'+step+'" min="'+min+'" placeholder="'+esc(placeholder)+'" value="'+esc(value)+'" '+(required?'required':'')+'></label>'
 function moveButton(op,label,symbol,disabled=false){
  return '<button type="button" class="segMini" data-op="seg:'+op+'" title="'+label+'" aria-label="'+label+'" '+(disabled?'disabled':'')+'>'+symbol+'</button>'
 }
 const remove=(name,i)=>moveButton(name+':'+i,'移除第 '+(i+1)+(name==='remove'?' 段':' 个钙桥'),'×')
 function segmentRow(s,i,all){
  const head='<span class="segOrdinal">'+(i+1)+'</span><b title="'+esc(s.path)+'">'+esc(base(s.path))+'</b>'
  const actions=moveButton('up:'+i,'上移第 '+(i+1)+' 段','↑',i===0)+moveButton('down:'+i,'下移第 '+(i+1)+' 段','↓',i===all.length-1)+remove('remove',i)
  const timing=input('segments.'+i+'.offsetPs','首帧对齐到 (ps)',s.offsetPs,'自动')+input('segments.'+i+'.stepPs','核对帧间隔 (ps)',s.stepPs,'取自文件')
  return '<div class="segRow"><div class="segLine">'+head+actions+'</div><div class="segPath">'+esc(s.path)+'</div>'+
   '<details '+(s.offsetPs!=null||s.stepPs!=null?'open':'')+'><summary>时间设置</summary><div class="segTiming">'+timing+'</div></details></div>'
 }
 function bridgeRow(b,i){
  const code='bridges.'+i+'.',atom=(k,label,v)=>input(code+k,label,v,'','1',1)
  const pair=(k,label)=>'<div>'+atom(k+'.0',label+' O₁',b[k][0])+atom(k+'.1',label+' O₂',b[k][1])+'</div>'
  return '<div class="segRow"><div class="segLine"><b>钙桥 '+(i+1)+'</b>'+remove('bridgeRemove',i)+'</div><div class="segAtoms">'+
    atom('ca','Ca',b.ca)+pair('left','左侧')+pair('right','右侧')+'</div></div>'
 }
 function statRow(s,i){
  const code='stats.'+i+'.',pair=s.kind==='pair'
  const atom=(k,label)=>input(code+k,label,s[k],'','1',1,true)
  // A single-line input would silently concatenate atom IDs pasted on separate lines.
  const group=(k,label)=>'<label class="field">'+label+'<textarea rows="1" class="val" data-seg-key="'+code+k+'" placeholder="如 2, 4-6" required>'+esc(s[k])+'</textarea></label>'
  const fields=pair?atom('a','原子 A')+atom('b','原子 B'):atom('center','中心原子')+group('left','左侧原子组')+group('right','右侧原子组')
  const title=(i+1)+' · '+(pair?'原子对距离与接触':'桥接')
  const limit=input(code+'cutoff','接触距离上限 (Å)'+(pair?'':' · 必填'),s.cutoff,pair?'留空仅测距':'请自行确定','any',0,!pair)
  return '<div class="segRow segStat" role="group" aria-label="'+title+'"><div class="segLine"><b>'+title+'</b>'+
   moveButton('statRemove:'+i,'移除第 '+(i+1)+' 项统计','×')+'</div><div class="segFields '+(pair?'pair':'bridge')+'">'+fields+limit+'</div></div>'
 }
 function checkStat(el){
  const pick=k=>el.querySelector('[data-seg-key$=".'+k+'"]')
  const a=pick('a'),b=pick('b'),limit=pick('cutoff')
  if(a)b.setCustomValidity(a.value&&a.valueAsNumber===b.valueAsNumber?'请填写两个不同的原子序号。':'')
  else for(const group of [pick('left'),pick('right')])group.setCustomValidity(group.value.length>8192?'每侧最多 8192 个字符。':group.value.trim()?'':'请填写至少一个原子序号。')
  limit.setCustomValidity((limit.value||!a)&&!(limit.valueAsNumber>0)?'请填写大于 0 Å 的接触距离上限。':'')
 }
 function statistics(c){
  const stats=c.stats||[],b=c.bridges.length
  const toggle='<button type="button" class="soft push" data-op="seg:options" aria-expanded="false" aria-controls="segOptions">＋ 添加统计 ▾</button>'
  const menu='<div id="segOptions" role="group" aria-label="选择统计类型" hidden>'+
   command('pair','原子对距离与接触','',stats.length>=maxStats)+command('link','桥接','',stats.length>=maxStats)+
   command('bridge','专用预设 · 钙桥保留','',b>=maxBridges)+'</div>'
  const general=stats.length?'<div class="segList">'+stats.map(statRow).join('')+'</div>':''
  const bridges=command('suggest','读取约束','soft push',!c.segments.length)+command('bridge','添加钙桥','soft',b>=maxBridges)
  const preset=b?'<div class="segPreset">'+heading('钙桥保留',bridges)+
   hint('从首段 XTD 读取约束，或手动填写。左右各填同一羧基的两个氧，两侧须分属不同链。')+
   '<div class="segCutoff">'+input('cutoff','Ca–O 接触距离上限 (Å)',c.cutoff,'请自行确定')+'</div><div class="segList">'+c.bridges.map(bridgeRow).join('')+'</div></div>':''
  return '<div class="segBridges">'+heading('可选统计',toggle)+menu+
   hint(stats.length||b?'按轨迹顺序从 1 开始编号。距离 ≤ 上限计为接触。':'未添加统计时只生成去重后的帧索引。')+
   (stats.some(s=>s.kind==='bridge')?hint('两侧可填序号或范围，用逗号、空格或换行分隔。序号不能重复、交叉或包含中心。'):'')+
   general+preset+'</div>'
 }
 function options(open,restore=false){
  const panel=$('#segOptions'),button=$('[data-op="seg:options"]')
  if(!panel)return
  panel.hidden=!open
  button.setAttribute('aria-expanded',String(open))
  if(open)panel.querySelector('button:not(:disabled)')?.focus()
  else if(restore)button.focus()
 }
 document.addEventListener('keydown',e=>{
  if(page===13&&!dialog.open&&e.key==='Escape'&&!e.isComposing&&$('#segOptions:not([hidden])'))options(false,true)
 })
 document.addEventListener('click',e=>{
  if(page===13&&!e.target.closest('#segOptions,[data-op="seg:options"]')&&$('#segOptions:not([hidden])'))options(false)
 })
 function setup(c){
  const n=c.segments.length,selected=new Set(c.segments.map(s=>key(s.path)))
  const files=sourceFiles().filter(f=>!selected.has(key(f.path)))
  const sources=command('archive','从记录添加','soft push',n>=maxSegments||!files.length)+command('add','选择 XTD',n?'soft':'primary',n>=maxSegments)
  const timing='时间留空时沿用原始计时。后段从 0 开始时，程序尝试衔接上一段末帧。指定帧间隔仅用于核对保存频率。'
  return '<fieldset class="segSetup" '+(locked()?'disabled':'')+'>'+heading('轨迹顺序',sources)+
   hint('选择一个或多个 XTD，同名 TRJ 需保留在旁边。按时间先后排列，只有核对一致的重复帧才从分析索引中扣除。')+
   (n?'<div class="segList">'+c.segments.map(segmentRow).join('')+'</div>'+hint(timing):hint(files.length?'可直接引用已完成记录中的轨迹。':'也可先导入已完成的外部记录，再从记录添加。'))+
   statistics(c)+'</fieldset>'
 }
 function complete(s,c){
  if(!Array.isArray(s?.segments)||s.calcium&&!Array.isArray(s.calcium.bridges))return false
  const stats=c.stats||[],contacts=s.contacts
  if(!contacts)return !stats.length
  return contacts.frames===s.frames&&Array.isArray(contacts.items)&&contacts.items.length===stats.length&&
   contacts.items.every((v,i)=>v?.kind===stats[i].kind&&(v.kind==='pair'||Array.isArray(v.left)&&Array.isArray(v.right)&&Array.isArray(v.pairs)))
 }
 const fraction=(n,frames,ratio)=>Number.isInteger(n)&&frames?n+' / '+frames+' 帧 · '+rate(ratio):rate(ratio)
 function contactResult(calc){
  if(!calc)return ''
  const share=(n,r)=>fraction(n,calc.frames,r)
  const distances=v=>row('平均距离',num(v.mean)+' Å')+row('最短至最长',num(v.min)+' – '+num(v.max)+' Å')
  return '<h3>接触与距离</h3>'+calc.items.map((v,i)=>{
   const pair=v.kind==='pair'
   const name=pair?'原子对 '+v.a+'–'+v.b:'桥接 · 中心 '+v.center
   const head='<div class="segMetric"><b>'+(i+1)+' · '+esc(name)+'</b>'+row('接触上限',v.cutoff==null?'仅测距':v.cutoff+' Å')
   if(pair)return head+distances(v)+(v.cutoff==null?'':row('接触',share(v.contacts,v.rate)))+'</div>'
   return head+row('双侧桥接',share(v.bothCount,v.bothRate))+row('全部同时接触',share(v.strictCount,v.strictRate))+
    '<details><summary>单侧接触与逐对距离</summary>'+row('左侧',share(v.leftCount,v.leftRate))+row('右侧',share(v.rightCount,v.rightRate))+
    hint('各对列出平均距离和接触帧占比。')+v.pairs.map((p,j)=>row((j<v.left.length?'左':'右')+' · '+p.a+'–'+p.b,num(p.mean)+' Å · '+share(p.contacts,p.rate))).join('')+'</details></div>'
  }).join('')
 }
 function calciumResult(calc){
  if(!calc)return ''
  const avg=Number.isFinite(calc.meanDistance)?row(calc.pairCount+' 对平均距离',num(calc.meanDistance)+' Å'):''
  return '<h3>钙桥保留</h3>'+row('接触上限',num(calc.cutoff)+' Å')+avg+calc.bridges.map((b,i)=>
   '<div class="segMetric"><b>钙桥 '+(i+1)+' · Ca '+esc(b.ca)+'</b>'+row('两侧同时接触',fraction(b.bothCount,calc.frames,b.bothRate))+row('四氧均接触',fraction(b.strictCount,calc.frames,b.strictRate))+
   '<details><summary>羧基与原子对</summary>'+row('左侧 O '+b.left.join('、'),rate(b.leftRate))+row('右侧 O '+b.right.join('、'),rate(b.rightRate))+
   b.pairs.map(p=>row('Ca–O '+p.o,num(p.mean)+' Å · '+rate(p.rate))).join('')+hint('原子对显示平均距离与接触帧占比。')+'</details></div>'
  ).join('')
 }
 function report(data){
  if(!data)return '<h2>分析结果</h2>'+hint('开始前会保存项目。分析在本机后台进行，返回本页即可查看进度。')+hint('结果保存在项目输出目录的 Segments 子目录中。更改设置后，本页将清空上次结果，原文件仍保留。')
  const files=data.files?.index&&data.files?.summary?'<details><summary>输出文件</summary>'+row('帧索引',base(data.files.index))+
   (data.files.contacts?row('逐帧距离与接触',base(data.files.contacts)):'')+(data.files.details?row('逐帧钙桥',base(data.files.details)):'')+row('统计摘要',base(data.files.summary))+'</details>':''
  const location=data.outDir?'<div class="segLocation">'+command('reveal','打开结果文件夹')+hint(data.outDir)+files+'</div>':''
  if(data.state==='checking')return '<h2>正在读取记录…</h2>'
  if(data.state==='running'){
   const p=data.progress
   return '<h2>正在分析</h2>'+(p?.segment?row('当前轨迹',p.segment+' / '+p.segments)+row('当前段帧号',p.frame)+row('累计保留',p.frames+' 帧')+row('已去重',p.duplicates+' 帧')+row('时间',num(p.timePs)+' ps'):hint('准备读取轨迹…'))+location
  }
  const s=data.summary
  if(data.state!=='completed'||!s)return '<h2>'+(data.state==='failed'?'分析未完成':'暂时无法读取记录')+'</h2>'+warn(data.error||'未找到可读取的结果。')+command('refresh','重新检查')+location
  return '<h2>分析完成</h2><div class="segHero">'+esc(s.frames)+' 帧</div>'+hint(num(s.startPs)+' – '+num(s.endPs)+' ps · 共 '+num(s.durationPs)+' ps')+
   row('重复帧已扣除',s.duplicates)+row('每帧原子数',s.atoms)+
   '<details><summary>各段保留帧数</summary>'+s.segments.map((x,i)=>row((i+1)+' · '+base(x.path),x.kept+' / '+x.frames)).join('')+'</details>'+
   location+contactResult(s.contacts)+calciumResult(s.calcium)
 }
 function view(){
  // Recheck the source and output stamps when returning from another page.
  if(!active(current)||!$('#segResults'))bindJob()
  else if(locked())schedule(current,700)
  const c=config()
  const body=bar(backButton('goto:8','返回轨迹分析'),'<h1>分段轨迹</h1>')+
   '<div class="segPanel">'+setup(c)+'</div>'
  const pane='<div class="segPanel segReport"><div id="segResults" aria-live="polite">'+report(current?.data)+'</div>'+
    '<div class="segGuide"><h3>分析规则</h3>'+hint('只生成分析索引及统计文件。原始轨迹保持不变，不生成合并后的续算轨迹。')+
    segmentRules(c).map(hint).join('')+'</div></div>'
  return [body,pane,command('start',locked()?(current.data.state==='checking'?'正在核对…':'分析中…'):'开始分析','primary',locked()||!c.segments.length)]
 }
 async function choose(c){
  const used=new Set(c.segments.map(s=>key(s.path)))
  const items=sourceFiles().filter(f=>!used.has(key(f.path)))
  if(!items.length)return []
  const list=items.map((f,i)=>'<label class="segChoice"><input type="checkbox" data-seg-choice="'+i+'"><span><b>'+esc(f.name)+'</b>'+hint(f.path)+'</span></label>').join('')
  if(!await ask('从已完成记录添加',hint('可多选。添加后请按实际时间调整顺序。')+'<div class="segChoices">'+list+'</div>','添加所选'))return []
  return Array.from(dialog.querySelectorAll('[data-seg-choice]:checked'),el=>items[Number(el.dataset.segChoice)].path)
 }
 async function suggestion(c){
  const first=c.segments[0]
  if(!first)return
  const {atoms,bridges}=await rpc('segmentTopology',{path:first.path})
  const intro=base(first.path)+' · '+atoms+' 个原子'
  if(!bridges.length)return notice('未找到明确的钙桥约束',intro+'。可手动输入两侧羧基和钙离子的原子序号。')
  if(bridges.length>maxBridges)throw Error('建议数量超出上限，请手动添加关注的钙桥。')
  const list=bridges.map(b=>row('Ca '+b.ca,'O '+b.left.join('、')+' ↔ O '+b.right.join('、'))).join('')
  const existing=c.bridges.length>0
  const body=hint(intro)+'<div class="segChoices">'+list+'</div>'+hint('仅从首段读取约束。请核对原子序号，并自行设置接触距离。')
  if(!await ask('核对钙桥建议',body,existing?'替换当前钙桥':'采用建议'))return
  c.bridges=bridges.map(({ca,left,right})=>({ca,left,right}))
  c.cutoff=''
  saveEdit(c);draw(false)
 }
 function validate(c){
  if(!c.segments.length)throw Error('请至少添加一个 XTD 文件。')
  c.segments.forEach(({offsetPs,stepPs},i)=>{
   if(offsetPs!=null&&(!Number.isFinite(offsetPs)||offsetPs<0))throw Error('第 '+(i+1)+' 段的首帧时间须为非负数或留空。')
   if(stepPs!=null&&(!Number.isFinite(stepPs)||stepPs<=0))throw Error('第 '+(i+1)+' 段的帧间隔须为正数或留空。')
  })
  if(c.bridges.length&&(!Number.isFinite(c.cutoff)||c.cutoff<=0))throw Error('请明确填写大于 0 Å 的 Ca–O 接触距离上限。')
  c.bridges.forEach(({ca,left,right},i)=>{
   const ids=[ca,...left,...right]
   if(ids.some(v=>!Number.isSafeInteger(v)||v<1)||new Set(ids).size!==5)throw Error('请为第 '+(i+1)+' 个钙桥填写五个不同的正整数原子序号。')
  })
 }
 async function start(c){
  document.querySelectorAll('.segStat').forEach(checkStat)
  const invalid=$('.segSetup :invalid')
  if(invalid){invalid.closest('details')?.setAttribute('open','');invalid.reportValidity();return}
  validate(c)
  const snapshot=JSON.stringify(c)
  if((dirty||!file)&&!await save())return
  if(snapshot!==JSON.stringify(config()))throw Error('分段参数已变化，请核对后重新开始。')
  const form=$('.segSetup')
  if(form)form.disabled=true
  let id
  try{({id}=await rpc('segmentStart',{project:m,file,revision}))}
  finally{if(form)form.disabled=false}
  m.segmentResultId=id
  changed()
  bindJob('running')
  draw(false)
  try{await save()}
  catch(e){throw Error('分析已启动，未能保存结果引用。请保留当前项目并重新保存。'+(e.message||String(e)))}
 }
 async function action(op){
  const [,cmd,index]=op.split(':'),i=Number(index),c=config()
  if(cmd==='reveal'&&active(current)&&current.data.outDir)return rpc('archiveReveal',{path:current.data.outDir})
  if(locked())return
  if(cmd==='options')return options($('#segOptions').hidden)
  if(cmd==='refresh'){bindJob();draw(false);return}
  if(cmd==='start')return start(c)
  if(cmd==='suggest')return suggestion(c)
  if(cmd==='add'||cmd==='archive'){
   const files=cmd==='add'?[await invoke('pick_file',{kind:'trajectory'})].filter(Boolean):await choose(c)
   if(!files.length)return
   if(c.segments.length+files.length>maxSegments)throw Error('每次分析最多支持 '+maxSegments+' 段。')
   for(const path of files){
    if(!/\.xtd$/i.test(path))throw Error('请选择 XTD 文件，同目录需有同名 TRJ。')
    if(c.segments.some(s=>key(s.path)===key(path)))throw Error('这段轨迹已在列表中。')
   }
   c.segments.push(...files.map(path=>({path})))
  }else if(cmd==='pair'||cmd==='link'){
   c.stats??=[]
   if(c.stats.length>=maxStats)return
   c.stats.push(cmd==='pair'?{kind:'pair',a:'',b:'',cutoff:''}:{kind:'bridge',center:'',left:'',right:'',cutoff:''})
  }else if(cmd==='statRemove'&&c.stats?.[i]){
   c.stats.splice(i,1)
   if(!c.stats.length)delete c.stats
  }else if(cmd==='bridge'){
   if(c.bridges.length>=maxBridges)return
   c.bridges.push({ca:'',left:['',''],right:['','']})
  }else if(cmd==='bridgeRemove'&&c.bridges[i]){
   c.bridges.splice(i,1)
   if(!c.bridges.length)c.cutoff=''
  }else if(cmd==='remove'&&c.segments[i])c.segments.splice(i,1)
  else if((cmd==='up'||cmd==='down')&&c.segments[i]){
   const j=i+(cmd==='up'?-1:1)
   if(!c.segments[j])return
   const [item]=c.segments.splice(i,1)
   c.segments.splice(j,0,item)
  }else return
  saveEdit(c)
  draw(false)
  if(cmd==='bridge')$('[data-seg-key="bridges.'+(c.bridges.length-1)+'.ca"]')?.focus()
  if(cmd==='pair'||cmd==='link')$('[data-seg-key^="stats.'+(c.stats.length-1)+'."]')?.focus()
  if(cmd==='statRemove'||cmd==='bridgeRemove')$('[data-op="seg:options"]')?.focus()
 }
 return {view,action,change}
})()
function segmentsView(){return segmentUI.view()}
function segmentsAction(op){return segmentUI.action(op)}
function segmentsChange(el){return segmentUI.change(el)}
for(const type of ['input','change'])document.addEventListener(type,({target})=>{
 if(target.matches?.('[data-seg-key]'))segmentsChange(target)
})

async function showSegmentOverview(el){
 const id=m.segmentResultId,owner=m
 try{
  const job=await rpc('segmentStatus',{id,file,project:{projectId:m.projectId,segments:m.segments}})
  if(!el.isConnected||owner!==m||id!==m.segmentResultId)return
  const s=job.summary
  const text=job.state==='completed'&&s?'已核对轨迹 · '+Number(s.durationPs.toFixed(6))+' ps · '+s.frames+' 帧':job.state==='running'?'正在核对分段轨迹':'分段记录待核对'
  el.innerHTML=btn('goto:13',esc(text)+' '+ic(9,13),'wfLink')
 }catch{if(el.isConnected&&owner===m&&id===m.segmentResultId)el.innerHTML=btn('goto:13','检查分段记录','wfLink')}
}

function segmentRules(c){
 const rules=[]
 if(!c.stats?.length&&!c.bridges.length)return rules
 rules.push('按每帧晶胞的周期最短镜像计算距离。距离 ≤ 上限计为接触，比例按去重后的帧数计算。')
 if(c.stats?.some(s=>s.kind==='bridge'))rules.push('同一帧中，中心与左右两侧各至少一个原子接触即计为桥接。另列两侧所有原子同时接触的比例。')
 if(c.bridges.length)rules.push('钙桥保留要求同一帧每侧至少一个氧接触同一钙离子。另列四氧同时接触的比例。')
 rules.push('上限需根据体系确定。探索性几何统计不能证明化学成键或自发交联。')
 return rules
}
function segmentsQuestion(){
 const c=m.segments||{segments:[],bridges:[]}
 const selections=(c.stats||[]).map((s,i)=>{
  const cutoff=s.cutoff===''||s.cutoff==null?(s.kind==='pair'?'仅测距':'上限待填'):'接触上限 '+s.cutoff+' Å'
  const choice=s.kind==='pair'?'原子对 '+(s.a||'待选')+'–'+(s.b||'待选'):
   '桥接，中心 '+(s.center||'待选')+'，左侧 '+(s.left||'待选')+'，右侧 '+(s.right||'待选')
  return '第 '+(i+1)+' 项 · '+choice+'，'+cutoff+'。'
 })
 if(c.bridges.length)selections.push(
  '专用预设 · 钙桥 '+c.bridges.length+' 座，Ca–O 接触上限 '+(c.cutoff||'未设置')+' Å。',
  ...c.bridges.map((b,i)=>'第 '+(i+1)+' 座 · Ca '+(b.ca||'待选')+'，左侧氧 '+b.left.join('、')+'，右侧氧 '+b.right.join('、')+'。'),
  '请核对两侧是否为不同链上的羧基，区分双侧各至少一个氧接触与四氧同时接触。请勿把约束下的几何保留率解释为自发交联率。')
 return [
  '我在 MolNest 进行分段轨迹分析。'+(m.goal?'研究目标为 '+guidanceText(m.goal,500):'请先指出还需要哪些研究背景。'),
  '我已选择 '+c.segments.length+' 段 XTD，每段配套同名 TRJ。按以下顺序核对。',
  ...c.segments.map((s,i)=>'第 '+(i+1)+' 段，首帧对齐时间 '+(s.offsetPs??'自动')+' ps，保存帧间隔 '+(s.stepPs??'取自文件')+' ps。'),
  '请逐项说明顺序、首帧时间和保存帧间隔怎么设，怎样检查拓扑与原子顺序、晶胞和重复端点。续算仍需原生轨迹。',
  selections.length?'原子从 1 开始编号。请说明怎样核对每项选择、距离上限依据和逐帧统计。':'本次只生成去重后的帧索引。',
  ...selections,...segmentRules(c)
 ].map(line=>guidanceText(line,2000)).join('\n')
}

const icons=['M3 6h7l2 2h9v12H3z M3 11h18','M4 4h6v6H4z M14 4h6v6h-6z M4 14h6v6H4z M14 14h6v6h-6z','M3 12h6V5h6 M9 12v7h6 M15 3h6v4h-6z M15 17h6v4h-6z','M12 2 3 7v10l9 5 9-5V7z M3 7l9 5 9-5 M12 12v10','M5 20V9 M12 20V4 M19 20v-7','M3 12a9 9 0 1 0 18 0 9 9 0 1 0-18 0 M12 7v5l4 2','M3 4h7v16H3z M14 4l4-1 4 16-4 1z','M4 6h6m4 0h6M4 18h10m4 0h2 M10 3v6h4V3z M14 15v6h4v-6z','M17 10a7 7 0 1 0-14 0 7 7 0 1 0 14 0 M15 15l6 6','M9 5l7 7-7 7','M5 4h14v16H5z M9 4v6h6V4 M9 20v-6h6v6','M7 4l13 8-13 8z','M3 6h18M3 12h18M3 18h18'];function ic(n,size=19){return '<svg width="'+size+'" height="'+size+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="'+icons[n]+'"/></svg>'}
const logo='<img src="molnest.png" width="40" height="40" alt="" draggable="false">';
const modules=['Forcite','CASTEP','DMol³','位点搜索','等温线'],tasks=[['单点能','几何优化','分子动力学'],['单点能','几何优化','分子动力学','弹性常数','声子与频率','能带结构','态密度','分波态密度','能带与态密度','电荷密度','差分电荷密度'],['几何优化']],en=['Energy','GeometryOptimization','Dynamics','ElasticConstants','Frequency','BandStructure','DensityOfStates','PartialDensityOfStates','BandStructureAndDOS','ChargeDensity','DensityDifference'];
const $=s=>document.querySelector(s)
const esc=v=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'","&#39;")
const btn=(op,t,cl='',disabled=false)=>'<button data-op="'+esc(op)+'" class="'+cl+'" '+(disabled?'disabled':'')+'>'+t+'</button>'
function backButton(op,label){
 const name=esc(label)
 return '<button class="mnBack" type="button" data-op="'+esc(op)+'" title="'+name+'" aria-label="'+name+'"><svg width="17" height="17" viewBox="0 0 20 20" fill="none" aria-hidden="true"><path d="M12.4 3.8 6.2 10l6.2 6.2" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg></button>'
}
const hint=t=>window.mnPathHint?.(t)??('<p class="hint">'+esc(t)+'</p>')
const warn=t=>'<div class="warning">'+esc(t)+'</div>'
const row=(a,b)=>'<div class="stat"><span class="muted">'+esc(a)+'</span><b>'+esc(b)+'</b></div>'
const bar=(...a)=>'<div class="row">'+a.join('')+'</div>'
const title=(t,more='')=>bar('<h1>'+esc(t)+'</h1>',more)
const field=(k,t,v,type='text',attr='')=>'<label class="field">'+esc(t)+'<input class="val" data-key="'+k+'" type="'+type+'" value="'+esc(v)+'" '+attr+'></label>'
const select=(k,t,v,items)=>'<label class="field">'+esc(t)+'<select data-key="'+k+'" class="val">'+items.map(([x,l])=>'<option value="'+esc(x)+'" '+(x===v?'selected':'')+'>'+esc(l)+'</option>').join('')+'</select></label>'
const fold=(t,html,open=false)=>'<div class="section"><button data-op="fold" class="'+(open?'open':'')+'">'+t+ic(9,15)+'</button><div class="fold"><div>'+html+'</div></div></div>'
const empty=(head,txt,action='')=>'<div class="empty">'+ic(3,34)+'<h2>'+head+'</h2>'+hint(txt)+action+'</div>'
const base=k=>k.split(/[\\/]/).pop()
const labels={'builtin/HOH.xsd':'水 · H₂O','builtin/CAL.xsd':'钙离子 · Ca²⁺','builtin/SOD.xsd':'钠离子 · Na⁺'}
const nameOf=k=>labels[k]||base(k).replace(/\.xsd$/i,'')
const modId=['Forcite','CASTEP','DMol3','AdsorptionLocator','Sorption']
const pages=['我的项目','构建分子','组分配方','分子装填','计算任务','任务中心','个人组分库','偏好设置','轨迹分析','力场验证','界面模拟','全部任务','结构约束','分段轨迹']
icons.push('M3 19h18 M4 15l4-7 5 5 7-10','M12 3l8 3v6q0 6-8 9-8-3-8-9V6z M8 11l3 3 5-6','M2 19h20 M5 16a7 7 0 0 1 14 0z M12 2v3')
icons.push('M6 15a3 3 0 1 1 0 6 3 3 0 0 1 0-6M18 3a3 3 0 1 1 0 6 3 3 0 0 1 0-6M8 16l8-8M3 10V4h6M15 20h6v-6')
const navIcons=[0,2,1,3,4,5,6,7,13,14,15,6,16]
const logOpts=[['ask','提交时询问'],['merged','合并 LOG'],['separate','分段 LOG'],['both','两者都生成']]
// The key names the user's component. Only a matching structure can supply its charge.
function structureLabel(name,s){
 if(!s||s.error)return name+'（结构未核对）'
 const formula=(s.formula||'').replace(/[0-9]/g,n=>'₀₁₂₃₄₅₆₇₈₉'[n])
 const q=s.charge
 if(!Number.isFinite(q))return name+'（'+(formula?formula+'，':'')+'电荷未确认）'
 if(!Number.isInteger(q)||!formula)return name+'（净形式电荷 '+Number(q.toFixed(6))+' e）'
 const charge=q?(Math.abs(q)===1?'':String(Math.abs(q)).replace(/[0-9]/g,n=>'⁰¹²³⁴⁵⁶⁷⁸⁹'[n]))+(q>0?'⁺':'⁻'):''
 const symbol=formula+charge
 return name===symbol||name.endsWith(' · '+symbol)?name:name+' · '+symbol
}
function componentDescription(r){
 const name=nameOf(r.key)
 return bad(r)?name+'（引用待核对）':structureLabel(name,info[r.key])
}
function bad(r){
 const i=info[r.key]
 return i?.error||(!i?'未读取':i.hash!==r.hash?'文件已更改':'')
}
function totals(){
 let atoms=0,q=0,missing=0,unknown=false
 for(const r of m.components){
   const s=info[r.key]
   if(bad(r)){missing++;continue}
   atoms+=s.atoms*r.count
   if(s.charge==null)unknown=true
   else q+=s.charge*r.count
 }
 return {atoms:missing?'—':atoms.toLocaleString(),charge:missing||unknown?'未确定':Number(q.toFixed(6))+' e',missing}
}
function connectionCheck(){
 return env.checkedAt?(env.available?'通过':'未通过'):'待检查'
}
function connectionState(){
 return env.checkedAt?'检查'+connectionCheck():env.available?'已找到运行脚本，待检查连接':'待检查'
}
function connectionResults(){
 const c=env.compatibility
 const version=(c?.version||'未识别')+(c?.source==='directory'?'（目录推断）':'')
 const overview=typeof supportOverview==='function'?supportOverview():''
 const info=env.available?row('检测版本',version)+
  (c?.level==='reference'?'':warn('内置目录参考 MS 23.1。旧版 MS 可能无法读取较新格式的 XSD。'))+
  (overview||hint(env.checkedAt?'未获取本机帮助信息。':'点击连接，核对本机帮助中的任务和参数。')):''
 const detail=env.checkedAt?row('内置 MCP',env.mcp?'已响应':env.mcp===false?'未响应':'未确认')+
  hint('检查时间 '+new Date(env.checkedAt).toLocaleTimeString()+' · 未验证模块许可'):overview?hint('未验证模块许可'):''
 const error=env.checkedAt&&!env.available?warn(env.error||'请核对安装目录后重新连接。'):''
 return error+info+detail+(env.installRoot?hint(env.installRoot):env.checkedAt?'':hint('点击连接，自动查找安装目录。'))+
  (page===7||!env.available||c?.level!=='reference'?btn('preferences:installRoot','选择安装目录','soft'):'')
}
function connectionCard(){
 return '<div class="sheet msConnection">'+bar('<h3>Materials Studio</h3>',btn('connect','连接','push primary'))+
  '<div class="stat"><span class="muted">本机环境</span><b class="msStatus" role="status" aria-atomic="true">'+connectionState()+'</b></div>'+
  '<div class="msResults">'+connectionResults()+'</div></div>'
}
function outputLocation(){
 if(!file)return (m.outputRoot||'项目所在文件夹')+' · 保存后创建「项目文件名_Results」'
 return (m.outputRoot?m.outputRoot.replace(/[\\/]+$/,'')+'\\'+base(file):file).replace(/\.[^.]+$/,'')+'_Results'
}
function recentProjectsView(){
 return prefs.recent.length?prefs.recent.map((f,i)=>
  '<div class="card" tabindex="-1" data-recent-file="'+esc(f)+'">'+bar(ic(0),'<b>'+esc(base(f))+'</b>',window.mnPeek?.button(base(f))||'')+
  '<div class="recentOpenRow">'+hint(f)+btn('recent:'+i,'打开','soft')+'</div></div>'
 ).join(''):empty('暂无最近项目','打开或保存项目后，可从这里再次打开。',btn('import','导入 XSD / PDB','soft'))
}
function projects(){
 return [title('我的项目',btn('open','打开项目','push soft')+btn('new','＋ 新建项目','primary'))+
 '<div class="sheet">'+bar(ic(0,25),'<h2>'+esc(m.name)+'</h2>',btn('goto:2','编辑配方','push soft')+btn('workbench','计算任务 '+ic(9,15),'primary'))+hint(file||'尚未保存')+'</div>'+
 connectionCard()+(typeof archivePanel==='function'?archivePanel():'')+'<h3 class="hgroup">最近打开</h3><div id="recentProjects">'+recentProjectsView()+'</div>',
 '<h2>项目设置</h2>'+field('name','项目名称',m.name)+'<label class="field">研究目标（可选）<textarea class="val" data-key="goal" rows="4" maxlength="2000" placeholder="想研究什么？生成提问时会带上这个目标。">'+esc(m.goal)+'</textarea></label>'+btn('currentJobs','查看本项目记录','soft')+row('配方组分',m.components.length+' 种')+row('流程中的步骤',String(m.workflow?.steps?.length||0))+(typeof projectSpacePanel==='function'?projectSpacePanel():'')+fold('MS 输出位置',hint(outputLocation())+bar(btn('output','选择文件夹','soft'),m.outputRoot?btn('resetout','跟随项目'):'')+hint('随 .molp 保存。只影响新任务，已有文件保留原位。'),true),
 btn('saveas','另存为','soft')+btn('save','保存项目','primary')]
}
function chemRow(label){
 return '<div class="stat"><span class="muted">'+label+'</span><b data-chem-state>'+esc(chemState)+'</b></div>'
}
function build(){
 let u=m.molecule
 return [title('构建分子',btn('import','从文件导入','push soft'))+hint('从 SMILES 生成三维结构，写入个人组分库。')+
 field('molecule.name','组分名称',u.name)+field('molecule.smiles','SMILES',u.smiles,'text','placeholder="例如 O=C(O)C(=O)O"')+
 '<div class="sheet">'+bar('<h3>构象生成</h3>')+field('molecule.conformers','候选数',u.conformers,'number','min=1 max=100')+
 select('molecule.optimization','预优化',u.optimization,[['MMFF94','MMFF94'],['UFF','UFF'],['none','不优化']])+'</div>'+
 fold('线性高分子',field('molecule.repeat','聚合度',u.repeat,'number','min=1 max=100')+hint('使用带两个连接点的重复单元，例如 *CC(O)*。'),u.repeat>1),
 latestBuild()+'<h2>构建设置</h2>'+chemRow('本地引擎')+row('保存格式','XSD')+row('输出','个人组分库')+hint(prefs.library)+hint('候选构象的相对能量仅供筛选。请在 MS 中检查实际结构、立体化学及电荷。'),
 btn('build','生成并加入个人库','primary')]
}
function componentList(edit){
 const a=m.components
 if(!a.length)return empty('还没有组分','从个人库或内置库选择模型，输入需要装填的数量。',btn('goto:6','选择组分','soft'))
 return '<div class="table thead hgroup"><span>组分名称</span><span>来源</span><span>数量　　 </span><span>净电荷</span><span></span></div>'+a.map((r,i)=>{
 const u=info[r.key],err=bad(r)
 return '<div class="table"><div class="row" title="'+esc(r.key)+'"><i class="index">'+String(i+1).padStart(2,'0')+'</i>'+esc(componentDescription(r))+'</div><span class="muted">'+(r.key.startsWith('builtin/')?'内置':r.key.startsWith('project/')?'项目':'个人')+'</span><span>'+(edit?'<div class="step">'+btn('minus:'+i,'−')+'<input aria-label="数量" type="number" required min="1" max="2147483647" data-count="'+i+'" value="'+r.count+'">'+btn('plus:'+i,'＋')+'</div>':r.count.toLocaleString())+'</span><span>'+(err||u.charge==null?'—':u.charge*r.count)+'</span>'+ (edit?btn('remove:'+i,'×'):'')+'</div>'+(err?warn(err+' · '+r.key+'，请恢复文件或重新选择'):u.periodic?warn('周期结构请用作计算输入，无法作为装填组分。'):'')
 }).join('')
}
function recipe(){
 const t=totals()
 return [title('组分配方',btn('import','导入文件','push soft')+btn('goto:6','＋ 添加组分','primary'))+componentList(true),
 '<h2>配方摘要</h2>'+hint(m.name)+'<div class="section">'+row('组分种类',m.components.length)+row('总原子数',t.atoms)+row('总形式电荷',t.charge)+'</div>'+fold('组分来源',row('个人库',m.components.filter(r=>r.key.startsWith('personal/')).length+' 种')+row('项目库',m.components.filter(r=>r.key.startsWith('project/')).length+' 种')+row('内置库',m.components.filter(r=>r.key.startsWith('builtin/')).length+' 种'),true)+hint('下一步设置模拟盒尺寸或目标密度。单个已有模型可在计算任务中直接选择。'),
 btn('goto:3','下一步 · 分子装填','primary',!m.components.length||!!t.missing)]
}
function packing(){
 const t=totals()
 return [title('分子装填',btn('goto:2','修改配方','soft push'))+hint('Amorphous Cell · Construction')+packingControls()+componentList(false),
 '<h2>模拟盒</h2><div class="group">'+['指定尺寸','目标密度'].map((v,i)=>btn('box:'+i,v,(m.boxMode==='length')===(i===0)?'sel':'')).join('')+'</div>'+
 (m.boxMode==='length'?'<div class="xyz">'+m.box.map((x,i)=>field('box.'+i,'XYZ'[i]+' (Å)',x,'number','min=0.0001 step=any')).join('')+'</div>':field('density','目标密度 (g/cm³)',m.density,'number','min=.0001 step=any'))+
 row('总原子数',t.atoms)+row('总形式电荷',t.charge)+fold('装填设置',ff()+field('packCores','CPU 核心数',m.packCores,'number','min=1 max=256'),true)+hint('按正交晶胞装填。输入需为独立的非周期结构。'),
 btn('pack','检查并提交装填','primary',!m.components.length||!!t.missing)]
}
function ff(){return select('forcefield','力场',m.forcefield,['COMPASSIII','Universal','Dreiding','cvff','pcff'].map(v=>[v,v]))+select('quality','精度',m.quality,['Coarse','Medium','Fine'].map(v=>[v,v]))}
function moduleTabs(j){
 return '<div class="tabs moduleTabs">'+modules.map((t,i)=>btn('module:'+i,i<3?t+'　'+tasks[i].length:t,j===i?'sel':'')).join('')+'</div>'
}
const isAds=()=>m.module==='AdsorptionLocator'||m.module==='Sorption'
function adsGuests(){
 return m.module==='Sorption'?[m.adsorption.guest].filter(Boolean):m.adsorption.guests
}
function adsorptionProblem(){
 const list=adsGuests()
 if(!m.input)return '请从组分库选择吸附剂。'
 if(bad(m.input))return '吸附剂'+bad(m.input)+'，请重新选择。'
 if(m.module==='Sorption'&&!info[m.input.key].cell3d)return '等温线需要三维周期性吸附剂。'
 if(!list.length)return '请选择非周期单分子作为吸附质。'
 const seen=new Set([m.input.hash])
 for(const g of list){
  if(bad(g))return nameOf(g.key)+' · '+bad(g)+'，请重新选择。'
  if(info[g.key].symmetry)return '吸附质必须为非周期结构。'
  if(seen.has(g.hash))return '吸附剂和各吸附质必须使用不同的结构。'
  seen.add(g.hash)
 }
 return ''
}
function adsorptionSummary(){
 const a=m.adsorption,iso=m.module==='Sorption'
 return [iso?'Sorption · 吸附等温线':'Adsorption Locator · 吸附位点搜索',
  '吸附剂　'+(m.input?.key||'未选择'),
  '吸附质　'+(adsGuests().map(g=>g.key+(iso?'':' × '+g.count)).join('、')||'未选择'),
  iso?a.temperatureK+' K · 逸度 '+a.startKPa+' → '+a.endKPa+' kPa · '+a.intervals+' 个区间 · '+(a.scale==='log'?'对数':'线性')+'\n平衡 '+a.equilibrationSteps+' 步 · 生产 '+a.productionSteps+' 步':'模拟退火 '+a.cycles+' 个循环',
  m.forcefield+' · '+m.quality+' · '+m.cores+' 核'].join('\n')
}
function adsorptionView(j){
 const a=m.adsorption,iso=j===4,list=adsGuests(),problem=adsorptionProblem()
 const input=(k,t,limits)=>field('adsorption.'+k,t,a[k],'number',limits)
 const sampling=iso?'<div class="adsFields">'+
  input('temperatureK','温度 (K)','min=.01 step=any')+
  select('adsorption.scale','逸度间隔',a.scale,[['log','对数'],['linear','线性']])+
  input('startKPa','起始逸度 (kPa)','min=0 step=any')+input('endKPa','终止逸度 (kPa)','min=0 step=any')+
  input('intervals','区间数','min=1 max=10000')+input('equilibrationSteps','平衡步数','min=0 max=1000000000')+
  input('productionSteps','生产步数','min=1 max=1000000000')+'</div>'+hint('逸度与压力可能不同。采样点数为区间数加一。'):
  input('cycles','模拟退火循环数','min=1 max=1000')
 return [bar(backButton('wf:back','返回添加计算步骤'),'<h1>计算任务</h1>',btn('goto:6','组分库','push soft'))+
  hint(iso?'Sorption · 单组分吸附等温线':'Adsorption Locator · 模拟退火搜索低能位点')+''+
  '<div class="sheet">'+bar('<strong>吸附剂</strong>',btn('adsPick:host',m.input?'更换结构':'选择结构','push soft'))+
  hint(m.input?componentDescription(m.input)+' · '+m.input.key:iso?'需要三维周期性框架。':'选择作为吸附基底的结构。')+'</div>'+
  bar('<h3>吸附质</h3>',btn('adsPick:guest',iso?(a.guest?'更换分子':'选择分子'):'＋ 添加分子','push soft'))+
  (list.map((g,i)=>'<div class="spec adsGuest"><div><strong>'+esc(componentDescription(g))+'</strong>'+hint(g.key)+'</div>'+
    (iso?'':field('adsorption.guests.'+i+'.count','分子数',g.count,'number','min=1 max=2147483647'))+btn('adsRemove:'+i,'移除','push')+'</div>').join('')||hint(iso?'选择一种非周期单分子。':'可添加多种非周期分子，分别设置数量。'))+
  (problem&&m.input?warn(problem):'')+sampling+(iso?btn('officialIsotherm','全部等温线参数','soft')+unifiedIsoNote():''),
  '<h2>'+(iso?'吸附等温线':'吸附位点搜索')+'</h2>'+hint(iso?(Object.keys(m.settings['Sorption.AdsorptionIsotherm']||{}).length?'已启用高级设置，结果见 MS 原生项目。':'输出 loading.std，可在 MS 中查看吸附量随逸度的变化。'):'输出 lowest.xsd，保存本次搜索中找到的最低能构型。')+
  fold('计算设置',ff()+field('cores','CPU 核心数',m.cores,'number','min=1 max=256')+select('logMode','计算日志',m.logMode,logOpts),true)+
  hint('与其他计算共用输入结构、力场、精度和核数。请核对电荷及力场覆盖情况。')+hint('实验功能 · 已做离线测试，尚未验证真实 MS 计算。'),
  btn('compute','检查并提交','primary',!!problem)]
}
function tasksView(){
 if(isAds())return adsorptionView(modId.indexOf(m.module))
 const j=modId.indexOf(m.module), a=tasks[j], ids=j===2?[en[1]]:en,chosen=m.choices[m.module]
 return [title('计算任务',btn('goto:11','全部任务','push soft')+btn('choose','选择输入','soft'))+hint(m.input?'当前结构 · '+componentDescription(m.input)+' · '+m.input.key:'尚未选择输入结构')+(m.input&&bad(m.input)?warn(bad(m.input)):'')+
 moduleTabs(j)+
 (j===2?warn('DMol³ 独立运行仍在试验中，尚未用真实 MS 校验。默认电荷 0，带电体系请在任务参数中指定 Charge。'):'')+
 [[0,4,'基础计算'],[4,9,'振动与电子结构'],[9,12,'电荷与其他性质']].map(([s,e,title])=>s>=a.length?'':'<div class="head">'+title+'</div><div class="grid">'+a.slice(s,e).map((t,k)=>'<label class="task"><input type="checkbox" data-task="'+ids[s+k]+'" '+(chosen.includes(ids[s+k])?'checked':'')+'>'+t+'<small>'+(ids[s+k])+'</small></label>').join('')+'</div>').join(''),
 '<h2>已选任务　<small>'+chosen.length+' 项</small></h2>'+hint('按勾选顺序运行，点击任务名编辑参数。')+chosen.map((v,k)=>'<div class="spec selectedTask"><span class="num">'+(k+1)+'</span>'+btn('params:'+k,esc(a[ids.indexOf(v)]||v))+btn('unpick:'+k,'×','push')+'</div>').join('')+
 (j===0&&chosen.includes('GeometryOptimization')?geometryLimitField():'')+
 fold('计算设置',(j===0?ff():select('quality','精度',m.quality,['Coarse','Medium','Fine'].map(v=>[v,v])))+field('cores','CPU 核心数',m.cores,'number','min=1 max=256')+select('logMode','计算日志',m.logMode,logOpts),true)+hint('不同模块的选择分别保存。仅提交当前模块。'),
 btn('compute','检查并提交','primary',!chosen.length||!m.input||!!bad(m.input))]
}

function libraryView(){
 const card=(k,i)=>'<div class="spec libraryRow" data-library-key="'+esc(k)+'" data-filter="'+esc(k+' '+nameOf(k))+'">'+ic(6)+'<div><strong>'+esc(nameOf(k))+'</strong>'+hint(k)+'</div><div class="rowActions">'+
 (k.startsWith('personal/')?btn('libraryInfo:'+i,'构象'):'')+btn('exportXsd:'+i,'导出 XSD')+btn('add:'+i,'＋ 配方','soft')+btn('input:'+i,'用于计算')+'</div></div>'
 return [title('组分库',btn('goto:1','构建分子','push soft')+btn('import','导入文件','primary'))+
 '<input id="filter" class="val" placeholder="搜索文件名或组分">'+(typeof projectLibraryTools==='function'?projectLibraryTools():'')+[...(m.projectLibrary?[['项目组分库','project/']]:[]),['个人组分库','personal/'],['内置组分库','builtin/']].map(([t,prefix])=>'<h3 class="hgroup">'+t+'</h3>'+(keys.map((k,i)=>k.startsWith(prefix)?card(k,i):'').join('')||hint(prefix==='project/'?'项目库为空或不可用，请核对目录。':'还没有组分，支持导入 XSD 或转换 PDB。'))).join(''),
 latestBuild()+'<h2>个人组分库</h2>'+hint(prefs.library)+btn('preferences:library','更换文件夹','soft')+fold('共享项目',hint('移动时复制整个项目根目录。仍引用个人库的组分需一并迁移，根目录外的文件需单独核对。'),true)+hint('导入文件会创建个人副本，原始文件保持不变。'),
 btn('goto:2','查看配方','primary')]
}
function prefsView(){return [title('偏好设置')+connectionCard()+'<div class="sheet"><h3>个人组分库</h3>'+hint(prefs.library)+btn('preferences:library','更换文件夹','soft')+'</div>',
 '<h2>MolNest</h2>'+row('应用版本','0.3.0')+chemRow('化学工具')+'<div class="stat"><span class="muted">连接检查</span><b data-ms-check>'+connectionCheck()+'</b></div>'+hint('本地计算，不接入在线大模型。生成提问仅供自行复制。'),
 btn('reload','刷新环境信息','soft')]}
const reducedMotion=matchMedia('(prefers-reduced-motion: reduce)')
const glide='cubic-bezier(.22,.78,.22,1)'
// Exact damped oscillator for elapsed seconds. Positions and velocities survive retargeting.
const springs=new WeakMap()
const moving=new Set()
function advanceSpring(axis,dt,omega,zeta){
 const d=axis.x-axis.goal, v=axis.v, damping=omega*zeta
 const wd=omega*Math.sqrt(1-zeta*zeta)
 const decay=Math.exp(-damping*dt), c=Math.cos(wd*dt), s=wd?Math.sin(wd*dt)/wd:dt
 axis.x=axis.goal+decay*(d*c+(v+damping*d)*s)
 axis.v=decay*(v*c-(omega*omega*d+damping*v)*s)
}
function finishSpring(state){
 cancelAnimationFrame(state.frame)
 moving.delete(state)
 for(const a of state.axes){a.x=a.goal;a.v=0}
 state.paint(state.axes)
}
function spring(node,previous,goals,paint,fold=false){
 const old=springs.get(previous)
 if(old){
  cancelAnimationFrame(old.frame)
  moving.delete(old)
 }
 const axes=goals.map((goal,i)=>({goal,x:old?.axes[i].x??goal,v:old?.axes[i].v??0}))
 const state={axes,paint,frame:0}
 springs.set(node,state)
 const tolerance=fold ? .0004 : .075
 const settled=()=>axes.every(a=>Math.abs(a.goal-a.x)<tolerance&&Math.abs(a.v)<tolerance*15)
 if(!old||reducedMotion.matches||settled())return finishSpring(state)
 let last=performance.now()
 function tick(time){
  if(!node.isConnected){moving.delete(state);return}
  const dt=Math.max(0,time-last)/1000
  last=Math.max(last,time)
  for(const a of axes)advanceSpring(a,dt,fold?32:27,fold?1:.93)
  if(settled()||reducedMotion.matches)return finishSpring(state)
  paint(axes)
  state.frame=requestAnimationFrame(tick)
 }
 paint(axes)
 moving.add(state)
 state.frame=requestAnimationFrame(tick)
}
const anchoredNav=typeof CSS!=='undefined'&&CSS.supports?.('width:anchor-size(width)')&&CSS.supports('left:anchor(left)')
function movePlate(container,button,previous){
 const anchored=container.tagName==='ASIDE'&&anchoredNav
 const plate=container.querySelector('.plate')||document.createElement('span')
 if(!plate.parentElement){
  plate.className='plate'
  plate.setAttribute('aria-hidden','true')
  if(anchored){plate.classList.add('anchorPlate');container.append(plate)}
  else container.prepend(plate)
 }
 const box=container.getBoundingClientRect(), r=button.getBoundingClientRect()
 const x=r.left-box.left-container.clientLeft+container.scrollLeft
 const y=r.top-box.top-container.clientTop+container.scrollTop
 if(!anchored){
  plate.style.left=x+'px'
  plate.style.top=y+'px'
  plate.style.width=r.width+'px'
  plate.style.height=r.height+'px'
 }
 spring(plate,previous,[x,y,r.width],([left,top,width])=>{
  const stretch=container.tagName==='ASIDE'?Math.min(.115,Math.abs(top.v)*.000034):0
  plate.style.transform='translate('+(left.x-x)+'px,'+(top.x-y-stretch*r.height/2)+'px) scale('+(width.x/r.width)+','+(1+stretch)+')'
 })
}
function layoutSelection(){
 for(const button of document.querySelectorAll('.nav[aria-busy=true],aside:not(:has(.nav[aria-busy=true])) .nav.active,.tabs .sel,.group .sel'))movePlate(button.parentElement,button)
}

reducedMotion.addEventListener('change',()=>{
 if(!reducedMotion.matches)return
 for(const s of moving)finishSpring(s)
 for(const a of document.getAnimations())a.cancel()
})
function foldKey(b){
 return (b.closest('[data-job]')?.dataset.job||'')+b.textContent
}
function beforeDraw(){
 const previous=$('.nav.active')
 const same=previous?.dataset.op==='goto:'+(page===11?4:page===13?8:page) && $('.panel header .muted')?.textContent===pages[page]
 const folds=new Map()
 if(same)for(const b of document.querySelectorAll('[data-op=fold]'))folds.set(foldKey(b),b)
 return {same,folds,top:$('.prop')?.scrollTop||0,scroll:$('.work')?.scrollTop||0,
  tab:same?$('.panel .plate'):null,
  tasks:same?[...document.querySelectorAll('.spec [data-op^="params:"]')].map(el=>el.textContent):[]}
}
function afterDraw(prev){
 const current=$('aside [data-op="goto:'+(page===11?4:page===13?8:page)+'"]')
 if(!prev.same){
  const from=$('aside .plate')
  $('.nav.active')?.classList.remove('active')
  current.classList.add('active')
  movePlate($('aside'),current,from)
 }
 window.syncSidebarFocus?.()
 for(const b of document.querySelectorAll('[data-op=fold]')){
  const old=prev.folds.get(foldKey(b))
  if(old)b.classList.toggle('open',old.classList.contains('open'))
  syncFold(b,old)
 }
 if(prev.same){
  $('.prop').scrollTop=prev.top
  $('.work').scrollTop=prev.scroll
 }
 const sel=$('.tabs .sel,.group .sel')
 if(sel)movePlate(sel.parentElement,sel,prev.tab)
 if(prev.same&&!reducedMotion.matches){
  for(const b of document.querySelectorAll('.spec [data-op^="params:"]')){
   if(!prev.tasks.includes(b.textContent))b.parentElement.animate([{opacity:.25,transform:'translateY(-5px)'},{opacity:1,transform:'none'}],{duration:210,easing:glide})
  }
 }
}
function syncFold(b,previous=b){
 const open=b.classList.contains('open')
 b.setAttribute('aria-expanded',String(open))
 const panel=b.nextElementSibling,arrow=b.querySelector('svg')
 panel.inert=!open
 spring(b,previous,[Number(open)],([a])=>{
  const f=Math.max(0,Math.min(1,a.x))
  panel.style.gridTemplateRows=f+'fr'
  panel.style.paddingTop=10*f+'px'
  panel.style.opacity=String(Math.min(1,f*1.6))
  arrow.style.transform='rotate('+90*f+'deg)'
 },true)
}
function workbenchPlaceholder(){
 return [
  title('计算任务')+'<div data-flow-loading role="status">正在读取计算参数和项目记录…</div>',
  '<section class="wfRail"><h2>计算步骤</h2></section><section class="wfInspector"><h2>流程概览</h2></section>',
  btn('wf:single','▷　运行本步','soft',true)+btn('wf:run','▶　运行流程','primary',true)
 ]
}
function footerStatus(t){
 return t.missing?'配方有 '+t.missing+' 项待检查':page===2||page===3?'总形式电荷 '+t.charge:env.available?'MS 运行脚本就绪':'MS 环境待检查'
}
function analysisQuestions(){
 const n=trajectoryUI.items().length
 return '<div class="push taQuestions">'+
  '<button data-op="ask" title="针对当前分析生成提问">生成提问</button>'+
  '<button data-ta-menu aria-label="选择提问范围" title="选择提问范围" aria-haspopup="menu" aria-expanded="false" aria-controls="taQuestionChoices" '+(n?'':'disabled')+'>'+ic(9,13)+'</button>'+
  '<div id="taQuestionChoices" role="menu" aria-label="提问范围" hidden>'+
   '<button role="menuitem" data-op="askCurrent" tabindex="-1">当前分析<small>默认</small></button>'+
   '<button role="menuitem" data-op="askAll" tabindex="-1">全部分析<small>'+n+' 项</small></button></div></div>'
}
function draw(animate=true,keepTasks=false){
 if(page!==8&&typeof trajectoryUI!=='undefined')trajectoryUI.leave?.()
 const taskGrid=keepTasks?$('.work'):null
 const focused=taskGrid?.contains(document.activeElement)?document.activeElement:null
 const prev=beforeDraw()
 if($('.wfRail:not(.taRail)')&&!$('[data-flow-loading]'))flowUI.remember()
 const loading=page===4&&typeof workbenchLoading==='function'&&workbenchLoading()
 const split=page===8||page===4&&(loading||!flowUI.isLocator())
 const ready=$('[data-flow-loading]')&&!loading&&split
 const [work,prop,actions]=[projects,build,recipe,packing,loading?workbenchPlaceholder:flowUI.view,jobsView,libraryView,prefsView,researchView,researchView,researchView,officialView,restraintView,typeof segmentsView==='function'?segmentsView:null][page]()
 const t=totals()
 if(!$('aside'))$('.shell').innerHTML='<aside><span class="sidebarTexture" aria-hidden="true"></span><div class="brand">'+logo+'<span>MolNest</span></div>'+btn('search',ic(8,16)+'搜索功能<kbd>Ctrl K</kbd>','findMenu')+[0,1,2,3,12,4,8,9,10,5,6,7].map(i=>(i===1?'<div class="cap">当前项目</div>':i===5?'<div class="cap">工作区</div>':'')+btn('goto:'+i,ic(navIcons[i])+pages[i],'nav '+(i===page?'active ':'')+(i===7?'end':''))).join('')+'</aside><div class="panel"></div>'
 const panel=$('.panel')
 if(!panel.querySelector('header')){
  panel.innerHTML='<header>'+ic(0)+'<b class="clip"></b>'+ic(9,14)+'<span class="muted"></span><small class="push"></small>'+btn('open','打开')+btn('save',ic(10)+'保存')+btn('saveas','另存为')+'</header><div class="content"></div><footer></footer>'
 }
 $('header b').textContent=file&&m.name==='未命名项目'?base(file).replace(/\.molp$/i,''):m.name
 $('header .muted').textContent=pages[page]
 showSaveState()
 const content=$('.content')
 content.className='content'+(!loading&&((animate&&!prev.same)||ready)?' in':'')
 content.innerHTML='<div class="work">'+work+'</div><div class="prop'+(split?' wfSplit':'')+'">'+prop+'</div>'
 const prompts=page===8?analysisQuestions():btn('ask','生成提问','push',loading)
 $('footer').innerHTML='<span class="number">'+footerStatus(t)+'</span>'+prompts+actions
 if(taskGrid) $('.work').replaceWith(taskGrid)
 const connect=$('.msConnection [data-op=connect]')
 if(connect)window.mnMotion?.connection(connect,env.checkedAt?(env.available?'connected':'failed'):'idle')
 window.renderExtraFit?.()
 paneLayout.sync(split)
 afterDraw(prev)
 if(page===8)trajectoryUI.mount()
 else if(split&&!loading)flowUI.mount()
 focused?.focus({preventScroll:true})
}

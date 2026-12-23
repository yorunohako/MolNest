// The XSD is referenced by path and digest. Serial numbers here are one-based.
let restraintInfo=null,restraintError='',atomQuery=''
const restraintKeys=['a','b','distance','force']
function resetRestraints(){
 restraintInfo=null;restraintError='';atomQuery=''
}
async function readRestraints(read){
 const r=m.restraints
 try{
  if(!r.hash)throw Error('请重新指定约束结构并检查原子编号。')
  const info=await read('restraintInfo',{source:r.source,hash:r.hash})
  return ()=>{resetRestraints();restraintInfo=info}
 }catch(e){return ()=>{resetRestraints();restraintError=e.message||String(e)}}
}
function atomText(a){return [a.index,a.element,a.name&&a.name!==a.element?a.name:'',a.type].filter(Boolean).join(' · ')}
function restraintTable(pairs,atoms){
 const names=new Map(atoms.map(a=>[a.index,atomText(a)]))
 const rows=pairs.map(p=>'<tr><td>'+esc(names.get(p.a)||p.a)+'</td><td>'+esc(names.get(p.b)||p.b)+'</td><td>'+esc(p.distance)+'</td><td>'+esc(p.force)+'</td></tr>').join('')
 return '<div class="rpVerified"><table><thead><tr><th>原子 A</th><th>原子 B</th><th>目标 (Å)</th><th>K</th></tr></thead><tbody>'+rows+'</tbody></table></div>'
}
function restraintSummary(){
 const r=m.restraints
 return '谐和距离约束 · '+(r.source||'未选择 XSD')+'\n编号从 1 开始，K 的单位为 kcal/(mol·Å²)。\n'+r.pairs.map(p=>p.a+' ↔ '+p.b+'　'+p.distance+' Å　K = '+p.force).join('\n')
}
function restraintView(){
 const r=m.restraints,s=restraintInfo
 const labels=['原子 A','原子 B','目标距离','力常数 K']
 const table=r.pairs.map((p,i)=>'<div class="rpRow">'+restraintKeys.map((k,j)=>
  '<input type="number" class="val" aria-label="第 '+(i+1)+' 行 '+labels[j]+'" placeholder="'+['编号','编号','Å','K'][j]+'" min="'+(j<2?1:0)+'" step="'+(j<2?1:'any')+'" data-key="restraints.pairs.'+i+'.'+k+'" value="'+esc(p[k])+'" required>').join('')+
  '<button title="移除该原子对" aria-label="移除第 '+(i+1)+' 行" data-op="restraint:remove:'+i+'">×</button></div>').join('')
 const list=s?.matches?'<div class="atomResults">'+hint('匹配 '+s.matchCount+' 个原子'+(s.matchCount>100?'，仅列出前 100 个。请缩小范围或直接填写编号。':''))+
  s.matches.map(a=>bar('<span>'+esc(atomText(a))+'</span>',btn('restraint:a:'+a.index,'填入 A','soft push'),btn('restraint:b:'+a.index,'填入 B','soft'))).join('')+'</div>':''
 const search=s?'<div class="rpFind"><input type="search" class="val" id="atomQuery" aria-label="查找原子" placeholder="元素、名称或力场类型，如 Ca" maxlength="100" value="'+esc(atomQuery)+'">'+btn('restraint:find','查找原子','soft')+'</div>'+list:''
 const source='<div class="sheet">'+bar('<strong>输入结构</strong>',btn('restraint:current','用当前结构','push soft',!m.input||!!bad(m.input)),btn('restraint:file',r.source?'更换 XSD':'选择 XSD','soft'))+
  hint(r.source||'选择已摆好原子的结构。源文件保持不变。')+(restraintError?warn(restraintError):'')+
  (s?hint(s.atomCount.toLocaleString()+' 个原子 · 已有 '+s.pairs.length+' 条约束'):'')+'</div>'
 const existing=s?.pairs.length?fold('已有约束 · '+s.pairs.length,restraintTable(s.pairs,s.atoms)):''
 const actions=bar(btn('restraint:add','＋ 添加一对','soft',!s),btn('restraint:paste','批量粘贴','soft',!s))
 return [title('结构约束')+hint('为指定的原子对添加谐和距离约束，输出新的 XSD。')+source+existing+search+
  '<div class="rpHead">'+bar('<h3>新增约束</h3>',actions)+'</div>'+
  (table?'<div class="rpRow rpLabels">'+labels.map(t=>'<span>'+t+'</span>').join('')+'</div>'+table:hint('可逐行添加，或从表格粘贴多行。'))+
  hint('编号从 1 开始，按 MS 原子顺序填写。目标距离用 Å，K 用 kcal/(mol·Å²)。'),
  '<h2>谐和距离</h2>'+row('待添加',r.pairs.length+' 对')+row('输出','XSD 副本')+
  field('cores','CPU 核心数',m.cores,'number','min=1 max=256')+
  fold('使用说明',hint('势能为 K × (r − r₀)² / 2。目标距离 r₀ 和力常数 K 都须大于零。')+
    hint('先检查空间位置和周期边界。添加约束不会移动原子、创建化学键或自动寻找交联位点。')+
    hint('原有约束保留。完成后在任务中心点「使用末态结构」，可继续做 Forcite 优化。'),true)+hint(outputLocation()),
  btn('restraint:run','检查并生成结构','primary',!s||!r.pairs.length)]
}
function newPair(){return {a:'',b:'',distance:'',force:''}}
function pairsFromText(text){
 const lines=text.trim().split(/\r?\n/).filter(x=>x.trim())
 if(!lines.length)throw Error('请粘贴至少一行数据')
 return lines.map((line,i)=>{
  const cells=line.trim().split(/\s*[,，]\s*|\s+/)
  const [a,b,distance,force]=cells.map(Number)
  if(cells.length!==4||cells.some(v=>!/^(\d+(\.\d*)?|\.\d+)(e[+-]?\d+)?$/i.test(v)||!Number.isFinite(+v)||+v<=0)||![a,b].every(Number.isSafeInteger))
    throw Error('请检查第 '+(i+1)+' 行，每行四个正数，前两项为整数编号。')
  return {a,b,distance,force}
 })
}
async function restraintAction(op){
 const [,kind,n]=op.split(':'),r=m.restraints
 if(kind==='current'||kind==='file'){
  const source=kind==='current'?await rpc('inputPath',m.input):await invoke('pick_file',{kind:'xsd'})
  if(!source)return
  const s=await rpc('restraintInfo',{source})
  const reset=r.hash!==s.hash
  if(reset&&r.pairs.length&&!await ask('切换约束结构？',hint('原子编号可能变化，将清空待添加的原子对。'),'切换并清空'))return
  m.restraints={source,hash:s.hash,pairs:reset?[]:r.pairs}
  restraintInfo=s;atomQuery='';restraintError=''
 }else if(kind==='find'){
  atomQuery=$('#atomQuery').value.trim()
  restraintInfo=await rpc('restraintInfo',{source:r.source,hash:r.hash,query:atomQuery})
  draw(false)
  return
 }else if(kind==='run'){
  if(!env.available)throw Error('请先在「我的项目」中连接 MS。')
  const invalid=[...document.querySelectorAll('.rpRow input')].find(t=>!t.checkValidity()||+t.value<=0)
  if(invalid){invalid.focus();throw Error('请补全所有原子对，使用正整数编号、正的距离和力常数。')}
  const gate=await review('research','restraints')
  if(!await ask('核对原子对和目标距离',gate.html+hint(r.source)+restraintTable(r.pairs,gate.restraintAtoms)+
      hint('K 的单位为 kcal/(mol·Å²)。请确认空间位置与编号，尤其是跨周期边界的原子。')+
      hint(outputLocation())+warn('将保存项目并调用 MS 生成带约束的副本。'),'保存并生成'))return
  if((dirty||!file)&&!await save())return
  const result=await rpc('submit',{file,revision,kind:'research',module:'restraints',...gate.params})
  await go(5);toast('已提交 '+result.id)
  return
 }else if(kind==='remove'){
  r.pairs.splice(Number(n),1)
 }else if(kind==='add'){
  r.pairs.push(newPair())
 }else if(kind==='a'||kind==='b'){
  let target=r.pairs.find(p=>p[kind]==='')
  if(!target){target=newPair();r.pairs.push(target)}
  target[kind]=Number(n)
 }else if(kind==='paste'){
  const value=await ask('批量添加原子对',hint('每行依次填写原子 A 编号、原子 B 编号、目标距离 (Å)、力常数 K。编号从 1 开始。可用空格、制表符或逗号分隔。')+
   '<textarea class="val" rows="7" data-key="pairs" aria-label="约束数据" placeholder="A　B　距离　K"></textarea>','添加')
  if(!value)return
  r.pairs=r.pairs.concat(pairsFromText(value.pairs))
 }else return
 changed();draw(false)
 if(kind==='add')$('.rpRow input[data-key="restraints.pairs.'+(r.pairs.length-1)+'.a"]')?.focus()
}
document.addEventListener('keydown',e=>{
 if(e.key==='Enter'&&e.target.id==='atomQuery'&&!dialog.open)guard(()=>restraintAction('restraint:find'))
})

let projectRuns=[],historyError='',buildProblem=null
function markBuilds(){
 for(const r of m.builds){
  const reason=bad(r)
  r.reviewReasons=reason?[reason]:[]
 }
}
const buildStates={converged:'收敛',unconverged:'未收敛',unoptimized:'未优化',failed:'无有效能量'}
function buildText(r){
 const b=r.build,c=b.candidates.find(x=>x.id===b.selectedId)
 return row('分子式 · 净电荷',r.formula+' · '+r.charge)+row('三维构建',b.method==='singleAtom'?'单原子':b.method)+
 row('生成 / 请求',b.generated+' / '+b.requested)+
 (b.optimization==='none'?row('预优化','未进行'):row('预优化',b.optimization)+row('收敛 / 生成',b.converged+' / '+b.generated))+
 row(b.selection==='manual'?'手选另存':'自动选择','#'+b.selectedId+' · '+(buildStates[c?.status]||'待核对'))+
 (c?.energy!=null?row('入库能量',c.energy.toFixed(6)+' kcal/mol'):'')+
 hint(b.reason)+(r.warning?warn(r.warning):'')+(r.reviewReasons?.length?warn(r.reviewReasons.join('；')):'')
}
function latestBuild(){
 const r=m.builds.at(-1)
 if(!r)return ''
 const i=m.builds.length-1
 return '<section class="buildNote">'+bar('<b>最近入库 · '+esc(nameOf(r.key))+'</b>')+buildText(r)+
 hint('构建不执行 MS 力场验证。验证结果见任务中心。')+
 bar(btn('detail:'+i,'查看构象详情','soft'),btn('builtForce:'+i,'力场验证','',!!bad(r)))+
 bar(btn('builtAdd:'+i,'加入配方','primary',!!bad(r)),btn('builtInput:'+i,'用于计算','soft',!!bad(r)))+'</section>'
}
async function acceptBuild(i){
 const {key,hash,at,formula,charge,atomCount,warning,build}=i
 m.builds.push({key,hash,at,formula,charge,atomCount,warning,build})
 buildProblem=null
 changed()
 await go(6)
 toast(nameOf(key)+' 已加入个人组分库 · '+atomCount+' 个原子')
}
async function performBuild(){
 const {smiles,name,optimization,repeat,conformers}=m.molecule
 let i
 try{
  if(!smiles.trim()||!name.trim())throw Error('请先填写组分名称和 SMILES。')
  i=await rpc('buildMolecule',m.molecule)
 }catch(e){
  buildProblem={message:e.message||String(e),smiles,optimization,repeat,requested:conformers}
  throw e
 }
 return acceptBuild(i)
}
async function detailsForLibrary(key){
 const [ref]=await rpc('inspect',{keys:[key]})
 if(ref.error)throw Error(ref.error)
 const result=await rpc('buildResult',{key,hash:ref.hash})
 if(!result)return notice('无构象记录','旧版或外部导入的 XSD 仅包含最终结构，无法还原候选能量。')
 return conformerDetails(result)
}
async function conformerDetails(r){
 const b=r.build,rows=b.candidates.map(c=>'<tr><td>#'+c.id+'</td><td>'+buildStates[c.status]+'</td><td>'+(c.energy==null?'—':c.energy.toFixed(7))+'</td><td>'+[c.id===b.automaticId?'推荐':'',c.id===b.selectedId?'入库':''].filter(Boolean).join(' · ')+'</td></tr>').join('')
 const opts=b.candidates.filter(c=>c.status!=='failed').map(c=>[c.id,'#'+c.id+' · '+buildStates[c.status]])
 const v=await ask('构象详情 · '+nameOf(r.key),'<div class="conformers">'+hint(when(r.at)+' · RDKit '+b.rdkit+' · '+b.smiles)+buildText(r)+
 '<div class="energyList"><table><thead><tr><th>序号</th><th>状态</th><th>能量 (kcal/mol)</th><th>标记</th></tr></thead><tbody>'+rows+'</tbody></table></div>'+
 hint('能量仅用于同一模型及相同方法下的候选比较，不保证全局最低。手选另存需要本机原始记录和未变更的库文件。')+
 select('candidate','另存候选',b.selectedId,opts)+field('name','新组分名称',nameOf(r.key)+'-副本')+'</div>','另存到个人库','关闭')
 if(!v)return
 const id=Number(v.candidate)
 if(b.candidates.find(c=>c.id===id)?.status==='unconverged'&&!await ask('另存未收敛的构象？',warn('该结构仅供初步建模。'),'仍然另存'))return
 const saved=await rpc('saveConformer',{key:r.key,hash:r.hash,recordId:b.recordId,id,name:v.name.trim()})
 await acceptBuild(saved)
}
async function exportModel(key){
 const [ref]=await rpc('inspect',{keys:[key]})
 if(ref.error)throw Error(ref.error)
 const v=await ask('导出 MS 用 XSD',hint('部分 MS 版本无法读取中文路径。选择英文目录，将原结构原样复制，不改动个人库。')+field('stem','英文文件名（不含 .xsd）',/^[a-z0-9_-]+$/i.test(nameOf(key))?nameOf(key):'Model_'+ref.hash.slice(0,8)),'选择文件夹')
 if(!v)return
 const dir=await invoke('select_folder')
 if(!dir)return
 const out=await rpc('exportXsd',{key,hash:ref.hash,dir,name:v.stem.trim()})
 await notice('已导出 XSD',out.file+'\n若仍提示 ProjectExplorer，请检查 MS 的项目浏览器是否正常加载。')
}
async function readProjectRuns(){
 const owner=m
 try{
  const rows=file?await rpc('history',{file,project:m}):[]
  if(owner!==m)return null
  projectRuns=rows;historyError=''
  return rows
 }catch(e){
  if(owner===m){projectRuns=[];historyError=e.message||String(e)}
  return null
 }
}
function projectJournal(){
 const builds=m.builds.map((r,i)=>({time:r.at,html:bar(btn('detail:'+i,esc(nameOf(r.key))+' · #'+r.build.selectedId,'soft'),'<small>'+(bad(r)?'需复核':'已入库')+'</small>')+hint(when(r.at)+' · '+r.build.method+' · '+r.build.optimization)+(bad(r)?warn(bad(r)):'')}))
 const runs=projectRuns.map((r,i)=>{
  const live=jobs.find(x=>x.id===r.id)
  if(removedJob(live||r))return null
  const state=live?.status||r.status
  const label=jobLabel(r)
  return {time:r.submittedAt,html:bar(btn('runInfo:'+i,esc(label),'soft'),'<small>'+esc(state!==r.status?'进度已变 · 刷新核对':r.batch&&r.partial?'部分完成':r.validity==='review'?'需复核':statusLabels[state]||state)+'</small>')+hint(when(r.submittedAt))+(r.reviewReasons.length?warn(r.reviewReasons[0]):'')}
 })
 const entries=[...builds,...runs.filter(Boolean)].sort((a,b)=>Date.parse(b.time)-Date.parse(a.time))
 return '<div class="journal">'+bar('<h2>本项目记录</h2>',btn('jobs','刷新','push'))+(historyError?warn('任务记录读取失败 · '+historyError):'')+
 (entries.length?entries.map(e=>'<section>'+e.html+'</section>').join(''):hint(file?'生成分子或提交计算后，可在这里查看本项目的操作记录。':'打开项目后，可在这里查看相关任务。'))+'</div>'
}
function forceReport(j){
 if(j.module!=='force'||j.status!=='completed')return ''
 return (j.forceSummary||['请核对原始 CSV。']).map(hint).join('')+hint('仅反映该输入结构的诊断结果，不能依据不同力场的绝对能量排序。')
}
async function useForForce(r){
 const source=await rpc('inputPath',{key:r.key,hash:r.hash})
 if(m.research.force?.source&&m.research.force.source!==source&&
    !await ask('更换力场验证输入？',hint('将使用 '+r.key+'，原有文件和计算结果会保留。'),'更换'))return
 m.research.force={...m.research.force,analysis:m.research.force?.analysis||'Compare',source}
 changed()
 await go(9)
}
async function runInfo(i){
 const id=projectRuns[i].id
 const j=(await readProjectRuns())?.find(x=>x.id===id)
 if(!j)throw Error(historyError||'请刷新项目记录。')
 const seconds=j.elapsedSeconds??((Date.parse(j.finishedAt||j.completedAt)-Date.parse(j.startedAt||j.submittedAt))/1000)
 await ask('任务详情 · '+j.id,'<div class="conformers">'+row('执行状态',j.batch&&j.partial?'部分完成':statusLabels[j.status]||j.status)+row('提交',when(j.submittedAt))+
 (Number.isFinite(seconds)?row('耗时',Math.round(seconds)+' 秒'):'')+
 row('适用范围',({current:'已核对记录，科学结论仍须判断',review:'需复核',incomplete:'未完成'})[j.validity])+
 j.reviewReasons.map(warn).join('')+j.warnings.map(warn).join('')+
 forceReport(j)+(j.summary?hint(j.summary):'')+(j.error?warn(j.error):'')+
 (j.verification?.length?verificationView(j):'')+
 '<h3>输入与输出</h3>'+j.inputs.map(x=>hint((x.key||x.path)+(x.count?' × '+x.count:''))).join('')+
 (j.outputDocument?hint((/\.stp$/i.test(j.outputDocument)?'MS 原生项目':'任务输出')+' · '+j.outputDocument):hint(j.jobDir))+
 jobResults(j,true)+
 (j.upstreamIds.length?hint('上游 · '+j.upstreamIds.join('、')):'')+(j.downstreamIds.length?hint('后续 · '+j.downstreamIds.join('、')):'')+
 '<h3>提交参数</h3><pre>'+esc(JSON.stringify(j.parameters,null,2))+'</pre></div>','关闭','')
}

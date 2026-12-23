// Create fresh drafts for each visit. Only the confirmed set enters the workbench.
async function chooseFlowCombo({build,append,fitIssue,auto}){
 const dyn=(ensemble,settings={})=>build('Forcite','Dynamics',{
  Ensemble3D:ensemble,Temperature:298,...(ensemble==='NPT'?{Pressure:.0001}:{}),
  TimeStep:1,NumberOfSteps:50000,TrajectoryFrequency:1000,...settings
 })
 const analysis=task=>build('Analysis',task)
 const rdf=()=>analysis('RadialDistributionFunction')
 const rdfNote='按研究对象核对 RDF 的两组原子和截断距离。'
 // Both branches stay pinned to this trajectory, even if another step is inserted later.
 const liquid=dyn('NPT',{WriteDensityData:'Yes',WriteLatticeVectorData:'Yes'})
 const fromLiquid=task=>build('Analysis',task,{},{step:liquid.id})
 const groups=[
  ['动力学与径向分布',[
   ['full','平衡与采样后计算 RDF',[dyn('NPT'),dyn('NVT'),rdf()],rdfNote],
   ['double','平衡与采样 · NPT → NVT',[dyn('NPT'),dyn('NVT')]],
   ['geo','优化结构后做 NPT 动力学',[build('Forcite','GeometryOptimization'),dyn('NPT')]],
   ['rdf','定容采样后计算 RDF',[dyn('NVT'),rdf()],rdfNote]
  ]],
  ['轨迹性质',[
   ['liquid','液体密度与晶胞参数',[liquid,fromLiquid('Density'),fromLiquid('CellParameters')],
    '选用三维周期模型。两项分析共用 NPT 轨迹，已开启密度和晶格矢量输出。'],
   ['ions','均方位移 · NVT 轨迹',[dyn('NVT'),analysis('MeanSquareDisplacement')]],
   ['polymer','回转半径演化 · NVT 轨迹',[dyn('NVT'),analysis('RadiusOfGyrationEvolution')]]
  ]],
  ['结构与性质',[
   ['molecule','小分子优化与单点能',['GeometryOptimization','Energy'].map(task=>build('DMol3',task)),
    '使用分子结构。核对两步的电荷、自旋、泛函和基组。'],
   ['crystal','晶体能带与态密度',['GeometryOptimization','BandStructureAndDOS'].map(task=>build('CASTEP',task)),
    '使用周期晶体结构。核对赝势、截断能、k 点和能带路径。'],
   ['mechanics','结构优化与力学性质',[build('Forcite','GeometryOptimization'),build('Forcite','MechanicalProperties',{OptimizeStructure:'No'})],
    '使用周期结构。第二步沿用优化后的结构，已关闭重复优化。请核对力场和应变设置。']
  ]]
 ]
 const chains=new Map(),blocked=[]
 const options=groups.map(([group,rows])=>{
  const items=rows.map(([key,label,steps,note])=>{
   const reason=steps.map(fitIssue).find(Boolean)
   if(reason)blocked.push('<p class="wfMuted">'+esc(label+' · '+reason)+'</p>')
   if(!auto)for(let i=1;i<steps.length;i++)steps[i].source??={step:steps[i-1].id}
   chains.set(key,{steps,note,reason})
   return '<option value="'+key+'"'+(reason?' disabled'+flowFitAttrs(reason):'')+'>'+esc(label)+(reason?' · 不可用':'')+'</option>'
  })
  return '<optgroup label="'+esc(group)+'">'+items.join('')+'</optgroup>'
 }).join('')
 const choose=chains.get('full').reason?'<option selected disabled value="">'+
  (blocked.length===chains.size?'本机暂无可用组合':'请选择本机可用的组合')+'</option>':''
 const done=ask('添加常用组合',
  '<label class="field">计算目标<select autofocus data-key="chain" class="val">'+choose+options+'</select></label>'+
  '<div class="wfComboPreview" aria-live="polite"></div>'+
  (blocked.length?'<details class="wfComboIssues"><summary>不可用的组合 · '+blocked.length+'</summary>'+blocked.join('')+'</details>':''),
  '添加到流程')
 const selectChain=dialog.querySelector('[data-key="chain"]')
 const preview=dialog.querySelector('.wfComboPreview')
 function update(){
  const chain=chains.get(selectChain.value)
  const unavailable=!chain||!!chain.reason
  dialog.querySelector('#yes').disabled=unavailable
  if(unavailable){preview.textContent=chain?.reason||'';return}
  const {steps,note}=chain
  const rows=steps.map((s,i)=>{
   const name=s.task==='Dynamics'?s.settings.Ensemble3D+' 动力学':officialTasks[s.task]
   const module={DMol3:'DMol³',Analysis:'Forcite 分析'}[s.module]||s.module
   const upstream=s.source?.step?steps.findIndex(t=>t.id===s.source.step)+1:i
   const input=i?'组合第 '+upstream+' 步的'+(s.module==='Analysis'?'轨迹':'末态结构'):'请核对起始结构'
   return '<li><div><b>'+esc(name)+'</b>'+flowStepHelp(s)+'</div><small>'+module+' · '+input+'</small></li>'
  })
  const ensembles=steps.map(s=>s.settings.Ensemble3D).filter(Boolean)
  const duration=ensembles.length?'每段动力学 50 ps，298 K，步长 1 fs，每 1,000 步保存轨迹。'+
   (ensembles.includes('NPT')?'NPT 压力为 0.0001 GPa。':''):''
  const last=steps.at(-1)
  const setKey={MeanSquareDisplacement:'MSDSetA',RadiusOfGyrationEvolution:'RadiusOfGyrationEvolutionSetA'}[last.task]
  preview.innerHTML='<ol aria-label="组合步骤">'+rows.join('')+'</ol>'+hint(duration+(note||''))+
   (setKey?field(setKey,'已有 MS 集合名（可选）',last.settings[setKey],'text',
    'aria-describedby="wfSetScope" placeholder="留空不限定组分" autocomplete="off"')+'<p id="wfSetScope"></p>':'')+
   '<p>添加后可逐步修改，计算需另行启动。</p>'
  if(!setKey)return
  const input=preview.querySelector('input'),scope=preview.querySelector('#wfSetScope')
  const fit=flowParamStatus(last,setKey)
  const target=setKey==='MSDSetA'?'离子':'聚合物链'
  const empty='未限定组分，不会自动筛选'+target+'。'
  if(fit?.state==='unsupported'){
   input.disabled=true
   scope.textContent=empty+fit.reason
   return
  }
  function syncSet(){
   if(input.value.trim())last.settings[setKey]=input.value
   else delete last.settings[setKey]
   const issue=fitIssue(last)
   dialog.querySelector('#yes').disabled=!!issue
   scope.textContent=issue||(last.settings[setKey]?'请确认轨迹中存在同名集合，且只含目标原子。预览无法核实集合内容。':empty)
  }
  input.oninput=syncSet
  syncSet()
 }
 selectChain.onchange=update
 update()
 const answer=await done
 if(!answer)return
 const chain=chains.get(answer.chain)
 if(!chain||chain.reason)throw Error(chain?.reason||'请先选择可用的组合。')
 const issue=chain.steps.map(fitIssue).find(Boolean)
 if(issue)throw Error(issue)
 append(chain.steps)
}

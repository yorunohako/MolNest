// Only check settings actually sent by the individual MCP scripts. The input
// picker, local analyses and shared preferences remain usable for other tasks.
;(()=>{
 const construction=['AmorphousCell','Construction']
 const blocked=r=>r?.state==='unsupported'?r.reason:''
 const quality={quality:'Quality',forcefield:'CurrentForcefield'}
 const lattice={LatticeType:'Orthorhombic',LengthA:undefined,LengthB:undefined}
 const adsFields={cycles:'NumberCycles'}
 const isoFields={temperatureK:'Temperature',intervals:'NumFugacitySteps',scale:'UseFugacityLogScale',
   equilibrationSteps:'NumEquilibrationSteps',productionSteps:'NumProductionSteps'}
 function researchTarget(module,analysis){
  if(module==='force')return ['Forcite','Energy']
  if(module!=='trajectory')return
  if(['RDF','Coordination'].includes(analysis))return ['Analysis','RadialDistributionFunction']
  if(['MSD','Diffusion'].includes(analysis))return ['Analysis','MeanSquareDisplacement']
  // Hydrogen bonds, wetting and restraints run their own MaterialsScript code.
 }
 function targetOf(kind,module){
  if(kind==='pack')return construction
  if(kind==='compute'&&m.module==='AdsorptionLocator')return ['AdsorptionLocator','SimulatedAnnealing']
  if(kind==='compute'&&m.module==='Sorption')return ['Sorption','AdsorptionIsotherm']
  if(kind==='research'&&['force','trajectory'].includes(module)&&definitions)
   return researchTarget(module,analysisPage().analysis)
 }
 function invalid(target,settings){
  for(const [key,value] of Object.entries(settings)){
   const why=blocked(window.msFit.param(...target,key,value))
   if(why)return why
  }
  return ''
 }
 const boxIssue=length=>invalid(construction,length?{TargetDensity:undefined,...lattice}:{TargetDensity:undefined})
 const groupKeys=t=>t[1]==='RadialDistributionFunction'?['RDFSetA','RDFSetB']:['MSDSetA']
 const groupIssue=t=>invalid(t,Object.fromEntries(groupKeys(t).map(key=>[key,undefined])))
 function required(t){
  const issue=blocked(window.msFit.task(...t))
  if(issue)return issue
  if(t[0]==='Forcite')return invalid(t,{CurrentForcefield:undefined,AssignForcefieldTypes:'Yes',ChargeAssignment:'Forcefield assigned'})
  if(t[0]==='Analysis')return invalid(t,{ActiveDocumentFrameRange:'All',
    ...(t[1]==='RadialDistributionFunction'?{RDFCutoff:undefined,RDFBinWidth:undefined}:{})})
  return ''
 }
 function checkGroups(t,data){
  const selected=groupKeys(t).some(k=>trajectoryGroup(data,'selection'+k.slice(-1)).kind!=='All')
  const why=selected&&groupIssue(t)
  return why?why+' 可将分组改为全体系。':''
 }
 window.trajectoryIssue=data=>{
  if(['RDF','HydrogenBonds','Coordination'].includes(data.analysis)&&
    (trajectoryGroup(data,'selectionA').kind==='All')!==(trajectoryGroup(data,'selectionB').kind==='All'))
   return '分组 A 和 B 须同时指定，或均选择全体系。'
  const t=researchTarget('trajectory',data.analysis)
  return !window.msFit||!t?'':required(t)||checkGroups(t,data)
 }
 function problem(kind,module){
  if(!window.msFit)return ''
  const t=targetOf(kind,module)
  if(!t)return ''
  const fixed=required(t)
  if(fixed)return fixed
  if(kind==='research'){
   const {data}=analysisPage()
   if(module==='force'){
    const names=(data.forcefields??definitions.fields.forcefields[1]).split(/[,，]/).map(x=>x.trim()).filter(Boolean)
    return names.map(name=>invalid(t,{CurrentForcefield:name})).find(Boolean)||''
   }
   return checkGroups(t,data)
  }
  const common=invalid(t,{Quality:m.quality,CurrentForcefield:m.forcefield})
  if(common)return common
  if(kind==='pack'){
   const issue=invalid(t,m.packOptions||{})
   const box=boxIssue(m.boxMode==='length')
   if(box)return box+(m.boxMode==='length'&&!boxIssue(false)?' 可改用目标密度。':'')
   return issue?issue+' 可移除不兼容的装填选项。':''
  }
  const a=m.adsorption,fields=t[0]==='Sorption'?isoFields:adsFields
  return invalid(t,Object.fromEntries(Object.entries(fields).map(([key,k])=>
   [k,key==='scale'?(a.scale==='log'?'Yes':'No'):a[key]])))
 }
 window.extraFitProblem=problem

 function explain(el,reason){
  el.dataset.msReason=reason
  el.title=reason
  el.setAttribute('aria-description',reason)
 }
 function disable(el,reason){
  if(!el||!reason)return
  el.disabled=true
  explain(el,reason)
  if(el.tagName==='OPTION')return
  // Native disabled inputs don't consistently receive hover and focus events.
  const host=el.closest('label')||document.createElement('span')
  if(!host.isConnected){
   host.setAttribute('aria-label',el.textContent.trim())
   const tab=el.closest('.tabs,.group')
   host.style.display='flex'
   if(tab){
    host.style.flex='1'
    host.style.position='relative'
    host.style.minWidth='0'
   }
   el.replaceWith(host)
   host.append(el)
  }else el.style.opacity='.48'
  host.tabIndex=0
  host.style.cursor='not-allowed'
  el.style.pointerEvents='none'
  explain(host,reason)
 }
 function fieldState(t,key,name){
  const el=$('.content [data-key="'+key+'"]')
  if(!el)return
  const state=window.msFit.param(...t,name)
  if(blocked(state))return disable(el,state.reason)
  if(state.state==='unknown')explain(el.closest('label'),state.reason)
  const disabled=[]
  for(const opt of el.options||[]){
   if(!opt.value)continue
   const val=key==='adsorption.scale'?(opt.value==='log'?'Yes':'No'):opt.value
   const reason=blocked(window.msFit.param(...t,name,val))
   if(reason){
    disable(opt,reason)
    disabled.push(reason)
   }
  }
  if(disabled.length)explain(el.closest('label'),[...new Set(disabled)].join(' '))
 }
 function button(op){return $('.panel [data-op="'+op+'"]')}
 function packFields(t){
  const box=boxIssue(true)
  disable(button('box:0'),box)
  disable(button('box:1'),boxIssue(false))
  for(const el of document.querySelectorAll('.xyz input'))disable(el,box)
  fieldState(t,'density','TargetDensity')
  for(const k of Object.keys(packingRecommended))fieldState(t,'packOptions.'+k,k)
  const check=invalid(t,{CheckCloseContacts:'Yes'})
  const scale=$('[data-key="packOptions.CloseContactvdWScale"]')
  if(!scale.dataset.msReason)disable(scale,check)
  disable(button('packPreset:recommended'),invalid(t,packingRecommended))
 }
 function researchFields(module,t){
  const {group}=analysisPage()
  for(const id of Object.keys(group.items)){
   const other=researchTarget(module,id)
   if(other)disable(button('analysis:'+id),required(other))
  }
  if(!t)return
  const base=required(t)
  if(base){
   for(const el of document.querySelectorAll('.analysisFields [data-key]'))disable(el,base)
   return
  }
  if(module==='trajectory'){
   const why=groupIssue(t)
   if(!why)return
   for(const el of document.querySelectorAll('[data-key^="research.trajectory.selection"]'))disable(el,why)
   for(const el of document.querySelectorAll('[data-key^="research.trajectory.group"]')){
    for(const opt of el.options)if(opt.value!=='All')disable(opt,why)
    if(el.value==='All')disable(el,why)
    else explain(el.closest('label'),why+' 可改为全体系。')
   }
  }
 }
 let refreshFields
 // The model is updated by app.js on document before input bubbles to window.
 window.addEventListener('input',e=>{if(e.target.closest('.content [data-key]'))refreshFields?.()})
 window.renderExtraFit=()=>{
  refreshFields=null
  if(!window.msFit)return
  const kind=page===3?'pack':page===4&&flowUI.isLocator()?'compute':[8,9].includes(page)?'research':''
  if(!kind)return
  const module=kind==='research'?analysisPage().module:m.module,t=targetOf(kind,module)
  if(kind==='research')researchFields(module,t)
  if(!t)return
  const state=window.msFit.task(...t)
  if(state.state==='idle')return
  if(kind!=='research'){
   for(const [key,name] of Object.entries(quality))fieldState(t,key,name)
   if(kind==='pack')packFields(t)
   else for(const [k,name] of Object.entries(t[0]==='Sorption'?isoFields:adsFields))fieldState(t,'adsorption.'+k,name)
  }
  const submit=button(kind==='research'?'runAnalysis':kind)
  if(!submit)return
  const original=submit.disabled
  const note=document.createElement('div')
  note.setAttribute('role','status')
  $('.work .row')?.after(note)
  function refresh(){
   const reason=problem(kind,module)
   const msg=reason||(state.state==='unknown'||state.unknownSettings?state.reason:'')
   const clear=button('packPreset:clearInvalid')
   if(clear)clear.hidden=!incompatiblePackOptions().length
   note.className=reason?'warning':'hint'
   note.textContent=msg
   note.hidden=!msg
   if(reason&&!submit.dataset.msReason)disable(submit,reason)
   else if(reason){
    explain(submit,reason)
    explain(submit.parentElement,reason)
   }else if(submit.dataset.msReason){
    submit.parentElement.replaceWith(submit)
    submit.disabled=original
    submit.style.pointerEvents=''
    delete submit.dataset.msReason
    submit.removeAttribute('aria-description')
    submit.removeAttribute('title')
   }
  }
  refresh()
  refreshFields=refresh
 }
})()

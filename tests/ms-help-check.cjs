const {test}=require('node:test')
const assert=require('node:assert/strict')
const path=require('node:path')
const os=require('node:os')
const fs=require('node:fs')
const {reviewInstalledHelp}=require('../runtime/msHelpCheck.mjs')
const {officialCatalog:catalog}=require('../runtime/official.mjs')
const review=(root,...steps)=>reviewInstalledHelp(root,steps,catalog)
const step=(module,task,settings={})=>({module,task,settings})
function fixture(t){
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'molnest-help-'))
  t.after(()=>{
    if(path.dirname(root)===path.resolve(os.tmpdir())&&path.basename(root).startsWith('molnest-help-'))
      fs.rmSync(root,{recursive:true,force:true,maxRetries:3})
  })
  const page=(file,api,keys=[],suffix='')=>{
    const dest=path.join(root,'share/doc/content/scripting',file+'.htm')
    fs.mkdirSync(path.dirname(dest),{recursive:true})
    const header='<tr><th>Setting</th><th>Default</th><th>Values</th><th>Description</th></tr>'
    const row=k=>'<tr><td><b>'+k+'</b></td><td></td><td></td><td>NewOption</td></tr>'
    fs.writeFileSync(dest,'<pre class="api">object = <em>Modules</em>-&gt;'+api.replaceAll('<','&lt;').replaceAll('>','&gt;')+'</pre>'+
      (keys.length?'<table>'+header+keys.map(row).join('')+'</table>':'')+suffix)
  }
  return {root,page}
}
test('compare exact setting names, including aliases for the Forcite run page',t=>{
  const {root,page}=fixture(t)
  page('forcitescripting/apiforcitegeometryoptimization','Forcite->GeometryOptimization',['Quality','MaxIterations'])
  page('forcitescripting/apirunforcitegeomopt','Forcite->GeometryOptimization->Run(<document>, <settings>)')
  const s=step('Forcite','GeometryOptimization',{Quality:'Fine',NewOption:true})
  const result=review(root,s,s)
  assert.equal(result.lines.length,1)
  assert.match(result.lines[0],/1\/2/)
  assert.equal(result.warnings.length,1)
  assert.match(result.warnings[0],/未列出 NewOption/)
  assert.doesNotMatch(result.warnings[0],/Quality|不支持/)
  assert.equal(s.settings.NewOption,true)
})
test('Analysis needs both common and analysis-specific setting tables',t=>{
  const {root,page}=fixture(t)
  page('forcitescripting/apiforciteradialdistributionfunction','Forcite->Analysis->RadialDistributionFunction(<document>, <settings>)',['RDFBinWidth'])
  const s=step('Analysis','RadialDistributionFunction',{RDFBinWidth:0.05,FrameOriginStep:1})
  assert.match(review(root,s).warnings[0],/无法核实参数表/)
  page('forcitescripting/apiforciteanalysis','Forcite->Analysis',['FrameOriginStep'])
  const result=review(root,s)
  assert.deepEqual(result.warnings,[])
  assert.match(result.lines[0],/2\/2/)
})
test('CASTEP presets include the actual Energy settings',t=>{
  const {root,page}=fixture(t)
  page('castepscripting/apicastepenergy','CASTEP->Energy',['Quality'])
  page('castepscripting/apicasteprunenergy','CASTEP->Energy->Run(<system>, <settings>)')
  const result=review(root,step('CASTEP','BandStructureAndDOS'))
  assert.match(result.warnings[0],/Energy.*CalculateBandStructure.*CalculateDOS/)
})
test('missing, mismatched, truncated or oversized help leaves comparison uncertain',t=>{
  const {root,page}=fixture(t)
  const s=step('Forcite','Dynamics',{NewOption:true})
  assert.match(review(root,s).warnings[0],/无法核实方法/)
  page('forcitescripting/apiforcitedynamics','Forcite->Dynamics',['Quality'])
  page('forcitescripting/apirunforcitedynamics','Forcite->Energy->Run(<document>, <settings>)')
  assert.match(review(root,s).warnings[0],/无法核实方法/)
  page('forcitescripting/apirunforcitedynamics','Forcite->Dynamics->Run(<document>, <settings>)')
  for(const suffix of ['<table><tr><td>Setting</td>','<table><tr><th>Setting</th></tr></table>','x'.repeat(513*1024)]){
    page('forcitescripting/apiforcitedynamics','Forcite->Dynamics',['Quality'],suffix)
    const result=review(root,s)
    assert.deepEqual(result.lines,[])
    assert.match(result.warnings[0],/无法核实/)
    assert.doesNotMatch(result.warnings[0],/未列出|不支持/)
  }
  assert.match(review('',s).warnings[0],/无法核实/)
  assert.match(review(root,step('Forcite','../Energy')).warnings[0],/无法.*核实/)
})
test('separate quality examples and anchor-verified Adsorption Locator continuations',t=>{
  const {root,page}=fixture(t)
  const values='<table><tr><th>Value</th><th>Coarse</th><th>Medium</th><th>Fine</th><th>Ultra-fine</th></tr></table>'+
    '<table><tr><td>CutOff (Å)</td><td>9.5</td><td>12.5</td><td>15.5</td><td>18.5</td></tr></table>'
  page('forcitescripting/apiforciteshear','Forcite->Shear',['Quality'],values)
  page('forcitescripting/apirunforciteshear','Forcite->Shear->Run(<document>, <settings>)')
  assert.deepEqual(review(root,step('Forcite','Shear',{Quality:'Fine'})).warnings,[])
  const s=step('AdsorptionLocator','SimulatedAnnealing',{Quality:'Medium',NumberCycles:3})
  const continuation='<table><tr><td><a name="NumberCycles"></a>NumberCycles</td><td>1</td><td></td><td>cycles</td></tr></table>'
  page('adsorptionlocatorscripting/apialrunsimulatedannealing','AdsorptionLocator->SimulatedAnnealing->Run(<document>, <settings>)')
  page('adsorptionlocatorscripting/apialsimulatedannealing','AdsorptionLocator->SimulatedAnnealing',['Quality'],continuation)
  assert.deepEqual(review(root,s).warnings,[])
  page('adsorptionlocatorscripting/apialsimulatedannealing','AdsorptionLocator->SimulatedAnnealing',['Quality'],continuation.replace('name="NumberCycles"','name="Other"'))
  assert.match(review(root,s).warnings[0],/无法核实参数表/)
})

const {scanInstalledHelp}=require('../runtime/msHelpCheck.mjs')
const matrix=root=>scanInstalledHelp(root,catalog).tasks
const header='<tr><th>Setting</th><th>Default</th><th>Values</th><th>Description</th></tr>'
const setting=(key,value='',values='')=>'<tr><td>'+key+'</td><td>'+value+'</td><td>'+values+'</td><td>Note</td></tr>'
const settingTable=(...rows)=>'<table>'+header+rows.join('')+'</table>'
const indexRow=(stem,name)=>'<tr><td><a href="api'+stem+'.htm">'+name+'</a></td><td>Example</td></tr>'
const indexTable=rows=>'<p>Currently supported tasks are:</p><table><tr><th>Task</th><th>Remarks</th></tr>'+rows+'</table>'

test('matrix always covers 65 catalog entries and both custom tasks without inferring support from missing help',t=>{
  const {root}=fixture(t)
  for(const dir of ['',root]){
    const modules=matrix(dir)
    const tasks=Object.values(modules).flatMap(group=>Object.values(group))
    assert.equal(tasks.length,67)
    for(const item of tasks){
      assert.equal(item.state,'unknown')
      assert.equal(item.unknownSettings,true)
      assert.deepEqual(item.keys,[])
      assert.deepEqual(item.missing,[])
    }
  }
})

test('only a complete explicit index can establish missing methods, with no conflicting topics',t=>{
  const {root,page}=fixture(t)
  const index=markup=>page('forcitescripting/apiforcite','Forcite',[],markup)
  const full=indexTable(indexRow('forciteenergy','Energy'))
  index(full)
  let group=matrix(root).Forcite
  assert.equal(group.Energy.state,'unknown','listed topic missing')
  assert.equal(group.Dynamics.state,'unsupported')
  assert.match(group.Dynamics.reason,/索引/)
  assert.deepEqual(group.Dynamics.missing,[])
  for(const broken of [full.replace('Currently supported tasks are:','Examples:'),full.replace('</table>',''),
      full.replace('Remarks','Other'),full.replace('</table>','<tr><td>Corrupt</td></tr></table>'),
      full.replace('api','../api'),full.replace('apiforciteenergy.htm','apiforcitedynamics.htm'),full.replace('Energy',''),indexTable('')]){
    index(broken)
    assert.equal(matrix(root).Forcite.Dynamics.state,'unknown',broken)
  }
  index(full)
  page('forcitescripting/apiforcitedynamics','Forcite->Dynamics',['Quality'])
  page('forcitescripting/apirunforcitedynamics','Forcite->Dynamics->Run(<document>,<settings>)')
  assert.equal(matrix(root).Forcite.Dynamics.state,'unknown','conflicting method page and index')
})

test('older version reports its actual keys, literal defaults and closed choices without claiming force fields are exhaustive',t=>{
  const {root,page}=fixture(t)
  const detail=markup=>page('forcitescripting/apiforcitedynamics','Forcite->Dynamics',[],markup)
  page('forcitescripting/apirunforcitedynamics','Forcite->Dynamics->Run(<document>, <settings>)')
  const table=settingTable(
    setting('Quality','Coarse','Coarse<br />Medium'),
    setting('CurrentForcefield','Universal','Universal<br />Dreiding<br />/&lt;folder&gt;/&lt;forcefield&gt;'),
    setting('NumberOfSteps','100','1 to 20000'),
    setting('TimeStep','Quality dependent','&gt;0'),
    setting('LegacyOption','Yes','Yes<br/>No'),
    '<!--'+setting('Thermostat','Nose','Nose<br/>NHL')+'-->')
  detail(table)
  const task=matrix(root).Forcite.Dynamics
  assert.equal(task.state,'available')
  assert.deepEqual(task.keys,['Quality','CurrentForcefield','NumberOfSteps','TimeStep','LegacyOption'])
  assert(task.missing.includes('Thermostat'))
  assert(!task.missing.includes('Quality'))
  assert.deepEqual(task.defaults,{Quality:'Coarse',CurrentForcefield:'Universal',NumberOfSteps:'100',LegacyOption:'Yes'})
  assert.deepEqual(task.choices,{Quality:['Coarse','Medium'],LegacyOption:['Yes','No']})
  for(const damaged of [table+'<table>',table.replace('Description','Notes'),
      table+settingTable(setting('Alternate')).replace('Setting','Name'),table+settingTable(setting('Quality','Medium','Coarse<br/>Medium'))]){
    detail(damaged)
    const partial=matrix(root).Forcite.Dynamics
    assert.equal(partial.state,'available')
    assert.equal(partial.unknownSettings,true)
    assert.deepEqual(partial.missing,[])
    assert.deepEqual(partial.keys,[])
  }
})

test('matrix merges common Analysis keys, and CASTEP presets use the Energy method and options',t=>{
  const {root,page}=fixture(t)
  page('forcitescripting/apiforciteanalysis','Forcite->Analysis',['ActiveDocumentFrameRange'],
    '<p>The types of analysis are listed below, arranged by category.</p><table><tr><th>Name</th><th>Description</th></tr>'+
    '<tr><th colspan="2">Structural</th></tr>'+indexRow('forciteradialdistributionfunction','RadialDistributionFunction')+'</table>')
  page('forcitescripting/apiforciteradialdistributionfunction','Forcite->Analysis->RadialDistributionFunction(<document>,<settings>)',['RDFBinWidth'])
  page('castepscripting/apicastep','CASTEP',[],indexTable(indexRow('castepenergy','Energy')))
  page('castepscripting/apicastepenergy','CASTEP->Energy',[],settingTable(setting('CalculateDOS','None','None<br/>Full')))
  page('castepscripting/apicasteprunenergy','CASTEP->Energy->Run(<system>,<settings>)')
  const {Analysis,CASTEP}=matrix(root)
  assert.deepEqual(Analysis.RadialDistributionFunction.keys,['ActiveDocumentFrameRange','RDFBinWidth'])
  assert.equal(Analysis.AngleDistribution.state,'unsupported')
  assert.equal(CASTEP.BandStructureAndDOS.state,'available')
  assert.deepEqual(CASTEP.BandStructureAndDOS.choices.CalculateDOS,['None','Full'])
  assert(CASTEP.BandStructureAndDOS.missing.includes('CalculateBandStructure'))
  assert(!CASTEP.BandStructureAndDOS.missing.includes('CalculateDOS'))
  assert.equal(CASTEP.Dynamics.state,'unsupported')
})

test('custom module checks cover their actual script settings',t=>{
  const {root,page}=fixture(t)
  page('amorphouscellscripting/apiacconstruction','AmorphousCell->Construction',['Quality','CurrentForcefield','TargetDensity'])
  page('amorphouscellscripting/apiacrunconstruction','AmorphousCell->Construction->Run(<settings>)')
  page('adsorptionlocatorscripting/apialsimulatedannealing','AdsorptionLocator->SimulatedAnnealing',['Quality','CurrentForcefield'])
  page('adsorptionlocatorscripting/apialrunsimulatedannealing','AdsorptionLocator->SimulatedAnnealing->Run(<document>,<settings>)')
  const {AmorphousCell,AdsorptionLocator}=matrix(root)
  assert.equal(AmorphousCell.Construction.state,'available')
  assert.deepEqual(AmorphousCell.Construction.missing,['LatticeType','LengthA','LengthB','OptimizeGeometry','CheckCloseContacts','CloseContactvdWScale','CheckEnergies'])
  assert.equal(AdsorptionLocator.SimulatedAnnealing.state,'available')
  assert.deepEqual(AdsorptionLocator.SimulatedAnnealing.missing,['NumberCycles'])
})

const {assertInstalledTasks}=require('../runtime/msHelpCheck.mjs')
test('assert checks only the requested methods and supplied keys when help is conclusive',t=>{
  const {root,page}=fixture(t)
  const run=(settings,task='Dynamics')=>assertInstalledTasks(root,[step('Forcite',task,settings)],catalog)
  assert.doesNotThrow(()=>run({Unknown:true}))
  page('forcitescripting/apiforcite','Forcite',[],indexTable(indexRow('forcitedynamics','Dynamics')))
  assert.throws(()=>run({},'Energy'),/Forcite Energy.*完整任务索引/)
  assert.doesNotThrow(()=>run({Unknown:true}))
  page('forcitescripting/apirunforcitedynamics','Forcite->Dynamics->Run(<document>,<settings>)')
  const detail=markup=>page('forcitescripting/apiforcitedynamics','Forcite->Dynamics',[],markup)
  detail('<table>')
  assert.doesNotThrow(()=>run({Unknown:true}),'damaged table')
  detail(settingTable(setting('Quality','Coarse','Coarse<br/>Medium'),
    setting('UseGPU','No','Yes<br/>No<br/>If requested'),
    setting('CurrentForcefield','Universal','Dreiding<br/>Universal')))
  assert.doesNotThrow(()=>run({UseGPU:true,CurrentForcefield:'MyCustomForceField'}))
  assert.doesNotThrow(()=>run({UseGPU:false,Quality:'Medium',Optional:undefined,Empty:null}))
  assert.throws(()=>run({MissingKey:true}),/Dynamics.*未列出 MissingKey/)
  assert.throws(()=>run({Quality:'Fine'}),/Quality.*Fine.*Coarse、Medium/)
  assert.throws(()=>run({UseGPU:'Unsupported'}),/UseGPU.*Unsupported/)
})

test('assert checks CASTEP Energy preset names and final overridden values, keeping illustrative ranges open',t=>{
  const {root,page}=fixture(t)
  const run=(task,params={})=>assertInstalledTasks(root,[step('CASTEP',task,params)],catalog)
  page('castepscripting/apicasteprunenergy','CASTEP->Energy->Run(<system>,<settings>)')
  page('castepscripting/apicastepenergy','CASTEP->Energy',[],settingTable(
    setting('CalculateDOS','None','None<br/>Full'),setting('EELSSpectrum','1s','1s<br/>2s<br/>...<br/>4d'),
    setting('DFTDMethod','OBS','OBS<br/>MBD*')))
  assert.doesNotThrow(()=>run('DensityOfStates',{EELSSpectrum:'3d',DFTDMethod:'MBD*'}))
  assert.throws(()=>run('PartialDensityOfStates'),/PartialDensityOfStates.*Energy.*CalculateDOS.*Partial/)
  assert.doesNotThrow(()=>run('PartialDensityOfStates',{CalculateDOS:'Full'}))
  assert.throws(()=>run('BandStructureAndDOS'),/CalculateBandStructure/)
})

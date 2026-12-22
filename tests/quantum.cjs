// node tests/quantum.cjs [path-to-independent-MS-MCP]
// A private work root, fake RunMatScript.bat and plain Perl. No MS module
// is loaded. The interpreter can be selected with MOLNEST_TEST_PERL.
const assert=require('node:assert/strict')
const fs=require('node:fs')
const os=require('node:os')
const path=require('node:path')
const {execFileSync,spawnSync}=require('node:child_process')
const bundled=path.resolve(__dirname,'../runtime/MS-MCP')
const perl=process.env.MOLNEST_TEST_PERL||'perl'
const read=file=>fs.readFileSync(file,'utf8')
const write=(file,data)=>fs.writeFileSync(file,data,'utf8')

function simulate(){
  const root=process.env.MS_INSTALL_ROOT
  assert.equal(path.dirname(process.cwd()),path.resolve(root,'ms'))
  const args=process.argv.slice(3)
  assert.deepEqual(args.slice(0,3),['-project','-np','2'])
  const file=args[3]
  assert.match(file,/^(official|dmol3_GeometryOptimization|castep_Frequency)$/)
  const docs=file+'_Files/Documents'
  fs.mkdirSync(docs,{recursive:true})
  const scenario=read(path.join(root,'scenario'))
  const program=read(file+'.pl')
  const mock=read(path.join(__dirname,'quantum-fixture.pl'))
  const source=program.replace('use MaterialsScript qw(:all);',()=>mock)
  assert.notEqual(source,program)
  assert.doesNotMatch(source,/\b(?:use|require)\s+MaterialsScript\b/)
  const run=spawnSync(perl,['-'],{input:source,windowsHide:true,encoding:'utf8',
    env:{...process.env,LC_ALL:'C',PERL5OPT:'',MN_DOCUMENTS:docs,MN_SCENARIO:scenario}})
  if(run.error)throw run.error
  write(file+'.pl.out',run.stdout)
  if(scenario==='conflict')fs.appendFileSync(file+'.pl.out','MOLNEST_CONVERGED=0\n')
  if(scenario==='conflict-frames')fs.appendFileSync(file+'.pl.out','MN_GEOMETRY_FRAMES=3,1,0\n')
  assert.equal(run.status,0,run.stderr)
  if(scenario!=='no-project')write(file+'.stp','mock project')
}

async function check(repo,root,catalog){
  const req=require('node:module').createRequire(path.join(repo,'package.json'))
  const {Client}=req('@modelcontextprotocol/sdk/client/index.js')
  const {StdioClientTransport}=req('@modelcontextprotocol/sdk/client/stdio.js')
  const client=new Client({name:'molnest-quantum-test',version:'1'})
  const scenario=s=>write(path.join(root,'scenario'),s)
  scenario('ok')
  try{
    await client.connect(new StdioClientTransport({command:process.execPath,args:[path.join(repo,'src/index.js')],cwd:repo,
      env:{...process.env,MS_INSTALL_ROOT:root,MS_MCP_WORK_ROOT:root,MS_MCP_PROJECT_ROOT:path.join(root,'ms'),
        MS_MCP_DASHBOARD_AUTOSTART:'0',MS_MCP_DASHBOARD_AUTO_OPEN:'0',MN_NODE:process.execPath,MN_DRIVER:__filename}}))
    const call=async(name,args={})=>{
      const reply=await client.callTool({name,arguments:args})
      assert(!reply.isError,reply.content[0].text)
      return JSON.parse(reply.content[0].text)
    }
    const preview=args=>call('ms_official_run',args)
    const execute=args=>preview({cores:2,...args,execute:true})
    const list=await call('ms_official_catalog')
    assert.deepEqual(list.modules,Object.fromEntries(Object.entries(catalog).map(([m,t])=>[m,Object.keys(t)])))
    const tools=(await client.listTools()).tools.map(t=>t.name)
    for(const tool of ['ms_official_catalog','ms_official_run','ms_dmol3','ms_castep','ms_forcite'])assert(tools.includes(tool),tool)
    let count=0,settingsCount=0
    for(const module of ['DMol3','CASTEP','Forcite']){
      for(const [task,spec] of Object.entries(catalog[module])){
        const info=await call('ms_official_catalog',{module,task})
        assert.deepEqual(info.settings,spec.settings)
        assert.equal(info.input,spec.input)
        const inputDocument=spec.input==='trajectory'?'source.xtd':'source.xsd'
        const args={module,task,inputDocument}
        // Exercise the transport for every documented key, without asserting
        // that "1" would be a scientifically meaningful value for every field.
        const keys=Object.keys(spec.settings)
        const draft=await preview({...args,settings:Object.fromEntries(keys.map(k=>[k,1]))})
        assert(draft.ok,draft.error)
        assert(!fs.existsSync(draft.scriptFile+'.out'))
        for(const k of keys)assert(draft.script.includes('"'+k+'" => 1'),k)
        settingsCount+=keys.length
        const actual=await execute(args)
        assert(actual.ok,module+'/'+task+' '+actual.error)
        const log=read(path.join(actual.jobDir,'official.pl.out'))
        assert.equal(actual.runTask,spec.runTask||task)
        assert(log.includes('CALL='+module+'/'+actual.runTask))
        assert.deepEqual(actual.settings,spec.preset||{})
        for(const [k,v] of Object.entries(spec.preset||{}))assert(log.includes(k+'|'+v))
        assert.equal(path.basename(actual.outputDocument),'official.stp')
        assert.equal(Boolean(actual.trajectoryDocument),spec.trajectory)
        if(spec.trajectory)assert.equal(path.basename(actual.trajectoryDocument),'source.xtd')
        assert.equal(Boolean(actual.structureDocument),spec.structure)
        if(spec.structure)assert.match(read(actual.structureDocument),task==='ConfinedShear'?/XYZ="3,/:/XYZ="9,/)
        count++
      }
    }
    const go={module:'DMol3',task:'GeometryOptimization',inputDocument:'source.xsd'}
    const ordered=await execute({...go,settings:{EnergyConvergence:0.00001,SCFConvergence:1e-6,GeometryOptimizationQuality:'Fine',ElectronicQuality:'Coarse',Quality:'Medium'}})
    assert(ordered.ok,ordered.error)
    const orderedLog=read(path.join(ordered.jobDir,'official.pl.out'))
    assert.match(orderedLog,/SETTINGS=Quality\|Medium\|ElectronicQuality\|Coarse\|GeometryOptimizationQuality\|Fine\|EnergyConvergence\|/)
    const preset=await execute({module:'CASTEP',task:'BandStructureAndDOS',inputDocument:'source.xsd',settings:{CalculateDOS:'Partial'}})
    assert.deepEqual(preset.settings,{CalculateBandStructure:'DispersionAndDos',CalculateDOS:'Partial'})
    const changed=await execute({...go,inputDocument:'result.xsd'})
    assert(changed.ok,changed.error)
    assert.equal(read(path.join(changed.jobDir,'host.xsd')),'source')
    for(const task of ['Dynamics','GeometryOptimization','Energy']){
      const fromXtd=await execute({module:'Forcite',task,inputDocument:'source.xtd'})
      assert(fromXtd.ok,fromXtd.error)
      assert.match(read(fromXtd.structureDocument),/XYZ="3,/)
      assert.equal(read(fromXtd.trajectoryDocument),'trajectory')
      assert.equal(read(path.join(root,'source.trj')),'input frames')
    }
    const dmolXtd=await execute({...go,inputDocument:'source.xtd'})
    assert(dmolXtd.ok,dmolXtd.error)
    assert.match(read(dmolXtd.structureDocument),/XYZ="9,/)
    const md={module:'CASTEP',task:'Dynamics',inputDocument:'source.xsd'}
    for(const overrides of [
      {settings:{Typo:1}},{task:'__proto__'},{task:'Files'},{task:'ReactionKinetics'},
      {task:'TSConfirmation'},{module:'CASTEP',inputDocument:'source.xtd'},
      {inputDocument:'empty.xsd'},{inputDocument:'../source.xsd'},{inputDocument:'missing.xtd'},
      {components:[{inputDocument:'source.xsd'}]}
    ]){
      const rejected=await preview({...go,...overrides})
      assert.equal(rejected.ok,false,JSON.stringify(overrides))
    }
    for(const [mode,input,pattern] of [
      ['failed',go,/未收敛/],['unknown',{...go,module:'CASTEP'},/未能确认/],
      ['conflict',go,/未能确认/],['conflict-frames',go,/未能确认/],
      ['failed',{...go,module:'Forcite',inputDocument:'source.xtd'},/未收敛/],
      ['no-structure',go,/result\.xsd/],['no-trj',md,/paired trajectory/],['no-project',go,/official\.stp/],
    ]){
      scenario(mode)
      const rejected=await execute(input)
      assert.equal(rejected.ok,false,mode)
      assert.match(rejected.error,pattern)
      assert.equal(rejected.structureDocument,undefined)
    }
    scenario('ok')
    const legacy=await call('ms_dmol3',{task:'GeometryOptimization',inputDocument:'source.xsd',cores:2})
    assert(legacy.ok,legacy.error||legacy.stderr)
    assert.match(read(legacy.outputDocument),/XYZ="9,/)
    const castep=await call('ms_castep',{task:'Frequency',inputDocument:'source.xsd',cores:2})
    assert(castep.ok,castep.error||castep.stderr)
    assert.deepEqual(castep.settings,catalog.CASTEP.Frequency.preset)
    console.log('PASS',repo,count,'tasks,',settingsCount,'task/setting pairs plus presets, snapshots, trajectories, failures and legacy tools')
  }finally{await client.close()}
}

async function main(){
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'MN-quantum-'))
  const bin=path.join(root,'etc/Scripting/bin')
  fs.mkdirSync(bin,{recursive:true})
  write(path.join(bin,'RunMatScript.bat'),'@echo off\r\n"%MN_NODE%" "%MN_DRIVER%" --simulate %*\r\nexit /b %errorlevel%\r\n')
  for(const file of ['source.xsd','result.xsd','source.xtd','missing.xtd'])write(path.join(root,file),'source')
  write(path.join(root,'source.trj'),'input frames')
  write(path.join(root,'empty.xsd'),'')
  const generated=path.join(root,'official.json')
  execFileSync(process.execPath,[path.join(__dirname,'extract-official.cjs'),process.env.MS_HELP_ROOT||'',generated],{windowsHide:true})
  const catalog=JSON.parse(read(generated))
  assert.equal(catalog.DMol3.GeometryOptimization.settings.ForceConvergence.unit,'Ha/Å')
  assert.equal(catalog.CASTEP.GeometryOptimization.settings.ForceConvergence.unit,'eV/Å')
  const force=catalog.Forcite.GeometryOptimization.settings
  assert.equal(force.MaxForce.unit,'kcal/mol/Å')
  assert.equal(force.MaxDisplacement.unit,'Å')
  assert.match(force.MaxDisplacement.note,/UseMaxDisplacement/)
  assert.equal(force.UseMaxDisplacement.kind,'boolean')
  assert.equal(force.CurrentForcefield.kind,'text')
  assert.equal(catalog.Forcite.Dynamics.settings.UseGPU.kind,'enum')
  assert.equal(catalog.Forcite.Dynamics.settings.Pressure.unit,'GPa')
  assert.equal(catalog.CASTEP.Energy.settings.FFTFineGrid.kind,'number')
  assert.equal(catalog.Analysis.MeanSquareDisplacement.settings.MSDMaxFrameLength.unit,'%')
  assert.equal(catalog.Analysis.RadialDistributionFunction.settings.RDFBinWidth.unit,'Å')
  assert.match(catalog.DMol3.Energy.settings.AtomCutoff.note,/CutoffType/)
  assert.match(catalog.DMol3.TSOptimization.inputNote,/Hessian/)
  assert.equal(catalog.DMol3.MinimumEnergyPath.settings.MEPRunMode.values,'Full Path | Nudged Elastic Band | TS Path')
  assert.equal(catalog.DMol3.Energy.settings.CalculateForces.values,'Yes | No')
  assert.equal(catalog.CASTEP.Energy.settings.Pseudopotentials.values.includes('Norm-conserving'),true)
  const repos=[bundled,...process.argv.slice(2).map(p=>path.resolve(p))]
  for(const repo of repos){
    assert.equal(read(path.join(repo,'src/official.json')),read(generated))
    await check(repo,root,catalog)
  }
}
if(process.argv[2]==='--simulate')simulate()
else main().catch(err=>{console.error(err);process.exitCode=1})

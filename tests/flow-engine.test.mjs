import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { compute, resultTarget, runJob, validate } from '../runtime/compute.mjs'
import { digest } from '../runtime/queue.mjs'
import { describeOutputs } from '../runtime/outputs.mjs'

const file=path.join
const read=f=>fs.readFileSync(f,'utf8')
const json=f=>JSON.parse(read(f))
const put=(f,data)=>fs.writeFileSync(f,typeof data==='string'?data:JSON.stringify(data))
const xsd=name=>'<XSD><Atom3d ID="1" Components="O" Name="'+name+'"/></XSD>'
const chain=()=>[
  {id:'densify',module:'Forcite',task:'Dynamics',source:{input:0},settings:{Ensemble3D:'NPT',NumberOfSteps:40}},
  {id:'sample',module:'Forcite',task:'Dynamics',source:{step:'densify'},settings:{Ensemble3D:'NVT',NumberOfSteps:80}},
  {id:'rdf',module:'Analysis',task:'RadialDistributionFunction',source:{step:'sample'},settings:{RDFBinWidth:0.02}}
]

function fixture(t,tasks=chain()){
  const root=fs.mkdtempSync(file(os.tmpdir(),'molnest-flow-'))
  t.after(()=>{
    if(path.dirname(root)===path.resolve(os.tmpdir())&&path.basename(root).startsWith('molnest-flow-'))
      fs.rmSync(root,{recursive:true,force:true,maxRetries:3})
  })
  const id='0123456789abcdef',record=file(root,'compute',id)
  const resultsDir=file(root,'results'),jobDir=file(resultsDir,'001_Test'),workDir=file(jobDir,'Raw')
  fs.mkdirSync(workDir,{recursive:true})
  const inputDocument=file(workDir,'source.xsd')
  put(inputDocument,xsd('initial'))
  const request={name:'串行测试',kind:'workflow',module:'Workflow',cores:1,logMode:'both',resultsDir,
    components:[{inputDocument}],tasks}
  const state={id,jobDir,workDir,status:'submitted',submittedAt:new Date().toISOString(),
    kind:request.kind,module:request.module,name:request.name,cores:1}
  const calls=[]
  const status=()=>json(file(record,'status.json'))
  const run=async reply=>{
    fs.mkdirSync(record,{recursive:true})
    put(file(workDir,'request.json'),request)
    put(file(record,'status.json'),state)
    await runJob(record,async()=>({
      async call(tool,args){
        calls.push({tool,...args})
        return reply?reply(args,calls.length):native(workDir,args,calls.length)
      }, close(){}
    }))
    return status()
  }
  return {root,workDir,record,request,calls,run}
}

function native(workDir,args,index){
  const jobDir=file(workDir,'ms','job-'+index)
  const docs=file(jobDir,'official_Files','Documents')
  fs.mkdirSync(docs,{recursive:true})
  const outputDocument=file(jobDir,'official.stp')
  const result={ok:true,jobDir,outputDocument}
  put(outputDocument,'project '+index)
  put(file(jobDir,'official.pl.out'),'MOLNEST_CONVERGED=1\nOFFICIAL_OK=1\n')
  if(['Forcite','DMol3','CASTEP'].includes(args.module)){
    put(file(jobDir,'report.txt'),'Forcefield: COMPASSIII\n')
    result.structureDocument=file(docs,'result.xsd')
    put(result.structureDocument,xsd('final '+index))
    if(args.task==='Dynamics'){
      result.trajectoryDocument=file(docs,'movie.xtd')
      put(result.trajectoryDocument,'trajectory '+index)
      put(file(docs,'movie.trj'),'frames '+index)
    }
  }
  return result
}

test('NPT → NVT → RDF uses the prior final model then the requested trajectory, retaining both projects and settings',async t=>{
  const {run,calls,request}=fixture(t)
  const job=await run()
  assert.equal(job.status,'completed',job.error)
  assert.deepEqual(calls.map(c=>[c.tool,c.module,c.task,c.settings,c.cores,c.execute]),
    request.tasks.map(s=>['ms_official_run',s.module,s.task,s.settings,1,true]))
  assert.deepEqual(job.steps.map(s=>[s.id,s.module,s.task,s.source]),request.tasks.map(s=>[s.id,s.module,s.task,s.source]))
  const [npt,nvt,rdf]=job.steps
  assert.equal(read(calls[0].inputDocument),xsd('initial'))
  assert.equal(read(calls[1].inputDocument),xsd('final 1'))
  assert.equal(calls[2].inputDocument,nvt.trajectory)
  assert.equal(read(calls[2].inputDocument),'trajectory 2')
  assert.notEqual(nvt.trajectory,npt.trajectory)
  assert.equal(npt.outputHash,nvt.inputHash)
  assert.equal(nvt.outputHash,await digest(nvt.outputDocument))
  assert.equal(path.dirname(nvt.outputDocument),job.jobDir)
  assert.equal(job.outputDocument,rdf.project)
  assert.equal(job.verification.length,3)
  assert.equal(job.projects.length,3)
  assert.throws(()=>resultTarget(job,'model'))
  for(const [i,s] of job.steps.entries()){
    assert.equal(s.status,'completed')
    assert.equal(resultTarget(job,'project',i),s.project)
    assert.ok(read(s.logPath).includes(s.task))
    assert.ok(read(job.logPath).includes(s.task))
  }
})

function restrained(t){
  const job=fixture(t,[
    {id:'opt',module:'Forcite',task:'GeometryOptimization',source:{input:0}},
    {id:'energy',module:'Forcite',task:'Energy',source:{step:'opt'}},
    {id:'follow',module:'Forcite',task:'Energy',source:{step:'energy'}}
  ])
  const atoms='<Atom3d ID="1" Components="O"/><Atom3d ID="2" Components="H" XYZ="1,0,0"/>'
  const pair='<DistanceStretcher ID="3" RestrictedBy="4" RestrictedProperties="Distance">'+
    '<RestrictableMonitorTriggerSet Objects="1,2" Properties="XYZ,XYZ"/></DistanceStretcher>'+
    '<HarmonicRestraint ID="4" RestrictsObjects="3" RestrictsProperties="Distance">'+
    '<Properties HarmonicMinimum="1" HarmonicForceConstant="100"/></HarmonicRestraint>'
  put(job.request.components[0].inputDocument,'<XSD>'+atoms+pair+'</XSD>')
  const respond=(args,i,change='')=>{
    const result=native(job.workDir,args,i)
    const input=read(args.inputDocument)
    const output=change==='loss'?input.replace(pair,''):change==='force'?
      input.replace('Constant="100"','Constant="80"'):input.replace('XYZ="1,','XYZ="0.9,')
    put(result.structureDocument,output)
    return result
  }
  return {...job,respond}
}

test('restraints are checked per Forcite XSD, with each actual upstream model, step log and summary',async t=>{
  const {run,calls,request,respond}=restrained(t)
  request.tasks.pop()
  const job=await run(respond)
  assert.equal(job.status,'completed',job.error)
  assert.equal(calls[1].inputDocument,job.steps[0].structureDocument)
  assert.notEqual(job.steps[0].inputHash,job.steps[1].inputHash)
  const note='已核对 1 条谐和距离约束的原子对和参数'
  for(const s of job.steps){
    assert.equal(s.restraintCheck,note)
    assert.ok(read(s.logPath).includes(note))
  }
  assert.ok(job.summary.includes(note))
})

for(const [position,change,message] of [[1,'loss',/距离约束条数不符/],[2,'force',/约束原子对或参数不一致/]]){
  test('a restraint '+change+' on step '+position+' prevents publication and later calls',async t=>{
    const {run,calls,respond}=restrained(t)
    const job=await run((args,i)=>respond(args,i,i===position?change:''))
    assert.equal(job.status,'failed',job.error)
    assert.match(job.error,message)
    assert.equal(calls.length,position)
    assert.equal(job.steps.at(-1).status,'failed')
    assert.equal(job.steps.at(-1).outputDocument,undefined)
    assert.deepEqual(describeOutputs(job).outputs.map(o=>o.stepId),position===1?[]:['opt'])
  })
}

test('explicit prior ID wins over adjacency and restart asks for a paired trajectory',async t=>{
  const tasks=chain()
  tasks[1].settings.TrajectoryRestart='Yes'
  tasks[2].source={step:'densify'}
  const {run,calls}=fixture(t,tasks)
  const job=await run()
  assert.equal(job.status,'completed',job.error)
  assert.equal(calls[1].inputDocument,job.steps[0].trajectory)
  assert.equal(calls[2].inputDocument,job.steps[0].trajectory)
})

test('an upstream trajectory with the same basename as an unrelated external input keeps its own identity',async t=>{
  const {request,run,calls,workDir}=fixture(t)
  const inputDocument=file(workDir,'movie.xtd')
  put(inputDocument,'external trajectory')
  put(file(workDir,'movie.trj'),'external frames')
  request.components.push({inputDocument})
  request.snapshots={'movie.xtd':await digest(inputDocument)}
  request.tasks.push({...request.tasks[2],id:'rdfExternal',source:{input:1}})
  const job=await run()
  assert.equal(job.status,'completed',job.error)
  assert.equal(read(calls[2].inputDocument),'trajectory 2')
  assert.equal(calls[3].inputDocument,inputDocument)
  const described=describeOutputs(job)
  assert.deepEqual(described.outputs.map(o=>[o.stepId,o.type]),[
    ['densify','structure'],['densify','trajectory'],['sample','structure'],['sample','trajectory']
  ],described.outputReason)
  assert.equal(described.trajectoryKey,'result/'+job.id+'/02-Dynamics.xtd')
})

test('invalid graph, input types, settings, and Sorption guest errors are rejected before execution',t=>{
  const {request,workDir}=fixture(t)
  const [first,second,third]=request.tasks
  assert.equal(validate(request),request.components)
  for(const tasks of [
    [],[second,first],[first,first],[first,{...second,source:{step:'missing'}}],
    [{...first,source:{input:1}}],[{...first,source:{input:0,step:first.id}}],
    [{...first,settings:{bogus:true}}],[{...first,settings:{TrajectoryRestart:'Yes'}}],
    [{...first,module:'Analysis',task:'MeanSquareDisplacement',settings:{}}],
    [first,second,third,{...second,id:'next',source:{step:'rdf'}}],
    [{...first,task:'GeometryOptimization',settings:{MaxIterations:0}}],
    [{...first,guests:[{input:0}]}],[{...first,module:'Sorption',task:'FixedLoading',settings:{}}]
  ])assert.throws(()=>validate({...request,tasks}))
  const inputDocument=file(workDir,'guest.xsd')
  put(inputDocument,xsd('guest'))
  request.components.push({inputDocument})
  const guest={input:1,loading:2}
  const step={id:'ads',module:'Sorption',task:'FixedLoading',source:{input:0},guests:[guest],settings:{}}
  assert.equal(validate({...request,tasks:[step]}),request.components)
  for(const guests of [[{...guest,loading:0}],[{...guest,loading:1.5}],[{...guest,input:0}],[guest,guest],
    [{input:1,fugacity:1}],[{...guest,inputDocument:'fake.xsd'}]])
    assert.throws(()=>validate({...request,tasks:[{...step,guests}]}))
})

test('one shared host and guest can be used by several Sorption steps with different parameters',async t=>{
  const {request,workDir,run,calls}=fixture(t)
  const inputDocument=file(workDir,'guest.xsd')
  put(inputDocument,xsd('guest'))
  request.components.push({inputDocument})
  request.tasks=[1,2].map(loading=>({id:'ads'+loading,module:'Sorption',task:'FixedLoading',
    source:{input:0},guests:[{input:1,loading}],settings:{}}))
  const job=await run()
  assert.equal(job.status,'completed',job.error)
  assert.deepEqual(calls.map(c=>c.components),[[{inputDocument,loading:1}],[{inputDocument,loading:2}]])
})

test('a failed, ambiguous or unverified result cannot advance the workflow',async t=>{
  for(const cause of ['returned failure','disconnect','not converged','missing convergence','missing model',
    'invalid model','wrong job','lost trajectory','incomplete steps','inventory only']){
    const {request,run,workDir,calls}=fixture(t)
    const geo=cause.includes('converg')
    if(geo)Object.assign(request.tasks[0],{task:'GeometryOptimization',settings:{}})
    const job=await run((args,i)=>{
      if(cause==='returned failure')return {ok:false,error:'no license'}
      if(cause==='disconnect')throw Error('transport lost')
      const r=native(workDir,args,i)
      if(i===1){
        if(geo)put(file(r.jobDir,'official.pl.out'),cause==='not converged'?'MOLNEST_CONVERGED=0\n':'OFFICIAL_OK=1\n')
        if(cause==='missing model')delete r.structureDocument
        if(cause==='invalid model')put(r.structureDocument,'<XSD></XSD>')
        if(cause==='wrong job')r.structureDocument=args.inputDocument
        if(cause==='lost trajectory')put(r.trajectoryDocument.slice(0,-4)+'.trj','')
        if(cause==='incomplete steps')put(file(r.jobDir,'report.txt'),'Steps completed: 12\n')
        if(cause==='inventory only'){
          r.outputDocument=file(r.jobDir,'official.txt')
          put(r.outputDocument,'result.xsd')
        }
      }
      return r
    })
    assert.equal(job.status,cause==='disconnect'?'unknown':'failed',cause)
    assert.equal(calls.length,1,cause+': '+job.error)
    assert.equal(job.steps[0].status,job.status)
    assert.equal(job.steps[0].id,'densify')
    if(geo)assert.match(job.error,/收敛/)
  }
})

test('a changed trajectory cannot be silently replaced by a same-name trajectory from the next step',async t=>{
  const {request,run,workDir,calls}=fixture(t)
  request.tasks[2].source={step:'densify'}
  let first
  const job=await run((args,i)=>{
    const r=native(workDir,args,i)
    if(i===1)first=r.trajectoryDocument
    if(i===2)put(first.slice(0,-4)+'.trj','replaced by unrelated frames')
    return r
  })
  assert.equal(job.status,'failed',job.error)
  assert.equal(calls.length,2)
  assert.equal(job.steps[2].id,'rdf')
  assert.equal(job.steps[2].status,'failed')
  assert.match(job.error,/轨迹/)
})

test('a stop request between steps preserves completed results and never starts the next step',async t=>{
  const {run,root,record,workDir,calls}=fixture(t)
  const job=await run(async(args,i)=>{
    await compute('queue',{action:'stop',id:path.basename(record),confirmed:true},root)
    return native(workDir,args,i)
  })
  assert.equal(job.status,'cancelled',job.error)
  assert.equal(calls.length,1)
  assert.equal(job.steps[0].status,'completed')
  assert.equal(read(job.steps[0].outputDocument),xsd('final 1'))
  assert.equal(resultTarget(job,'project',0),job.steps[0].project)
})

test('cross-module work sends each step its own settings and exposes a final XSD',async t=>{
  const tasks=[
    {id:'a',module:'Forcite',task:'Energy',settings:{CurrentForcefield:'COMPASSIII'},source:{input:0}},
    {id:'b',module:'DMol3',task:'GeometryOptimization',settings:{},source:{step:'a'}},
    {id:'c',module:'CASTEP',task:'Frequency',settings:{},source:{step:'b'}}
  ]
  const {run,calls}=fixture(t,tasks)
  const job=await run()
  assert.equal(job.status,'completed',job.error)
  assert.deepEqual(calls.map(c=>[c.module,c.task,c.settings]),tasks.map(s=>[s.module,s.task,s.settings]))
  assert.equal(read(calls[2].inputDocument),xsd('final 2'))
  assert.equal(read(resultTarget(job,'model')),xsd('final 3'))
})

function offlineRunner(t,root,script){
  const previous=process.env.MS_INSTALL_ROOT
  process.env.MS_INSTALL_ROOT=file(root,'offline')
  t.after(()=>{if(previous==null)delete process.env.MS_INSTALL_ROOT;else process.env.MS_INSTALL_ROOT=previous})
  const bin=file(process.env.MS_INSTALL_ROOT,'etc','Scripting','bin')
  fs.mkdirSync(bin,{recursive:true})
  put(file(bin,'RunMatScript.bat'),script)
  return bin
}

test('queue submission stages two distinct XTD/TRJ pairs and rejects a changed queued trajectory',async t=>{
  const {root,request,record}=fixture(t)
  // Hold the queue with an isolated record. Even if accidentally dispatched, the test runner cannot invoke MS.
  fs.mkdirSync(record,{recursive:true})
  put(file(record,'status.json'),{id:path.basename(record),status:'unknown',submittedAt:new Date().toISOString()})
  offlineRunner(t,root,'@exit /b 1\r\n')
  request.queue=true
  request.components=[0,1].map(i=>{
    const dir=file(root,'movie'+i)
    fs.mkdirSync(dir)
    const inputDocument=file(dir,'data.xtd')
    put(inputDocument,'header '+i)
    put(file(dir,'data.trj'),'frames '+i)
    return {inputDocument}
  })
  request.tasks=[0,1].map(input=>({id:'msd'+input,module:'Analysis',task:'MeanSquareDisplacement',
    settings:{},source:{input}}))
  const {id}=await compute('submit',request,root)
  const job=(await compute('jobs',{},root)).find(j=>j.id===id)
  assert.equal(job.status,'queued')
  const staged=json(file(job.workDir,'request.json'))
  for(const [i,c] of staged.components.entries()){
    assert.equal(path.dirname(c.inputDocument),job.workDir)
    assert.equal(read(c.inputDocument),'header '+i)
    assert.equal(read(c.inputDocument.slice(0,-4)+'.trj'),'frames '+i)
  }
  put(staged.components[1].inputDocument.slice(0,-4)+'.trj','changed frames')
  let opened=false
  await runJob(file(root,'compute',id),async()=>{opened=true})
  const failed=(await compute('jobs',{},root)).find(j=>j.id===id)
  assert.equal(failed.status,'failed')
  assert.match(failed.error,/轨迹|trj/i)
  assert.equal(opened,false)
})

test('a detached worker uses real MCP stdio and an offline RunMatScript stub for one queue item',
  {skip:process.platform!=='win32'},async t=>{
  const {root,request}=fixture(t)
  const bin=offlineRunner(t,root,[
    '@echo off','if not "%1 %2 %3 %4"=="-project -np 1 official" exit /b 10',
    'if not exist official.pl exit /b 11',
    'mkdir "official_Files\\Documents"',
    '>official.stp echo native project',
    '>official.pl.out echo OFFICIAL_OK=1',
    '>>official.pl.out echo MOLNEST_CONVERGED=1',
    'findstr /L /C:"RadialDistributionFunction" official.pl >nul && exit /b 0',
    'copy "%~dp0final.xsd" "official_Files\\Documents\\result.xsd" >nul',
    '>>official.pl.out echo MN_STRUCTURE=result.xsd',
    '>>official.pl.out echo MOLNEST_SAVED=1',
    'findstr /L /C:"Dynamics" official.pl >nul || exit /b 0',
    '>official_Files\\Documents\\movie.xtd echo trajectory',
    '>official_Files\\Documents\\movie.trj echo frames',
    '>>official.pl.out echo MN_TRAJECTORY=movie.xtd',
    '>>official.pl.out echo MN_FRAMES=2',
    'exit /b 0',''
  ].join('\r\n'))
  put(file(bin,'final.xsd'),xsd('computed'))
  request.resultsDir=file(root,'测试结果')
  request.tasks.unshift({id:'relax',module:'Forcite',task:'GeometryOptimization',source:{input:0},settings:{MaxIterations:100}})
  request.tasks[1].source={step:'relax'}
  const {id}=await compute('submit',request,root)
  let job
  for(let n=0;n<250;n++){
    job=(await compute('jobs',{},root)).find(j=>j.id===id)
    if(!['running','submitted','queued'].includes(job.status))break
    await delay(100)
  }
  assert.equal(job.status,'completed',job.error||job.stage)
  assert.equal(job.projects.length,4)
  assert.equal(job.verification.length,4)
  const [relax,npt,nvt,rdf]=job.steps
  assert.equal(read(relax.outputDocument),xsd('computed'))
  assert.equal(npt.inputHash,relax.outputHash)
  assert.equal(nvt.inputHash,npt.outputHash)
  assert.equal(rdf.inputDocument,nvt.trajectory)
  assert.equal(read(request.components[0].inputDocument),xsd('initial'))
  assert.equal(path.basename(path.dirname(job.workDir)),'MolNest_Work')
  assert.equal(path.dirname(nvt.outputDocument),job.jobDir)
  const described=describeOutputs(job)
  assert.equal(described.outputs.length,5,described.outputReason)
  assert.equal(described.modelDocument,nvt.outputDocument)
  assert.equal(described.trajectoryDocument,nvt.trajectory)
  assert.equal((await compute('jobs',{},root)).filter(j=>j.kind==='workflow').length,1)
})

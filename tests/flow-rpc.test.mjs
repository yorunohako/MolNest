import {test} from 'node:test'
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {setTimeout as delay} from 'node:timers/promises'
import {createHash} from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import {recipeStamp} from '../runtime/preflight.mjs'

const server=path.resolve(import.meta.dirname,'../runtime/server.mjs')
const join=path.join
const model=name=>'<XSD><Atom3d Components="O" FormalCharge="0" Name="'+name+'"/></XSD>'
const hash=f=>createHash('sha256').update(fs.readFileSync(f)).digest('hex')
const put=(f,v)=>{fs.mkdirSync(path.dirname(f),{recursive:true});fs.writeFileSync(f,typeof v==='string'?v:JSON.stringify(v));return f}
const read=f=>JSON.parse(fs.readFileSync(f,'utf8'))
const dynamics=(id,source,ensemble)=>({id,module:'Forcite',task:'Dynamics',source,guests:[],
  settings:{Ensemble3D:ensemble,NumberOfSteps:40,TimeStep:0.5,TrajectoryFrequency:5}})
function fixture(t){
  const root=fs.mkdtempSync(join(os.tmpdir(),'mn-rpc-'))
  t.after(()=>{
    if(path.dirname(root)===path.resolve(os.tmpdir())&&path.basename(root).startsWith('mn-rpc-'))
      fs.rmSync(root,{recursive:true,force:true,maxRetries:5})
  })
  const file=join(root,'test.molp'),data=join(root,'MolNest')
  const host=put(join(data,'Library','input.xsd'),model('start'))
  const key='personal/input.xsd'
  const workflow={auto:true,steps:[
    dynamics('npt',{key,hash:hash(host)},'NPT'),
    dynamics('nvt',{step:'npt'},'NVT'),
    {id:'rdf',module:'Analysis',task:'RadialDistributionFunction',source:{step:'nvt'},settings:{},guests:[]}
  ]}
  const project={version:1,name:'未命名项目',components:[],input:null,boxMode:'length',box:[10,10,10],
    density:1,forcefield:'COMPASSIII',quality:'Medium',module:'Forcite',cores:1,
    choices:{Forcite:[],DMol3:[],CASTEP:[]},settings:{},logMode:'ask',workflow,
    molecule:{name:'',smiles:'',repeat:1,conformers:1,optimization:'none'}}
  const params={kind:'workflow',ids:['rdf','npt','nvt'],logMode:'both',
    sources:{npt:{key},nvt:{step:'npt'},rdf:{step:'nvt'}}}
  const bin=join(root,'fake','etc','Scripting','bin')
  put(join(bin,'result.xsd'),model('computed'))
  put(join(bin,'RunMatScript.bat'),[
    '@echo off','if not "%1 %2 %3 %4"=="-project -np 1 official" exit /b 8',
    'if exist "%~dp0hold.cjs" "%FLOW_RPC_NODE%" "%~dp0hold.cjs"',
    'if exist "%~dp0fail-nvt" (','findstr /L /C:"NVT" official.pl >nul && exit /b 9',')',
    'mkdir "official_Files\\Documents"','>official.stp echo project','>official.pl.out echo OFFICIAL_OK=1',
    'findstr /L /C:"RadialDistributionFunction" official.pl >nul && exit /b 0',
    'copy "%~dp0result.xsd" "official_Files\\Documents\\result.xsd" >nul',
    '>official_Files\\Documents\\movie.xtd echo trajectory','>official_Files\\Documents\\movie.trj echo frames',
    '>>official.pl.out echo MN_STRUCTURE=result.xsd','>>official.pl.out echo MOLNEST_SAVED=1',
    '>>official.pl.out echo MN_TRAJECTORY=movie.xtd','>>official.pl.out echo MN_FRAMES=8','exit /b 0',''
  ].join('\r\n'))
  const rpc=(method,params={},account=root)=>{
    const raw=execFileSync(process.execPath,[server],{input:JSON.stringify({method,params}),encoding:'utf8',
      windowsHide:true,timeout:20000,maxBuffer:4*1024*1024,
      env:{...process.env,LOCALAPPDATA:account,MS_INSTALL_ROOT:join(root,'fake'),FLOW_RPC_NODE:process.execPath}})
    const result=JSON.parse(raw)
    if(!result.ok)throw Error(result.error)
    return result.data
  }
  return {root,data,file,host,key,project,params,rpc,bin}
}

test('save names new projects, keeps old names and round-trips a workflow with two Dynamics steps',t=>{
  const {file,project,rpc}=fixture(t)
  const first=rpc('save',{file,project})
  assert.equal(first.project.name,'test')
  assert.deepEqual(rpc('open',{file}).project.workflow,project.workflow)
  const {workflow,...legacy}=project
  put(file,legacy)
  const old=rpc('open',{file})
  assert.equal(old.project.name,'未命名项目')
  assert.deepEqual(old.project.workflow,{auto:true,steps:[]})
  const saved=rpc('save',{file,project:old.project,revision:old.revision})
  assert.equal(saved.project.name,'未命名项目')
})

test('flowFile verifies local and library models and requires one source or a nonempty pair',t=>{
  const {root,host,key,rpc}=fixture(t)
  for(const ref of [{path:host},{key}])assert.deepEqual(rpc('flowFile',ref),{path:host,hash:hash(host)})
  const movie=put(join(root,'movie.xtd'),'header')
  const invalid=put(join(root,'bad.xsd'),'not a structure')
  for(const ref of [{path:movie},{path:invalid},{key,path:host},{path:'relative.xsd'},{path:server},{key:'personal/../x.xsd'}])
    assert.throws(()=>rpc('flowFile',ref))
  put(join(root,'movie.trj'),'frames')
  assert.deepEqual(rpc('flowFile',{path:movie}).trajectoryStamp.map(s=>s.size),[6,6])
})

test('preflight binds changed settings and source IDs, counts both trajectories, and blocks stale submission',t=>{
  const {file,project,params,rpc}=fixture(t)
  const preview=rpc('preflight',{project,...params})
  assert.ok(preview.lines.some(s=>s.includes('NPT')))
  assert.ok(preview.lines.some(s=>s.includes('NVT')))
  assert.ok(preview.estimatedBytes>=2*8*24)
  const changed=structuredClone(project)
  changed.workflow.steps[1].settings.Temperature=303
  assert.notEqual(rpc('preflight',{project:changed,...params}).checkId,preview.checkId)
  const alt=structuredClone(params)
  alt.sources.rdf={step:'npt'}
  const other=structuredClone(project)
  other.workflow.steps[2].source=alt.sources.rdf
  assert.notEqual(rpc('preflight',{project:other,...alt}).checkId,preview.checkId)
  const saved=rpc('save',{file,project:changed})
  assert.throws(()=>rpc('submit',{file,revision:saved.revision,...params,checkId:preview.checkId}),/重新检查/)
  assert.deepEqual(rpc('jobs'),[])
  const invalid=structuredClone(project)
  invalid.workflow.steps[1].settings.TrajectoryFrequency=0
  assert.throws(()=>rpc('preflight',{project:invalid,...params}),/TrajectoryFrequency|间隔/)
})

test('RPC can select a completed prefix from a failed workflow and detects stale packing and changed models',t=>{
  const {data,project,params,rpc,root}=fixture(t)
  const id='0123456789abcdef',jobDir=join(root,'results','001_Dynamics'),workDir=join(jobDir,'Raw')
  const outputDocument=put(join(jobDir,'01-Dynamics.xsd'),model('verified'))
  const resultKey='result/'+id+'/01-Dynamics.xsd'
  const job={id,status:'failed',kind:'workflow',module:'Workflow',submittedAt:new Date().toISOString(),
    projectId:'00000000-0000-4000-8000-000000000001',recipeStamp:recipeStamp({...project,quality:'Fine'}),jobDir,workDir,
    steps:[{step:1,id:'a',module:'Forcite',base:'01-Dynamics',task:'Dynamics',status:'completed',outputDocument,outputHash:hash(outputDocument)},
      {step:2,id:'b',module:'Analysis',task:'MeanSquareDisplacement',status:'failed'}]}
  put(join(data,'compute',id,'status.json'),job)
  assert.equal(rpc('jobs')[0].modelKey,resultKey)
  assert.equal(rpc('flowFile',{key:resultKey}).path,outputDocument)
  assert.throws(()=>rpc('flowFile',{key:resultKey},join(root,'otherProfile')))
  project.projectId=job.projectId
  project.workflow.steps[0].source=params.sources.npt={key:resultKey}
  const preview=rpc('preflight',{project,...params})
  assert.equal(preview.stale,true)
  assert.ok(preview.warnings.some(w=>w.includes('Fine')&&w.includes('Medium')))
  const fork=structuredClone(project)
  fork.projectId='00000000-0000-4000-8000-000000000002'
  assert.equal(rpc('preflight',{project:fork,...params}).stale,true)
  fork.workflow.steps[0].source=null
  assert.throws(()=>rpc('preflight',{project:fork,...params}),/其他项目/)
  put(outputDocument,model('changed'))
  assert.throws(()=>rpc('flowFile',{key:resultKey}))
  assert.throws(()=>rpc('preflight',{project,...params}))
})

test('saved RPC workflow runs against offline MCP and resolves actual step outputs after the final analysis',
  {skip:process.platform!=='win32'},async t=>{
  const {file,project,params,rpc,key}=fixture(t)
  const first=rpc('preflight',{project,...params})
  const saved=rpc('save',{file,project})
  const {id}=rpc('submit',{file,revision:saved.revision,...params,checkId:first.checkId})
  let job
  for(let n=0;n<70;n++){
    await delay(150)
    job=rpc('jobs').find(j=>j.id===id)
    if(!['queued','running','submitted'].includes(job?.status))break
  }
  assert.equal(job?.status,'completed',job?.error||job?.stage)
  assert.deepEqual(job.steps.map(s=>s.id),['npt','nvt','rdf'])
  assert.equal(job.outputs.length,4)
  const model=rpc('flowFile',{key:job.modelKey})
  assert.equal(model.hash,job.steps[1].outputHash)
  assert.equal(rpc('flowFile',{key:job.trajectoryKey}).path,job.steps[1].trajectory)
  const request=read(join(job.jobDir,'request.json'))
  assert.deepEqual(request.inputKeys,[key])
  assert.equal(request.logMode,'both')
  assert.equal(request.projectId,saved.project.projectId)
  const [history]=rpc('history',{file,project:saved.project})
  assert.equal(history.validity,'current')
  assert.equal(history.status,'completed')
  assert.deepEqual(history.parameters.tasks.map(s=>s.id),['npt','nvt','rdf'])
})

test('history retains all submitted IDs while queued, running and after the second step fails',
  {skip:process.platform!=='win32'},async t=>{
  const {data,bin,file,project,params,rpc}=fixture(t)
  const hold='def0123456789abc'
  put(join(data,'compute',hold,'status.json'),{id:hold,status:'unknown',submittedAt:new Date().toISOString()})
  put(join(bin,'hold.cjs'),[
    "const fs=require('node:fs'),path=require('node:path')",
    "const released=path.join(__dirname,'released')",
    "const wait=new Int32Array(new SharedArrayBuffer(4))",
    "for(let n=0;n<400&&!fs.existsSync(released);n++)Atomics.wait(wait,0,0,25)"
  ].join('\n'))
  put(join(bin,'fail-nvt'),'yes')
  const saved=rpc('save',{file,project})
  const {id}=rpc('submit',{file,revision:saved.revision,...params})
  const history=()=>rpc('history',{file,project:saved.project}).find(j=>j.id===id)
  const ids=['npt','nvt','rdf']
  const queued=history()
  assert.equal(queued.status,'queued')
  assert.deepEqual(queued.parameters.tasks.map(s=>s.id),ids)
  assert.equal(queued.steps?.length||0,0)
  rpc('queue',{action:'release',id:hold,confirmed:true})
  let job
  try{
    for(let n=0;n<40;n++){
      await delay(100)
      job=history()
      if(job.status==='running'&&job.steps?.length)break
    }
    assert.equal(job.status,'running')
    assert.deepEqual(job.parameters.tasks.map(s=>s.id),ids)
    assert.deepEqual(job.steps.map(s=>s.id),['npt'])
  }finally{put(join(bin,'released'),'yes')}
  for(let n=0;n<50;n++){
    await delay(100)
    job=history()
    if(!['running','submitted','queued'].includes(job.status))break
  }
  assert.equal(job.status,'failed',job.error)
  assert.deepEqual(job.parameters.tasks.map(s=>s.id),ids)
  assert.deepEqual(job.steps.map(s=>[s.id,s.status]),[['npt','completed'],['nvt','failed']])
  assert.deepEqual(job.outputs.map(o=>[o.stepId,o.type]),[['npt','structure'],['npt','trajectory']])
  assert.equal(rpc('flowFile',{key:job.modelKey}).path,job.steps[0].outputDocument)
})

test('archived trajectories are read-only references and a changed companion blocks reuse before worker launch',t=>{
  const {root,file,data,project,rpc}=fixture(t)
  const xtd=put(join(root,'source.xtd'),'header'),trj=put(join(root,'source.trj'),'frames')
  const paths=[xtd]
  const scan=rpc('archiveScan',{paths})
  assert.equal(scan.records.length,1)
  const record=scan.records[0]
  assert.equal(record.status,'unknown')
  assert.equal(record.standalone,true)
  const item=record.files[0]
  assert.deepEqual(rpc('archiveFile',{item}),rpc('flowFile',{path:xtd}))
  project.archive={roots:paths,records:scan.records}
  project.segments={segments:[{path:xtd}],bridges:[],cutoff:''}
  const first=rpc('save',{file,project})
  assert.equal(read(file).archive.records[0].files[0].path,'./source.xtd')
  assert.deepEqual(rpc('open',{file}).project.archive,project.archive)
  put(trj,'frames changed')
  assert.throws(()=>rpc('archiveFile',{item}),/来源已变化/)
  assert.throws(()=>rpc('segmentStart',first),/外部轨迹已变化/)
  assert.equal(fs.existsSync(join(data,'segment-jobs')),false)
  assert.equal(fs.existsSync(join(data,'compute')),false)
  const refreshed=rpc('archiveScan',{paths})
  assert.equal(refreshed.records[0].id,record.id)
  assert.equal(rpc('archiveFile',{item:refreshed.records[0].files[0]}).trajectoryStamp[1].size,14)
  assert.equal(fs.readFileSync(trj,'utf8'),'frames changed')
  const fork=rpc('save',{file:join(root,'fork.molp'),project:{...first.project,segmentResultId:'a'.repeat(16)},fork:true})
  assert.equal(fork.project.segmentResultId,undefined)
  assert.notEqual(fork.project.projectId,first.project.projectId)
  assert.deepEqual(fork.project.archive,project.archive)
})

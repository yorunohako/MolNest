import {test} from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import {createHash} from 'node:crypto'
import {describeOutputs} from '../runtime/outputs.mjs'
import {projectHistory,trajectoryStamp,recordSubmission} from '../runtime/history.mjs'

const sha=f=>createHash('sha256').update(fs.readFileSync(f)).digest('hex')
const xsd=e=>'<XSD><Properties PotentialEnergy="'+e+'"/><Atom3d Components="H"/></XSD>'
function put(file,value){
 fs.mkdirSync(path.dirname(file),{recursive:true})
 fs.writeFileSync(file,typeof value==='string'?value:JSON.stringify(value))
 return file
}
function fixture(t){
 const data=fs.mkdtempSync(path.join(os.tmpdir(),'mn-outputs-'))
 t.after(()=>fs.rmSync(data,{recursive:true,force:true,maxRetries:4}))
 const id='a'.repeat(16),jobDir=path.join(data,'demo_Results','017_GeometryOptimization')
 const workDir=path.join(jobDir,'Raw'),record=path.join(data,'compute',id)
 const nativeDir=path.join(workDir,'ms','run_official_123abc')
 const docs=path.join(nativeDir,'official_Files','Documents')
 const stp=put(path.join(nativeDir,'official.stp'),
   '<Project><DocumentManager><Document><URL>.\\input1.xsd</URL></Document></DocumentManager></Project>')
 const log=put(path.join(nativeDir,'official.pl.out'),'MOLNEST_CONVERGED=1\r\nMN_POTENTIAL=-17.12345678\r\nOFFICIAL_OK=1\r\n')
 const input=put(path.join(workDir,'input1.xsd'),xsd(-11))
 const model=put(path.join(docs,'input1.xsd'),xsd(-17.12345678))
 put(path.join(docs,'report.txt'),'Maximum number of iterations : 5000\r\nForcefield : COMPASSIII (Version 1.2)\r\n')
 put(path.join(docs,'Status.txt'),'Iteration: 5\r\n')
 const task='GeometryOptimization',module='Forcite',base='01-'+task
 const v={name:module+' · '+task,summary:'2 项未确认',rows:[
   ['几何收敛','收敛','已收敛',''],['迭代上限 / 实际迭代数','5000','未确认',''],
   ['末态势能','—','-17.12346','kcal/mol'],['力场','COMPASSIII','未确认','']],notes:[],plots:[]}
 const job={id,jobDir,workDir,projectId:'demo',status:'completed',kind:'official',module,task,
   submittedAt:'2026-01-01T01:02:03Z',nativeDir,outputDocument:stp,summary:v.summary,verification:[v],
   projects:[{step:base,path:stp}],
   steps:[{step:1,base,task,status:'completed',nativeDir,outputDocument:stp,outputHash:sha(stp)}]}
 const project={projectId:'demo',official:{module,task,inputDocument:input,settings:{},components:[]}}
 const history=async()=>{
   put(path.join(record,'status.json'),job)
   put(path.join(record,'history.json'),{inputs:[{path:input,hash:sha(input)}],
     parameters:{tasks:[{task,settings:{}}],components:[]}})
   return (await projectHistory(data,{project}))[0]
 }
 return {data,id,jobDir,workDir,nativeDir,docs,stp,log,model,input,job,history}
}

test('history exposes only the corroborated native final model and enriches the view without changing the project',async t=>{
 const {id,model,input,stp,history,job,jobDir}=fixture(t)
 const before=fs.readdirSync(jobDir,{recursive:true})
 const j=await history()
 assert.equal(j.modelDocument,model)
 assert.equal(j.modelKey,'result/'+id+'/input1.xsd')
 assert.equal(j.outputDocument,stp)
 assert.equal(j.outputs.length,1)
 assert.equal(j.outputs[0].type,'structure')
 assert.equal(j.outputs[0].step,1)
 assert.equal(j.outputs[0].hash,sha(model))
 assert.notEqual(j.outputs[0].hash,sha(input))
 assert.equal(j.summary,'1 项未确认')
 assert.equal(j.verification[0].rows[3][2],'COMPASSIII (Version 1.2)')
 assert.equal(j.verification[0].rows[1][2],'未确认')
 assert.equal(j.validity,'current',JSON.stringify(j.reviewReasons))
 assert.equal(job.summary,'2 项未确认')
 assert.deepEqual(fs.readdirSync(jobDir,{recursive:true}),before)
})

test('legacy recovery rejects ambiguous, missing, changed or unconverged results, even with cached display fields',t=>{
 const {job,model,input,stp,log}=fixture(t)
 const before=structuredClone(job)
 const good=describeOutputs(job)
 assert.deepEqual(job,before)
 assert.equal(good.modelDocument,model)
 const deny=(candidate=good)=>{
   const j=describeOutputs(candidate)
   assert.deepEqual(j.outputs,[])
   assert.equal(j.modelDocument,undefined)
   assert.equal(j.modelKey,undefined)
   if(j.status==='completed')assert.ok(j.outputReason)
 }
 deny({...good,status:'failed'})
 assert.equal(describeOutputs(job,{poll:true}).outputs[0].hash,undefined)
 const markers=fs.readFileSync(log,'utf8')
 for(const value of ['unknown','0','1\nMOLNEST_CONVERGED=0']){
   put(log,markers.replace('CONVERGED=1','CONVERGED='+value))
   deny()
 }
 put(log,markers)
 fs.copyFileSync(input,model)
 deny()
 fs.unlinkSync(model)
 deny()
 put(model,xsd(-17.12345678))
 put(stp,fs.readFileSync(stp,'utf8').replace('</DocumentManager>','<Document><URL>.\\other.xsd</URL></Document></DocumentManager>'))
 deny()
 good.steps[0].outputHash=sha(stp)
 deny()
})

test('project redirects cannot change the model or substitute raw inputs',t=>{
 const {data,docs,job,model,workDir}=fixture(t)
 const elsewhere=path.join(data,'outside')
 fs.renameSync(docs,elsewhere)
 fs.symlinkSync(elsewhere,docs,'junction')
 assert.equal(describeOutputs(job).modelKey,undefined)
 fs.unlinkSync(docs)
 fs.renameSync(elsewhere,docs)
 const link=path.join(data,'linked.xsd')
 fs.linkSync(model,link)
 assert.equal(describeOutputs(job).modelKey,undefined)
 fs.unlinkSync(link)
 assert.equal(describeOutputs(job).modelDocument,model)
 const staged=path.join(workDir,'input1.xsd')
 const spoof={...job,kind:'workflow',outputDocument:staged,
   steps:[{...job.steps[0],base:'input1',outputDocument:staged,outputHash:sha(staged)}]}
 assert.equal(describeOutputs(spoof).modelDocument,undefined)
})

test('completed archives use exact step files, verify structure fingerprints on use and reject uncertain geometry',t=>{
 const {job,jobDir}=fixture(t)
 const outputDocument=put(path.join(jobDir,'01-GeometryOptimization.xsd'),xsd(-10))
 const step={...job.steps[0],outputDocument,outputHash:sha(outputDocument)}
 const calc={...job,kind:'compute',steps:[step],outputDocument}
 assert.equal(describeOutputs(calc).modelDocument,outputDocument)
 assert.equal(describeOutputs({...calc,verification:[]}).modelKey,undefined)
 put(outputDocument,xsd(-15))
 assert.equal(describeOutputs(calc).modelKey,undefined)
 assert.equal(describeOutputs(calc,{poll:true}).outputs[0].hash,step.outputHash)
 const packed=put(path.join(jobDir,'packed.xsd'),xsd(-9))
 const legacy={...job,kind:'pack',steps:undefined,task:'AmorphousCell',outputDocument:packed}
 assert.equal(describeOutputs(legacy).modelDocument,packed)
 assert.equal(describeOutputs({...legacy,outputDocument}).modelDocument,undefined)
})

function dynamics(t){
 const {job,jobDir,workDir}=fixture(t)
 const steps=[1,2].map(step=>{
   const base='0'+step+'-Dynamics',nativeDir=path.join(workDir,'ms','job-'+step)
   const outputDocument=put(path.join(jobDir,base+'.xsd'),xsd(-20-step))
   const trajectory=put(path.join(nativeDir,'official_Files','Documents','input1.xtd'),'xtd-'+step)
   put(trajectory.slice(0,-4)+'.trj','trj-'+step)
   return {id:'dyn'+step,step,base,task:'Dynamics',module:'Forcite',status:'completed',outputDocument,
     outputHash:sha(outputDocument),nativeDir,trajectory,trajectoryStamp:trajectoryStamp(trajectory)}
 })
 const nativeDir=path.join(workDir,'ms','analysis')
 const outputDocument=put(path.join(nativeDir,'official.stp'),'<Project/>')
 steps.push({id:'msd',step:3,base:'03-MSD',task:'MSD',module:'Analysis',status:'completed',nativeDir,
   outputDocument,outputHash:sha(outputDocument)})
 return {...job,kind:'workflow',module:'Workflow',steps,outputDocument,verification:[]}
}

test('two dynamics steps can address identically named native trajectories after a final analysis',t=>{
 const job=dynamics(t),[first,last]=job.steps
 const j=describeOutputs(job)
 assert.deepEqual(j.outputs.map(o=>[o.stepId,o.step,o.type]),[
   ['dyn1',1,'structure'],['dyn1',1,'trajectory'],['dyn2',2,'structure'],['dyn2',2,'trajectory']])
 assert.equal(j.modelDocument,last.outputDocument)
 assert.equal(j.trajectoryDocument,last.trajectory)
 assert.equal(j.trajectoryKey,'result/'+j.id+'/02-Dynamics.xtd')
 assert.equal(j.outputs[1].key,'result/'+j.id+'/01-Dynamics.xtd')
 assert.equal(j.outputs[1].path,first.trajectory)
 assert.deepEqual(j.outputs[1].trajectoryStamp,first.trajectoryStamp)
 fs.appendFileSync(last.trajectory.slice(0,-4)+'.trj','changed')
 let changed=describeOutputs(job)
 assert.equal(changed.trajectoryDocument,undefined)
 assert.equal(changed.modelDocument,last.outputDocument)
 assert.equal(changed.outputs.length,3)
 assert.match(changed.outputReason,/轨迹/)
 fs.unlinkSync(last.trajectory.slice(0,-4)+'.trj')
 changed=describeOutputs(job)
 assert.equal(changed.trajectoryDocument,undefined)
 fs.unlinkSync(last.outputDocument)
 assert.equal(describeOutputs(job).modelDocument,undefined)
})

test('a forged trajectory outside its producing step cannot stand in for the final movie',t=>{
 const job=dynamics(t),[first,last]=job.steps
 last.trajectory=first.trajectory
 last.trajectoryStamp=first.trajectoryStamp
 assert.equal(describeOutputs(job).trajectoryDocument,undefined)
 const staged=put(path.join(job.workDir,'source.xtd'),'header')
 put(path.join(job.workDir,'source.trj'),'trajectory')
 last.nativeDir=job.workDir
 last.trajectory=staged
 last.trajectoryStamp=trajectoryStamp(staged)
 assert.equal(describeOutputs(job).trajectoryDocument,undefined)
})

test('workflow history keeps repeated task identities, connected sources, original settings and verified trajectory stamps',async t=>{
 const job=dynamics(t)
 const data=path.dirname(path.dirname(job.jobDir)),record=path.join(data,'compute',job.id)
 const src=put(path.join(data,'sample.xsd'),xsd(-8))
 const inputs=[{inputDocument:src}],key='personal/water.xsd'
 const tasks=[
   {id:'dyn1',module:'Forcite',task:'Dynamics',settings:{Ensemble3D:'NPT'},source:{input:0},guests:[]},
   {id:'dyn2',module:'Forcite',task:'Dynamics',settings:{Ensemble3D:'NVT'},source:{step:'dyn1'},guests:[]},
   {id:'msd',module:'Analysis',task:'MSD',settings:{},source:{step:'dyn2'},guests:[]}
 ]
 put(path.join(record,'status.json'),job)
 await recordSubmission(record,{kind:'workflow',module:'Workflow',inputKeys:[key],tasks,components:inputs},inputs)
 const steps=structuredClone(tasks)
 steps[0].source={key,hash:sha(src)}
 const project={projectId:job.projectId,workflow:{steps,auto:true}}
 const history=async()=> (await projectHistory(data,{project,resolve:k=>k===key?src:null}))[0]
 let j=await history()
 assert.equal(j.validity,'current',JSON.stringify(j.reviewReasons))
 assert.deepEqual(j.parameters.tasks,tasks)
 assert.equal(j.modelDocument,job.steps[1].outputDocument)
 assert.equal(j.trajectoryDocument,job.steps[1].trajectory)
 steps[1].settings.Ensemble3D='NVE'
 j=await history()
 assert.equal(j.validity,'review')
 assert.equal(j.parameters.tasks[1].settings.Ensemble3D,'NVT')
 steps[1].settings.Ensemble3D='NVT'
 steps[2].source.step='dyn1'
 assert.equal((await history()).validity,'review')
 steps[2].source.step='dyn2'
 steps[0].source.key='personal/other.xsd'
 assert.equal((await history()).validity,'review')
 steps[0].source.key=key
 steps.reverse()
 assert.equal((await history()).validity,'review')
 steps.reverse()
 steps[1].source=null
 assert.equal((await history()).validity,'current')
 project.workflow.steps=[]
 assert.equal((await history()).validity,'current')
 fs.appendFileSync(job.steps[1].trajectory.slice(0,-4)+'.trj','changed')
 j=await history()
 assert.equal(j.validity,'review')
 assert.equal(j.trajectoryDocument,undefined)
 assert.match(j.reviewReasons.join(' '),/轨迹/)
})

test('workflow keeps the existing project lineage and checks guest loading independently of other drafts',async t=>{
 const {data,job,history}=fixture(t)
 const previous=await history()
 const id='b'.repeat(16),record=path.join(data,'compute',id)
 const jobDir=path.join(data,'demo_Results','004-ads')
 const workDir=path.join(jobDir,'Raw'),nativeDir=path.join(workDir,'ms','job-2')
 const outputDocument=put(path.join(nativeDir,'official.stp'),'<Project/>')
 const inputDocument=put(path.join(data,'guest.xsd'),xsd(-12))
 const tasks=[{id:'f1',task:'FixedLoading',module:'Sorption',source:{input:0},settings:{},guests:[{input:1,loading:2}]}]
 const components=[{inputDocument:previous.modelDocument},{inputDocument}]
 const steps=[{...tasks[0],status:'completed',nativeDir,step:1,base:'01-FixedLoading',outputDocument,outputHash:sha(outputDocument)}]
 put(path.join(record,'status.json'),{id,kind:'workflow',module:'Workflow',projectId:job.projectId,jobDir,workDir,steps,
   submittedAt:'2026-01-01T12:34:56Z',status:'completed',outputDocument})
 const guestKey='personal/gas.xsd'
 await recordSubmission(record,{kind:'workflow',tasks,components,inputKeys:[previous.modelKey,guestKey]},components)
 const active={...tasks[0],source:{key:previous.modelKey,hash:sha(previous.modelDocument)},guests:[{inputDocument,loading:2}]}
 const project={projectId:job.projectId,workflow:{steps:[active]},official:{module:job.module,task:job.task,
   inputDocument:previous.inputs[0].path,settings:{},components:[]}}
 const list=()=>projectHistory(data,{project,resolve:key=>key===previous.modelKey?previous.modelDocument:key===guestKey?inputDocument:null})
 let [j,parent]=await list()
 assert.deepEqual(j.upstreamIds,[job.id])
 assert.deepEqual(parent.downstreamIds,[id])
 assert.equal(j.validity,'current',JSON.stringify(j.reviewReasons))
 assert.equal(j.outputs.length,0)
 active.guests[0].inputDocument=guestKey
 assert.equal((await list())[0].validity,'current')
 active.guests[0].loading=1
 assert.equal((await list())[0].validity,'review')
 active.guests[0]={inputDocument:previous.modelDocument,loading:2}
 assert.equal((await list())[0].validity,'review')
})

test('a failed or stopped workflow offers only its verified completed prefix',t=>{
 const job=dynamics(t)
 job.totalSteps=3
 delete job.outputDocument
 const [first,second]=job.steps
 second.status='failed'
 for(const status of ['failed','cancelled']){
   const j=describeOutputs({...job,status})
   assert.equal(j.modelDocument,first.outputDocument)
   assert.equal(j.trajectoryDocument,first.trajectory)
   assert.deepEqual(j.outputs.map(o=>o.step),[1,1])
   assert.equal(j.status,status)
   assert.equal(j.outputDocument,undefined)
 }
 const stopped=describeOutputs({...job,status:'cancelled',steps:[first]})
 assert.equal(stopped.modelDocument,first.outputDocument)
 assert.deepEqual(describeOutputs({...job,status:'unknown'}).outputs,[])
 assert.deepEqual(describeOutputs({...job,status:'running'}).outputs,[])
 assert.deepEqual(describeOutputs({...job,status:'failed',steps:[{...first,status:'failed'}]}).outputs,[])
})

test('an external MS work folder is valid only with the matching task pointer',t=>{
 const {job,data,jobDir,workDir,model}=fixture(t)
 const outside=path.join(data,'MolNest_Work',job.id)
 fs.mkdirSync(path.dirname(outside))
 fs.renameSync(workDir,outside)
 const moved=JSON.parse(JSON.stringify(job).replaceAll(JSON.stringify(workDir).slice(1,-1),JSON.stringify(outside).slice(1,-1)))
 assert.deepEqual(describeOutputs(moved).outputs,[])
 const marker=put(path.join(jobDir,'MS-workdir.txt'),outside+'\r\n')
 assert.equal(describeOutputs(moved).modelDocument,model.replace(workDir,outside))
 put(marker,workDir)
 assert.deepEqual(describeOutputs(moved).outputs,[])
})

test('a changed legacy XSD cannot retain its result identity just by keeping the old energy field',t=>{
 const {job,model}=fixture(t)
 const done=new Date(fs.statSync(model).mtimeMs+1000)
 job.finishedAt=done.toISOString()
 assert.equal(describeOutputs(job).modelDocument,model)
 put(model,xsd(-17.12345678).replace('Components="H"','Components="Na"'))
 const changed=new Date(+done+2000)
 fs.utimesSync(model,changed,changed)
 assert.equal(describeOutputs(job).modelDocument,undefined)
 assert.equal(describeOutputs(job,{poll:true}).modelDocument,undefined)
})

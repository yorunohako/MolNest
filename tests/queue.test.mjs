import {test} from 'node:test'
import assert from 'node:assert/strict'
import path from 'node:path'
import fs from 'node:fs'
import os from 'node:os'
import {setTimeout as delay} from 'node:timers/promises'
import {compute,runJob,resultTarget,validate} from '../runtime/compute.mjs'
import {officialCatalog} from '../runtime/official.mjs'
import {digest} from '../runtime/queue.mjs'

const put=(f,data)=>fs.writeFileSync(f,JSON.stringify(data))
const read=f=>JSON.parse(fs.readFileSync(f,'utf8'))
const resolve=path.join
const mockid='f'.repeat(16)
const start=()=>new Date().toISOString()

function fixture(t){
 const data=fs.mkdtempSync(resolve(os.tmpdir(),'MN-queue-'))
 const root=resolve(data,'compute')
 const bin=resolve(data,'etc','Scripting','bin')
 const inputDocument=resolve(data,'start.xsd')
 const resultsDir=resolve(data,'out')
 fs.mkdirSync(resolve(root,mockid),{recursive:true})
 fs.mkdirSync(bin,{recursive:true})
 fs.mkdirSync(resultsDir)
 fs.writeFileSync(inputDocument,'<XSD>fixture</XSD>')
 fs.writeFileSync(resolve(bin,'RunMatScript.bat'),[
  '@echo off','if not "%1 %2 %3"=="-project -np 1" exit /b 4',
  'if not exist input.xsd exit /b 6',
  '>>"%~dp0jobs" echo %4',
  'mkdir "%4_Files\\Documents"',
  '>"%4.stp" echo native',
  'copy input.xsd "%4_Files\\Documents\\result.xsd" >nul',
  '>>"%4_Files\\Documents\\result.xsd" echo %4',
  'if "%4"=="forcite_Energy" if exist "%~dp0causeError" exit /b 5',
  '> "%4.pl.out" echo MOLNEST_SAVED=1',
  '>> "%4.pl.out" echo MOLNEST_CONVERGED=1',
  '>report.txt echo stub',
  'exit /b 0',''
 ].join('\r\n'),'ascii')
 const saved=process.env.MS_INSTALL_ROOT
 process.env.MS_INSTALL_ROOT=data
 t.after(()=>{
   if(saved===undefined)delete process.env.MS_INSTALL_ROOT
   else process.env.MS_INSTALL_ROOT=saved
 })
 const p={name:'queue test',kind:'compute',module:'Forcite',cores:1,quality:'Coarse',forcefield:'COMPASSIII',
   resultsDir,inputDocument,logMode:'both',queue:true,tasks:[{task:'Energy'}]}
 const q=(action,id,more={})=>compute('queue',{action,id,...more},data)
 const jobs=()=>compute('jobs',{},data)
 const submit=args=>compute('submit',{...p,...args},data)
 const find=async id=>(await jobs()).find(j=>j.id===id)
 const wait=async(id,status)=>{
   let j
   for(let i=0;i<160;i++){
     j=await find(id)
     if(j?.status===status)return j
     if(['failed','completed','cancelled'].includes(j?.status))break
     await delay(150)
   }
   assert.fail(JSON.stringify(j))
 }
 const stalled=extra=>put(resolve(root,mockid,'status.json'),{id:mockid,status:'unknown',submittedAt:start(),jobDir:resultsDir,...extra})
 return {root,data,bin,p,q,jobs,find,submit,wait,stalled}
}

test('unknown jobs hold dispatch; cancelled items stay cancelled; edits are durable',async t=>{
 const {p,q,submit,stalled,find,bin}=fixture(t)
 stalled({})
 const {id:a}=await submit({})
 const {id:b}=await submit({})
 assert.equal((await q('info')).blocked,mockid)
 await q('up',b)
 assert.equal((await find(b)).queuePosition,1)
 assert.equal((await find(a)).queuePosition,2)
 await q('down',b)
 assert.equal((await find(a)).queuePosition,1)
 await q('cancel',a)
 await assert.rejects(q('cancel',a))
 await q('cancel',b)
 await assert.rejects(q('release',mockid))
 await q('release',mockid,{confirmed:true})
 assert.equal((await find(a)).status,'cancelled')
 assert.equal((await find(mockid)).status,'released')
 assert.equal(fs.existsSync(resolve(bin,'jobs')),false)
 await assert.rejects(submit({fingerprints:{[p.inputDocument]:'outdated'}}),/已变更/)
 const key=Object.keys(officialCatalog.Forcite.Energy.settings).find(k=>/^3D/.test(k))
 assert.ok(key)
 validate({...p,tasks:[{task:'Energy',settings:{[key]:1}}]})
 assert.throws(()=>validate({...p,tasks:[{task:'Energy',settings:{'3DInjected':1}}]}))
})

test('limit blocks pending job without silently shrinking its requested core count',async t=>{
 const {q,submit,stalled,find}=fixture(t)
 stalled({})
 const {availableCores}=await q('info')
 await assert.rejects(q('limit',null,{maxCores:availableCores+1}))
 if(availableCores>=2){
   const {id}=await submit({cores:2})
   await q('limit',null,{maxCores:1})
   await q('release',mockid,{confirmed:true})
   assert.equal((await find(id)).status,'queued')
   assert.equal((await find(id)).cores,2)
   assert.match((await find(id)).alert,/超过上限/)
   await q('cancel',id)
 }
 await q('limit',null,{maxCores:1})
 await assert.rejects(submit({cores:2}),/超过队列上限/)
})

test('stop confirmation ends the chain after the current call without killing any process',async t=>{
 const {root,p,q,find,stalled}=fixture(t)
 const record=resolve(root,mockid)
 stalled({workDir:record,kind:'compute'})
 put(resolve(record,'request.json'),{...p,tasks:[{task:'Energy'},{task:'Dynamics'}]})
 let calls=0
 await runJob(record,async()=>({
   async call(){
     calls++
     await assert.rejects(q('stop',mockid))
     await q('stop',mockid,{confirmed:true})
     const outputDocument=resolve(record,'trial.xsd')
     fs.writeFileSync(outputDocument,'<XSD>done</XSD>')
     return {ok:true,outputDocument}
   },close(){}
 }))
 assert.equal(calls,1)
 const job=await find(mockid)
 assert.equal(job.status,'cancelled')
 assert.equal(job.steps[0].status,'completed')
 assert.ok(fs.existsSync(job.steps[0].outputDocument))
})

test('offline worker completion advances queue and a failed second step retries from verified snapshot', {skip:process.platform!=='win32'},async t=>{
 const {stalled,submit,q,wait,bin,find}=fixture(t)
 stalled({})
 const marker=resolve(bin,'causeError')
 fs.writeFileSync(marker,'fail')
 const {id:a}=await submit({tasks:[{task:'GeometryOptimization'},{task:'Energy'}]})
 const {id:b}=await submit({tasks:[{task:'GeometryOptimization'}]})
 await q('release',mockid,{confirmed:true})
 const first=await wait(a,'failed')
 assert.equal(first.steps[0].status,'completed')
 assert.equal(first.step,2)
 assert.ok(resultTarget(first,'project',0).endsWith('.stp'))
 await wait(b,'completed')
 const src=first.steps[0].outputDocument
 const original=fs.readFileSync(src)
 fs.writeFileSync(src,'changed')
 await assert.rejects(q('retry',a),/快照已变化/)
 fs.writeFileSync(src,original)
 fs.unlinkSync(marker)
 const {id}=await q('retry',a)
 await assert.rejects(q('retry',a))
 const retry=await wait(id,'completed')
 assert.equal(retry.retryOf,a)
 assert.equal(retry.steps.length,1)
 assert.equal(retry.steps[0].task,'Energy')
 assert.equal((await find(a)).status,'failed')
 assert.equal(await digest(src),retry.steps[0].inputHash)
 assert.deepEqual(fs.readFileSync(resolve(bin,'jobs'),'utf8').trim().split(/\s+/),[
   'forcite_GeometryOptimization','forcite_Energy','forcite_GeometryOptimization','forcite_Energy'])
})

test('reconnect reads original packing status without submitting another calculation',{skip:process.platform!=='win32'},async t=>{
 const {p,root,stalled,q,wait,bin,find}=fixture(t)
 const dir=resolve(root,mockid)
 const jobId='ms/mock_amorphous_cell_ab12cd'
 const nativeDir=resolve(dir,jobId)
 fs.mkdirSync(nativeDir,{recursive:true})
 const outputDocument=resolve(nativeDir,'packed.xsd')
 fs.writeFileSync(outputDocument,'<XSD>fixture</XSD>')
 put(resolve(nativeDir,'request.json'),{jobId})
 put(resolve(nativeDir,'packing.json'),{ok:true,jobDir:nativeDir,status:'completed',outputDocument,atomCount:15,lengths:[6,6,6]})
 const pack={...p,kind:'pack',components:[{inputDocument:p.inputDocument,count:5}],targetDensity:1,recipeStamp:'keep'}
 put(resolve(dir,'request.json'),pack)
 stalled({kind:'pack',workDir:dir,jobId,nativeDir,installRoot:process.env.MS_INSTALL_ROOT,cores:1})
 assert.ok((await find(mockid)).canReconnect)
 await q('reconnect',mockid)
 const job=await wait(mockid,'completed')
 assert.equal(job.jobId,jobId)
 assert.equal(job.recipeStamp,'keep')
 assert.ok(!fs.existsSync(resolve(bin,'jobs')))
})

test('inactivity produces a warning, not a kill or resubmission; modified queued input is refused', {skip:process.platform!=='win32'}, async t=>{
 const {root,p,bin,submit,find,q,wait,stalled}=fixture(t)
 const before=new Date(Date.now()-2000000).toISOString()
 stalled({status:'running',startedAt:before,progressAt:before,pid:process.pid})
 assert.match((await find(mockid)).alert,/30 分钟/)
 assert.equal((await q('info')).active,mockid)
 assert.equal((await find(mockid)).canStop,false)
 const workDir=resolve(root,mockid,'Raw')
 const doc=resolve(workDir,'ms','timestamp','official_Files','Documents')
 fs.mkdirSync(doc,{recursive:true})
 fs.writeFileSync(resolve(doc,'run.xcd'),'chart')
 stalled({status:'running',startedAt:before,progressAt:before,pid:process.pid,workDir})
 assert.doesNotMatch((await find(mockid)).alert||'',/30 分钟/)
 const {id}=await submit({fingerprints:{[p.inputDocument]:await digest(p.inputDocument)}})
 const job=await find(id)
 fs.writeFileSync(resolve(job.workDir,'input1.xsd'),'replaced')
 stalled({})
 await q('release',mockid,{confirmed:true})
 assert.match((await wait(id,'failed')).error,/暂存输入已变化/)
 assert.equal(fs.existsSync(resolve(bin,'jobs')),false)
})

test('adsorption reconnect only reads original background job', {skip:process.platform!=='win32'}, async t=>{
 const {p,bin,root,stalled,q,wait}=fixture(t)
 const dir=resolve(root,mockid)
 const jobId='ms/mock_adsorption_ab12cd'
 const nativeDir=resolve(dir,jobId)
 fs.mkdirSync(nativeDir,{recursive:true})
 const outputDocument=resolve(nativeDir,'lowest.xsd')
 fs.writeFileSync(outputDocument,'<XSD>fixture</XSD>')
 put(resolve(nativeDir,'adsorption.json'),{jobId,jobDir:nativeDir,opts:{execute:true}})
 put(resolve(nativeDir,'finished.json'),{status:'completed',outputDocument})
 const guest=resolve(dir,'guest.xsd')
 fs.writeFileSync(guest,'<XSD>guest</XSD>')
 const ads={...p,kind:'adsorption',module:'AdsorptionLocator',components:[{inputDocument:p.inputDocument},{inputDocument:guest,count:1}],
   parameters:{cycles:1},tasks:[{task:'SimulatedAnnealing'}]}
 put(resolve(dir,'request.json'),ads)
 stalled({kind:'adsorption',workDir:dir,jobId,nativeDir,installRoot:process.env.MS_INSTALL_ROOT,cores:1})
 await q('reconnect',mockid)
 await assert.rejects(q('reconnect',mockid))
 const job=await wait(mockid,'completed')
 assert.equal(job.jobId,jobId)
 assert.equal(fs.existsSync(resolve(bin,'jobs')),false)
})


test('retry a legacy pack with frozen inputs from a Chinese project, reject edited snapshots',async t=>{
 const {root,p,q,find,stalled}=fixture(t)
 stalled({})
 const resultsDir=resolve(p.resultsDir,'示例混合物_Results')
 const jobDir=resolve(resultsDir,'001_分子装填')
 const workDir=resolve(jobDir,'原始输出')
 const id='a'.repeat(16)
 fs.mkdirSync(workDir,{recursive:true})
 fs.mkdirSync(resolve(root,id))
 const snapshots={},components=[]
 for(const [i,count] of [18,360].entries()){
   const key='input'+(i+1)+'.xsd',inputDocument=resolve(workDir,key)
   fs.writeFileSync(inputDocument,'<XSD>'+i+'</XSD>')
   snapshots[key]=await digest(inputDocument)
   components.push({inputDocument,count})
 }
 const f=resolve(workDir,'request.json')
 put(f,{...p,kind:'pack',tasks:undefined,inputDocument:undefined,module:undefined,resultsDir,components,snapshots,targetDensity:0.96})
 put(resolve(root,id,'status.json'),{id,kind:'pack',status:'failed',step:1,submittedAt:start(),jobDir,workDir,requestDigest:await digest(f)})
 const second=components[1].inputDocument
 fs.writeFileSync(second,'changed')
 await assert.rejects(q('retry',id),/装填快照/)
 fs.writeFileSync(second,'<XSD>1</XSD>')
 const retry=await find((await q('retry',id)).id)
 assert.equal(retry.jobDir,resolve(resultsDir,'002_AmorphousCell'))
 assert.match(retry.workDir,/^[\x20-\x7e]+$/)
 assert.equal(fs.readFileSync(resolve(retry.jobDir,'MS-workdir.txt'),'utf8').trim(),retry.workDir)
 const next=read(resolve(retry.workDir,'request.json'))
 assert.deepEqual(next.snapshots,snapshots)
 assert.deepEqual(next.components.map(c=>c.count),[18,360])
 assert.equal(next.targetDensity,0.96)
 assert.equal((await find(id)).status,'failed')
 await assert.rejects(q('retry',id))
})

test('purge is scoped, rejects unconfirmed, active, dependent and stale targets, protects project files',async t=>{
 const {root,p,q,stalled,find}=fixture(t)
 const id='a'.repeat(16),record=resolve(root,id),submittedAt=start()
 const jobDir=resolve(p.resultsDir,'001_Energy'),workDir=resolve(jobDir,'Raw')
 fs.mkdirSync(workDir,{recursive:true})
 fs.mkdirSync(record)
 const req=resolve(workDir,'request.json')
 put(req,{...p,inputDocument:resolve(workDir,'input1.xsd')})
 const s={id,submittedAt,kind:p.kind,jobDir,workDir,status:'running',pid:process.pid,requestDigest:await digest(req)}
 const save=()=>put(resolve(record,'status.json'),s)
 save()
 const args={confirmed:true,submittedAt,scope:'files',dirs:[jobDir]}
 await assert.rejects(q('purge',id,args),/结束/)
 s.status='failed';save()
 stalled({retryOf:id})
 await assert.rejects(q('purge',id,args),/依赖/)
 stalled({jobDir:resolve(p.resultsDir,'002_Test')})
 assert.deepEqual((await q('purgePreview',id)).dirs,[jobDir])
 await assert.rejects(q('purge',id,{...args,confirmed:false}),/确认/)
 await assert.rejects(q('purge',id,{...args,dirs:[p.resultsDir]}),/变化/)
 await assert.rejects(q('purge',id,{...args,project:{input:{key:'result/'+id+'/x.xsd'}}}),/引用/)
 const extra=resolve(jobDir,'test.molp')
 put(extra,{})
 await assert.rejects(q('purge',id,args),/其他项目/)
 assert(fs.existsSync(extra))
 fs.unlinkSync(extra)
 await q('purge',id,args)
 assert(!fs.existsSync(jobDir)&&!fs.existsSync(record))
 assert(fs.existsSync(p.inputDocument)&&fs.existsSync(p.resultsDir))
 assert.equal(await find(id),undefined)
})

import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import vm from 'node:vm'
import {definitions,trajectoryBatchArgs} from '../runtime/research.mjs'
import {projectHistory,recordSubmission} from '../runtime/history.mjs'
import {digest} from '../runtime/queue.mjs'

function setup(source){
 const items=['RDF','Coordination','HydrogenBonds'].flatMap(analysis=>['2,7,12,17,22,27,32,37,42,47','4,9,14,19,24,29,34,39,44,49'].map(selectionA=>({
  analysis,selectionA,groupA:'Range',groupB:analysis==='HydrogenBonds'?'Water':'WaterO',hb:2.8,minAngle:142
 })))
 const m={projectId:'demo',research:{trajectory:{...items[0],source}},trajectoryPlan:{items,active:0}}
 const p=trajectoryBatchArgs(m)
 const job={id:'a'.repeat(16),projectId:m.projectId,kind:p.kind,module:p.module,task:'TrajectoryAnalysis',batch:true,
   batchSource:source,batchTasks:p.tasks,jobDir:path.dirname(source),submittedAt:new Date().toISOString(),status:'completed',
   steps:p.tasks.map((t,i)=>({...t,step:i+1,status:'completed',
     outputDocument:path.join(path.dirname(source),String(i+1).padStart(2,'0')+'-'+t.task+'.std')}))}
 return {m,p,job}
}

function ui(j){
 const event={addEventListener(){}}
 const c=vm.createContext({document:event,window:event,matchMedia:()=>event,definitions,
    localStorage:{getItem(){}},m:{builds:[]},jobs:[{id:'other',status:'completed',jobDir:''},j],file:'',
    officialTasks:{},rpc:async(method,params)=>{assert.equal(method,'preflight');c.params=params;return {lines:[],warnings:[],checkId:'fixture'}}})
 for(const name of ['views','verification','journal','workspace'])
  vm.runInContext(fs.readFileSync(new URL('../ui/'+name+'.js',import.meta.url),'utf8'),c,{filename:name+'.js'})
 return c
}

test('task center shows one six-item card; a failed second RDF cannot hide subsequent tables or shift verification',async()=>{
 const {job}=setup('X:/fixtures/frames.xtd')
 job.partial=true
 job.status='failed'
 job.steps[1]={...job.steps[1],status:'failed',error:'<source> missing',outputDocument:null}
 job.verification=[{step:3,name:'第三项核验',summary:'已读回',rows:[],plots:[],notes:[]}]
 const c=ui(job)
 vm.runInContext("jobFilter='attention'",c)
 const html=c.jobList()
 assert.equal(html.split('data-job=').length-1,1)
 assert.match(html,/轨迹分析 · 6 项.*部分完成/)
 assert.match(html,/2,7,12,17,22,27,32,37,42,47/)
 assert.match(html,/4,9,14,19,24,29,34,39,44,49/)
 assert.match(html,/水氧/)
 assert.match(html,/整分子水/)
 assert.match(html,/2\.8 Å.*142°/)
 assert.match(html,/&lt;source&gt; missing/)
 assert.deepEqual(html.match(/taResult:1:\d+/g),[1,3,4,5,6].map(s=>'taResult:1:'+s))
 assert.match(html,/taRetry:1:failed/)
 assert.match(html,/taRetry:1:2/)
 assert.match(html,/taRetry:1:all/)
 assert.doesNotMatch(html,/queue:retry|model:1|<source>/)
 const cards=html.split('class="jobAnalysis"')
 assert.equal(cards.length,7)
 assert.match(cards[3],/第三项核验/)
 assert.doesNotMatch(cards[2],/第三项核验/)
 assert.doesNotMatch(c.jobResults(job,true),/taResult|taRetry/)
 job.status='running'
 job.partial=false
 job.steps.length=2
 const active=c.jobCard(job,1)
 assert.match(active,/待运行/)
 assert.doesNotMatch(active,/taRetry/)
 const gate=await c.review('research','trajectory',{batch:true})
 assert.equal(gate.params.checkId,'fixture')
 assert.equal(c.params.batch,true)
 await c.review('research','trajectory')
 assert.equal(c.params.batch,undefined)
})

test('project history compares the whole saved plan and each archived table, including items after failures',async t=>{
 const tmp=path.resolve(os.tmpdir()),data=fs.mkdtempSync(path.join(tmp,'mn-analysis-history-'))
 t.after(()=>{
   if(path.dirname(data)===tmp&&path.basename(data).startsWith('mn-analysis-history-')&&!fs.lstatSync(data).isSymbolicLink())
     fs.rmSync(data,{recursive:true,force:true,maxRetries:3})
 })
 const source=path.join(data,'frames.xtd')
 fs.writeFileSync(source,'fixture')
 fs.writeFileSync(path.join(data,'frames.trj'),'frames')
 const {m,p,job}=setup(source)
 const record=path.join(data,'compute',job.id)
 fs.mkdirSync(record,{recursive:true})
 await recordSubmission(record,p,p.components)
 for(const s of job.steps){
   fs.writeFileSync(s.outputDocument,'result '+s.step)
   s.outputHash=await digest(s.outputDocument)
 }
 const list=async()=>{
   fs.writeFileSync(path.join(record,'status.json'),JSON.stringify(job))
   const [r]=await projectHistory(data,{project:m})
   return r
 }
 assert.equal((await list()).validity,'current')
 m.research.trajectory={...m.trajectoryPlan.items[5],source}
 m.trajectoryPlan.active=5
 assert.equal((await list()).validity,'current')
 m.trajectoryPlan.items[0].cutoff=8
 assert.match((await list()).reviewReasons.join(),/组合分析/)
 delete m.trajectoryPlan.items[0].cutoff
 const last=job.steps.at(-1)
 last.outputDocument=job.steps[0].outputDocument
 last.outputHash=job.steps[0].outputHash
 assert.match((await list()).reviewReasons.join(),/结果文件与分析项不符/)
 last.outputDocument=path.join(data,'06-HydrogenBonds.std')
 last.outputHash=await digest(last.outputDocument)
 job.status='failed'
 job.steps[1].status='failed'
 assert.equal((await list()).validity,'incomplete')
 assert.deepEqual((await list()).reviewReasons,[])
 fs.appendFileSync(last.outputDocument,'updated')
 assert.match((await list()).reviewReasons.join(),/第 6 项/)
})

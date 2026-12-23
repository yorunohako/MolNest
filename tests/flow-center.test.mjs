import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import vm from 'node:vm'
import {officialCatalog} from '../runtime/official.mjs'

function ui(){
 const calls=[],memory=new Map(),eventTarget={addEventListener(){}}
 const c=vm.createContext({
  document:eventTarget,window:eventTarget,matchMedia:()=>eventTarget,m:{builds:[],projectId:'project-a'},jobs:[],keys:[],
  file:'',officialCatalog,definitions:{catalog:{}},researchPages:[],toast(){},ask:async(...a)=>{calls.push(a);return true},
  localStorage:{getItem:k=>memory.get(k),setItem:(k,v)=>memory.set(k,v),removeItem:k=>memory.delete(k)},
  useFlowOutput:async(...a)=>calls.push(a),openFlowTask:async(...a)=>calls.push(a),go:async n=>calls.push(['go',n])
 })
 for(const n of ['views','official','unified','flowParams','verification','workspace','journal']){
  vm.runInContext(readFileSync(new URL('../ui/'+n+'.js',import.meta.url),'utf8'),c,{filename:n+'.js'})
 }
 c.draw=()=>{}
 return {c,calls,memory}
}
function official(){
 const id='a'.repeat(16),name='01-GeometryOptimization',p='X:/fixtures/Sample-A_Results/017_GeometryOptimization'
 const path=p+'/Raw/ms/job/official_Files/Documents/input1.xsd'
 const outputDocument=p+'/Raw/ms/job/official.stp'
 return {id,projectId:'project-a',projectFile:'X:/fixtures/Sample-A.molp',name:'未命名项目',jobDir:p,
   outputDocument,kind:'official',module:'Forcite',task:'GeometryOptimization',status:'completed',
   steps:[{step:1,task:'GeometryOptimization',base:name,status:'completed'}],projects:[{step:name,path:outputDocument}],
   outputs:[{type:'structure',key:'result/'+id+'/input1.xsd',path,step:1}],summary:'1 项未确认'}
}
function flow(){
 const id='b'.repeat(16),name='01-Dynamics',p='X:/fixtures/Sample-B_Results/018_Dynamics'
 const model={type:'structure',key:'result/'+id+'/'+name+'.xsd',path:p+'/'+name+'.xsd',step:1,stepId:'warm'}
 const trajectory={type:'trajectory',key:'result/'+id+'/'+name+'.xtd',path:p+'/Raw/ms/m/official_Files/Documents/movie.xtd',step:1,stepId:'warm'}
 const steps=[{step:1,id:'warm',base:name,module:'Forcite',task:'Dynamics',status:'completed',source:{input:0},inputDocument:p+'/Raw/input1.xsd',outputDocument:model.path},
  {step:2,id:'sample',base:'02-Dynamics',module:'Forcite',task:'Dynamics',status:'completed',source:{step:'warm'},inputDocument:model.path},
  {step:3,id:'rdf',base:'03-RadialDistributionFunction',module:'Analysis',task:'RadialDistributionFunction',status:'failed',source:{step:'warm'},inputDocument:trajectory.path}]
 const second={...model,key:'result/'+id+'/02-Dynamics.xsd',path:p+'/02-Dynamics.xsd',step:2,stepId:'sample'}
 return {id,kind:'workflow',jobDir:p,status:'failed',module:'Workflow',steps,outputs:[model,trajectory,second]}
}

test('legacy #017 exposes the verified native XSD next to the STP action with no project open',async()=>{
 const {c,calls}=ui(),j=official()
 c.jobs=[j]
 const markup=c.jobList()
 assert.match(markup,/Sample-A · #017/)
 assert.match(markup,/未打开|请先打开/)
 assert.doesNotMatch(markup,/本项目\s*<small>0/)
 assert.ok(markup.includes('outputUse:'+j.id+':0'))
 assert.ok(markup.includes('outputSave:'+j.id+':0'))
 assert.ok(markup.includes('project:0:0'))
 assert.match(markup,/使用末态结构/)
 assert.doesNotMatch(markup,/使用轨迹|用于下一步计算/)
 assert.match(markup,/加入个人库/)
 assert.doesNotMatch(markup,/data-op="(?:model|next|result):/)
 c.jobs.unshift(flow())
 await c.outputAction('outputUse:'+j.id+':0')
 await c.outputAction('outputSave:'+j.id+':0')
 assert.deepEqual(calls,[[j,j.outputs[0],false],[j,j.outputs[0],true]])
 c.jobs=[{...j,outputs:[],outputReason:'缺少收敛依据'}]
 assert.match(c.jobList(),/缺少收敛依据/)
 assert.doesNotMatch(c.jobList(),/outputUse:|outputSave:/)
 await assert.rejects(c.outputAction('outputUse:'+j.id+':0'))
})

test('a workflow exposes per-step structure and trajectory actions with the actual upstream step',async()=>{
 const {c,calls}=ui(),j=flow()
 c.jobs=[j]
 const html=c.jobList()
 assert.match(html,/计算流程|多步计算/)
 assert.match(html,/第 1 步.*轨迹/)
 assert.match(html,/第 1 步.*结构/)
 const uses=[...html.matchAll(/data-op="(outputUse:[^"]+)"[^>]*>([^<]+)<\/button>/g)]
 assert.deepEqual(uses.map(([,op,label])=>[op,label]),[
  ['outputUse:'+j.id+':0','使用末态结构'],['outputUse:'+j.id+':1','使用轨迹'],['outputUse:'+j.id+':2','使用末态结构']
 ])
 assert.equal((html.match(/outputSave:/g)||[]).length,2)
 assert.ok(!html.includes('outputSave:'+j.id+':1'))
 for(const [,op] of uses)await c.outputAction(op)
 assert.deepEqual(calls,j.outputs.map(o=>[j,o,false]))
 await assert.rejects(c.outputAction('outputSave:'+j.id+':1'))
 await assert.rejects(c.outputAction('outputUse:'+j.id+':99'))
 c.jobs=[{...j,status:'running'}]
 assert.doesNotMatch(c.jobList(),/outputUse:|outputSave:/)
 await assert.rejects(c.outputAction('outputUse:'+j.id+':0'))
})

test('only completed steps expose projects, even when the only available project is not index zero',()=>{
 const {c}=ui(),j=flow()
 j.projects=[j.steps[2],j.steps[1]].map(s=>({step:s.base,path:j.jobDir+'/'+s.base+'.stp'}))
 c.jobs=[official(),j]
 const card=c.jobCard(j,1)
 assert.match(card,/data-op="project:1:1"/)
 assert.doesNotMatch(card,/data-op="(?:project:1:0|center:projects:)/)
 j.projects.pop()
 assert.doesNotMatch(c.jobCard(j,1),/打开 MS 项目|data-op="(?:project:|center:projects:|log:)/)
})

test('project filter and remove/restore leave immutable records and output identities intact',async()=>{
 const {c}=ui(),j=official(),before=JSON.stringify(j)
 c.jobs=[j,flow()]
 c.file=j.projectFile
 c.record=j
 vm.runInContext('projectRuns=[record]',c)
 await c.centerAction('center:filter:project')
 assert.match(c.jobList(),/Sample-A/)
 assert.doesNotMatch(c.jobList(),/018_Dynamics/)
 await c.centerAction('center:remove:'+j.id)
 await c.centerAction('center:filter:removed')
 assert.ok(c.jobList().includes('center:restore:'+j.id))
 assert.ok(c.jobList().includes('center:purge:'+j.id))
 assert.doesNotMatch(c.jobList(),/outputUse:|outputSave:/)
 await c.centerAction('center:restore:'+j.id)
 assert.ok(c.jobList().includes('outputUse:'+j.id+':0'))
 assert.equal(JSON.stringify(j),before)
})

test('the journal keeps the original project, the final structure and the workflow provenance separate',async()=>{
 const {c,calls}=ui(),j=official(),w=flow()
 c.jobs=[j,w]
 c.file=j.projectFile
 c.rpc=async()=>[j,w].map(job=>({...job,parameters:{},inputs:[],upstreamIds:[],downstreamIds:[],reviewReasons:[],warnings:[]}))
 await c.readProjectRuns()
 await c.runInfo(j.id)
 assert.match(calls[0][1],/official\.stp/)
 assert.match(calls[0][1],/official_Files\/Documents\/input1\.xsd/)
 await c.runInfo(w.id)
 assert.match(calls[1][1],/movie\.xtd/)
 assert.match(calls[1][1],/第 1 步/)
})

test('global search sends task and parameter hits to the workbench without changing the project',async()=>{
 const {c,calls}=ui(),items=c.searchItems()
 const task=items.find(r=>r.section==='Forcite'&&r.words.includes('geometryoptimization'))
 const param=items.find(r=>r.section.startsWith('Forcite /')&&r.words.includes('geometryoptimization')&&r.name.includes('3DPeriodicvdWSummationMethod'))
 const ads=items.find(r=>r.section==='Sorption'&&r.words.includes('adsorptionisotherm'))
 const all=items.find(r=>r.words.includes('全部任务'))
 assert.ok(task&&param&&ads&&all)
 await task.visit()
 await param.visit()
 await ads.visit()
 await all.visit()
 assert.deepEqual(calls,[['Forcite','GeometryOptimization'],['Forcite','GeometryOptimization','3DPeriodicvdWSummationMethod'],
   ['Sorption','AdsorptionIsotherm'],['go',4]])
})

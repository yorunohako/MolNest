import {test} from 'node:test'
import assert from 'node:assert/strict'
import path from 'node:path'
import os from 'node:os'
import fs from 'node:fs'
import {compute,runJob} from '../runtime/compute.mjs'
import {digest} from '../runtime/queue.mjs'
import {recipeStamp} from '../runtime/preflight.mjs'
import {researchArgs} from '../runtime/research.mjs'
import {projectHistory} from '../runtime/history.mjs'

async function fixture(t){
 const data=fs.mkdtempSync(path.join(os.tmpdir(),'mn-history-'))
 const root=path.join(data,'compute')
 const resultsDir=path.join(data,'demo_Results')
 const file=path.join(data,'demo.molp')
 const input=path.join(data,'water.xsd')
 const bin=path.join(data,'etc','Scripting','bin')
 const hold='f'.repeat(16)
 const saved=process.env.MS_INSTALL_ROOT
 t.after(()=>{
   if(saved===undefined)delete process.env.MS_INSTALL_ROOT
   else process.env.MS_INSTALL_ROOT=saved
   if(path.dirname(data)===os.tmpdir()&&path.basename(data).startsWith('mn-history-'))
     fs.rmSync(data,{recursive:true,force:true,maxRetries:4})
 })
 fs.mkdirSync(bin,{recursive:true})
 fs.writeFileSync(path.join(bin,'RunMatScript.bat'),'@exit /b 1')
 process.env.MS_INSTALL_ROOT=data
 fs.mkdirSync(path.join(root,hold),{recursive:true})
 // Keep the real scheduler blocked; only run the in-process mock worker below.
 fs.writeFileSync(path.join(root,hold,'status.json'),JSON.stringify({id:hold,status:'unknown',submittedAt:new Date().toISOString()}))
 fs.writeFileSync(input,'<XSD>water</XSD>')
 const ref={key:'personal/water.xsd',hash:await digest(input)}
 const m={name:'demo',projectId:'test-a',components:[{...ref,count:2}],boxMode:'length',box:[10,10,10],
   density:1,quality:'Coarse',forcefield:'COMPASSIII',packOptions:{},settings:{},choices:{Forcite:['Energy']},
   research:{},input:null}
 const paths=new Map([[ref.key,input]])
 const list=(project=m)=>projectHistory(data,{file,project,resolve:key=>paths.get(key)})
 const run=async(args,extension='.xsd')=>{
   const fingerprints={}
   for(const {inputDocument:f} of args.components||[args])if(/\.xsd$/i.test(f))fingerprints[f]=await digest(f)
   const {id}=await compute('submit',{name:m.name,projectId:m.projectId,projectFile:file,resultsDir,
     queue:true,cores:1,logMode:'merged',preflightWarnings:['核实电荷'],fingerprints,...args},data)
   const record=path.join(root,id)
   const queued=(await list()).find(j=>j.id===id)
   assert.equal(queued.status,'queued')
   assert.equal(queued.validity,'incomplete')
   await runJob(record,async()=>({
     async call(tool){
       if(tool==='ms_amorphous_cell')return {ok:true,jobId:'mock'}
       const outputDocument=path.join(queued.workDir,'result'+extension)
       fs.writeFileSync(outputDocument,'mock-'+id)
       return {ok:true,status:'completed',outputDocument,lengths:[10,10,10],atomCount:6}
     },close(){}
   }),async()=>{})
   const j=(await list()).find(j=>j.id===id)
   assert.equal(j.status,'completed',j.error)
   assert.equal(j.validity,'current',JSON.stringify(j.reviewReasons))
   const key='result/'+id+'/'+path.basename(j.outputDocument)
   paths.set(key,j.outputDocument)
   return {j,next:{key,hash:await digest(j.outputDocument),recipeStamp:j.recipeStamp}}
 }
 return {m,run,list,input,ref,data}
}

test('stored packing record links to a continued calculation, compares actual dependencies and detects changed outputs',async t=>{
 const {m,run,list,input,ref}=await fixture(t)
 const pack=await run({kind:'pack',module:'Forcite',quality:m.quality,forcefield:m.forcefield,boxLengths:m.box,
   components:[{inputDocument:input,count:2}],inputKeys:[ref.key],recipeStamp:recipeStamp(m)})
 m.input=pack.next
 m.settings['Forcite.Energy']={Quality:'Fine'}
 const energy=await run({kind:'compute',module:'Forcite',quality:m.quality,forcefield:m.forcefield,
   tasks:[{task:'Energy',settings:m.settings['Forcite.Energy']}],inputDocument:pack.j.outputDocument,inputKeys:[m.input.key],recipeStamp:m.input.recipeStamp})
 m.input=energy.next
 m.density=1.5
 m.settings['Forcite.Dynamics']={NumberOfSteps:40}
 const [a,b]=await list()
 assert.equal(a.id,energy.j.id)
 assert.deepEqual(a.upstreamIds,[b.id])
 assert.deepEqual(b.downstreamIds,[a.id])
 assert.equal(a.parameters.tasks[0].settings.Quality,'Fine')
 assert.equal(a.parameters.tasks[0].settings.CurrentForcefield,'COMPASSIII')
 assert.equal(b.inputs[0].count,2)
 assert.equal(b.atomCount,6)
 assert.equal(typeof b.elapsedSeconds,'number')
 assert.ok(b.warnings.includes('核实电荷'))
 assert.ok([a,b].every(j=>j.validity==='current'))
 assert.deepEqual(await list({...m,projectId:'test-b'}),[])
 m.components[0].count++
 assert.ok((await list()).every(j=>j.validity==='review'))
 m.components[0].count--
 m.settings['Forcite.Energy'].Quality='Medium'
 assert.deepEqual((await list()).map(j=>j.validity),['review','current'])
 m.settings['Forcite.Energy'].Quality='Fine'
 fs.writeFileSync(input,'altered')
 assert.ok((await list()).every(j=>j.validity==='review'))
 fs.writeFileSync(input,'<XSD>water</XSD>')
 assert.ok((await list()).every(j=>j.validity==='current'))
 fs.writeFileSync(b.outputDocument,'replaced')
 assert.ok((await list()).every(j=>j.validity==='review'))
 fs.unlinkSync(b.outputDocument)
 assert.match((await list())[1].reviewReasons.join(' '),/结果文件不可用/)
})

test('independent force checks track their actual model and force fields, ignoring unused recipe and setup',async t=>{
 const {m,run,list,input}=await fixture(t)
 const force=m.research.force={analysis:'Compare',source:input,forcefields:'COMPASSIII, Universal'}
 await run(researchArgs('force',force),'.csv')
 m.forcefield='Dreiding'
 m.box[1]=50
 m.components=[]
 force.threshold=100
 assert.equal((await list())[0].validity,'current')
 force.forcefields='pcff, Universal'
 assert.equal((await list())[0].validity,'review')
 force.forcefields='COMPASSIII, Universal'
 fs.writeFileSync(input,'replacement')
 assert.equal((await list())[0].validity,'review')
})

test('XTD and TRJ are both required and stale trajectory metadata is reported',async t=>{
 const {m,run,list,data}=await fixture(t)
 const source=path.join(data,'sample.xtd'),trj=path.join(data,'sample.trj')
 fs.writeFileSync(source,'header')
 fs.writeFileSync(trj,'time')
 const form=m.research.trajectory={analysis:'MSD',source}
 await run(researchArgs('trajectory',form),'.std')
 fs.appendFileSync(trj,'-more')
 assert.match((await list())[0].reviewReasons.join(' '),/轨迹已变化/)
 fs.unlinkSync(source)
 assert.equal((await list())[0].validity,'review')
})

test('trajectory provenance includes the header and data pair',async t=>{
 const {data}=await fixture(t)
 const {trajectoryStamp}=await import('../runtime/history.mjs')
 const xtd=path.join(data,'movie.xtd'),trj=path.join(data,'movie.trj')
 fs.writeFileSync(xtd,'xtd0')
 fs.writeFileSync(trj,'010')
 assert.deepEqual(trajectoryStamp(xtd).map(s=>s.size),[4,3])
 fs.writeFileSync(trj,'')
 assert.throws(()=>trajectoryStamp(xtd))
})

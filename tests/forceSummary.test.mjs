import {test} from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {forceSummary} from '../runtime/forceSummary.mjs'
import {runJob,compute} from '../runtime/compute.mjs'
import {projectHistory,recordSubmission} from '../runtime/history.mjs'

const compare='forcefield,atoms,potential_kcal_mol,RMS_force_kcal_mol_A,max_force_kcal_mol_A,max_atom_index'
const forces='forcefield,atom_index,element,Fx,Fy,Fz,magnitude_kcal_mol_A,threshold_kcal_mol_A,exceeds_threshold'
const scan='forcefield,atom_A,atom_B,distance_A,potential_kcal_mol,delta_from_start_kcal_mol'
const params={analysis:'Compare',forcefields:['COMPASSIII','Universal']}
const scanArgs={analysis:'Scan',forcefields:['pcff'],atomA:1,atomB:4,start:3,end:2,intervals:2}
const fixtureCsv=[compare,'COMPASSIII,8,-1.1e+1,3.25,12,4','Universal,8,0.2,1,2.5,2'].join('\r\n')

function fixture(t){
 const data=fs.mkdtempSync(path.join(os.tmpdir(),'mn-force-'))
 t.after(()=>{
   if(path.dirname(data)===os.tmpdir()&&path.basename(data).startsWith('mn-force-'))
     fs.rmSync(data,{recursive:true,force:true,maxRetries:4})
 })
 const file=path.join(data,'results.csv')
 const read=(csv,parameters=params)=>{
   fs.writeFileSync(file,csv)
   return forceSummary(file,parameters)
 }
 return {data,read,file}
}

test('Compare retains field order, units, energy, RMS force and peak index',async t=>{
 const {read}=fixture(t)
 const lines=await read('\uFEFF'+fixtureCsv+'\r\n')
 assert.equal(lines.length,2)
 assert.match(lines[0],/^COMPASSIII .*势能 -11 kcal\/mol，均方根受力 3.25 kcal\/mol\/Å，最大受力 12 kcal\/mol\/Å（原子 4）/)
 assert.match(lines[1],/^Universal .*势能 0.2 .*原子 2/)
})

test('Forces streams a report longer than the UI preview, groups atoms per field and excludes equality',async t=>{
 const {read}=fixture(t)
 const rows=[forces]
 for(const f of params.forcefields){
   for(let i=1;i<=4500;i++)rows.push(f+','+i+',C,3,4,0,5,5,0')
   rows.push(f+(f==='Universal'?',4501,H,0,0,1,1,5,0':',4501,O,-3,4,12,13,5,1'))
 }
 const lines=await read(rows.join('\r\n'),{...params,analysis:'Forces',threshold:5})
 assert.match(lines[0],/4501 个原子有 1 个受力超过 5 kcal\/mol\/Å，最大受力 13 .*原子 4501 O/)
 assert.match(lines[1],/4501 个原子有 0 个受力超过 5 .*最大受力 5 .*原子 1 C/)
})

test('Scan reports a sampled minimum in a descending scan and retains tied-point context',async t=>{
 const {read}=fixture(t)
 const rows=[scan,'pcff,1,4,3,2,0','pcff,1,4,2.5,-2,-4','pcff,1,4,2,-2,-4']
 const [line]=await read(rows.join('\n'),scanArgs)
 assert.match(line,/原子 1–4 的 3 个扫描采样点中，最低势能 -2 kcal\/mol，距离 2.5 Å/)
 assert.match(line,/2 个采样点并列.*较起点变化 -4 kcal\/mol/)
})

test('incomplete, contradictory, oversized or unknown CSV and I/O failures return only a review note',async t=>{
 const {read,file}=fixture(t)
 const warning=['结果数据未能核实，请核对原始 CSV。']
 assert.deepEqual(await forceSummary(file,params),warning)
 const perAtom={analysis:'Forces',forcefields:['cvff'],threshold:5}
 for(const [csv,p] of [
   ['field,value\nbad,1'],[compare],[fixtureCsv.slice(0,fixtureCsv.lastIndexOf('\r'))],
   [fixtureCsv.replace('Universal','COMPASSIII')],[fixtureCsv.replace('-1.1e+1','NaN')],
   [fixtureCsv.replace('12,4','12,9')],[fixtureCsv.replace('0.2','')],[fixtureCsv+'\n'+'a'.repeat(70000)],
   [forces+'\ncvff,1,C,1,2,2,3,5,1',perAtom],[forces+'\ncvff,1,C,1,2,2,4,5,0',perAtom],
   [forces+'\ncvff,2,C,1,2,2,3,5,0',perAtom],
   [scan+'\npcff,1,4,3,2,0\npcff,1,4,2.5,-2,-4',scanArgs],
   [scan+'\npcff,1,4,3,2,0\npcff,1,4,2.6,-2,-4\npcff,1,4,2,-2,-4',scanArgs]
 ])assert.deepEqual(await read(csv,p),warning)
})

test('worker persists the summary for project history and keeps completed status on an unfamiliar CSV',async t=>{
 for(const ok of [true,false]){
   const {data}=fixture(t)
   const id='b'.repeat(16),record=path.join(data,'compute',id),jobDir=path.join(data,'results')
   const workDir=path.join(jobDir,'raw'),outputDocument=path.join(workDir,'forcecheck.csv')
   const inputDocument=path.join(data,'input.xsd')
   fs.mkdirSync(record,{recursive:true})
   fs.mkdirSync(workDir,{recursive:true})
   fs.writeFileSync(inputDocument,'<XSD>input</XSD>')
   fs.writeFileSync(outputDocument,ok?fixtureCsv:'field,value\nfixture,1')
   const projectId='test',request={projectId,kind:'research',module:'force',name:'test',logMode:'merged',cores:1,resultsDir:data,
     parameters:params,components:[{inputDocument}],tasks:[{task:'Compare'}]}
   const status={id,projectId,kind:request.kind,module:request.module,task:'Compare',workDir,jobDir,submittedAt:new Date().toISOString()}
   fs.writeFileSync(path.join(record,'status.json'),JSON.stringify(status))
   fs.writeFileSync(path.join(workDir,'request.json'),JSON.stringify(request))
   await recordSubmission(record,request,request.components)
   await runJob(record,async()=>({
     async call(name){assert.equal(name,'ms_force_check');return {ok:true,outputDocument}},close(){}
   }))
   const [job]=await compute('jobs',{},data)
   assert.equal(job.status,'completed',job.error)
   const project={projectId,research:{force:{analysis:'Compare',source:inputDocument,forcefields:'COMPASSIII, Universal'}}}
   const [saved]=await projectHistory(data,{project})
   assert.deepEqual(saved.forceSummary,job.forceSummary)
   assert.match(saved.forceSummary[0],ok?/COMPASSIII .*势能 -11/:/核对原始 CSV/)
   assert.equal(fs.readFileSync(saved.outputDocument,'utf8'),fs.readFileSync(outputDocument,'utf8'))
 }
})

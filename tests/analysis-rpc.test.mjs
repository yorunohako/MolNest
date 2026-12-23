import {test} from 'node:test'
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import {join} from 'node:path'
import {createHash} from 'node:crypto'

const server=join(import.meta.dirname,'../runtime/server.mjs')
function setup(t){
 const tmp=fs.mkdtempDisposableSync(join(os.tmpdir(),'mn-contacts-rpc-'))
 t.after(()=>tmp.remove())
 const root=tmp.path, file=join(root,'sample.molp')
 const rpc=(method,params={})=>{
  const env={...process.env,LOCALAPPDATA:root,MS_INSTALL_ROOT:join(root,'none'),MS_MCP_WORK_ROOT:root}
  const result=JSON.parse(execFileSync(process.execPath,[server],{
   input:JSON.stringify({method,params:{file,...params}}),encoding:'utf8',windowsHide:true,env,timeout:15000
  }))
  if(!result.ok)throw Error(result.error)
  return result.data
 }
 const project={version:1,name:'Sample',components:[],input:null,boxMode:'length',box:[10,10,10],
  density:1,forcefield:'COMPASSIII',quality:'Medium',module:'Forcite',cores:1,
  choices:{Forcite:[],DMol3:[],CASTEP:[]},settings:{},logMode:'ask',
  molecule:{name:'',smiles:'',repeat:1,conformers:1,optimization:'none'}}
 return {project,root,rpc}
}

test('project RPC preserves optional measurements and incomplete edits alongside legacy bridges', t=>{
 const {project,rpc}=setup(t)
 project.segments={segments:[],bridges:[],cutoff:''}
 const {revision}=rpc('save',{project})
 assert.deepEqual(rpc('open').project.segments,project.segments)
 project.segments.stats=[{kind:'pair',a:1,b:2,cutoff:''},{kind:'bridge',center:3,left:'1-2',right:'4, 5',cutoff:3.1},{kind:'pair',a:'',b:'',cutoff:''}]
 const second=rpc('save',{project,revision})
 assert.deepEqual(rpc('open').project.segments,project.segments)
 project.segments.stats[0].kind='unknown'
 assert.throws(()=>rpc('save',{project,revision:second.revision}))
 assert.deepEqual(rpc('open').project,second.project)
})

test('recipe RPC validates selected groups against real library and rejects stale single and batch preflight',t=>{
 const {root,project,rpc}=setup(t)
 const lib=join(root,'MolNest','Library')
 fs.mkdirSync(lib,{recursive:true})
 const atom='<Atom3d ID="1" Components="Ar" XYZ=".1,.2,.3" UserID="1"/>'
 const xsd='<XSD>'+atom+'</XSD>', source=join(root,'sample.xtd')
 fs.writeFileSync(join(lib,'argon.xsd'),xsd)
 fs.writeFileSync(source,'<XSD>'+atom+'<SpaceGroup GroupName="P1" AVector="10,0,0" BVector="0,10,0" CVector="0,0,10"/><Trajectory Type="trj" End="2"/></XSD>')
 fs.writeFileSync(join(root,'sample.trj'),'simulated')
 const argon={key:'personal/argon.xsd',hash:createHash('sha256').update(xsd).digest('hex'),count:1}
 project.components=[argon]
 project.research={trajectory:{source,analysis:'MSD'}}
 const {choices,signature,warning}=rpc('recipeGroups',{project})
 assert.equal(choices[0]?.elementCounts.Ar,1,warning)
 const selected={analysis:'MSD',groupA:'Recipe',selectionA:JSON.stringify({...argon,signature,formula:'Ar',element:'Ar'})}
 project.research.trajectory={...selected,source}
 project.trajectoryPlan={active:0,items:[selected]}
 const saved=rpc('save',{project})
 assert.deepEqual(rpc('open').project.trajectoryPlan.items,[selected])
 fs.appendFileSync(join(root,'sample.trj'),'modified')
 for(const batch of [false,true]){
  assert.throws(()=>rpc('preflight',{kind:'research',module:'trajectory',batch,project:saved.project}),/轨迹已变化/)
 }
})
test('an implicit legacy set cannot become all atoms, and a mismatching active batch cannot run',async()=>{
 const {researchArgs,trajectoryBatchArgs}=await import('../runtime/research.mjs')
 for(const analysis of ['MSD','Diffusion','RDF','HydrogenBonds','Coordination']){
  assert.throws(()=>researchArgs('trajectory',{analysis,selectionA:'  ',selectionB:'  '}),/集合/)
  assert.doesNotThrow(()=>researchArgs('trajectory',{analysis,selectionA:'',selectionB:''}))
 }
 const item={analysis:'MSD',groupA:'Range',selectionA:'1-2'}
 const draft={research:{trajectory:{...item,source:'foo.xtd'}},trajectoryPlan:{active:0,items:[{analysis:'MSD'}]}}
 assert.throws(()=>trajectoryBatchArgs(draft),/当前分析/)
 for(const editor of [{source:'x.xtd'},{source:'x.xtd',analysis:''}]){
  assert.throws(()=>trajectoryBatchArgs({...draft,research:{trajectory:editor}}),/当前分析/)
 }
 draft.trajectoryPlan.items[0]=item
 assert.equal(trajectoryBatchArgs(draft).tasks[0].parameters.selectionA,'1-2')
})

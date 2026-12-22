import {test} from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {workflowSchema,flowRequest} from '../runtime/flowRequest.mjs'
import {trajectoryStamp} from '../runtime/history.mjs'
import {inspectModel} from '../runtime/preflight.mjs'
import {validate} from '../runtime/compute.mjs'

const sourceKey='personal/host.xsd'
const priorKey='result/0123456789abcdef/01-Dynamics.xtd'
const xsd=name=>'<XSD><Atom3d ID="1" Components="O" Name="'+name+'"/></XSD>'
const step=(id,source=null)=>({id,module:'Forcite',task:'Dynamics',settings:{Ensemble3D:'NVT'},source})
const project=steps=>({workflow:{auto:true,steps}})
const submit=(ids,sources)=>({kind:'workflow',ids,sources})

function fixture(t){
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'mn-request-'))
  t.after(()=>{
    if(path.dirname(root)===path.resolve(os.tmpdir())&&path.basename(root).startsWith('mn-request-'))
      fs.rmSync(root,{recursive:true,force:true,maxRetries:3})
  })
  const host=path.join(root,'host.xsd'),guest=path.join(root,'guest.xsd'),movie=path.join(root,'movie.xtd')
  fs.writeFileSync(host,xsd('host'))
  fs.writeFileSync(guest,xsd('guest'))
  fs.writeFileSync(movie,'trajectory')
  fs.writeFileSync(path.join(root,'movie.trj'),'frames')
  const hash=inspectModel(host).hash,stamp=trajectoryStamp(movie)
  const ctx={
    resolve(key){
      if(key===sourceKey)return host
      if(key==='builtin/guest.xsd')return guest
      if(key===priorKey)return movie
      throw Error('invalid key')
    },
    inspect:key=>inspectModel(ctx.resolve(key)),
    output:key=>{
      assert.equal(key,priorKey)
      return {key,type:'trajectory',step:1,stepId:'a',path:movie,trajectoryStamp:stamp}
    }
  }
  return {ctx,root,host,guest,movie,hash,stamp}
}

test('legacy projects and incomplete drafts load, duplicate IDs and unknown tasks or settings do not',()=>{
  assert.deepEqual(workflowSchema.parse(undefined),{auto:true,steps:[]})
  const draft=workflowSchema.parse({auto:false,steps:[step('mne1')]})
  assert.equal(draft.steps[0].source,null)
  assert.deepEqual(draft.steps[0].guests,[])
  for(const steps of [[step('a'),step('a')],[step('__proto__')],[{...step('a'),task:'no such task'}],
    [{...step('a'),settings:{oldName:true}}],[step('a',{step:'a',key:sourceKey})]])
    assert.throws(()=>workflowSchema.parse({auto:true,steps}))
})

test('the request uses project order and independent settings, deduplicating shared model and guest references',async t=>{
  const {ctx,root,host,guest,hash}=fixture(t)
  const m=project([
    {...step('a',{key:sourceKey,hash}),settings:{Ensemble3D:'NPT'}},
    step('skip'),step('b',{step:'a'}),
    {id:'ads',module:'Sorption',task:'FixedLoading',settings:{},source:{path:host},
      guests:[{inputDocument:guest,loading:3}]},
    step('guest',{key:'builtin/guest.xsd'})
  ])
  const p=submit(['guest','b','ads','a'],{
    a:{key:sourceKey},b:{step:'a'},ads:{path:host},guest:{key:'builtin/guest.xsd'}
  })
  const args=await flowRequest(m,p,ctx)
  assert.equal(args.kind,'workflow')
  assert.equal(args.module,'Workflow')
  assert.deepEqual(args.tasks.map(v=>v.id),['a','b','ads','guest'])
  assert.deepEqual(args.tasks.slice(0,2).map(v=>v.settings.Ensemble3D),['NPT','NVT'])
  assert.deepEqual(args.tasks.map(v=>v.source),[{input:0},{step:'a'},{input:0},{input:1}])
  assert.deepEqual(args.tasks[2].guests,[{input:1,loading:3}])
  assert.deepEqual(args.components,[{inputDocument:host},{inputDocument:guest}])
  assert.deepEqual(args.inputKeys,[sourceKey,'builtin/guest.xsd'])
  assert.equal(validate({...args,name:'test',logMode:'both',cores:1,resultsDir:root}),args.components)
})

test('a pinned previous step can be supplied by its own completed result outside this submission',async t=>{
  const {ctx,movie,stamp}=fixture(t)
  const analysis={id:'b',module:'Analysis',task:'MeanSquareDisplacement',source:{step:'a'},settings:{}}
  const m=project([step('a'),analysis])
  const p=submit(['b'],{b:{key:priorKey,trajectoryStamp:stamp}})
  const args=await flowRequest(m,p,ctx)
  assert.deepEqual(args.inputKeys,[priorKey])
  assert.deepEqual(args.components,[{inputDocument:movie}])
  assert.deepEqual(args.tasks[0].source,{input:0})
  await assert.rejects(flowRequest(m,p,{...ctx,output:key=>({...ctx.output(key),stepId:'other'})}))
  await assert.rejects(flowRequest(m,submit(['b'],{b:{path:movie}}),ctx))
  await assert.rejects(flowRequest(m,submit(['a','b'],{a:{key:sourceKey},b:{key:priorKey}}),ctx))
})

test('selection and source mismatches cannot silently change a saved manual choice',async t=>{
  const {ctx,host,guest,hash}=fixture(t)
  const m=project([step('a',{key:sourceKey,hash}),step('b',{step:'a'})])
  const a={key:sourceKey}
  for(const p of [submit([],{}),submit(['a','a'],{a}),submit(['missing'],{}),submit(['a'],{}),
    submit(['a'],{a:{path:host}}),submit(['a'],{a:{key:'builtin/guest.xsd'}}),
    submit(['a','b'],{a,b:{path:guest}}),submit(['b'],{b:{step:'a'}}),
    submit(['a'],{a:{...a,hash:'0'.repeat(64)}})])
    await assert.rejects(flowRequest(m,p,ctx))
  await assert.rejects(flowRequest(project([step('a'),step('b')]),
    submit(['b','a'],{a:{step:'b'},b:a}),ctx))
  await assert.rejects(flowRequest({workflow:{auto:false,steps:[step('a')]}},submit(['a'],{a}),ctx))
})

test('both saved and newly resolved inputs are bound to their model hash or trajectory pair stamp',async t=>{
  const {ctx,host,movie,hash,stamp}=fixture(t)
  const model={path:host,hash},trajectory={path:movie,trajectoryStamp:stamp}
  await flowRequest(project([step('a',model)]),submit(['a'],{a:{path:host}}),ctx)
  await flowRequest(project([step('a',trajectory)]),submit(['a'],{a:{path:movie}}),ctx)
  fs.writeFileSync(host,xsd('changed'))
  fs.writeFileSync(movie.slice(0,-4)+'.trj','edited frames')
  for(const ref of [model,{key:sourceKey,hash},trajectory,{key:priorKey,trajectoryStamp:stamp}]){
    const bare=ref.key?{key:ref.key}:{path:ref.path}
    await assert.rejects(flowRequest(project([step('a',ref)]),submit(['a'],{a:bare}),ctx),/变化|变更|更改/)
    await assert.rejects(flowRequest(project([step('a')]),submit(['a'],{a:ref}),ctx),/变化|变更|更改/)
  }
})

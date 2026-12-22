import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {compute,runJob,resultTarget} from '../runtime/compute.mjs'
import {researchArgs} from '../runtime/research.mjs'
import {digest} from '../runtime/queue.mjs'

const read=f=>JSON.parse(fs.readFileSync(f,'utf8'))
const write=(f,data)=>fs.writeFileSync(f,JSON.stringify(data))

// Keep the scheduler paused in an isolated queue. Only the injected MCP
// below ever handles the staged request; it never contacts Materials Studio.
async function fixture(t,logMode='both'){
  const parent=path.resolve(os.tmpdir())
  const root=fs.mkdtempSync(path.join(parent,'mn-batch-test-'))
  const old=process.env.MS_INSTALL_ROOT
  t.after(()=>{
    if(old===undefined)delete process.env.MS_INSTALL_ROOT
    else process.env.MS_INSTALL_ROOT=old
    if(path.dirname(root)===parent&&path.basename(root).startsWith('mn-batch-test-')&&!fs.lstatSync(root).isSymbolicLink())
      fs.rmSync(root,{recursive:true,force:true,maxRetries:5})
  })
  const fake=path.join(root,'stub')
  process.env.MS_INSTALL_ROOT=fake
  const bin=path.join(fake,'etc','Scripting','bin')
  fs.mkdirSync(bin,{recursive:true})
  fs.writeFileSync(path.join(bin,'RunMatScript.bat'),'@exit /b 1\r\n')
  const queue=path.join(root,'compute'),block='aaaaaaaaaaaaaaaa'
  fs.mkdirSync(path.join(queue,block),{recursive:true})
  write(path.join(queue,block,'status.json'),{id:block,status:'running',submittedAt:new Date().toISOString(),pid:process.pid})
  const source=path.join(root,'frames.xtd')
  fs.writeFileSync(source,'test model')
  fs.writeFileSync(path.join(root,'frames.trj'),'test frames')
  const tasks=['RDF','Coordination','HydrogenBonds'].flatMap(analysis=>
    ['2,7,12','4,9,14'].map(selectionA=>{
      const row={source,analysis,groupA:'Range',selectionA,groupB:analysis==='HydrogenBonds'?'Water':'WaterO',
        cutoff:10,binWidth:.1,hb:2.8,minAngle:142}
      return {task:analysis,parameters:researchArgs('trajectory',row).parameters}
    }))
  const request={name:'batch',kind:'research',module:'trajectory',batch:true,cores:1,queue:true,
    resultsDir:path.join(root,'Results'),components:[{inputDocument:source}],logMode,tasks}
  const {id}=await compute('submit',request,root)
  const record=path.join(queue,id),status=()=>read(path.join(record,'status.json'))
  const {workDir,jobDir}=status()
  const input=path.join(workDir,'source.xtd')
  const calls=[]
  const run=async (modify=()=>{})=>{
    await runJob(record,async()=>({
      async call(tool,args){
        calls.push({tool,args})
        const i=calls.length
        const dir=path.join(workDir,'ms','native-'+i)
        fs.mkdirSync(dir,{recursive:true})
        const out=path.join(dir,'result.std')
        fs.writeFileSync(out,'result '+i)
        fs.writeFileSync(path.join(dir,'trajectory.stp'),'project '+i)
        const result={ok:true,jobDir:dir,outputDocument:out,groupCounts:{A:3,B:args.groupB==='Water'?1080:360},
          ...(args.analysis==='Coordination'?{coordinationMethod:'framewise',frameCount:61}:{})}
        return modify(i,result)??result
      },
      close(){}
    }))
    return status()
  }
  return {root,record,request,source,tasks,jobDir,workDir,status,input,calls,run}
}

test('one queued record, six independent trajectory analyses with ordered results',async t=>{
  const {root,request,source,tasks,jobDir,workDir,status,input,calls,run}=await fixture(t)
  const queued=status()
  assert.equal(queued.status,'queued')
  assert.equal(queued.batch,true)
  assert.equal(queued.batchSource,source)
  assert.deepEqual(queued.batchTasks,tasks)
  assert.deepEqual(read(path.join(jobDir,'request.json')),request)
  assert.deepEqual(fs.readdirSync(workDir).filter(f=>/\.(xtd|trj)$/i.test(f)).sort(),['source.trj','source.xtd'])
  let whileRunning
  const done=await run(i=>{if(i===2)whileRunning=resultTarget(status(),'model',0)})
  assert.equal(done.status,'completed',done.error)
  assert.equal(done.outputDocument,undefined)
  assert.equal(done.lastOutput,undefined)
  assert.equal(whileRunning,done.steps[0].outputDocument)
  assert.equal((await compute('jobs',{},root)).filter(j=>j.batch).length,1)
  assert.equal(done.steps.length,6)
  assert.equal(calls.length,6)
  assert.equal(done.verification.length,6)
  assert.equal(new Set(done.steps.map(s=>s.outputDocument)).size,6)
  assert.equal(new Set(done.steps.map(s=>s.logPath)).size,6)
  for(const [i,s] of done.steps.entries()){
    assert.equal(s.status,'completed')
    assert.equal(s.step,i+1)
    assert.equal(s.inputDocument,input)
    assert.equal(done.verification[i].step,i+1)
    assert.deepEqual(s.parameters,tasks[i].parameters)
    assert.deepEqual(calls[i],{tool:'ms_trajectory_analysis',args:{...s.parameters,inputDocument:input,cores:1}})
    assert.equal(s.outputHash,await digest(s.outputDocument))
    assert.equal(fs.readFileSync(resultTarget(done,'model',i),'utf8'),'result '+(i+1))
    assert.equal(fs.readFileSync(resultTarget(done,'project',i),'utf8'),'project '+(i+1))
    assert.ok(fs.readFileSync(s.logPath,'utf8').includes(s.parameters.selectionA))
  }
  assert.match(done.steps[2].summary,/逐帧计数 · 61 帧/)
  assert.equal(done.steps[4].parameters.cutoff,2.8)
  assert.equal(done.steps[4].groupCounts.B,1080)
  assert.equal(fs.readFileSync(path.join(jobDir,'run.log'),'utf8').match(/ms_trajectory_analysis /g).length,6)
  for(const index of [undefined,-1,6,1.5,'0'])assert.throws(()=>resultTarget(done,'model',index))
})

test('one rejected analysis and an empty table do not discard or block other results',async t=>{
  const {calls,run}=await fixture(t,'merged')
  const j=await run((i,r)=>{
    if(i===2)return {ok:false,error:'invalid group',jobDir:r.jobDir}
    if(i===4)fs.truncateSync(r.outputDocument)
  })
  assert.equal(j.status,'failed')
  assert.equal(j.partial,true)
  assert.equal(calls.length,6)
  assert.deepEqual(j.steps.map(s=>s.status),['completed','failed','completed','failed','completed','completed'])
  assert.equal(j.steps[1].error,'invalid group')
  assert.match(j.steps[3].error,/\.std/)
  assert.equal(j.verification[3].step,4)
  assert.equal(j.steps[1].outputDocument,undefined)
  assert.match(fs.readFileSync(j.logPath,'utf8'),/invalid group/)
  assert.throws(()=>resultTarget(j,'model',1))
  assert.throws(()=>resultTarget(j,'model',3))
  assert.equal(resultTarget(j,'model',5),j.steps[5].outputDocument)
})

test('transport loss does not dispatch any further steps',async t=>{
  const {calls,run}=await fixture(t,'separate')
  const j=await run(i=>{if(i===2)throw Error('lost transport')})
  assert.equal(calls.length,2)
  assert.equal(j.status,'unknown')
  assert.equal(j.steps[1].status,'unknown')
  assert.equal(resultTarget(j,'model',0),j.steps[0].outputDocument)
})

test('stop between analyses preserves the completed table',async t=>{
  const {record,calls,run}=await fixture(t)
  const j=await run(i=>{if(i===1)fs.writeFileSync(path.join(record,'stop.request'),'stop')})
  assert.equal(j.status,'cancelled')
  assert.equal(calls.length,1)
  assert.equal(resultTarget(j,'model',0),j.steps[0].outputDocument)
})

test('an altered staged trajectory cannot be used by the next analysis',async t=>{
  const {workDir,calls,run}=await fixture(t)
  const j=await run(i=>{if(i===1)fs.appendFileSync(path.join(workDir,'source.trj'),'modified')})
  assert.equal(j.status,'failed')
  assert.match(j.error,/轨迹已变化/)
  assert.equal(calls.length,1)
})

test('a response outside its native directory stops the batch and never publishes that table',async t=>{
  const {calls,run}=await fixture(t)
  let first
  const j=await run((i,r)=>{
    if(i===1)first=r.outputDocument
    if(i===2)return {...r,outputDocument:first}
  })
  assert.equal(j.status,'failed')
  assert.equal(calls.length,2)
  assert.equal(j.steps[1].outputDocument,undefined)
  assert.throws(()=>resultTarget(j,'model',1))
})

test('real MCP stdio uses an offline runner for each staged item and continues past a missing completion marker',
  {skip:process.platform!=='win32'},async t=>{
    const {status,record,tasks,input,root}=await fixture(t)
    const fake=path.join(root,'stub')
    assert.equal(process.env.MS_INSTALL_ROOT,fake)
    assert.equal(status().installRoot,fake)
    const bat=path.join(fake,'etc','Scripting','bin','RunMatScript.bat')
    fs.writeFileSync(bat,[
      '@echo off',
      'if not "%1 %2 %3 %4"=="-project -np 1 trajectory" exit /b 2',
      'if not exist "trajectory.pl" exit /b 3',
      'if not exist "input.xtd" exit /b 4',
      'if not exist "input.trj" exit /b 5',
      'mkdir "trajectory_Files\\Documents"',
      '>trajectory.stp echo stub project',
      '>trajectory.pl.out echo MOLNEST_GROUP_A=3',
      'set GROUPB=360',
      'findstr /L /C:"HydrogenBonds" trajectory.json >nul && set GROUPB=1080',
      '>>trajectory.pl.out echo MOLNEST_GROUP_B=%GROUPB%',
      'findstr /L /C:"Coordination" trajectory.json >nul || goto ok',
      'findstr /L /C:"4,9,14" trajectory.json >nul && goto fail',
      '>>trajectory.pl.out echo COORDINATION_FRAMEWISE=61',
      ':ok',
      '>trajectory_Files\\Documents\\result.std echo stub table',
      '>>trajectory.pl.out echo TRAJECTORY_SAVED=1',
      'exit /b 0',
      ':fail',
      '>>trajectory.pl.out echo rejected by offline runner',
      'exit /b 0',''
    ].join('\r\n'),'ascii')
    await runJob(record)
    const j=status()
    assert.equal(j.status,'failed',j.error)
    assert.deepEqual(j.steps.map(s=>s.status),['completed','completed','completed','failed','completed','completed'],JSON.stringify(j.steps.map(s=>s.error)))
    assert.match(j.steps[3].error,/rejected by offline runner/)
    assert.match(j.steps[2].summary,/逐帧计数 · 61 帧/)
    assert.equal(j.steps[4].groupCounts.B,1080)
    assert.equal(new Set(j.steps.map(s=>s.nativeDir)).size,6)
    for(const [i,s] of j.steps.entries()){
      assert.deepEqual(read(path.join(s.nativeDir,'trajectory.json')),{...tasks[i].parameters,inputDocument:input,cores:1})
      assert.equal(fs.readFileSync(path.join(s.nativeDir,'input.xtd'),'utf8'),'test model')
      assert.equal(fs.readFileSync(path.join(s.nativeDir,'input.trj'),'utf8'),'test frames')
    }
  })

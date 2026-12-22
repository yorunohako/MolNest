import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { setTimeout as delay } from 'node:timers/promises'
import { compute, runJob, resultTarget } from '../runtime/compute.mjs'

const base = import.meta.dirname
const read = f => fs.readFileSync(f,'utf8')
const put = (p, o) => fs.writeFileSync(p,JSON.stringify(o))
function fixture(t) {
  const root = fs.mkdtempSync(path.join(base,'mock-'))
  t.after(() => {
    if (path.dirname(root) === base && path.basename(root).startsWith('mock-'))
      fs.rmSync(root,{recursive:true,force:true,maxRetries:5})
  })
  const resultsDir = path.join(root,'results')
  const inputDocument = path.join(root,'water.xsd')
  fs.writeFileSync(inputDocument,'<XSD>initial</XSD>')
  fs.mkdirSync(resultsDir)
  const common = {resultsDir, name:'水', logMode:'both', cores:2, quality:'Coarse', forcefield:'COMPASSIII'}
  const pack = {...common,kind:'pack',components:[{inputDocument,count:5}],boxLengths:[10,10,10]}
  const calc = {...common,kind:'compute',module:'Forcite',inputDocument,
    tasks:[{task:'GeometryOptimization',settings:{Quality:'Fine'}},{task:'Dynamics'}]}
  return {root,resultsDir,pack,calc}
}

test('reject invalid submissions before starting any worker',async t => {
  const {root,pack,calc} = fixture(t)
  for (const p of [
    {...pack,targetDensity:1}, {...pack,boxLengths:[1,0,1]}, {...pack,components:pack.components.concat(pack.components)},
    {...pack,components:[{...pack.components[0],count:1.5}]},
    {...calc,tasks:[{task:'Energy();'}]}, {...calc,tasks:[{task:'Energy',settings:{bad:{}}}]},
    {...calc,module:'DMol3'}, {...calc,cores:0}, {...pack,cores:0}, {...pack,cores:1.5}, {...pack,cores:257}
  ]) await assert.rejects(compute('submit',p,root))
  assert.deepEqual(await compute('jobs',{},root),[])
})

test('pack polls to completion, stores native count and lengths',async t => {
  const {root,pack,resultsDir} = fixture(t)
  delete pack.boxLengths
  pack.targetDensity = 0.98
  put(path.join(root,'request.json'),pack)
  put(path.join(root,'status.json'),{jobDir:resultsDir})
  const calls = []
  const outputDocument = path.join(root,'packed.xsd')
  fs.writeFileSync(outputDocument,'<XSD>packed</XSD>')
  await runJob(root,async ()=>({
    async call(name,args) {
      calls.push([name,args])
      if (calls.length === 1) return {ok:true,jobId:'abc'}
      if (calls.length === 2) return {status:'running',stage:'Initializing'}
      return {ok:true,status:'completed',atomCount:15,lengths:[6,6,6],outputDocument}
    }, close(){}
  }),async ()=>{})
  const job = JSON.parse(read(path.join(root,'status.json')))
  assert.equal(job.status,'completed')
  assert.deepEqual(calls.map(c=>c[0]),['ms_amorphous_cell','ms_amorphous_cell_status','ms_amorphous_cell_status'])
  assert.equal(calls[0][1].background,true)
  assert.equal(calls[0][1].cores,2)
  assert.equal(calls[0][1].targetDensity,0.98)
  assert.deepEqual(calls[1][1],{jobId:'abc'})
  assert.equal(job.atomCount,15)
  assert.equal(job.moleculeCount,5)
  assert.deepEqual(job.lengths,[6,6,6])
  assert.match(read(job.logPath),/Initializing/)
})

test('failed or interrupted calls never start a dependent step',async t => {
  for (const status of ['failed','unknown']) {
    const {root,calc,resultsDir} = fixture(t)
    put(path.join(root,'request.json'),{...calc,module:'CASTEP',logMode:'separate'})
    put(path.join(root,'status.json'),{jobDir:resultsDir})
    let calls = 0
    await runJob(root,async ()=>({
      async call(name,args) {
        calls++
        assert.equal(name,'ms_castep')
        assert.equal(args.settings.CurrentForcefield,undefined)
        if (status === 'unknown') throw Error('Transport lost')
        return {ok:false,error:'License unavailable'}
      },close(){}
    }))
    const job = JSON.parse(read(path.join(root,'status.json')))
    assert.equal(job.status,status)
    assert.equal(calls,1)
    assert.match(read(job.logPath),/License unavailable|Transport lost/)
    assert.equal(fs.existsSync(path.join(resultsDir,'run.log')),false)
  }
})

test('detached client and real MCP stdio use an offline native stub after submitter exits',
  {skip:process.platform!=='win32'},async t => {
  const {root,calc,pack} = fixture(t)
  const installRoot = path.join(root,'Fake MS')
  const bin = path.join(installRoot,'etc','Scripting','bin')
  fs.mkdirSync(bin,{recursive:true})
  // No MS tools, software, GUI or license are used. Simulate RunMatScript -project -np N script.
  fs.writeFileSync(path.join(bin,'RunMatScript.bat'),[
    '@echo off',
    'if not "%1"=="-project" exit /b 3',
    'if not exist "%4.pl" exit /b 4',
    'mkdir "%4_Files\\Documents"',
    '> "%4.stp" echo native project',
    '> "%4_Files\\Documents\\movie.xtd" echo trajectory',
    '> "%4_Files\\Documents\\movie.trj" echo frames',
    'if "%4"=="pack" goto pack',
    'if not exist "input.xsd" exit /b 5',
    'copy input.xsd "%4_Files\\Documents\\result.xsd" >nul',
    'echo %4>>"%4_Files\\Documents\\result.xsd"',
    '>"%4.pl.out" echo MOLNEST_SAVED=1',
    '>>"%4.pl.out" echo MOLNEST_CONVERGED=%CONVERGED%',
    '>report.txt echo Test Forcite report',
    '>report.outmol echo Test DMol3 report',
    '>report.castep echo Test CASTEP report',
    'exit /b 0',
    ':pack',
    'if not "%2"=="-np" exit /b 5',
    'if not "%3"=="2" exit /b 6',
    'if not exist component1.xsd exit /b 7',
    'echo AVector="10,0,0" BVector="0,10,0" CVector="0,0,10">"pack_Files\\Documents\\packed.xsd"',
    '>pack.pl.out echo PACKED_ATOMS=15',
    'exit /b 0',''
  ].join('\r\n'),'ascii')
  const submit = params => {
    const script = 'import {compute} from "./runtime/compute.mjs"; const [p,dir]=JSON.parse(process.env.FIXTURE); try { console.log(JSON.stringify(await compute("submit",p,dir))) } catch(e){ console.log(JSON.stringify({error:e.message})) }'
    return JSON.parse(execFileSync(process.execPath,['--input-type=module','-e',script],{
      cwd:path.dirname(base),encoding:'utf8',windowsHide:true,
      env:{...process.env,MS_INSTALL_ROOT:installRoot,CONVERGED:params.name==="failure"?"0":"1",FIXTURE:JSON.stringify([params,root])}
    }))
  }
  const castep = {...calc,module:'CASTEP',logMode:'merged',tasks:[{task:'GeometryOptimization'},{task:'Frequency'}]}
  const dmol = {...calc,module:'DMol3',tasks:[{task:'GeometryOptimization',settings:{Charge:-1,Quality:'Fine'}}]}
  for (const params of [calc,castep,dmol,{...calc,name:"failure"},pack]) {
    const {id,error}=submit(params)
    assert.ok(id,error)
    if (params.kind==='pack') assert.match(submit(calc).error,/已有 MolNest 任务/)
    let job
    for(let i=0;i<(params.kind==="compute"?2000:200);i++){
      ;[job] = await compute('jobs',{},root)
      if (!['submitted','running'].includes(job.status)) break
      await delay(params.kind === "compute" ? 10 : 100)
    }
    assert.equal(job.id,id)
    assert.equal(job.cores,params.cores)
    assert.equal(path.dirname(job.jobDir),params.resultsDir)
    assert.match(path.basename(job.jobDir),/^\d{3}_/)
    assert.equal(job.workDir,path.join(job.jobDir,'Raw'))
    assert.equal(resultTarget(job,'folder'),job.jobDir)
    assert.equal(resultTarget(job,'raw'),job.workDir)
    assert(job.nativeDir.startsWith(job.workDir+path.sep))
    if (params.name === 'failure') {
      assert.equal(job.status,'failed')
      assert.equal(job.step,1)
      assert.match(job.error,/未收敛/)
      assert.match(read(job.logPath),/MOLNEST_CONVERGED=0/)
      assert.equal(fs.existsSync(path.join(job.jobDir,'02-Dynamics.xsd')),false)
      continue
    }
    assert.equal(job.status,'completed',JSON.stringify(job)+' worker '+read(path.join(job.workDir,'worker.log')))
    assert.equal(resultTarget(job,'model'),job.outputDocument)
    assert.equal(job.projects.length,params.tasks?.length||1)
    assert.throws(()=>resultTarget(job,'project',99))
    assert.throws(()=>resultTarget({...job,outputDocument:params.inputDocument||pack.components[0].inputDocument},'model'))
    const stp=resultTarget(job,'project',0)
    assert.match(read(stp),/native project/)
    for(const ext of ['xtd','trj'])assert(fs.existsSync(path.join(stp.slice(0,-4)+'_Files','Documents','movie.'+ext)))
    if (params.module === 'DMol3') {
      assert.match(read(path.join(job.jobDir,'01-GeometryOptimization.outmol')),/Test DMol3/)
      assert.match(read(job.outputDocument),/dmol3_GeometryOptimization/)
      const source = read(path.join(job.nativeDir,'dmol3_GeometryOptimization.pl'))
      assert.match(source,/Modules->DMol3->GeometryOptimization->Run/)
      assert.match(source,/"Charge" => -1/)
      assert.match(source,/"GeometryOptimizationQuality" => "Fine"/)
      assert.doesNotMatch(source,/CurrentForcefield|ChangeSettings|SaveAs/)
      assert.match(read(job.logPath),/模拟测试/)
    }else if(params.module==='CASTEP'){
      assert.match(read(job.outputDocument),/initial[\s\S]*castep_GeometryOptimization[\s\S]*castep_Frequency/)
      assert.match(read(job.logPath),/CalculatePhononDOS/)
      assert.deepEqual(fs.readdirSync(job.jobDir).filter(n=>n.endsWith('.log')),['run.log'])
    }else if(params.kind==='compute'){
      assert.match(read(job.outputDocument),/initial[\s\S]*forcite_GeometryOptimization[\s\S]*forcite_Dynamics/)
      assert.match(read(job.logPath),/GeometryOptimization[\s\S]*Dynamics/)
      const ms = path.join(job.workDir,'ms')
      const first = fs.readdirSync(ms).find(name=>name.includes('forcite_GeometryOptimization'))
      const script = read(path.join(ms,first,'forcite_GeometryOptimization.pl'))
      assert.match(script,/"Quality" => "Fine"/)
      assert.match(script,/"CurrentForcefield" => "COMPASSIII"/)
      assert.match(read(job.logPath),/"-np",\s*"2"/)
      assert.equal(read(calc.inputDocument),'<XSD>initial</XSD>')
    }else{
      assert.equal(job.atomCount,15)
      assert.deepEqual(job.lengths,[10,10,10])
    }
  }
})


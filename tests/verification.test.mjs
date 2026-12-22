import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,writeFileSync,readFileSync,mkdirSync,rmSync} from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import vm from 'node:vm'
import {verifyStep} from '../runtime/verification.mjs'
import {buildForciteEnergyScript} from '../runtime/MS-MCP/src/materialsScript.js'
import {observationScript,convergenceError} from '../runtime/MS-MCP/src/observations.js'

function run(t,task,lines,opts={}){
 const dir=mkdtempSync(path.join(os.tmpdir(),'MN-ver-')),jobDir=path.join(dir,'work')
 t.after(()=>rmSync(dir,{recursive:true,force:true,maxRetries:3}))
 const stem=opts.official?'official':opts.pack?'pack':'forcite_'+task
 const docs=path.join(jobDir,stem+'_Files','Documents')
 mkdirSync(docs,{recursive:true})
 writeFileSync(path.join(jobDir,stem+'.pl.out'),lines.join('\r\n')+'\r\n')
 if(opts.report)writeFileSync(path.join(jobDir,'report.txt'),opts.report)
 if(opts.projectReport)writeFileSync(path.join(docs,'report.txt'),opts.projectReport)
 if(opts.status)writeFileSync(path.join(docs,'Status.txt'),opts.status)
 if(opts.chart)writeFileSync(path.join(docs,'graph.xcd'),opts.chart)
 const request=opts.pack?{kind:'pack',components:[{count:64}],targetDensity:.982}:{kind:opts.official?'official':'compute',module:'Forcite'}
 const result={ok:!opts.failed,jobDir}
 const dest=opts.external?path.join(dir,'结果'):dir
 if(opts.external)mkdirSync(dest)
 const v=verifyStep({request,result,task,settings:opts.settings,dir:dest,workDir:opts.external?jobDir:undefined,base:'01-'+task})
 assert.equal(JSON.parse(readFileSync(path.join(dest,v.report.file))).name,v.report.name)
 return v
}
function view(v){
 const esc=s=>String(s).replaceAll('<','&lt;')
 return vm.runInNewContext(readFileSync('ui/verification.js','utf8')+'\nverificationView(job)',{esc,job:{verification:[v.report]}})
}
test('both geometry paths require positive convergence, retain returned observations on failure',t=>{
 for(const official of [true,false]){
   for(const marker of ['0','1','unknown']){
     const v=run(t,'GeometryOptimization',['MOLNEST_CONVERGED='+marker],{official})
     assert.equal(!!v.block,marker!=='1')
     assert.equal(!!convergenceError('GeometryOptimization','MOLNEST_CONVERGED='+marker),!!v.block)
   }
   const v=run(t,'GeometryOptimization',['MN_GEOMETRY_FRAMES=10,1,2','MOLNEST_CONVERGED=0'],{official,failed:true,
    chart:'<SERIES_2D Name="Grad. Norm"><POINT_2D XY="0,3.1"/><POINT_2D XY="2,0.21"/></SERIES_2D><CARTESIAN_AXES_2D YLabel="Convergence (log10)" XLabel="Step"/>'})
   assert.match(view(v),/1 帧未收敛/)
   assert.match(view(v),/Convergence \(log10\)/)
   assert.match(view(v),/未成功/)
 }
})
test('trajectory time and final frame are observations, not invented completed steps',t=>{
 const sample=['MN_FRAMES=101','MN_FRAME=1,1,0.0005,289,-234,-237,0.003,0.982','MN_FRAME=101,6,0.0005,299,-333,-339,-0.41,0.982']
 for(const official of [true,false]){
  const v=run(t,'Dynamics',sample,{official,settings:{NumberOfSteps:10000,TimeStep:0.5,Temperature:298},report:'Ensemble : NVT\nNumber of steps : 10000\nForcefield : <img>\n'})
  const values=Object.fromEntries(v.report.rows.map(([k,w,a])=>[k,[w,a]]))
  assert.deepEqual(values['运行步数'],['10000','未确认'])
  assert.deepEqual(values['步长'],['0.5','0.5'])
  assert.deepEqual(values['计划时长 / 轨迹跨度'],['5','5'])
  assert.equal(v.report.plots.length,5)
  assert.doesNotMatch(view(v),/<img>/)
  assert.match(view(v),/<polyline/)
  assert.equal(v.block,'')
 }
 assert.match(run(t,'Dynamics',sample,{settings:{NumberOfSteps:10000},report:'Steps completed : 900'}).block,/不一致/)
})
test('pack molecule request is never treated as a measured value',t=>{
 const v=run(t,'AmorphousCell',['MN_EXPECTED_ATOMS=192','MN_ACTUAL_ATOMS=192','MN_DENSITY=0.982'],{pack:true})
 assert.deepEqual(v.report.rows[1].slice(1,3),['64','未确认'])
 assert.deepEqual(v.report.rows[2].slice(1,3),['0.982','0.982'])
 assert.match(run(t,'AmorphousCell',['MN_EXPECTED_ATOMS=192','MN_ACTUAL_ATOMS=189'],{pack:true}).block,/不符/)
})
test('both calculation scripts collect from the current MS result',()=>{
 const script=buildForciteEnergyScript({task:'Dynamics',settings:{}})
 assert.equal(script.match(/->Run\(/g).length,1)
 assert(script.includes('->FrameEnergy'))
 assert(observationScript('GeometryOptimization','$result',true).includes('MN_GEOMETRY_FRAMES='))
})

test('official Forcite report may live under Documents, independent of where the verification is archived',t=>{
 for(const external of [false,true]){
   const opts={external,official:true,projectReport:'Maximum number of iterations : 5000\r\nForcefield : COMPASSIII (Version 1.2)\r\n',
     settings:{CurrentForcefield:'COMPASSIII',MaxIterations:5000},status:'Iteration: 4325\r\n'}
   const v=run(t,'GeometryOptimization',['MOLNEST_CONVERGED=1','MN_POTENTIAL=-10'],opts)
   assert.equal(v.block,'')
   assert.equal(v.report.rows.find(([k])=>k==='力场')[2],'COMPASSIII (Version 1.2)')
   assert.equal(v.report.rows.find(([k])=>k.startsWith('迭代上限'))[2],'未确认')
   assert.equal(v.summary,'1 项未确认')
   const direct=run(t,'GeometryOptimization',['MOLNEST_CONVERGED=1','MN_POTENTIAL=-10'],
     {...opts,report:'Number of iterations performed : 55\r\nForcefield : Universal\r\n'})
   assert.equal(direct.report.rows.find(([k])=>k==='力场')[2],'Universal')
   assert.equal(direct.report.rows.find(([k])=>k.startsWith('迭代上限'))[2],'55')
 }
})

test('contradictory geometry observations cannot be shown as a converged step',t=>{
 for(const extra of ['MOLNEST_CONVERGED=0','MOLNEST_CONVERGED=1','MN_GEOMETRY_FRAMES=10,1,0','MN_GEOMETRY_FRAMES=10,0,1']){
   const v=run(t,'GeometryOptimization',['MOLNEST_CONVERGED=1',extra],{official:true})
   assert.ok(v.block,extra)
   assert.notEqual(v.report.rows.find(r=>r[0]==='几何收敛')[2],'已收敛')
 }
})

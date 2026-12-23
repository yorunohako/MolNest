import {test} from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {liveProgress} from '../runtime/liveProgress.mjs'

const file=path.join
function put(f,s){
 fs.mkdirSync(path.dirname(f),{recursive:true})
 fs.writeFileSync(f,typeof s==='string'?s:JSON.stringify(s))
 return f
}
function fixture(t,{id='a'.repeat(16),kind='official',module='Forcite',external=false,task='GeometryOptimization'}={}){
 const base=fs.mkdtempSync(file(import.meta.dirname,'.live-progress-'))
 t.after(()=>fs.rmSync(base,{recursive:true,force:true,maxRetries:3}))
 const root=file(base,'compute'),record=file(root,id,'status.json')
 const jobDir=file(base,'demo_Results','001_'+task)
 const workDir=external?file(base,'MolNest_Work',id):file(jobDir,'Raw')
 if(external)put(file(jobDir,'MS-workdir.txt'),workDir+'\r\n')
 const stem=kind==='compute'?module.toLowerCase()+'_'+task:'official'
 const native=file(workDir,'ms','2026-01-01T01-02-04-000Z_'+stem+'_123abc')
 const docs=file(native,stem+'_Files','Documents'),log=file(native,stem+'.pl.out')
 const startedAt='2026-01-01T01:02:03.000Z'
 const step={step:1,task,status:'running',startedAt,...(kind==='workflow'&&{module})}
 const job={id,kind,module,task,jobDir,workDir,submittedAt:startedAt,startedAt,stage:'运行中',status:'running',
   step:1,totalSteps:1,steps:[step]}
 const save=()=>put(record,job)
 const query=(p={})=>liveProgress(root,{id,...p})
 save()
 return {id,base,root,record,native,docs,log,job,step,save,query}
}
const axes='<CARTESIAN_AXES_2D XLabel="Step" YLabel="Convergence (log10)"/>'
const begin='<SERIES_2D Name="Grad. Norm">'
const point=(x,y)=>'<POINT_2D XY="'+x+','+y+'"/>'
const chart=(...points)=>begin+points.map(p=>point(...p)).join('')+'</SERIES_2D>'+axes

test('Forcite snapshots and partial chart writes are observations, not completion counts or inferred convergence',t=>{
 const {query,docs,log,job,record}=fixture(t)
 const before=fs.readFileSync(record)
 assert.deepEqual(query().series,[])
 put(file(docs,'Status.txt'),'Iteration: 4325\r\nIteration: 43')
 put(file(docs,'report.txt'),'Maximum number of iterations : 5000\n')
 put(log,'MN_POTENTIAL=-100\n')
 const wait=query()
 assert.equal(wait.iteration,4325)
 assert.equal(wait.converged,null)
 assert.deepEqual(wait.series,[])
 const f=put(file(docs,'input1 Convergence.xcd'),axes+begin+point(0,3.1)+'<POINT_2D XY="2,0.')
 assert.deepEqual(query().series[0].points,[[0,3.1]])
 fs.appendFileSync(f,'21"/>')
 const now=query()
 assert.equal(now.updatedAt,new Date(Math.max(...[f,file(docs,'Status.txt')].map(p=>fs.statSync(p).mtimeMs))).toISOString())
 assert.equal(now.id,job.id)
 assert.equal(now.series[0].xLabel,'Step')
 assert.match(now.series[0].unit,/log10/)
 assert.deepEqual(now.series[0].points,[[0,3.1],[2,.21]])
 assert.deepEqual(query({mini:true}).series[0].points,[[2,.21]])
 assert.deepEqual(fs.readFileSync(record),before)
 assert.ok(!JSON.stringify(now).includes('input1'))
})

test('an earlier-sorting XCD cannot redirect a selected curve during refresh',t=>{
 const {query,docs}=fixture(t)
 const row=(label,y)=>'<SERIES_2D Name="'+label+'">'+point(1,y)+'</SERIES_2D>'
 const energy=put(file(docs,'sample Energies.xcd'),axes+row('Energy',-10))
 const temp=put(file(docs,'sample Temperature.xcd'),axes+row('Temperature',300))
 const selected=query().series.find(s=>s.label==='Temperature').key
 put(file(docs,'sample Convergence.xcd'),chart([1,8]))
 put(temp,axes+row('Other',4)+'<SERIES_2D Name="Temperature">'+point(1,300)+point(2,301))
 const updated=query().series.find(s=>s.key===selected)
 assert.equal(updated?.label,'Temperature')
 assert.deepEqual(updated.points,[[1,300],[2,301]])
 fs.unlinkSync(energy)
 assert.deepEqual(query({mini:true}).series.find(s=>s.key===selected)?.points,[[2,301]])
})

test('same-name series remain distinct within and across charts without exposing file names',t=>{
 const {query,docs}=fixture(t)
 const duplicate=y=>begin+point(0,y)+'</SERIES_2D>'
 const f=put(file(docs,'private1.xcd'),axes+duplicate(7)+duplicate(8))
 put(file(docs,'private2.xcd'),axes+duplicate(9))
 const before=query().series
 assert.equal(new Set(before.map(r=>r.key)).size,3)
 assert.ok(!JSON.stringify(before).includes('private'))
 put(f,axes+'<SERIES_2D Name="New">'+point(0,1)+'</SERIES_2D>'+duplicate(7)+duplicate(8))
 const next=query().series
 for(const s of before)assert.deepEqual(next.find(r=>r.key===s.key)?.points,s.points)
})

test('re-read after restart, invalid point, replacement or truncation never joins separate runs',t=>{
 const {query,docs}=fixture(t,{kind:'compute',external:true})
 const f=put(file(docs,'graph.xcd'),chart([0,5],[9,2],[0,3],[2,'-1.5D-03']))
 assert.deepEqual(query().series[0].points,[[0,3],[2,-.0015]])
 put(f,chart([0,5],[2,'NaN'],[3,'1e999'],[4,3],[4,2]))
 assert.deepEqual(query().series[0].points,[[4,2]])
 put(f,'')
 assert.equal(query().updatedAt,null)
 assert.deepEqual(query().series,[])
 put(f,chart([0,0]))
 assert.deepEqual(query().series[0].points,[[0,0]])
})

test('the current workflow step owns a unique MS invocation, even between repeated tasks',t=>{
 const {query,docs,job,step,save,native}=fixture(t,{kind:'workflow'})
 put(file(docs,'graph.xcd'),chart([0,1],[1,2]))
 step.status='completed'
 step.nativeDir=job.nativeDir=native
 job.step=job.totalSteps=2
 job.steps.push({step:2,task:step.task,module:'Forcite',startedAt:'2026-01-01T01:02:05Z',status:'running'})
 save()
 assert.deepEqual(query().series,[])
 const sub=(sec,value)=>{
   const dir=file(job.workDir,'ms','2026-01-01T01-02-0'+sec+'-000Z_official_112233')
   put(file(dir,'official_Files','Documents','graph.xcd'),chart([0,value]))
   return dir
 }
 sub(3,99)
 const current=sub(6,7)
 assert.deepEqual(query().series[0].points,[[0,7]])
 sub(7,8)
 assert.deepEqual(query().series,[])
 job.steps[1].nativeDir=current
 save()
 assert.deepEqual(query().series[0].points,[[0,7]])
})

test('geometry only uses an unambiguous script marker, preserving non-convergence in a failed job',t=>{
 const {query,job,step,native,save,log}=fixture(t)
 put(log,'MOLNEST_CONVERGED=1\n')
 assert.equal(query().converged,null)
 fs.appendFileSync(log,'OFFICIAL_OK=1\n')
 assert.equal(query().converged,true)
 job.status=step.status='failed'
 step.nativeDir=native
 save()
 put(log,'MOLNEST_CONVERGED=0\r\n')
 assert.equal(query().converged,false)
 job.status=step.status='completed'
 save()
 for(const marker of ['MOLNEST_CONVERGED=1','MOLNEST_CONVERGED=1\nMOLNEST_CONVERGED=0\n',
   'MN_GEOMETRY_FRAMES=10,1,0\nMOLNEST_CONVERGED=1\n','MOLNEST_CONVERGED=unknown\n']){
   put(log,marker)
   assert.equal(query().converged,null)
 }
 put(log,'MOLNEST_CONVERGED=1\r\nOFFICIAL_OK=1\r\n')
 assert.equal(query().converged,true)
})

const head='SCF loop Energy Fermi Energy Energy gain Timer <-- SCF\n'
const scf=head+'Initial -10.2 0.3 0.4 <-- SCF\n1 -11.3 0.2 -1.1 1.4 <-- SCF\n'
const geo=(i,h)=>'BFGS: finished iteration '+i+' with enthalpy= '+h+' eV\n'
test('CASTEP separates SCF blocks and geometry restarts, keeps force units and skips a torn last line',t=>{
 const {query,docs}=fixture(t,{kind:'compute',module:'CASTEP'})
 const f=put(file(docs,'input.castep'),geo(1,-1)+geo(2,-2)+scf+geo(1,-12)+
   '| |F|max | 0.18D+00 | 0.1 | eV/A | No |\n'+head+'Initial -13 2 0 <-- SCF\n1 -14 2 -1 1 <-- SCF')
 const series=query().series
 const get=key=>series.find(r=>r.key===key)
 assert.deepEqual(get('scfEnergy').points,[[0,-13]])
 assert.deepEqual(get('enthalpy').points,[[1,-12]])
 assert.deepEqual(get('maxForce').points,[[1,.18]])
 assert.equal(get('maxForce').unit,'eV/Å')
 fs.appendFileSync(f,'\n')
 assert.deepEqual(query().series.find(r=>r.key==='scfEnergy').points,[[0,-13],[1,-14]])
 fs.appendFileSync(f,geo(2,-13)+'| |F|max | 0.')
 assert.deepEqual(query().series.find(r=>r.key==='maxForce').points,[[1,.18]])
 fs.appendFileSync(f,'025 | 0.1 | eV/A | Yes |\n')
 assert.deepEqual(query().series.find(r=>r.key==='maxForce').points,[[1,.18],[2,.025]])
 put(f,scf+head)
 assert.deepEqual(query().series,[])
})

test('unsupported, queued, ambiguous and large reports never supply unrelated evidence',t=>{
 const {query,docs,job,step,save,native}=fixture(t,{kind:'compute',module:'CASTEP',task:'Energy'})
 put(file(docs,'a.castep'),scf)
 put(file(docs,'b.castep'),scf)
 assert.deepEqual(query().series,[])
 put(file(native,'report.castep'),'x'.repeat(700000)+'\n'+scf)
 const partial=query({mini:true})
 assert.equal(partial.truncated,true)
 assert.deepEqual(partial.series[0].points,[[1,-11.3]])
 job.kind='research'
 save()
 assert.deepEqual(query().series,[])
 job.kind='compute'
 job.status=step.status='queued'
 step.nativeDir=native
 save()
 assert.deepEqual(query().series,[])
})

test('only the requested local ID is observed and linked or mismatched locations cannot redirect reads',t=>{
 const {query,docs,job,step,save,native,record,root}=fixture(t)
 const other=fixture(t,{id:'b'.repeat(16)})
 put(file(other.docs,'graph.xcd'),chart([1,177]))
 assert.throws(()=>liveProgress(root,{id:'../../123'}))
 assert.throws(()=>query({path:other.docs}))
 assert.throws(()=>query({id:[job.id]}))
 assert.throws(()=>query({mini:'false'}))
 put(record,other.job)
 assert.throws(()=>query())
 step.nativeDir=other.native
 save()
 assert.deepEqual(query().series,[])
 step.nativeDir=native
 save()
 fs.mkdirSync(path.dirname(docs),{recursive:true})
 fs.symlinkSync(other.docs,docs,'junction')
 assert.deepEqual(query().series,[])
 fs.unlinkSync(docs)
 fs.mkdirSync(docs)
 fs.linkSync(file(other.docs,'graph.xcd'),file(docs,'graph.xcd'))
 assert.deepEqual(query().series,[])
 fs.unlinkSync(file(docs,'graph.xcd'))
 job.workDir=other.job.workDir
 save()
 assert.deepEqual(query().series,[])
 assert.deepEqual(other.query().series[0].points,[[1,177]])
})

test('bounded previews keep the latest complete point and report skipped charts',t=>{
 const {query,docs}=fixture(t)
 const f=put(file(docs,'graph.xcd'),chart(...Array.from({length:6000},(_,x)=>[x,Math.sin(x)])))
 const r=query()
 assert.equal(r.truncated,true)
 assert.ok(r.series[0].points.length<=256)
 assert.deepEqual(r.series[0].points.at(-1),[5999,Math.sin(5999)])
 fs.truncateSync(f,16*1024*1024)
 assert.deepEqual(query().series,[])
 assert.equal(query().truncated,true)
})

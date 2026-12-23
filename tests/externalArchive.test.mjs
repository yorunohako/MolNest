import {test} from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {join,dirname} from 'node:path'
import {tmpdir} from 'node:os'
import {scanArchive} from '../runtime/externalArchive.mjs'

function fixture(t){
 const dir=fs.mkdtempSync(join(tmpdir(),'mn-archive-'))
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}))
 function write(name,value='x'){
   const f=join(dir,name)
   fs.mkdirSync(dirname(f),{recursive:true})
   fs.writeFileSync(f,typeof value==='string'?value:JSON.stringify(value))
   return f
 }
 return {dir,write}
}
const job='2025-02-03T01-02-03-444Z_official_a1b2c3'
const job2='2025-02-03T01-02-03-555Z_official_a1b2c4'
const models=row=>row.files.filter(x=>['structure','trajectory'].includes(x.type))

test('linked index, stage, jobs and script output agree on one trajectory with measured duration',async t=>{
 const {dir,write}=fixture(t)
 const root=join(dir,'archive'),raw='MS-MCP-Workspace/sample/jobs/'+job
 const docs=raw+'/official_Files/Documents/'
 const native=join(dir,raw)
 const index=write('archive/原始作业索引.csv','\uFEFF阶段,时间,任务,核数,路径\n"MD",2025-02-03T09:02:03+08:00,Dynamics,4,"'+native+'"\n')
 const res=write('archive/runs/MD/result.json',{jobDir:native,ok:true,execute:true,runTask:'Dynamics'})
 write('archive/runs/MD/input.json',{arguments:{task:'Dynamics',module:'Forcite',settings:{Time:99}}})
 write(raw+'/official.pl','Modules->Forcite->Dynamics->Run($doc);')
 write(raw+'/official.stp')
 write(raw+'/input1.xsd')
 write(docs+'input1.xsd')
 write(docs+'input1.xtd')
 write(docs+'input1.trj')
 const out=write(raw+'/official.pl.out','MN_TRAJECTORY=sample.xtd\r\nMN_STRUCTURE=result.xsd\r\nOFFICIAL_OK=1\r\n')
 write(docs+'result.xsd')
 write(docs+'sample.xtd','model')
 const trj=write(docs+'sample.trj','paired')
 write(docs+'sample.txt','Ensemble : NVT\nDuration : 4 ps\n')
 write('MS-MCP-Workspace/sample/jobs/'+job2+'/official.pl','preview')
 const {records:[row],warnings}=await scanArchive(root)
 assert.deepEqual(warnings,[])
 assert.equal(row.name,'MD')
 assert.equal(row.dir,native)
 assert.equal(row.status,'completed')
 assert.equal(row.durationPs,4)
 assert.equal(row.ensemble,'NVT')
 assert.equal(row.at,'2025-02-03T01:02:03.000Z')
 assert.deepEqual(models(row).map(x=>x.label).sort(),['result.xsd','sample.xtd'])
 const track=row.files.find(x=>x.type==='trajectory')
 assert.equal(track.stamp.size,5)
 assert.deepEqual(track.trjStamp,{size:6,mtimeMs:fs.statSync(trj).mtimeMs})
 assert.ok(row.files.some(x=>x.type==='project'))
 for(const p of [index,join(root,'runs'),dirname(res),res,dirname(native),native,out,join(native,'official.stp')]){
   const {records}=await scanArchive(p)
   assert.deepEqual(records.map(x=>x.id),[row.id])
   assert.equal(records[0].durationPs,4)
 }
 assert.equal(fs.existsSync(join(native,'status.json')),false)
 assert.equal(fs.existsSync(join(dirname(res),'status.json')),false)
})

test('geometry requires explicit evidence and a failed task is not promoted by an output file',async t=>{
 const {dir,write}=fixture(t)
 for(const [stage,res,markers] of [
   ['a',{ok:true,code:0},'Forcite GeometryOptimization completed for input'],
   ['b',{ok:true},'OFFICIAL_OK=1\nMOLNEST_CONVERGED=0'],
   ['c',{ok:false,error:'invalid grouping'},'MOLNEST_CONVERGED=1'],
   ['d',{retryOf:'c',ok:true},'MOLNEST_CONVERGED=1\nOFFICIAL_OK=1'],
   ['e',{ok:true},'MOLNEST_CONVERGED=1\nMN_GEOMETRY_FRAMES=5,0,1'],
   ['f',{status:'running'},''],
   ['g',{ok:true},'MOLNEST_CONVERGED=1']
 ]){
   write(stage+'/result.json',{...res,runTask:'GeometryOptimization'})
   write(stage+'/result.xsd')
   write(stage+'/official.pl.out',markers)
 }
 write('g/report.txt','WARNING Convergence criteria are not satisfied.')
 write('h/raw.json',{content:[{type:'text',text:JSON.stringify({ok:false,error:'failed'})}]})
 write('i/result.json',{ok:true,code:0})
 write('j/official.pl.out','MOLNEST_SAVED=1')
 write('k/result.json',{ok:false,code:0,scriptLog:'MOLNEST_CONVERGED=0\nMOLNEST_SAVED=1'})
 const {records}=await scanArchive(dir)
 const rows=Object.fromEntries(records.map(x=>[x.name,x]))
 assert.deepEqual(Object.fromEntries(records.map(x=>[x.name,x.status])),{
   a:'unknown',b:'unconverged',c:'failed',d:'completed',e:'unknown',f:'running',g:'unconverged',h:'failed',i:'unknown',j:'unknown',k:'unconverged'
 })
 assert.equal(rows.d.retryOf,rows.c.id)
 assert.equal(rows.c.evidence,'invalid grouping')
 assert.equal(rows.b.retryOf,undefined)
})

test('geometry ledger only judges optimization, separate energy work retains its own status',async t=>{
 const {dir,write}=fixture(t)
 const ids=[job,job2]
 const index=write('archive/原始作业索引.csv','阶段,时间,任务,核数,路径\n'+ids.map((id,i)=>{
   write('MS-MCP-Workspace/jobs/'+id+'/official.pl.out','OFFICIAL_OK=1')
   write('MS-MCP-Workspace/jobs/'+id+'/official_Files/Documents/result.xsd')
   return ['stage'+i,'',i?'Energy':'GeometryOptimization','1',join(dir,'MS-MCP-Workspace','jobs',id)].join(',')
 }).join('\n'))
 write('archive/优化历程.csv','阶段,Forcite几何收敛,末态结构\n'+ids.map((id,i)=>
   ['stage'+i,i?'未通过':'通过',join(dir,'MS-MCP-Workspace','jobs',id,'official_Files','Documents','result.xsd')].join(',')
 ).join('\n'))
 const {records}=await scanArchive(index)
 assert.deepEqual(records.map(x=>x.status),['completed','completed'])
 assert.match(records[0].evidence,/优化历程/)
 assert.match(records[1].summary,/未通过/)
})

test('standalone files do not certify a calculation, incomplete pairs and missing project directories are not offered',async t=>{
 const {dir,write}=fixture(t)
 const single=write('water.xsd')
 const lone=write('no.xtd')
 write('no.trj','')
 write('no.stp')
 const xtd=write('md.xtd')
 const trj=write('md.trj')
 const {records,warnings}=await scanArchive(dir)
 assert.equal(records.length,2)
 assert.ok(records.every(x=>x.status==='unknown'&&x.standalone===true))
 assert.ok(warnings.some(x=>x.includes('TRJ')))
 assert.ok(warnings.some(x=>x.includes('_Files')))
 assert.equal((await scanArchive(lone)).records.length,0)
 assert.equal((await scanArchive(trj)).records[0].files[0].path,xtd)
 assert.equal((await scanArchive(single)).records[0].id,records.find(x=>x.name==='water.xsd').id)
 await assert.rejects(scanArchive('water.xsd'))
})

test('analysis input snapshots are withheld, links and paths escaping the selection are ignored',async t=>{
 const {dir,write}=fixture(t)
 const base=join(dir,'results')
 const outside=write('private/'+job+'/result.xsd')
 write('results/analysis/input.json',{arguments:{module:'Analysis',task:'LengthEvolution'}})
 write('results/analysis/result.json',{jobDir:dirname(outside),trajectoryDocument:'old.xtd'})
 write('results/analysis/official.pl.out','OFFICIAL_OK=1')
 write('results/analysis/official_Files/Documents/old.xtd')
 write('results/analysis/official_Files/Documents/old.trj')
 write('results/analysis/official_Files/Documents/input1.xsd')
 write('results/analysis/official_Files/Documents/curve.std')
 fs.symlinkSync(dirname(outside),join(base,'redirect'),process.platform==='win32'?'junction':'dir')
 const {records,warnings}=await scanArchive(base)
 assert.equal(records.length,1)
 assert.equal(records[0].status,'completed')
 assert.deepEqual(models(records[0]),[])
 assert.ok(records[0].files.every(x=>x.path.startsWith(base)))
 assert.ok(warnings.some(x=>x.includes('redirect')))
 await assert.rejects(scanArchive(join(base,'redirect','result.xsd')))
})

test('native packing and trajectory outcomes take precedence over stale background receipts',async t=>{
 const {dir,write}=fixture(t)
 write('first/result.json',{ok:true,status:'submitted',jobId:'first-job'})
 write('first/packing.json',{ok:false,status:'failed',error:'packing failed'})
 write('next/request.json',{retryOf:'first-job'})
 write('next/packing.json',{ok:true,status:'completed'})
 write('next/pack_Files/Documents/packed.xsd')
 write('next/pack_Files/Documents/input.xsd')
 write('hydrogen/trajectory.json',{analysis:'HydrogenBonds'})
 write('hydrogen/trajectory.pl.out','Cannot operate upon infinite SymmetrySystem')
 write('coord/trajectory.json',{analysis:'Coordination'})
 write('coord/trajectory.pl.out','TRAJECTORY_SAVED=1')
 write('coord/trajectory_Files/Documents/result.std')
 write('coord/input.xtd')
 write('coord/input.trj')
 write('adsorb/adsorption.json',{task:'AdsorptionLocator->SimulatedAnnealing',opts:{execute:true}})
 write('adsorb/finished.json',{status:'completed'})
 write('adsorb/adsorb_Files/Documents/lowest.xsd')
 write('adsorb/host.xsd')
 write('adsorb/guest0.xsd')
 const {records}=await scanArchive(dir)
 const rows=Object.fromEntries(records.map(x=>[x.name,x]))
 assert.equal(rows.first.status,'failed')
 assert.equal(rows.next.status,'completed')
 assert.equal(rows.next.retryOf,rows.first.id)
 assert.deepEqual(models(rows.next).map(f=>f.label),['packed.xsd'])
 assert.equal(rows.hydrogen.status,'failed')
 assert.equal(rows.hydrogen.task,'HydrogenBonds')
 assert.equal(rows.coord.status,'completed')
 assert.equal(rows.coord.task,'Coordination')
 assert.equal(models(rows.coord).length,0)
 assert.equal(rows.adsorb.module,'AdsorptionLocator')
 assert.equal(rows.adsorb.status,'completed')
 assert.deepEqual(models(rows.adsorb).map(f=>f.label),['lowest.xsd'])
})

test('file scans reject a drive root and do not resolve arbitrary record paths supplied by an index',async t=>{
 const {dir,write}=fixture(t)
 const outside=write('unrelated/official.pl.out','OFFICIAL_OK=1')
 const index=write('archive/原始作业索引.csv','阶段,时间,任务,核数,路径\n..,,,1,'+dirname(outside)+'\nforged,,Energy,1,'+dirname(outside))
 const {records,warnings}=await scanArchive(index)
 assert.equal(records.length,1)
 assert.equal(records[0].status,'unknown')
 assert.ok(records[0].files.every(x=>x.path===index))
 assert.ok(warnings.length>0)
 let root=dir
 while(root!==dirname(root))root=dirname(root)
 await assert.rejects(scanArchive(root))
})

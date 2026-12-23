import {test} from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {analyzeSegments,mergeFrames} from '../runtime/segments.mjs'

const topology={
 atoms:7,signature:'chain-A/chain-B',elements:['Ca','O','O','O','O','C','C'],
 chainIds:[1,2,2,4,4,2,4],carboxylCarbons:[0,6,6,7,7,0,0]
}
const analysis={bridges:[{ca:1,left:[2,3],right:[4,5]}],cutoff:1.5}
function frame(timePs,x=0){
 return {timePs,temperatureK:300,potential:-50,cell:[10,0,0,0,10,0,0,0,10],
  xyz:Float64Array.of(x,0,0,1,0,0,2,0,0,-1,0,0,-2,0,0,1,1,0,-1,1,0)}
}
const part=(...times)=>({topology,frames:times.map(t=>frame(t))})
function collect(groups,options){
 const gen=mergeFrames(groups,options),rows=[]
 for(;;){
  const {done,value}=gen.next()
  if(done)return {rows,summary:value}
  rows.push(value)
 }
}

test('local restarts and cumulative time share only verified endpoints, including periodic wrapping',()=>{
 const b=part(0,1,2)
 b.frames[0].xyz[9]+=10
 b.frames[0].temperatureK+=.019
 b.frames[0].potential+=.199
 b.frames[1].xyz[0]=1.1
 const {rows,summary:s}=collect([part(0,1),b,part(3,4)],analysis)
 assert.deepEqual(rows.map(r=>[r.index,r.timePs,r.sourceTimePs,r.segment,r.frame]),
  [[1,0,0,1,1],[2,1,1,1,2],[3,2,1,2,2],[4,3,2,2,3],[5,4,4,3,2]])
 assert.deepEqual([s.frames,s.duplicates,s.durationPs],[5,2,4])
 assert.deepEqual(s.segments.map(p=>p.kept),[2,2,1])
 assert.equal(s.segments[1].boundary.maxAtomDelta,0)
 assert.equal(s.segments[1].boundary.maxPairDelta,0)
 assert.equal(s.calcium.frames,5)
 assert.equal(s.calcium.bridges[0].bothRate,4/5)
 assert.equal(s.calcium.bridges[0].strictRate,0)
 assert.deepEqual(rows[0].measurements,[1,2,1,2,1,1,1,0])
})

test('matching times alone never authorize discarding a boundary frame',()=>{
 const bad=(edit,match)=>{
  const b=part(1,2)
  edit(b.frames[0])
  assert.throws(()=>collect([part(0,1),b],analysis),match)
 }
 bad(f=>f.temperatureK+=.021,/温度/)
 bad(f=>f.potential+=.21,/势能/)
 bad(f=>f.cell[4]+=.01,/晶胞/)
 bad(f=>f.xyz[20]=.001,/第 7 个原子/)
 bad(f=>{f.xyz[0]-=.00000075;f.xyz[3]+=.00000075},/Ca–O/)
 const b=part(0,1)
 b.frames[0].xyz[19]=.001
 assert.throws(()=>collect([part(0,1),b]),/分段 2 .*位置不一致/)
})

test('preserves one-frame offsets, explicit target times, nonzero starts, and supports no calcium',()=>{
 const {summary:s,rows}=collect([part(5,5.5),{...part(10,10.5),offsetPs:6,stepPs:.5},part(7)])
 assert.deepEqual(rows.map(f=>f.timePs),[5,5.5,6,6.5,7])
 assert.deepEqual([s.startPs,s.endPs,s.durationPs,s.duplicates],[5,7,2,0])
 assert.equal(s.calcium,null)
 assert.equal(collect([part(2)]).summary.durationPs,0)
})

test('refuses gaps, reordering, false cadence, repeated timestamps, all-duplicate segments, incompatible topologies and truncated sources',()=>{
 const run=(source,match)=>assert.throws(()=>collect([part(0,1,2),source]),match)
 run(part(4,5),/不连续/)
 run(part(1,2,3),/重叠/)
 run(part(2,3,5),/间隔/)
 run({...part(2,3),stepPs:2},/间隔/)
 run({...part(2,3),offsetPs:-1},/首帧/)
 run(part(2,2),/不递增/)
 run(part(2),/没有新增/)
 run({...part(2,3),topology:{...topology,signature:'other'}},/顺序/)
 run({...part(2,3),topology:{...topology,frameCount:3}},/帧数/)
 assert.throws(()=>collect([]),/至少/)
})

test('the virtual trajectory reads frames on demand and releases them on early exit',()=>{
 let reads=0,closed=false
 function* frames(){try{for(let i=0;i<1000;i++){reads++;yield frame(i)}}finally{closed=true}}
 const it=mergeFrames([{topology,frames:frames()}])
 assert.equal(it.next().value.frame,1)
 assert.equal(reads,1)
 it.return()
 assert.equal(closed,true)
})

// Two atoms, two frames, no imported trajectories or real project paths.
function fixture(dir){
 const f=path.join(dir,'a.xtd')
 fs.writeFileSync(f,'<XSD><Atom3d ID="1" Components="O" UserID="1" XYZ="0.1,0,0"/>'+
  '<Atom3d ID="2" Components="H" UserID="2" XYZ="0.2,0,0"/><Bond ID="3" Connects="1,2"/>'+
  '<SpaceGroup GroupName="P1" AVector="10,0,0" BVector="0,10,0" CVector="0,0,10"/>'+
  '<Trajectory End="2" Type="trj"/></XSD>')
 const chunks=[]
 function record(size,text=''){
  const buf=Buffer.alloc(size),len=Buffer.alloc(4)
  if(text)buf.write(text)
  len.writeUInt32BE(size)
  chunks.push(len,buf,len)
  return buf
 }
 record(84,'MDTR').writeUInt32BE(2010,4)
 record(84).write('Materials Studio Forcite',4)
 record(84)
 record(32).writeUInt32BE(3)
 const model=record(20)
 model.writeUInt32BE(1);model.writeUInt32BE(2,4);model.writeUInt32BE(2,8);model.write('MStudio ',12)
 const atoms=record(12)
 atoms.writeUInt32BE(2);atoms.writeUInt32BE(1,4);atoms.writeUInt32BE(2,8)
 record(11);record(9)
 for(let k=0;k<2;k++){
  const meta=record(492)
  meta.writeDoubleBE(k*.05);meta.writeDoubleBE(300,12);meta.writeDoubleBE(-55,52)
  record(96).writeDoubleBE(1000,8)
  record(32)
  const box=record(176)
  for(const offset of [16,24,32])box.writeDoubleBE(10,offset)
  record(116)
  const x=record(16)
  x.writeDoubleBE(1);x.writeDoubleBE(2,8)
  record(16);record(16)
 }
 fs.writeFileSync(path.join(dir,'a.trj'),Buffer.concat(chunks))
 return {path:f}
}
function temporary(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'mn-segments-'))
 t.after(()=>{
  for(const file of fs.readdirSync(dir))fs.unlinkSync(path.join(dir,file))
  fs.rmdirSync(dir)
 })
 return dir
}
test('offline analysis writes exactly the attested frame index and summary for an ungrouped trajectory',async t=>{
 const dir=temporary(t),outDir=temporary(t),progress=[]
 const result=await analyzeSegments({segments:[fixture(dir)]},{outDir,onProgress:p=>progress.push(p)})
 assert.deepEqual(fs.readdirSync(outDir).sort(),['frame-index.csv','summary.json'])
 const {summary,files}=result
 assert.deepEqual(JSON.parse(fs.readFileSync(files.summary,'utf8')),summary)
 assert.equal(summary.frames,2)
 assert.equal(progress.at(-1).frames,2)
 assert.deepEqual(fs.readFileSync(files.index,'utf8').trim().split(/\r?\n/).slice(1),
  ['1,0,1,1,0,300,-55','2,0.05,1,2,0.05,300,-55'])
})
test('late failures remove incomplete results, preserve prior files and identify the correct source',async t=>{
 const dir=temporary(t),outDir=temporary(t),a=fixture(dir)
 const run=segments=>analyzeSegments({segments},{outDir})
 await assert.rejects(run([a,{path:path.join(dir,'missing.xtd')}]),/分段 2 .*TRJ/)
 await assert.rejects(run([a,a]),/重复添加/)
 assert.deepEqual(fs.readdirSync(outDir),[])
 const old=path.join(outDir,'summary.json')
 fs.writeFileSync(old,'existing')
 await assert.rejects(run([a]),{code:'EEXIST'})
 assert.deepEqual(fs.readdirSync(outDir),['summary.json'])
 assert.equal(fs.readFileSync(old,'utf8'),'existing')
})
test('mismatched snapshots and files modified during streaming cannot produce a completed index',async t=>{
 const dir=temporary(t),outDir=temporary(t),a=fixture(dir)
 const xml=fs.readFileSync(a.path,'utf8')
 fs.writeFileSync(a.path,xml.replace('XYZ="0.1,','XYZ="0.3,'))
 await assert.rejects(analyzeSegments({segments:[a]},{outDir}),/坐标与 TRJ 不符/)
 fs.writeFileSync(a.path,xml)
 await assert.rejects(analyzeSegments({segments:[a]},{outDir,onProgress:p=>{
  if(p.frame===1)fs.appendFileSync(a.path,' ')
 }}),/轨迹发生变化/)
 assert.deepEqual(fs.readdirSync(outDir),[])
})
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import {setTimeout as wait} from 'node:timers/promises'
import {mergeFrames} from '../runtime/segments.mjs'
import {startSegments,segmentStatus} from '../runtime/segmentWorker.mjs'

const topology={atoms:5,elements:['Zn','O','N','S','O'],signature:'synthetic'}
const pair={kind:'pair',a:1,b:4,cutoff:2}
const bridge={kind:'bridge',center:1,left:'2-3',right:'4，5',cutoff:2}
function frame(timePs,xs,span=10){
 return {timePs,cell:[span,0,0,0,10,0,0,0,10],xyz:Float64Array.from(xs.flatMap(x=>[x,0,0]))}
}
const first=()=>frame(0,[0,9,3,8,4])
const second=()=>frame(1,[0,9,1,8,4],11)
function collect(stats,sources=[{topology,frames:[first(),second()]}],extra={}){
 const stream=mergeFrames(sources,{stats,...extra}),rows=[]
 for(;;){
  const {done,value}=stream.next()
  if(done)return {rows,summary:value}
  rows.push(value)
 }
}

test('mixed statistics use the instantaneous box, inclusive threshold and only verified unique frames',()=>{
 const stats=[pair,{...pair,cutoff:''},bridge,{...bridge,left:'2',right:'3、4 5',cutoff:4}]
 const {summary:s,rows}=collect(stats,[{topology,frames:[first()]},{topology,frames:[frame(0,[10,-1,3,-2,4]),second()]}])
 assert.equal(s.duplicates,1)
 assert.equal(s.calcium,null)
 assert.ok(s.contacts)
 assert.deepEqual([s.contacts.frames,s.contacts.pairCount],[2,10])
 const [p,d,b,other]=s.contacts.items
 assert.deepEqual(p,{...pair,min:2,max:3,mean:2.5,contacts:1,rate:.5})
 assert.deepEqual(d,{...p,cutoff:null,contacts:null,rate:null})
 assert.deepEqual([b.left,b.right],[[2,3],[4,5]])
 assert.deepEqual([b.leftCount,b.rightCount,b.bothCount,b.strictCount],[2,1,1,0])
 assert.deepEqual([b.leftRate,b.rightRate,b.bothRate,b.strictRate],[1,.5,.5,0])
 assert.deepEqual(b.pairs.map(p=>[p.a,p.b,p.mean,p.contacts,p.rate]),[[1,2,1.5,2,1],[1,3,2,1,.5],[1,4,2.5,1,.5],[1,5,4,0,0]])
 assert.equal(other.strictRate,1)
 assert.deepEqual(rows[0].contactValues.slice(0,15),[2,1,2,1,1,3,0,2,1,4,0,1,1,1,0])
 assert.deepEqual(rows[1].contactValues.slice(0,15),[3,0,3,2,1,1,1,3,0,4,0,1,0,0,0])
})

test('periodic subtraction round-off preserves a decimal threshold without accepting a larger distance',()=>{
 const frames=[frame(0,[0,1,2,9.7,4]),frame(1,[0,1,2,9.699999999,4])]
 const {summary:s}=collect([{...pair,cutoff:.3}],[{topology,frames}])
 assert.equal(s.contacts.items[0].contacts,1)
})

for(const [span,x,cutoff] of [[100,98.6,1.4],[200,197.7,2.3]]){
 test('large cell '+span+' Å: include exact periodic limit and exclude limit + 1e-9 Å for both methods',()=>{
  const t={atoms:7,elements:['Ca','O','O','O','O','C','C'],signature:'periodic',
   chainIds:[1,2,2,4,4,2,4],carboxylCarbons:[0,6,6,7,7,0,0]}
  const frames=[frame(0,[0,1,4,x,5,3,6],span),frame(1,[0,1,4,x-1e-9,5,3,6],span)]
  const {rows}=collect([{...pair,cutoff},{...bridge,cutoff}],[{topology:t,frames}],
   {bridges:[{ca:1,left:[2,3],right:[4,5]}],cutoff})
  assert.deepEqual(rows.map(r=>[r.contactValues[1],r.contactValues.at(-2),r.measurements[6]]),
   [[1,1,1],[0,0,0]])
 })
}

for(const [key,base,at,below,above,reason] of [
 ['temperatureK',300,300.02,300.019999999,300.020000001,/温度/],
 ['potential',-5000,-4999.8,-4999.800000001,-4999.799999999,/势能/]
]){
 test('strict limits on '+key+' reject equal or larger boundary changes in either direction',()=>{
  const join=(a,b)=>collect([],[
   {topology,frames:[{...first(),[key]:a}]},
   {topology,frames:[{...first(),[key]:b},second()]}
  ])
  assert.equal(join(base,below).summary.duplicates,1)
  assert.throws(()=>join(base,at),reason)
  assert.throws(()=>join(at,base),reason)
  assert.throws(()=>join(base,above),reason)
 })
}

test('statistic validation refuses a self pair, bad numbers, empty, repeated and overlapping groups before measuring',()=>{
 for(const [bad,reason] of [
  [{...pair,b:1},/不同/],[{...pair,a:0},/序号/],[{...pair,b:1.5},/序号/],
  [{...pair,a:6},/超出/],[{...pair,cutoff:0},/上限/],[{...pair,cutoff:NaN},/上限/],
  [{...bridge,left:' '},/左侧/],[{...bridge,right:'2-5'},/交叉/],[{...bridge,left:'2,2-3'},/重复/],
  [{...bridge,center:4},/中心/],[{...bridge,center:6},/超出/],[{...bridge,left:'3-2'},/范围/],
  [{...bridge,right:'4-6'},/超出/],[{...bridge,right:'4,0'},/序号/],[{...bridge,right:'4.5'},/序号/],
  [{...bridge,cutoff:''},/上限/],[{...bridge,cutoff:Infinity},/上限/],[{kind:'unknown'},/类型/]
 ])assert.throws(()=>collect([pair,bad]),e=>/第 2 项/.test(e.message)&&reason.test(e.message),JSON.stringify(bad))
 assert.throws(()=>collect(Array(1025).fill(pair)),/1024/)
 assert.throws(()=>collect([{...bridge,left:'2'.repeat(8193)}]),/8192/)
 assert.throws(()=>collect([{...bridge,left:'2-4097',right:'4098'}],[{topology:{...topology,atoms:5000},frames:[]}]),/4096/)
})

test('two small atom shifts can jointly violate the pair tolerance at a repeated boundary',()=>{
 const mismatch=frame(0,[.00000075,9,3,8-.00000075,4])
 assert.throws(()=>collect([pair],[{topology,frames:[first()]},{topology,frames:[mismatch,second()]}]),/原子对.*未去重/)
})

test('calcium retains independent ligand validation and rates alongside generic contacts',()=>{
 const t={atoms:7,elements:['Ca','O','O','O','O','C','C'],signature:'example',
  chainIds:[1,2,2,4,4,2,4],carboxylCarbons:[0,6,6,7,7,0,0]}
 const sources=[{topology:t,frames:[frame(0,[0,1,2,8,4,3,6])]}]
 const extra={bridges:[{ca:1,left:[2,3],right:[4,5]}],cutoff:1.5}
 const {summary:s,rows}=collect([bridge],sources,extra)
 assert.equal(s.calcium.bridges[0].bothRate,0)
 assert.deepEqual(rows[0].measurements,[1,2,2,4,1,0,0,0])
 assert.equal(s.contacts?.items[0].bothRate,1)
 t.chainIds.fill(2)
 assert.throws(()=>collect([bridge],sources,extra),/不同的成键/)
})

// Fully synthetic, two frames with Zn as the centre. Read through the same
// XTD/TRJ decoder and detached worker that generate the desktop result.
function synthetic(root){
 const file=path.join(root,'contact.xtd')
 fs.writeFileSync(file,'<XSD>'+topology.elements.map((element,i)=>
  '<Atom3d ID="'+(i+1)+'" Components="'+element+'" UserID="'+(i+1)+'" XYZ="'+[0,.9,.3,.8,.4][i]+',0,0"/>').join('')+
  '<SpaceGroup GroupName="P1" AVector="10,0,0" BVector="0,10,0" CVector="0,0,10"/><Trajectory End="2" Type="trj"/></XSD>')
 const chunks=[]
 function record(n){
  const size=Buffer.alloc(4),buf=Buffer.alloc(n)
  size.writeUInt32BE(n)
  chunks.push(size,buf,size)
  return buf
 }
 const header=record(84)
 header.write('MDTR');header.writeUInt32BE(2010,4)
 record(84).write('Materials Studio Forcite',4)
 record(84);record(32).writeUInt32BE(3)
 const model=record(20)
 model.writeUInt32BE(1);model.writeUInt32BE(5,4);model.writeUInt32BE(5,8);model.write('MStudio ',12)
 const ids=record(24)
 for(const [i,n] of [5,1,2,3,4,5].entries())ids.writeUInt32BE(n,i*4)
 record(11);record(9)
 for(const {timePs,cell,xyz} of [first(),second()]){
  record(492).writeDoubleBE(timePs)
  record(96).writeDoubleBE(cell[0]*100,8)
  record(32)
  const box=record(176)
  for(let i=0;i<3;i++)box.writeDoubleBE(cell[4*i],16+i*8)
  record(116)
  const x=record(40)
  for(let i=0;i<5;i++)x.writeDoubleBE(xyz[3*i],8*i)
  record(40);record(40)
 }
 fs.writeFileSync(path.join(root,'contact.trj'),Buffer.concat(chunks))
 return {path:file}
}

test('worker validates before dispatch, exports per-frame values and refuses stale or edited results',async t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'mn-contacts-'))
 t.after(()=>{
  assert.equal(path.dirname(root),path.resolve(os.tmpdir()))
  assert.match(path.basename(root),/^mn-contacts-/)
  fs.rmSync(root,{recursive:true,force:true,maxRetries:5,retryDelay:100})
 })
 const file=path.join(root,'sample.molp'),data=path.join(root,'state')
 fs.mkdirSync(data)
 const project={projectId:'offline',segments:{segments:[synthetic(root)],bridges:[],stats:[pair,bridge]}}
 fs.writeFileSync(file,JSON.stringify(project))
 const {id}=await startSegments(project,file,data)
 const query=()=>segmentStatus(id,data,project,file)
 let result
 for(let i=0;i<200;i++){
  result=await query()
  if(result.state!=='running')break
  await wait(25)
 }
 assert.equal(result.state,'completed',result.error)
 assert.equal(result.summary.contacts?.items[1].bothRate,.5)
 const lines=fs.readFileSync(result.files.contacts,'utf8').trim().split(/\r?\n/)
 assert.equal(lines[0].split(',').length,19)
 assert.deepEqual(lines.slice(1),['1,0,1,1,0,2,1,1,1,3,0,2,1,4,0,1,1,1,0','2,1,1,2,1,3,0,2,1,1,1,3,0,4,0,1,0,0,0'])
 project.segments.stats.pop()
 assert.match((await query()).error,/设置已变化/)
 project.segments.stats.push(bridge)
 fs.appendFileSync(result.files.contacts,'edit')
 assert.match((await query()).error,/结果文件已变化/)
 project.segments.stats=[{...bridge,left:'1'}]
 await assert.rejects(startSegments(project,file,data),/中心/)
 assert.equal(fs.readdirSync(path.dirname(result.outDir)).length,1)
})

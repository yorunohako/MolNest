import test from 'node:test'
import assert from 'node:assert/strict'
import {createCalcium,makeMinimumImage} from '../runtime/calcium.mjs'

const box=[10,0,0,0,10,0,0,0,10]
const topology={
 atoms:9,elements:['Ca','O','O','C','O','O','C','Ca','O'],
 chainIds:[1,2,2,2,5,5,5,8,2],carboxylCarbons:[0,4,4,0,7,7,0,0,0]
}
const bridge={ca:1,left:[2,3],right:[5,6]}
const frame=(a,b,c,d,cell=box)=>({cell,xyz:Float64Array.from([0,a,b,4,c,d,3,4,1].flatMap(x=>[x,0,0]))})
const near=(a,b,eps=1e-10)=>assert.ok(Math.abs(a-b)<eps,a+' differs from '+b)

test('periodic distances respect translations, triclinic closest images and changing box lengths',()=>{
 const distance=makeMinimumImage(box)
 near(distance(19,11,-31),Math.sqrt(3))
 near(distance(5,0,0),5)
 const skew=[6,0,0,5.8,2,0,2.1,.3,5]
 const skewDistance=makeMinimumImage(skew)
 // Independent wrapping of the two 0.49 fractional coordinates gives ~5.86 Å.
 near(skewDistance(5.782,.98,0),Math.hypot(.218,.98))
 const calc=createCalcium({bridges:[bridge],cutoff:2},topology)
 assert.equal(calc.sample(frame(-8,4,1,4))[6],1)
 assert.equal(calc.sample(frame(-8,4,1,4,[14,0,0,0,10,0,0,0,10]))[6],0)
 assert.equal(calc.summary().bridges[0].bothRate,.5)
})

test('non-axis-aligned images agree with independent lattice enumeration in either handedness',()=>{
 for(const cell of [[6,1,.2,4,3,1,1,2,5],[2,-3,1,1,1,5,5,1,1],[4,1,0,-2,4,1,.5,2,-5]]){
  const distance=makeMinimumImage(cell)
  for(let n=0;n<40;n++){
   const x=5*Math.sin(11*n),y=4*Math.cos(17*n),z=5*Math.sin(7*n)
   let exact=Infinity
   for(let i=-6;i<=6;i++)for(let j=-6;j<=6;j++)for(let k=-6;k<=6;k++){
    exact=Math.min(exact,Math.hypot(x-i*cell[0]-j*cell[3]-k*cell[6],
      y-i*cell[1]-j*cell[4]-k*cell[7],z-i*cell[2]-j*cell[5]-k*cell[8]))
   }
   near(distance(x,y,z),exact)
   near(distance(x+cell[0]*8-cell[6]*3,y+cell[1]*8-cell[7]*3,z+cell[2]*8-cell[8]*3),exact)
  }
 }
})

test('counts belong to a fixed Ca and ligand identity, and probes do not add duplicate frames',()=>{
 const calc=createCalcium({bridges:[bridge],cutoff:2},topology)
 assert.deepEqual(calc.probe(frame(9,2,3,4)),[1,2,3,4])
 assert.throws(()=>calc.summary(),/没有可统计/)
 assert.deepEqual(calc.sample(frame(9,2,3,4)),[1,2,3,4,1,0,0,0])
 assert.deepEqual(calc.sample(frame(3,1,1,4)),[3,1,1,4,1,1,1,0])
 assert.deepEqual(calc.sample(frame(2,1,1,2)),[2,1,1,2,1,1,1,1])
 assert.deepEqual(calc.sample(frame(3,4,4,4)),[3,4,4,4,0,0,0,0])
 assert.equal(calc.headers.length,8)
 const result=calc.summary(),b=result.bridges[0]
 assert.equal(result.frames,4)
 assert.equal(result.pairCount,4)
 assert.equal(result.meanDistance,40/16)
 assert.deepEqual(b.pairs[0],{o:2,min:1,max:3,contacts:2,mean:2.25,rate:.5})
 assert.equal(b.leftRate,.75)
 assert.equal(b.rightRate,.5)
 assert.equal(b.bothRate,.5)
 assert.equal(b.strictRate,.25)
 assert.equal(b.leftChain,2)
 assert.equal(b.rightChain,5)
 assert.match(result.note,/受约束/)
})

test('two calcium ions can retain independent ligand bridges',()=>{
 const calc=createCalcium({bridges:[bridge,{...bridge,ca:8}],cutoff:2},topology)
 const row=calc.sample(frame(3,4,4,4))
 assert.equal(row.length,16)
 assert.equal(calc.summary().bridges[0].bothRate,0)
 assert.equal(calc.summary().bridges[1].bothRate,1)
 assert.equal(calc.summary().bridges[1].strictRate,1)
})

test('rejects ambiguous atoms, wrong chemistry, repeated bridges and missing threshold',()=>{
 const create=(params,topo=topology)=>createCalcium({bridges:[bridge],cutoff:2,...params},topo)
 for(const cutoff of [0,NaN,Infinity,-3,'2',undefined])assert.throws(()=>create({cutoff}),/阈值/)
 for(const ca of [0,2,3.1,99,'1'])assert.throws(()=>create({bridges:[{...bridge,ca}]}),/钙原子/)
 for(const left of [[2,2],[2,5],[2,4],[2,9],[2],[]])
  assert.throws(()=>create({bridges:[{...bridge,left}]}),/氧|羧基/)
 assert.throws(()=>create({bridges:[bridge,{ca:1,left:[6,5],right:[3,2]}]}),/重复/)
 assert.throws(()=>create({},{...topology,chainIds:[1,2,2,2,2,2,2,8,2]}),/不同/)
 assert.throws(()=>create({},{...topology,chainIds:undefined}),/缺少/)
 assert.throws(()=>create({},{...topology,chainIds:[1,2,3,2,5,5,5,8,2]}),/连通/)
})

test('invalid frames cannot contaminate the accumulated rates',()=>{
 const calc=createCalcium({bridges:[bridge],cutoff:2},topology)
 calc.sample(frame(1,2,1,2))
 for(const bad of [[],[1,2,3,4,5,6,7,8,9],[1,0,0,0,1,0,0,0,NaN]])
  assert.throws(()=>calc.sample(frame(1,2,1,2,bad)),/晶胞/)
 assert.throws(()=>calc.sample(frame(1,2,1,NaN)),/坐标/)
 assert.throws(()=>calc.sample({cell:box,xyz:new Float64Array(5)}),/拓扑/)
 assert.equal(calc.summary().frames,1)
 assert.equal(calc.summary().bridges[0].bothCount,1)
})


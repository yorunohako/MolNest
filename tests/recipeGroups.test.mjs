import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import {inspectModel} from '../runtime/preflight.mjs'
import {recipeChoices,validateRecipeGroups} from '../runtime/recipeGroups.mjs'

// One nitrogen molecule and two carbon dioxide molecules. IDs do not follow
// ordinals. Neither the component order nor atom order matches the recipe.
function xml(elements,edges,xtd=false){
 const id=i=>1000-2*i
 const atom=elements.map((s,i)=>'<Atom3d ID="'+id(i+1)+'" Components="'+s+'" XYZ=".1,.2,.3"'+
   (xtd?' UserID="'+(20+i)+'"':'')+'/>')
 const bonds=edges.map(([u,v,k])=>'<Bond Connects="'+id(u)+','+id(v)+'" Type="'+k+'"/>')
 return '<XSD>'+atom.join('')+bonds.join('')+(xtd?
  '<SpaceGroup GroupName="P1" AVector="10,0,0" BVector="0,10,0" CVector="0,0,10"/><Trajectory Type="trj" End="2"/>':'')+'</XSD>'
}
const co2=xml(['C','O','O'],[[1,2,'Double'],[1,3,'Double']])
const n2=xml(['N','N'],[[1,2,'Triple']])
const xtd=xml(['N','O','C','C','O','O','N','O'],[
 [8,4,'Double'],[2,3,'Double'],[1,7,'Triple'],[3,5,'Double'],[6,4,'Double']
],true)

function fixture(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'mn-recipe-'))
 t.after(()=>{for(const f of fs.readdirSync(dir))fs.unlinkSync(path.join(dir,f)); fs.rmdirSync(dir)})
 const source=path.join(dir,'trial.xtd'),trj=path.join(dir,'trial.trj')
 fs.writeFileSync(source,xtd);fs.writeFileSync(trj,'synthetic')
 const paths=new Map()
 const resolve=k=>paths.get(k)
 const inspect=k=>inspectModel(resolve(k))
 const add=(key,count,x)=>{
   paths.set(key,path.join(dir,paths.size+'.xsd'))
   fs.writeFileSync(resolve(key),x)
   return {key,count,hash:inspect(key).hash}
 }
 const components=[add('project/气体.xsd',2,co2),add('personal/气体.xsd',1,n2)]
 const draft={source,analysis:'MSD',groupA:'Recipe'}
 const m={components,research:{trajectory:draft},trajectoryPlan:{items:[]}}
 const preview=()=>recipeChoices(m,{resolve,inspect})
 const validate=(batch=false)=>validateRecipeGroups(m,batch,{resolve,inspect})
 const select=(element='O')=>JSON.stringify({...components[0],element,formula:'CO2',signature:preview().signature})
 return {source,trj,resolve,add,components,draft,m,preview,validate,select}
}

test('counts connected molecules and atoms from trajectory, even with duplicate names and interleaved atoms',t=>{
 const {preview,components,select,draft,validate}=fixture(t)
 const {choices,signature,warning}=preview()
 assert.match(signature,/^[a-f0-9]{64}$/)
 assert.ok(!warning)
 assert.deepEqual(choices,[
  {...components[0],name:'气体',formula:'CO2',elements:['C','O'],matched:2,atoms:6,elementCounts:{C:2,O:4}},
  {...components[1],name:'气体',formula:'N2',elements:['N'],matched:1,atoms:2,elementCounts:{N:2}}
 ])
 for(const el of ['O','C','']){
  draft.selectionA=select(el)
  assert.doesNotThrow(()=>validate())
 }
})

test('only selected recipe counts block submission, including the second group of a later batch item',t=>{
 const {components,draft,m,validate,select,preview}=fixture(t)
 draft.selectionA=select()
 components[1].count=3
 const {choices,warning,signature}=preview()
 assert.ok(warning)
 assert.equal(choices[1].matched,1)
 assert.ok(choices[1].error)
 assert.ok(!choices[0].error)
 assert.doesNotThrow(()=>validate())
 draft.groupB='Recipe'
 draft.selectionB=JSON.stringify({...components[1],formula:'N2',element:'',signature})
 assert.doesNotThrow(()=>validate()) // single-group MSD does not use B
 const pair={...draft,analysis:'RDF'}
 m.trajectoryPlan.items=[{analysis:'Diffusion',groupA:'All'},pair]
 assert.throws(()=>validate(true),/第 2 项.*B/)
 components[1].count=1
 assert.throws(()=>validate(true),/第 2 项.*B/)
 pair.selectionB=JSON.stringify({...components[1],formula:'N2',element:'',signature})
 assert.doesNotThrow(()=>validate(true))
})

test('same formula candidates cannot claim all fragments even when one count fits',t=>{
 const {add,components,draft,preview,validate,select}=fixture(t)
 draft.selectionA=select()
 components.push(add('personal/异构.xsd',1,xml(['C','O','O'],[[1,2,'Double'],[2,3,'Double']])))
 const {choices}=preview()
 for(const i of [0,2])assert.match(choices[i].error,/同.*式|分子式.*相同/)
 assert.ok(!choices[1].error)
 draft.selectionA=select()
 assert.throws(()=>validate(),/分子式/)
})

test('mismatched connectivity or bond types fail closed despite identical formula and molecule count',t=>{
 const {source,preview}=fixture(t)
 for(const x of [xtd.replace('988,992','988,984'),xtd.replace('Double','Single')]){
  fs.writeFileSync(source,x)
  const {choices}=preview()
  assert.equal(choices[0].matched,2)
  assert.match(choices[0].error,/拓扑|成键/)
  assert.ok(!choices[1].error)
 }
})

test('source changes, tampered selections and edited component files invalidate saved selections',t=>{
 const {draft,source,trj,resolve,components,select,validate,preview}=fixture(t)
 const original=JSON.parse(select())
 for(const changes of [{formula:'N2'},{count:1},{hash:'0'.repeat(64)},{key:components[1].key},{element:'N'}]){
  draft.selectionA=JSON.stringify({...original,...changes})
  assert.throws(()=>validate())
 }
 draft.selectionA=JSON.stringify(original)
 fs.appendFileSync(trj,'changed')
 assert.throws(()=>validate(),/变化|重新选择/)
 draft.selectionA=select()
 fs.writeFileSync(source,xtd.replace('UserID="20"','UserID="89"'))
 assert.throws(()=>validate(),/变化|重新选择/)
 draft.selectionA=select()
 assert.doesNotThrow(()=>validate())
 fs.appendFileSync(resolve(components[0].key),' ')
 assert.match(preview().choices[0].error,/变化|更新/)
 assert.throws(()=>validate())
})

test('missing files, empty matches and malformed sources offer manual grouping and allow recovery',t=>{
 const {draft,m,source,trj,add,components,preview,validate,select}=fixture(t)
 draft.selectionA=select()
 components.push(add('personal/氩.xsd',1,xml(['Ar'],[])))
 assert.equal(preview().choices[2].matched,0)
 assert.ok(preview().choices[2].error)
 components.pop()
 fs.writeFileSync(source,'<XSD/>')
 assert.equal(preview().choices.length,0)
 assert.match(preview().warning,/编号|集合/)
 assert.throws(()=>validate())
 fs.writeFileSync(source,xtd)
 fs.unlinkSync(trj)
 assert.match(preview().warning,/TRJ/)
 fs.writeFileSync(trj,'synthetic')
 draft.selectionA=select()
 assert.doesNotThrow(()=>validate())
 m.components=[]
 assert.deepEqual(preview().choices,[])
 assert.throws(()=>validate())
 draft.groupA='Range'; draft.selectionA='2-4'
 assert.doesNotThrow(()=>validate())
})

test('single atoms, disconnected models and changed library identities do not fall back to whole-system selection',t=>{
 const {source,components,add,select,draft,validate,preview}=fixture(t)
 components.splice(0,2,add('builtin/Ar.xsd',2,xml(['Ar'],[])))
 fs.writeFileSync(source,xml(['Ar','Ar'],[],true))
 assert.deepEqual(preview().choices[0].elementCounts,{Ar:2})
 draft.selectionA=JSON.stringify({...JSON.parse(select('')),formula:'Ar'})
 assert.doesNotThrow(()=>validate())
 components[0].key=add('project/Ar.xsd',2,xml(['Ar'],[])).key
 assert.throws(()=>validate())
 components[0]=add('project/two.xsd',1,xml(['Ar','Ar'],[]))
 assert.match(preview().choices[0].error,/片段|相连/)
})

test('bond mapping can backtrack when a repeated element has multiple potential neighbors',t=>{
 const {source,components,add,preview}=fixture(t)
 const chain=[[1,2,'Single'],[2,3,'Single'],[3,4,'Single'],[4,5,'Single']]
 components.splice(0,2,add('project/chain.xsd',1,xml(['C','C','C','C','O'],chain)))
 fs.writeFileSync(source,xml(['C','C','O','C','C'],[
  [5,4,'Single'],[4,2,'Single'],[2,1,'Single'],[1,3,'Single']
 ],true))
 assert.ok(!preview().choices[0].error)
 fs.writeFileSync(source,xml(['C','C','O','C','C'],chain,true))
 assert.match(preview().choices[0].error,/拓扑|成键/)
})

test('reversing atom order on a long chain with interchangeable hydrogens retains a match',t=>{
 const {components,add,source,preview}=fixture(t)
 const atoms=['H'],bonds=[]
 for(let i=0;i<45;i++){
  const c=atoms.length+1
  atoms.push('C',i===24?'O':'H','H')
  bonds.push([i?c-3:1,c,'Single'],[c,c+1,'Single'],[c,c+2,'Single'])
 }
 atoms.push('H'); bonds.push([atoms.length-3,atoms.length,'Single'])
 components.splice(0,2,add('personal/long.xsd',1,xml(atoms,bonds)))
 const flip=n=>atoms.length+1-n
 fs.writeFileSync(source,xml(atoms.reverse(),bonds.map(([u,v,k])=>[flip(u),flip(v),k]),true))
 assert.equal(preview().choices[0].error,undefined)
})

test('losing the second of two same-formula library files cannot make an ambiguous selection usable',t=>{
 const {add,components,draft,preview,validate,select,resolve}=fixture(t)
 const other=add('personal/duplicate.xsd',1,co2)
 components.push(other)
 assert.ok(preview().choices[0].error)
 fs.unlinkSync(resolve(other.key))
 draft.selectionA=select()
 assert.throws(()=>validate(),/duplicate.*同式.*编号/)
 components.pop()
 draft.selectionA=select()
 assert.doesNotThrow(()=>validate())
})

test('same-element ions must agree in formal charge, even when partial charges suggest a match',t=>{
 const {source,components,add,draft,select,validate,preview}=fixture(t)
 const model=xml(['Fe'],[]).replace(' XYZ',' FormalCharge="2/1" Charge="1.5" XYZ')
 const trajectory=xml(['Fe','Fe'],[],true).replaceAll(' XYZ',' FormalCharge="4/2" Charge="1.5" XYZ')
 components.splice(0,2,add('personal/iron.xsd',2,model))
 fs.writeFileSync(source,trajectory.replace('4/2','3/1'))
 draft.selectionA=JSON.stringify({...JSON.parse(select('')),formula:'Fe'})
 assert.throws(()=>validate(),/形式电荷/)
 fs.writeFileSync(source,trajectory.replace('4/2','+2').replace('Charge="1.5"','Charge="0.1"'))
 assert.equal(preview().choices[0].error,undefined)
 assert.ok(!preview().warning)
 draft.selectionA=JSON.stringify({...JSON.parse(select('')),formula:'Fe'})
 assert.doesNotThrow(()=>validate())
 fs.writeFileSync(source,trajectory.replace('4/2','2/0'))
 assert.match(preview().warning,/形式电荷/)
})

test('missing formal charge on either side warns without inferring charge from partial charge',t=>{
 const {source,components,add,preview}=fixture(t)
 for(const trajectoryMissing of [true,false]){
  const neutral=' Charge="0" XYZ'
  const ion=' FormalCharge="-1/1" Charge="-0.85" XYZ'
  components.splice(0,2,add('personal/chloride.xsd',1,xml(['Cl'],[]).replace(' XYZ',trajectoryMissing?ion:neutral)))
  fs.writeFileSync(source,xml(['Cl'],[],true).replace(' XYZ',trajectoryMissing?neutral:ion))
  const result=preview()
  assert.equal(result.choices[0].error,undefined)
  assert.match(result.warning,/chloride.*形式电荷未核对/)
 }
})

test('formal fractions are matched to bonded atoms, including equivalent oxygens in different order',t=>{
 const {source,components,add,preview}=fixture(t)
 const molecule=xml(['C','O','O'],[[1,2,'Single'],[1,3,'Single']])
 const charge=(s,a,b)=>s.replace('ID="996"', 'ID="996" FormalCharge="'+a+'"').replace('ID="994"','ID="994" FormalCharge="'+b+'"')
 components.splice(0,2,add('project/test.xsd',1,charge(molecule,'-1/2','0/1')))
 const trajectory=xml(['C','O','O'],[[1,2,'Single'],[1,3,'Single']],true)
 fs.writeFileSync(source,charge(trajectory,'0','-0.5'))
 assert.equal(preview().choices[0].error,undefined)
 fs.writeFileSync(source,charge(trajectory,'0','-1/3'))
 assert.match(preview().choices[0].error,/形式电荷/)
 fs.writeFileSync(source,charge(trajectory,'0','-1/2').replace(' FormalCharge="0"',''))
 assert.equal(preview().choices[0].error,undefined)
})

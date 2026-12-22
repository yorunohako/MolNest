import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, readdirSync, writeFileSync, existsSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chem } from '../runtime/chem.mjs'

function fixture(t) {
  const temp = mkdtempSync(join(tmpdir(), 'MolNest-构象-'))
  t.after(() => rmSync(temp, { recursive:true, force:true }))
  const data = join(temp, 'MolNest')
  function rpc(method, params) {
    const p = spawnSync(process.execPath, [join(import.meta.dirname,'../runtime/server.mjs')], {
      env:{...process.env, LOCALAPPDATA:temp}, input:JSON.stringify({method,params}),
      encoding:'utf8', windowsHide:true, timeout:30000,
    })
    assert.equal(p.status, 0, String(p.error || p.stderr))
    const reply = JSON.parse(p.stdout)
    if (!reply.ok) throw Error(reply.error)
    return reply.data
  }
  return {rpc, data, temp, file:name => join(data,'Library',name+'.xsd')}
}

test('MMFF94 selection and manual XSD use the original candidate coordinates across separate app RPCs', async t => {
  const {rpc, file, temp} = fixture(t)
  const input = {name:'分子甲', smiles:'CCO', conformers:10, optimization:'MMFF94'}
  const built = rpc('buildMolecule',input)
  const {key,hash,build:b} = built
  assert.deepEqual([built.formula,built.charge,built.atomCount], ['C2H6O',0,9])
  assert.deepEqual([b.method,b.requested,b.generated,b.usable,b.energyUnit], ['ETKDGv3',10,10,10,'kcal/mol'])
  assert.equal(b.optimization,'MMFF94')
  assert.ok(b.rdkit && b.reason && b.recordId)
  const converged = b.candidates.filter(c => c.status==='converged')
  assert.ok(converged.length>0)
  assert.equal(b.converged, converged.length)
  assert.equal(b.automaticId, converged.sort((a,b) => a.energy-b.energy || a.id-b.id)[0].id)
  assert.equal(b.selectedId,b.automaticId)
  assert.equal(b.selection,'auto')
  assert.ok(!('ensemble' in built))
  assert.deepEqual(rpc('buildResult',{key,hash}),built)
  const original = readFileSync(file(input.name),'utf8')
  const id = b.automaticId===1 ? 2 : 1
  const request = {name:'分子乙',key,hash,id,recordId:b.recordId,ensemble:{},report:{},smiles:'O'}
  const saved = rpc('saveConformer',request)
  assert.equal(readFileSync(file(input.name),'utf8'),original)
  assert.deepEqual([saved.build.selection,saved.build.selectedId,saved.build.automaticId],['manual',id,b.automaticId])
  assert.equal(new Date(saved.at).toISOString(),saved.at)
  assert.equal(saved.build.builtAt,built.at)
  assert.deepEqual(saved.build.candidates,b.candidates)
  assert.deepEqual(rpc('buildResult',{key:saved.key,hash:saved.hash}),saved)
  assert.throws(()=>rpc('saveConformer',request),/同名/)
  const generated = await chem('buildMolecule',{...input,outputPath:join(temp,'reference.xsd'),includeEnsemble:true})
  const coordinates = Array.from(readFileSync(file(request.name),'utf8').matchAll(/<Atom3d\b[^>]*\bXYZ="([^"]+)"/g), m=>m[1].split(',').map(Number))
  assert.deepEqual(coordinates,generated.ensemble.positions[id-1])
})

test('stale XSD, altered record, forged selection and missing provenance are rejected', t => {
  const {rpc, data, file} = fixture(t)
  const {key,hash,build} = rpc('buildMolecule',{name:'无优化',smiles:'CCO',conformers:3,optimization:'none'})
  assert.deepEqual([build.automaticId,build.converged,build.energyUnit],[1,0,null])
  assert.ok(build.candidates.every(c=>c.energy===null && c.status==='unoptimized'))
  const args={name:'另存',key,hash,id:2,recordId:build.recordId}
  for(const id of [0,4,1.5,'1'])assert.throws(()=>rpc('saveConformer',{...args,id}),/构象编号/)
  assert.throws(()=>rpc('saveConformer',{...args,recordId:'x'}),/失效/)
  const original = readFileSync(file('无优化'),'utf8')
  writeFileSync(file('无优化'),original+'\n')
  assert.throws(()=>rpc('saveConformer',args),/内容已变化/)
  const [changed] = rpc('inspect',{keys:[key]})
  assert.throws(()=>rpc('buildResult',changed),/失效/)
  writeFileSync(file('无优化'),original)
  const dir=join(data,'conformers')
  const path=join(dir,readdirSync(dir).find(f=>f.endsWith('.json')))
  writeFileSync(path,readFileSync(path,'utf8').replace('CCO','CCC'))
  assert.throws(()=>rpc('saveConformer',args),/损坏或被修改/)
  assert.equal(existsSync(file('另存')),false)
  const imported=rpc('import',{name:'导入',inputPath:file('无优化')})
  assert.equal(rpc('buildResult',imported),null)
})

test('single-atom bypass and actual UFF runs are distinguished',async t=>{
  const {temp}=fixture(t)
  const build=async(smiles,optimization)=>(await chem('buildMolecule',{smiles,optimization,conformers:2,outputPath:join(temp,optimization+'.xsd')})).build
  const atom=await build('[Na+]','MMFF94')
  assert.deepEqual([atom.method,atom.requestedOptimization,atom.optimization,atom.generated,atom.energyUnit],['singleAtom','MMFF94','none',1,null])
  const uff=await build('CC','UFF')
  assert.equal(uff.optimization,'UFF')
  assert.ok(uff.candidates.every(c=>Number.isFinite(c.energy)))
})


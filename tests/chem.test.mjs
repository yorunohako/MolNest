import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mkdtempSync, readFileSync, writeFileSync, existsSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chem } from '../runtime/chem.mjs'

function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'MolNest-化学-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return name => join(dir, name)
}

test('offline engine and independent worker failure', async () => {
  const status = await chem('chemStatus', {})
  assert.equal(status.available, true, status.error)
  const previous = process.env.MOLNEST_PYTHON
  try {
    process.env.MOLNEST_PYTHON = join(import.meta.dirname, 'missing-python.exe')
    const missing = await chem('chemStatus', {})
    assert.equal(missing.available, false)
    assert.match(missing.error, /MOLNEST_PYTHON/)
  } finally {
    if (previous === undefined) delete process.env.MOLNEST_PYTHON
    else process.env.MOLNEST_PYTHON = previous
  }
})

test('real 3D molecules, bond orders, ions and H-terminated repeats', async t => {
  const path = fixture(t)
  for (const [smiles, repeat, optimization, atomCount, formula, charge, bonds] of [
    ['O', 1, 'MMFF94', 3, 'H2O', 0, 2],
    ['[Na+]', 1, 'none', 1, 'Na', 1, 0],
    ['[Ca+2]', 1, 'MMFF94', 1, 'Ca', 2, 0],
    ['C#N', 1, 'none', 3, 'CHN', 0, 2],
    ['c1ccccc1', 1, 'UFF', 12, 'C6H6', 0, 12],
    ['*CC(O)*', 3, 'MMFF94', 23, 'C6H14O3', 0, 22],
    ['[*:1]CC[*:2]', 2, 'UFF', 14, 'C4H10', 0, 13],
  ]) {
    const outputPath = path(formula + '.xsd')
    const result = await chem('buildMolecule', { smiles, repeat, optimization, conformers: 2, outputPath })
    assert.equal(result.atomCount, atomCount)
    assert.equal(result.formula, formula)
    assert.equal(result.charge, charge)
    const xml = readFileSync(outputPath, 'utf8')
    const coordinates = Array.from(xml.matchAll(/<Atom3d\b[^>]*\bXYZ="([^"]+)"/g), m => m[1])
    assert.equal(coordinates.length, atomCount)
    assert.equal(new Set(coordinates).size, atomCount)
    assert.ok(coordinates.every(v => v.split(',').length === 3 && v.split(',').every(x => Number.isFinite(+x))))
    assert.equal((xml.match(/<Bond\b/g) || []).length, bonds)
    assert.ok(xml.includes('NumChildren="' + (atomCount + bonds) + '"'))
    if (smiles === 'O') assert.match(xml, /Connections="5,6"/)
    if (charge) assert.ok(xml.includes('FormalCharge="' + charge + '/1"'))
    if (smiles === 'C#N') assert.match(xml, /Type="Triple"/)
    if (smiles === 'c1ccccc1') assert.equal(xml.match(/<Bond [^>]*Type="Double"/g).length, 3)
  }
})

test('PDB preserves coordinates, charge and explicit CONECT bond orders without proximity bonding', async t => {
  const path = fixture(t)
  const inputPath = path('示例.pdb')
  const outputPath = path('结构.xsd')
  const source = 'CRYST1   10.000   10.000   10.000  90.00  90.00  90.00 P 1           1\n' +
    'HETATM    1  C   LIG A   1       1.000   0.500  -0.500  1.00  0.00           C  \n' +
    'HETATM    2  O   LIG A   1       2.100   0.500  -0.500  1.00  0.00           O  \n' +
    'HETATM    5 NA   SOD A   2       2.100   1.500  -0.500  1.00  0.00          NA1+\n'
  const pdb = source + 'CONECT    1    2    2\nCONECT    2    1    1\nEND\n'
  writeFileSync(inputPath, pdb)
  const result = await chem('convertPdb', { inputPath, outputPath })
  assert.equal(readFileSync(inputPath, 'utf8'), pdb)
  assert.equal(result.atomCount, 3)
  assert.equal(result.charge, 1)
  assert.equal(result.formula, 'CNaO')
  assert.match(result.warning, /CRYST1/)
  const xml = readFileSync(outputPath, 'utf8')
  assert.match(xml, /XYZ="1.0,0.5,-0.5"/)
  assert.match(xml, /Connects="2,3" Type="Double"/)
  assert.equal(xml.match(/<Bond\b/g).length, 1)
  writeFileSync(inputPath, source)
  const noBonds = await chem('convertPdb', { inputPath, outputPath: path('无键.xsd') })
  assert.match(noBonds.warning, /无键/)
  writeFileSync(inputPath, source + 'CONECT    1  999\n')
  await assert.rejects(chem('convertPdb', { inputPath, outputPath: path('无效.xsd') }), /CONECT/)
})

test('invalid input cannot create or replace an output', async t => {
  const path = fixture(t)
  const outputPath = path('existing.xsd')
  for (const args of [{ smiles: 'C(' }, { smiles: 'O', repeat: 2 }, { smiles: 'O', conformers: 0 },
    { smiles: 'C.C' }, { smiles: 'C', optimization: 'invalid' }]) {
    await assert.rejects(chem('buildMolecule', { ...args, outputPath }))
    assert.equal(existsSync(outputPath), false)
  }
  writeFileSync(outputPath, 'original')
  await assert.rejects(chem('buildMolecule', { smiles: 'O', outputPath }), /已存在/)
  assert.equal(readFileSync(outputPath, 'utf8'), 'original')
})


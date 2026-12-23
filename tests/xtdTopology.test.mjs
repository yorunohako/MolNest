import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {readTopology} from '../runtime/xtdTopology.mjs'

function parse(xml) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'xtd-topology-'))
  const file = path.join(dir, 'tiny.xtd')
  try {
    fs.writeFileSync(file, xml)
    return readTopology(file)
  } finally {
    if (fs.existsSync(file)) fs.unlinkSync(file)
    fs.rmdirSync(dir)
  }
}

// Two independent formates, one calcium ion. XML IDs, UserIDs and ordinals are distinct.
function fixture({base=10, reverse=false}={}) {
  const symbols = ['C','O','O','H','Ca','C','O','O','H']
  const atoms = symbols.map((symbol,i) => '<Atom3d ID="'+(base+i+1)+'" UserID="'+(50+i)+
    '" Components="'+symbol+'" XYZ="0.5,0.25,-0.5"/>')
  const edges = [[1,2],[1,3],[1,4],[6,7],[6,8],[6,9]]
  const bonds = edges.map(([u,v],i) => '<Bond ID="'+(101+i)+'" Connects="'+(u+base)+','+(v+base)+'"'+
    (i%3 === 0 ? ' Type="Double"' : '')+'/>')
  const links = [2,3,7,8].map((o,i) => {
    const d = 201+i, h = 301+i
    const ends = i%2 === 0 ? [base+o,base+5] : [base+5,base+o]
    return '<DistanceStretcher ID="'+d+'" RestrictedBy="'+h+'">'+
      '<RestrictableMonitorTriggerSet Objects="'+ends.join(',')+'"/></DistanceStretcher>'+
      '<HarmonicRestraint ID="'+h+'" RestrictsObjects="'+d+'" RestrictsProperties="Distance">'+
      '<Properties HarmonicForceConstant="50" HarmonicMinimum="2.1"/></HarmonicRestraint>'
  })
  return '<?xml version="1.0" encoding="latin1"?>\n<!DOCTYPE XSD []>\n<XSD>'+
    '<!--<Atom3d ID="999"/>-->'+atoms.join('')+(reverse ? bonds.reverse() : bonds).join('')+links.join('')+
    '<SpaceGroup GroupName="P1" AVector="10,0,0" BVector="2,12,0" CVector="1,2,8"/>'+
    '<Trajectory End="3" Type="trj"/></XSD>'
}

test('P1 maps fractional coordinates at the declared TRJ frame in atom order', () => {
  const t = parse(fixture())
  assert.equal(t.atoms,9)
  assert.equal(t.currentFrame,1)
  assert.equal(t.frameCount,3)
  assert.deepEqual(t.cell,[10,0,0,2,12,0,1,2,8])
  assert.ok(t.xyz instanceof Float64Array)
  assert.equal(t.xyz.length,27)
  assert.deepEqual([...t.xyz.slice(0,3)], [5,2,-4])
  assert.deepEqual(t.userIds,[50,51,52,53,54,55,56,57,58])
  assert.deepEqual(t.elements,['C','O','O','H','Ca','C','O','O','H'])
  assert.deepEqual(t.chainIds,[1,1,1,1,5,6,6,6,6])
  assert.deepEqual(t.carboxylCarbons,[0,1,1,0,0,0,6,6,0])
  assert.deepEqual(t.bridges,[{ca:5,left:[2,3],right:[7,8]}])
  assert.equal(parse(fixture().replace('End="3"','Frame="3" End="3"')).currentFrame,3)
})

test('only atom order, atom identities and the chemical graph affect the signature', () => {
  const xml = fixture()
  const {signature} = parse(xml)
  const moved = fixture({base:30,reverse:true}).replace('10,0,0','20,0,0').replace('0.5,0.25','0.8,0.33')
  assert.equal(parse(moved).signature,signature)
  assert.equal(parse(xml.replace('11,12','12,11')).signature,signature)
  assert.equal(parse(xml.replace('11,12','ci(2):2+11')).signature,signature)
  assert.notEqual(parse(xml.replace('UserID="51"','UserID="99"')).signature,signature)
  assert.notEqual(parse(xml.replace('Components="Ca"','Components="Mg"')).signature,signature)
  assert.notEqual(parse(xml.replace('Type="Double"','Type="Single"')).signature,signature)
  assert.notEqual(parse(xml.replace('11,12','16,12')).signature,signature)
  const reordered = xml.replace(/(<Atom3d ID="12"[^>]*>)(<Atom3d ID="13"[^>]*>)/,'$2$1')
  assert.notEqual(parse(reordered).signature,signature)
})

test('suggestions require four distinct restrained oxygens on two carboxylates in separate chains', () => {
  const xml = fixture()
  for (const [old,value] of [
    ['HarmonicForceConstant="50"','HarmonicForceConstant="0"'],
    ['RestrictedBy="301"','RestrictedBy="999"'],
    ['RestrictsObjects="201"','RestrictsObjects="204"'],
    ['RestrictsProperties="Distance"','RestrictsProperties="Angle"'],
    ['Objects="12,15"','Objects="13,15"'],
    ['Components="O"','Components="N"'],
    ['<SpaceGroup','<Bond Connects="14,19"/><SpaceGroup'],
    ['<SpaceGroup','<Bond Connects="12,19"/><SpaceGroup'],
  ]) assert.deepEqual(parse(xml.replace(old,value)).bridges,[],old)
})

test('inconsistent references, missing identity, malformed geometry and incompatible trajectories fail closed', () => {
  const xml = fixture()
  const linked = xml.replace('ID="11"','ID="11" Connections="101,102,103"')
  assert.deepEqual(parse(linked).bridges,parse(xml).bridges)
  assert.throws(() => parse(linked.replace('101,102,103','101,102,105')), /Connections/)
  for (const [old,value] of [
    ['UserID="50"',''],['UserID="51"','UserID="52"'],['ID="11"','ID="12"'],
    ['Components="Ca"','Components="Xx"'],['11,12','11,999'],['11,13','11,12'],
    ['0.5,0.25','NaN,0.25'],['CVector="1,2,8"','CVector="1,2,0"'],
    ['GroupName="P1"','GroupName="P2"'],['Type="trj"','Type="other"'],
    ['End="3"','End="3" Frame="4"'],['</XSD>',''],
    ['<!DOCTYPE XSD []>','<!DOCTYPE XSD [<!ENTITY test "ignored">]>']
  ]) assert.throws(() => parse(xml.replace(old,value)),/XTD/,old)
})

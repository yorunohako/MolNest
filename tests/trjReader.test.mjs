import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { readTrj } from '../runtime/trjReader.mjs'

function ints(...numbers) {
  const bytes = Buffer.alloc(numbers.length * 4)
  numbers.forEach((value, i) => bytes.writeUInt32BE(value, 4 * i))
  return bytes
}

function doubles(...numbers) {
  const bytes = Buffer.alloc(numbers.length * 8)
  numbers.forEach((value, i) => bytes.writeDoubleBE(value, 8 * i))
  return bytes
}

function fixture({ atomIds = [1, 2], hasVelocity = true, tilt = 0, version = 2010, coord = 0.25, badVolume = false, forceFlag = 0, dt = 0.1 } = {}) {
  const text = (value) => Buffer.concat([ints(1), Buffer.from(value.padEnd(80))])
  const records = [
    Buffer.concat([Buffer.from('MDTR'), ints(version), Buffer.alloc(76)]),
    text('Created by Materials Studio Forcite 23.1'), text('Molecular mechanics Forcite calculation'),
    ints(3, 0, 1, 0, 0, 0, 0, 0), Buffer.concat([ints(1, 2, 2), Buffer.from('MStudio ')]),
    ints(2, ...atomIds), Buffer.concat([ints(7), Buffer.from('NOTITLE')]), Buffer.concat([ints(5), Buffer.from('NOPAR')])
  ]
  for (let i = 0; i < 2; i++) {
    const meta = Buffer.alloc(492)
    meta.writeDoubleBE(3 + i * dt, 0)
    meta.writeUInt32BE(i * 100, 8)
    meta.writeDoubleBE(290 + i, 12)
    meta.writeDoubleBE(0.001, 28)
    meta.writeDoubleBE(-123.4 + i, 52)
    meta.writeUInt32BE(Number(hasVelocity), 476)
    meta.writeUInt32BE(forceFlag, 480)
    const pressure = Buffer.alloc(96)
    pressure.writeDoubleBE((8 + i) * 10 * 11 + Number(badVolume), 8)
    const box = Buffer.alloc(176)
    doubles(8 + i, 10, 11, tilt).copy(box, 16)
    records.push(meta, pressure, Buffer.alloc(32), box, Buffer.alloc(116),
      doubles(coord + i, 4), doubles(1, 5), doubles(-2, 6))
    if (hasVelocity) records.push(doubles(1, -1), doubles(2, -2), doubles(3, -3))
  }
  return Buffer.concat(records.flatMap(body => [ints(body.length), body, ints(body.length)]))
}

function reader(t) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'mn-trj-'))
  const file = path.join(folder, 'fixture.trj')
  t.after(() => {
    fs.rmSync(file, { force: true })
    fs.rmdirSync(folder)
  })
  return (data, opts) => {
    fs.writeFileSync(file, data)
    return Array.from(readTrj(file, { atoms: 2, cell: [8, 0, 0, 0, 10, 0, 0, 0, 11], frameCount: 2, ...opts }))
  }
}

test('Forcite MDTR reads cumulative time, interleaved vectors, instantaneous energy and the cell of each frame', t => {
  const read = reader(t)
  const [first, last] = read(fixture())
  assert.deepEqual([first.timePs, last.timePs], [3, 3.1])
  assert.deepEqual([first.temperatureK, last.potential], [290, -122.4])
  assert.deepEqual(first.xyz, Float64Array.of(0.25, 1, -2, 4, 5, 6))
  assert.deepEqual(last.xyz, Float64Array.of(1.25, 1, -2, 4, 5, 6))
  assert.deepEqual(last.velocities, Float64Array.of(1, 2, 3, -1, -2, -3))
  assert.deepEqual(last.cell, [9, 0, 0, 0, 10, 0, 0, 0, 11])
  assert.equal(read(fixture({ hasVelocity: false }))[1].velocities, undefined)
})

test('Forcite MDTR explicitly rejects partial, reordered, mismatched or unsupported trajectories', t => {
  const read = reader(t)
  assert.throws(() => read(fixture({ version: 2009 })), /MDTR/)
  assert.throws(() => read(fixture({ atomIds: [2, 1] })), /原子/)
  assert.throws(() => read(fixture(), { atoms: 3 }), /原子/)
  assert.throws(() => read(fixture(), { frameCount: 3 }), /帧/)
  assert.throws(() => read(fixture({ tilt: 0.1 })), /正交/)
  assert.throws(() => read(fixture({ badVolume: true })), /体积/)
  assert.throws(() => read(fixture({ coord: NaN })), /坐标/)
  assert.throws(() => read(fixture({ dt: 0 })), /时间/)
  assert.throws(() => read(fixture({ forceFlag: 1 })), /速度或力/)
  assert.throws(() => read(fixture(), { cell: [8, 1, 0, 0, 10, 0, 0, 0, 11] }), /正交/)
  const broken = fixture()
  assert.throws(() => read(broken.subarray(0, -2)), /截断|长度/)
  broken[broken.length - 1] ^= 1
  assert.throws(() => read(broken), /标记/)
})

test('Forcite MDTR matches the selected XTD frame and accepts periodic images only', t => {
  const read = reader(t)
  const selected = { currentFrame: 2, xyz: Float64Array.of(10.25, -9, 9, 4, 5, 6), cell: [9, 0, 0, 0, 10, 0, 0, 0, 11] }
  assert.equal(read(fixture(), selected).length, 2)
  assert.throws(() => read(fixture(), { ...selected, currentFrame: 1 }), /晶胞/)
  assert.throws(() => read(fixture(), { ...selected, currentFrame: 3, frameCount: undefined }), /当前帧/)
  assert.throws(() => read(fixture(), { ...selected, xyz: [10, -9, 9, 4, 5, 6] }), /原子 1/)
  assert.throws(() => read(fixture(), { ...selected, xyz: [10.25, -9, 9, 4, 5, NaN] }), /原子 2/)
  assert.throws(() => read(fixture(), { currentFrame: 1 }), /当前帧/)
})

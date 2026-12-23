import fs from 'node:fs'
import { makeMinimumImage } from './calcium.mjs'

// Materials Studio Forcite MDTR 2010: big-endian Fortran records. Validate
// record boundaries *before* interpreting fields or allocating vector planes.
function records(fd) {
  const size = fs.fstatSync(fd).size
  const marker = Buffer.alloc(4)
  let offset = 0
  function fill(bytes) {
    let i = 0
    while (i < bytes.length) {
      const count = fs.readSync(fd, bytes, i, bytes.length - i, offset)
      if (!count) throw new Error('TRJ 在字节 ' + offset + ' 处截断')
      i += count
      offset += count
    }
    return bytes
  }
  function read(length, target) {
    if (size - offset < length + 8) throw new Error('TRJ 记录截断，字节位置 ' + offset)
    if (fill(marker).readUInt32BE() !== length) throw new Error('不支持的 TRJ 记录长度，字节位置 ' + (offset - 4))
    const bytes = fill(target ?? Buffer.allocUnsafe(length))
    if (fill(marker).readUInt32BE() !== length) throw new Error('TRJ 记录尾标记不一致，字节位置 ' + (offset - 4))
    return bytes
  }
  return { read, remains: () => size - offset }
}

function checkHeader(read, atoms) {
  const header = read(84)
  if (header.toString('latin1', 0, 4) !== 'MDTR' || header.readUInt32BE(4) !== 2010 ||
      !/\bForcite\b/.test(read(84).toString('latin1', 4))) {
    throw new Error('暂只支持 Materials Studio Forcite MDTR 2010 轨迹')
  }
  read(84) // calculation description
  if (read(32).readUInt32BE() !== 3) throw new Error('TRJ 需要三维周期体系')
  const model = read(20)
  if (model.readUInt32BE() !== 1 || model.readUInt32BE(4) !== atoms || model.readUInt32BE(8) !== atoms ||
      model.toString('latin1', 12).trim() !== 'MStudio') {
    throw new Error('TRJ 必须是与 XTD 原子数一致的完整单体系轨迹')
  }
  const ids = read(4 + atoms * 4)
  if (ids.readUInt32BE() !== atoms) throw new Error('TRJ 原子数与 XTD 不符')
  for (let i = 1; i <= atoms; i++) {
    if (ids.readUInt32BE(i * 4) !== i) throw new Error('TRJ 原子顺序与 XTD 不符')
  }
  read(11) // NOTITLE
  read(9) // NOPAR
}

function readCell(box, volume) {
  // The first six cell entries are the three diagonal and three off-diagonal
  // components. Never substitute the static XTD box for an evolving frame.
  const a = box.readDoubleBE(16), b = box.readDoubleBE(24), c = box.readDoubleBE(32)
  if (![a, b, c, volume].every(v => Number.isFinite(v) && v > 0) ||
      ![40, 48, 56].every(i => Math.abs(box.readDoubleBE(i)) < 1e-9)) {
    throw new Error('TRJ 帧缺少有效的轴对齐正交晶胞')
  }
  if (Math.abs(a * b * c - volume) > 1e-7 * volume) throw new Error('TRJ 帧晶胞与体积不一致')
  return [a, 0, 0, 0, b, 0, 0, 0, c]
}

function readVectors(read, plane, atoms, label) {
  const values = new Float64Array(3 * atoms)
  for (let axis = 0; axis < 3; axis++) {
    read(plane.length, plane)
    for (let i = 0; i < atoms; i++) {
      const value = plane.readDoubleBE(i * 8)
      if (!Number.isFinite(value)) throw new Error('TRJ ' + label + '含无效数值')
      values[3 * i + axis] = value
    }
  }
  return values
}

// An unrelated TRJ can share both atom and frame counts. Match the actual
// XTD snapshot to its native frame, allowing wrapping and XML rounding.
function checkSnapshot(cell, reference, frameCell, xyz) {
  const tolerance = 1e-5 // Å
  if (!frameCell.every((value, i) => Math.abs(value - cell[i]) <= tolerance)) {
    throw new Error('XTD 当前帧晶胞与 TRJ 不符，请检查文件是否配套')
  }
  const distance = makeMinimumImage(frameCell)
  for (let i = 0; i < xyz.length; i += 3) {
    const x = reference[i], y = reference[i + 1], z = reference[i + 2]
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z) ||
        distance(xyz[i] - x, xyz[i + 1] - y, xyz[i + 2] - z) > tolerance) {
      throw new Error('XTD 当前帧原子 ' + (i / 3 + 1) + ' 坐标与 TRJ 不符，请检查文件是否配套')
    }
  }
}

// Read-only, streaming. Coordinates and cells are Cartesian Å, times are
// native ps (including any segment origin), velocities are raw TRJ values.
export function* readTrj(path, { atoms, cell, frameCount, currentFrame, xyz: reference } = {}) {
  if (!Number.isSafeInteger(atoms) || atoms < 1 || atoms > 10_000_000) throw new Error('XTD 原子数无效或超出读取上限')
  if (cell?.length !== 9 || !Array.from(cell).every((v, i) =>
    Number.isFinite(v) && (i % 4 === 0 ? v > 0 : Math.abs(v) < 1e-9))) {
    throw new Error('只支持轴对齐正交晶胞的 XTD')
  }
  if ((currentFrame != null || reference != null) &&
      (!Number.isSafeInteger(currentFrame) || currentFrame < 1 || reference?.length !== atoms * 3)) {
    throw new Error('缺少有效的 XTD 当前帧编号或全原子坐标')
  }
  const fd = fs.openSync(path, 'r')
  try {
    const { read, remains } = records(fd)
    checkHeader(read, atoms)
    const plane = Buffer.allocUnsafe(atoms * 8)
    let frames = 0
    let previous = -Infinity
    while (remains()) {
      if (frameCount != null && frames >= frameCount) throw new Error('TRJ 帧数超过 XTD 记录')
      const meta = read(492)
      const timePs = meta.readDoubleBE(0)
      const temperatureK = meta.readDoubleBE(12)
      const potential = meta.readDoubleBE(52)
      const hasVelocity = meta.readUInt32BE(476)
      if (hasVelocity > 1 || meta.readUInt32BE(480)) throw new Error('暂不支持此 TRJ 速度或力记录格式')
      if (![timePs, temperatureK, potential].every(Number.isFinite) || timePs <= previous || temperatureK < 0) {
        throw new Error('TRJ 第 ' + (frames + 1) + ' 帧时间、温度或势能无效')
      }
      const volume = read(96).readDoubleBE(8)
      read(32) // thermostat
      const frameCell = readCell(read(176), volume)
      read(116) // stress
      const xyz = readVectors(read, plane, atoms, '坐标')
      const velocities = hasVelocity ? readVectors(read, plane, atoms, '速度') : undefined
      frames++
      if (frames === currentFrame) checkSnapshot(cell, reference, frameCell, xyz)
      previous = timePs
      yield { timePs, temperatureK, potential, cell: frameCell, xyz, velocities }
    }
    if (currentFrame > frames) throw new Error('XTD 当前帧编号超过 TRJ 实际帧数')
    if (frames === 0 || (frameCount != null && frames !== frameCount)) throw new Error('TRJ 帧数为空或与 XTD 不符')
  } finally {
    fs.closeSync(fd)
  }
}

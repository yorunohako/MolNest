import fs from 'node:fs'
import {createHash} from 'node:crypto'

const symbols = new Set(('H He Li Be B C N O F Ne Na Mg Al Si P S Cl Ar K Ca Sc Ti V Cr Mn Fe Co Ni Cu Zn ' +
  'Ga Ge As Se Br Kr Rb Sr Y Zr Nb Mo Tc Ru Rh Pd Ag Cd In Sn Sb Te I Xe Cs Ba La Ce Pr Nd Pm Sm Eu Gd Tb ' +
  'Dy Ho Er Tm Yb Lu Hf Ta W Re Os Ir Pt Au Hg Tl Pb Bi Po At Rn Fr Ra Ac Th Pa U Np Pu Am Cm Bk Cf Es Fm ' +
  'Md No Lr Rf Db Sg Bh Hs Mt Ds Rg Cn Nh Fl Mc Lv Ts Og').split(' '))

function check(valid, detail) {
  if (!valid) throw new Error('XTD ' + detail)
}

function positive(value, field) {
  const n = Number(value)
  check(/^\d+$/.test(value) && Number.isSafeInteger(n) && n > 0, field + ' 无效')
  return n
}

function vector(source, field) {
  const parts = (source ?? '').split(',').map(s => s.trim())
  check(parts.length === 3 && parts.every(s => /^[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?$/.test(s) && Number.isFinite(Number(s))), field + ' 缺失或格式错误')
  return parts.map(Number)
}

function pair(source) {
  const compressed = /^ci\(2\):2\+(\d+)$/.exec(source)
  if (compressed) return [Number(compressed[1]), Number(compressed[1]) + 1]
  const parts = (source ?? '').split(',')
  return parts.length === 2 ? parts.map(x => Number(x.trim())) : []
}

function attributes(tag, start) {
  const values = Object.create(null)
  const re = /\s+([\w:.-]+)\s*=\s*(?:"([^"<]*)"|'([^'<]*)')/gy
  re.lastIndex = start
  let m
  while ((m = re.exec(tag))) {
    check(!Object.hasOwn(values, m[1]), '属性重复 ' + m[1])
    values[m[1]] = m[2] ?? m[3]
    start = re.lastIndex
  }
  check(/^\s*\/?>$/.test(tag.slice(start)), '标签属性不完整')
  return values
}

// MS stores FormalCharge separately from force-field partial charges.
function formalCharge(raw, uid) {
  if (raw == null) return null
  const match = /^([+-]?(?:\d+\.?\d*|\.\d+))(?:\s*\/\s*(\d+))?$/.exec(raw.trim())
  const denominator = Number(match?.[2] ?? 1)
  const charge = Number(match?.[1]) / denominator
  check(Number.isSafeInteger(denominator) && denominator > 0 && Number.isFinite(charge), '原子 ' + uid + ' 的形式电荷无效')
  return charge
}

// Only read the numeric P1 trajectory subset of MS XML. No entity expansion or external resources.
function parseXtd(xml, molecule = false, formalCharges) {
  const elements = [], userIds = [], fractional = [], bonds = [], restraints = [], distances = []
  const declared = [], bondById = new Map()
  const ids = new Set(), atomById = new Map(), users = new Set(), stack = []
  let group, trajectory, root = false, last = 0, distance, restraint
  const data = xml.replace(/^\xef\xbb\xbf/, '').replace(/<!--[\s\S]*?-->/g, '')
    .replace(/^\s*<\?xml\b[^>]*\?>/, '').replace(/^\s*<!DOCTYPE\s+XSD\s*(?:\[\s*\]\s*)?>/, '')
  for (const match of data.matchAll(/<(\/?)([\w:.-]+)(?=[\s/>])[^<>]*>/g)) {
    const [tag, close, name] = match
    check(!data.slice(last, match.index).includes('<'), '含未支持的 XML 声明或残缺标签')
    last = match.index + tag.length
    if (close) {
      check(stack.pop() === name, '标签未正确闭合 ' + name)
      if (name === 'DistanceStretcher') distance = null
      if (name === 'HarmonicRestraint') restraint = null
      continue
    }
    if (!stack.length) {
      check(name === 'XSD' && !root, '缺少唯一的 XSD 根节点')
      root = true
    }
    const empty = tag.endsWith('/>')
    const parent = stack.at(-1)
    if (!empty) stack.push(name)
    if (name === 'Properties' && !restraint) continue
    if (!['Atom3d','Bond','SpaceGroup','Trajectory','DistanceStretcher','RestrictableMonitorTriggerSet','HarmonicRestraint','Properties'].includes(name)) continue
    const a = attributes(tag, name.length + 1)
    if (a.ID != null) {
      const id = positive(a.ID, '对象 ID')
      check(!ids.has(id), '对象 ID 重复 ' + id)
      ids.add(id)
    }
    if (name === 'Atom3d') {
      const id = positive(a.ID, '原子 ID'), uid = molecule ? id : positive(a.UserID, '原子 UserID')
      check(!users.has(uid), '原子 UserID 重复 ' + uid)
      check(symbols.has(a.Components), '无法确认原子元素 ' + uid)
      users.add(uid)
      atomById.set(id, elements.length + 1)
      if (a.Connections != null) declared[elements.length + 1] = a.Connections
      elements.push(a.Components)
      formalCharges?.push(formalCharge(a.FormalCharge, uid))
      userIds.push(uid)
      if (!molecule) fractional.push(...vector(a.XYZ, '原子 ' + uid + ' 的 XYZ'))
    } else if (name === 'Bond') {
      const ends = pair(a.Connects)
      check(ends.length === 2 && ends.every(x => Number.isSafeInteger(x) && x > 0), 'Bond 的 Connects 无效')
      const bond = [ends[0], ends[1], a.Type ?? 'Single']
      if (a.ID) bondById.set(Number(a.ID), bond)
      bonds.push(bond)
    } else if (name === 'SpaceGroup') {
      check(!group, '含多个晶胞，无法确定轨迹映射')
      group = a
    } else if (name === 'Trajectory') {
      check(!trajectory, '含多个轨迹引用')
      trajectory = a
    } else if (name === 'DistanceStretcher' && !empty) {
      distance = {id:a.ID, by:a.RestrictedBy, pairs:[]}
      distances.push(distance)
    } else if (name === 'RestrictableMonitorTriggerSet' && parent === 'DistanceStretcher' && distance) {
      distance.pairs.push(pair(a.Objects))
    } else if (name === 'HarmonicRestraint' && !empty) {
      restraint = {id:a.ID, target:a.RestrictsObjects, kind:a.RestrictsProperties}
      restraints.push(restraint)
    } else if (name === 'Properties' && parent === 'HarmonicRestraint' && restraint) {
      restraint.active = Number(a.HarmonicForceConstant) > 0 && Number(a.HarmonicMinimum) > 0
    }
  }
  check(root && !stack.length && !data.slice(last).trim(), '文档不完整')
  check(elements.length, '找不到原子')
  if (molecule) {
    if (group || trajectory || /<SymmetrySystem\b/.test(data)) throw Error('配方需要非周期单分子 XSD')
    return {elements, atomById, bonds, bondById, declared}
  }
  check(group && (group.GroupName ?? '').replace(/\s/g,'') === 'P1' && (group.ITNumber == null || group.ITNumber === '1'), '仅支持 P1 周期体系')
  check(trajectory && trajectory.Type?.toLowerCase() === 'trj', '缺少 TRJ 轨迹声明')
  const frameCount = positive(trajectory.End, '轨迹帧数')
  const currentFrame = positive(trajectory.Frame ?? '1', '当前帧')
  check(currentFrame <= frameCount, '当前帧超出轨迹范围')
  const cell = ['AVector','BVector','CVector'].flatMap(k => vector(group[k], k))
  const [a,b,c,d,e,f,g,h,i] = cell
  const det = a*(e*i-f*h) - b*(d*i-f*g) + c*(d*h-e*g)
  check(Number.isFinite(det) && det > 1e-12, '晶胞体积无效')
  const xyz = new Float64Array(fractional.length)
  for (let n = 0; n < xyz.length; n += 3) {
    for (let j = 0; j < 3; ++j) {
      xyz[n+j] = fractional[n]*cell[j] + fractional[n+1]*cell[3+j] + fractional[n+2]*cell[6+j]
      check(Number.isFinite(xyz[n+j]), '原子坐标超出有效范围')
    }
  }
  return {elements, userIds, atomById, bonds, bondById, declared, distances, restraints, cell, xyz, currentFrame, frameCount}
}

// All atom references returned to callers are one-based *trajectory ordinals*.
// Object IDs may change between exports. Keep UserID in the signature to detect reorderings.
function connectivity({elements, atomById, bonds, bondById, declared}) {
  const parents = Array.from({length:elements.length+1}, (_, i) => i)
  const neighbors = parents.map(() => [])
  function find(n) {
    while (parents[n] !== n) {
      parents[n] = parents[parents[n]]
      n = parents[n]
    }
    return n
  }
  for (const bond of bonds) {
    const u = atomById.get(bond[0]), v = atomById.get(bond[1])
    check(u && v && u !== v && bond[2], 'Bond 指向不存在的原子或自身')
    bond[0] = Math.min(u,v)
    bond[1] = Math.max(u,v)
    const left = find(u), right = find(v)
    parents[Math.max(left,right)] = Math.min(left,right)
    neighbors[u].push(v)
    neighbors[v].push(u)
  }
  // If MS also wrote atom-to-bond references, neither side can silently lose an edge.
  declared.forEach((raw,n) => {
    const refs = !raw ? [] : raw.startsWith('ci(') ? pair(raw) : raw.split(',').map(Number)
    check((!raw || refs.length) && refs.length === neighbors[n].length && new Set(refs).size === refs.length &&
      refs.every(id => {
        const bond = bondById.get(id)
        return bond && (bond[0] === n || bond[1] === n)
      }), '原子 ' + n + ' 的 Connections 与 Bond 不一致')
  })
  bonds.sort((a,b) => a[0]-b[0] || a[1]-b[1])
  for (let i = 1; i < bonds.length; i++) {
    check(bonds[i-1][0] !== bonds[i][0] || bonds[i-1][1] !== bonds[i][1], '重复的 Bond 连接')
  }
  const chainIds = elements.map((_, i) => find(i+1))
  const carboxylCarbons = elements.map(() => 0)
  for (let c = 1; c <= elements.length; ++c) {
    if (elements[c-1] !== 'C' || neighbors[c].length !== 3) continue
    const oxygens = neighbors[c].filter(o => elements[o-1] === 'O' && neighbors[o].length === 1)
    if (oxygens.length === 2) for (const o of oxygens) carboxylCarbons[o-1] = c
  }
  return {chainIds, carboxylCarbons}
}

// A measured distance alone is not evidence of a restrained bridge.
function suggestBridges({elements, atomById, distances, restraints}, chainIds, carboxylCarbons) {
  const active = new Map(restraints.filter(r => r.id && r.active && r.kind === 'Distance').map(r => [r.id, r.target]))
  const byCa = new Map()
  for (const d of distances) {
    if (!d.id || active.get(d.by) !== d.id || d.pairs.length !== 1) continue
    let [ca, o] = d.pairs[0].map(id => atomById.get(id))
    if (elements[o-1] === 'Ca') [ca, o] = [o, ca]
    if (elements[ca-1] !== 'Ca' || elements[o-1] !== 'O') continue
    if (!byCa.has(ca)) byCa.set(ca, [])
    byCa.get(ca).push(o)
  }
  const bridges = []
  for (const [ca, oxygen] of byCa) {
    if (oxygen.length !== 4 || new Set(oxygen).size !== 4) continue
    const groups = new Map()
    for (const o of oxygen.sort((a,b) => a-b)) {
      const c = carboxylCarbons[o-1]
      if (!groups.has(c)) groups.set(c, [])
      groups.get(c).push(o)
    }
    if (groups.size !== 2 || groups.has(0)) continue
    const [left, right] = groups.values()
    if (left.length === 2 && right.length === 2 && chainIds[left[0]-1] !== chainIds[right[0]-1]) {
      bridges.push({ca, left, right})
    }
  }
  return bridges.sort((a,b) => a.ca-b.ca)
}

function readXml(path) {
  const stat = fs.statSync(path)
  check(stat.isFile() && stat.size > 0 && stat.size <= 256 * 1024 * 1024, '文件为空或超过 256 MB')
  return fs.readFileSync(path,'latin1')
}

// Compare the same chemical graph in a nonperiodic XSD and a P1 XTD.
// A free molecule need not have atom UserIDs, cell vectors or a trajectory.
export function readRecipeGraph(path, molecule = false) {
  const xml = readXml(path)
  const formalCharges = []
  const parsed = parseXtd(xml, molecule, formalCharges)
  const {elements, bonds} = parsed
  const {chainIds} = connectivity(parsed)
  return {elements, bonds, chainIds, formalCharges, hash:createHash('sha256').update(xml,'latin1').digest('hex')}
}

export function readTopology(path) {
  const parsed = parseXtd(readXml(path))
  const {elements,userIds,bonds,cell,xyz,currentFrame,frameCount} = parsed
  const {chainIds,carboxylCarbons} = connectivity(parsed)
  const signature = createHash('sha256').update(JSON.stringify([elements,userIds,bonds])).digest('hex')
  const bridges = suggestBridges(parsed,chainIds,carboxylCarbons)
  return {atoms:elements.length,elements,userIds,chainIds,carboxylCarbons,bridges,cell,xyz,currentFrame,frameCount,signature}
}

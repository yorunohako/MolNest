import { execFile } from 'node:child_process'
import fs from 'node:fs'
import crypto from 'node:crypto'
import { isAbsolute, join, basename, dirname } from 'node:path'
import { constants, setPriority } from 'node:os'

const worker = join(import.meta.dirname, 'chem.py')
const bundled = join(import.meta.dirname, 'chem-python', 'python.exe')

function run(method, params) {
  const python = process.env.MOLNEST_PYTHON || bundled
  if (!isAbsolute(python)) throw Error('MOLNEST_PYTHON 需要指向 Python 解释器的绝对路径')
  const env = { ...process.env, OMP_NUM_THREADS: '1', OPENBLAS_NUM_THREADS: '1', MKL_NUM_THREADS: '1' }
  delete env.RDBASE
  const input = JSON.stringify({ method, params })
  return new Promise((resolve, reject) => {
    const child = execFile(python, ['-I', '-B', '-X', 'utf8', worker], {
      windowsHide: true, cwd: import.meta.dirname, env,
      timeout: method === 'chemStatus' ? 20000 : 600000, maxBuffer: maxRecord,
    }, (err, stdout, stderr) => {
      if (err?.code === 'ENOENT') return reject(Error('找不到化学运行环境，请检查 chem-python 或 MOLNEST_PYTHON'))
      if (err?.killed) return reject(Error('化学建模进程超时或被终止，请减少重复次数或构象数量'))
      if (err) return reject(Error(stderr.trim().slice(-600) || err.message))
      try {
        const result = JSON.parse(stdout)
        if (result.error) throw Error(result.error)
        resolve(result)
      } catch (error) {
        reject(error)
      }
    })
    if (child.pid) {
      try { setPriority(child.pid, constants.priority.PRIORITY_LOW) }
      catch (error) { child.kill(); reject(error); return }
    }
    child.stdin.on('error', error => { if (error.code !== 'EPIPE') reject(error) })
    child.stdin.end(input, 'utf8')
  })
}

// Serialize calls sharing this worker wrapper. Each app RPC has its own process.
let previous = Promise.resolve()
export async function chem(method, params, dataDir) {
  if (!['chemStatus', 'buildMolecule', 'saveConformer', 'convertPdb'].includes(method)) throw Error('未知建模操作')
  const task = previous.then(() => run(method, params))
  previous = task.catch(() => {})
  if (method === 'chemStatus') {
    try { return await task }
    catch (error) { return { available: false, error: error.message } }
  }
  return task
}

// The server is restarted for every RPC. Keep candidates private to this local
// installation and bind each signed record to the library path and exact XSD.
const maxRecord = 8 * 1024 * 1024 // 100 × 512 triplets of finite double coordinates + topology
function recordPath(dir, file) {
  const identity = join(fs.realpathSync(dirname(file)), basename(file))
  return join(dir, crypto.createHash('sha256').update(identity).digest('hex') + '.json')
}

function sign(dir, path, payload, create = false) {
  const keyFile = join(dir, 'key')
  if (create && !fs.existsSync(keyFile)) {
    try { fs.writeFileSync(keyFile, crypto.randomBytes(32), { flag: 'wx', mode: 0o600 }) }
    catch (error) { if (error.code !== 'EEXIST') throw error }
  }
  if (fs.lstatSync(keyFile, {throwIfNoEntry:false})?.size !== 32) throw Error('构建记录密钥缺失或损坏，请重新构建')
  return crypto.createHmac('sha256', fs.readFileSync(keyFile)).update(basename(path)).update(payload).digest('hex')
}

function readRecord(data, file, hash) {
  const dir = join(data, 'conformers'), path = recordPath(dir, file)
  const stat = fs.lstatSync(path, { throwIfNoEntry:false })
  if (!stat) return null
  const invalid = Error('构建记录已损坏或被修改，请重新构建')
  if (!stat.isFile() || stat.size > maxRecord) throw invalid
  let record
  try { record = JSON.parse(fs.readFileSync(path, 'utf8')) }
  catch (error) { throw error instanceof SyntaxError ? invalid : error }
  if (!record || typeof record.recordId !== 'string') throw invalid
  const { recordId, ...payload } = record
  if (sign(dir, path, JSON.stringify(payload)) !== recordId) throw invalid
  const { result, ensemble, sourceHash } = payload
  if (sourceHash !== hash) throw Error('组分内容已变化，原构建记录已失效，请重新构建')
  result.build.recordId = recordId
  return { result, ensemble }
}

export function buildResult(data, file, hash) {
  return readRecord(data, file, hash)?.result ?? null
}

export async function publishConformer(data, file, params, source) {
  const dir = join(data, 'conformers')
  fs.mkdirSync(dir, {recursive:true})
  const path = recordPath(dir, file)
  let method = 'buildMolecule', args = { ...params, includeEnsemble:true }, ensemble
  if (source) {
    const prior = readRecord(data, source.file, source.hash)
    if (!prior || prior.result.build.recordId !== params.recordId) throw Error('构建记录已失效，请重新查看构象')
    const report = prior.result.build
    const candidate = report.candidates.find(c => c.id === params.id)
    if (!candidate || candidate.status === 'failed') throw Error('请选择有效的构象编号')
    delete report.recordId
    ensemble = prior.ensemble
    method = 'saveConformer'
    args = { id:params.id, report, ensemble }
  }
  const staged = join(dir, crypto.randomUUID()+'.xsd')
  const pending = staged+'.tmp'
  try {
    const result = await chem(method, { ...args, outputPath:staged })
    ensemble ??= result.ensemble
    delete result.ensemble
    const sourceHash = crypto.createHash('sha256').update(fs.readFileSync(staged)).digest('hex')
    result.at = new Date().toISOString()
    result.build.builtAt ??= result.at
    const payload = { sourceHash, result, ensemble }
    const recordId = sign(dir, path, JSON.stringify(payload), true)
    const record = JSON.stringify({recordId, ...payload})
    if (Buffer.byteLength(record) > maxRecord) throw Error('构象记录过大，请减少构象数')
    fs.writeFileSync(pending, record, {flag:'wx'})
    if (source && (fs.statSync(source.file).size > maxRecord ||
        source.hash !== crypto.createHash('sha256').update(fs.readFileSync(source.file)).digest('hex')))
      throw Error('原组分内容已变化，请重新选择')
    fs.copyFileSync(staged, file, fs.constants.COPYFILE_EXCL)
    try { fs.renameSync(pending, path) }
    catch (error) { throw Error('XSD 已入库，构建记录未能保存。'+error.message) }
    result.build.recordId = recordId
    return { result, sourceHash }
  } finally {
    for (const f of [staged,pending]) if (fs.existsSync(f)) fs.unlinkSync(f)
  }
}

'use strict'

// Usage: node smoke.cjs <unpacked directory containing MolNest.exe and runtime>
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const {execFileSync} = require('node:child_process')
const {createRequire} = require('node:module')
const {join} = path
const nodeFlags = ['--no-global-search-paths']

function launch(root) {
  const runtime = join(root, 'runtime')
  const node = join(runtime, 'node.exe')
  assert(!fs.existsSync(join(root, 'src-tauri')), '请使用独立解压的便携包，勿在开发目录执行')
  for (const f of [join(root, 'MolNest.exe'), node, join(runtime, 'server.mjs'),
    join(runtime, 'chem-python', 'python.exe'), join(runtime, 'MS-MCP', 'src', 'index.js')]) {
    const stat = fs.statSync(f, {throwIfNoEntry:false})
    assert(stat?.isFile() && stat.size, '缺少文件或文件为空 ' + f)
  }

  const base = fs.realpathSync.native(os.tmpdir())
  const tmp = fs.mkdtempSync(join(base, 'MolNest022-smoke-'))
  try {
    const win = process.env.SystemRoot
    const profile = join(tmp, 'profile')
    const env = {
      SYSTEMROOT:win, WINDIR:win, SYSTEMDRIVE:path.parse(win).root.slice(0,2),
      PATH:join(win, 'System32'), TEMP:tmp, TMP:tmp, USERNAME:'portable-test',
      USERPROFILE:profile, HOME:profile, HOMEDRIVE:profile.slice(0,2), HOMEPATH:profile.slice(2),
      LOCALAPPDATA:join(profile, 'AppData', 'Local'), APPDATA:join(profile, 'AppData', 'Roaming'),
      MS_INSTALL_ROOT:join(tmp, 'no-ms'), MS_MCP_WORK_ROOT:join(tmp, 'workspace'),
      MS_MCP_DASHBOARD_AUTOSTART:'0', MS_MCP_DASHBOARD_AUTO_OPEN:'0'
    }
    for (const dir of [env.LOCALAPPDATA, env.APPDATA]) fs.mkdirSync(dir, {recursive:true})
    // Start even the SDK client under the package's Node with a fresh environment.
    execFileSync(node, [...nodeFlags, __filename, root, '--isolated'], {
      cwd:tmp, env, windowsHide:true, timeout:180000, stdio:['ignore','inherit','inherit']
    })
  } finally {
    assert.equal(path.dirname(tmp), base)
    assert.match(path.basename(tmp), /^MolNest022-smoke-[A-Za-z0-9]{6}$/)
    assert.equal(fs.realpathSync.native(tmp), tmp)
    fs.rmSync(tmp, {recursive:true, maxRetries:3})
  }
}

function rpc(runtime, method, params = {}) {
  const raw = execFileSync(process.execPath, [...nodeFlags, join(runtime, 'server.mjs')], {
    input:JSON.stringify({method, params}), encoding:'utf8', windowsHide:true,
    timeout:30000, maxBuffer:4 * 1024 * 1024
  })
  const reply = JSON.parse(raw)
  assert.equal(reply.ok, true, method + ' ' + reply.error)
  return reply.data
}

function checkApp(runtime, tmp) {
  const request = (method, params) => rpc(runtime, method, params)
  const {prefs, keys} = request('init')
  const library = join(process.env.LOCALAPPDATA, 'MolNest', 'Library')
  assert.deepEqual(prefs, {library, recent:[], installRoot:''}, '初始配置不为空或个人库未隔离')
  assert.deepEqual(fs.readdirSync(library), [])
  assert.deepEqual(request('jobs'), [], '新配置不应有历史任务')
  assert.deepEqual(keys.sort(), ['builtin/CAL.xsd', 'builtin/HOH.xsd', 'builtin/SOD.xsd'])
  const rows = request('inspect', {keys})
  assert.deepEqual(rows.map(r => [r.formula, r.atoms, r.charge]), [['Ca',1,2], ['H2O',3,0], ['Na',1,1]])
  const status = request('chemStatus')
  assert(status.available && status.rdkit, status.error)
  const molecule = {name:'乙醇', smiles:'CCO', repeat:1, conformers:3, optimization:'MMFF94'}
  const built = request('buildMolecule', molecule)
  const {key, hash, build} = built
  assert.deepEqual([key, built.formula, built.atomCount, built.charge], ['personal/乙醇.xsd', 'C2H6O', 9, 0])
  assert.deepEqual([build.rdkit, build.method, build.optimization, build.generated, build.selection],
    [status.rdkit, 'ETKDGv3', 'MMFF94', 3, 'auto'])
  const converged = build.candidates.filter(c => c.status === 'converged')
  assert(converged.length && converged.every(c => Number.isFinite(c.energy)))
  assert.equal(build.selectedId, converged.sort((a,b) => a.energy-b.energy || a.id-b.id)[0].id)
  assert.deepEqual(request('buildResult', {key, hash}), built)

  const project = {
    version:1, name:'未命名项目', molecule, builds:[built],
    components:[{key, hash, count:1}, {key:rows[1].key, hash:rows[1].hash, count:10}],
    input:{key,hash}, boxMode:'density', box:[10,10,10], density:1, forcefield:'COMPASSIII',
    quality:'Medium', module:'Forcite', cores:1, choices:{Forcite:[], DMol3:[], CASTEP:[]},
    settings:{}, logMode:'ask', workflow:{auto:true, steps:[{
      id:'step1', module:'Forcite', task:'Dynamics', source:{key,hash}, guests:[],
      settings:{Ensemble3D:'NPT', TimeStep:0.5, NumberOfSteps:40}
    }]}
  }
  const first = request('save', {file:join(tmp,'示例.molp'), project})
  assert.equal(first.project.name, '示例')
  const file = join(tmp,'另存项目.molp')
  const copy = request('save', {file, project:{...first.project, name:'另存项目'}, fork:true})
  assert(copy.project.projectId && copy.project.projectId !== first.project.projectId)
  const reopened = request('open', {file})
  assert.deepEqual(reopened, copy)
  for (const k of ['components','input','molecule','workflow']) assert.deepEqual(reopened.project[k], project[k])
  assert.deepEqual(reopened.project.builds[0].build, build)
  assert.deepEqual(request('open', {file:first.file}), first)
  const later = request('init')
  assert.deepEqual(later.prefs.recent, [first.file, file])
  assert.deepEqual(later.keys.sort(), [...keys, key])
  return {builtin:rows.map(r => r.formula), initialPersonal:0, initialJobs:0, rdkit:status.rdkit,
    formula:built.formula, generated:build.generated, converged:converged.length, saveAsAndReopen:true}
}

async function checkMcp(runtime) {
  const repo = join(runtime, 'MS-MCP')
  const fromPackage = createRequire(join(repo, 'package.json'))
  const {Client} = fromPackage('@modelcontextprotocol/sdk/client/index.js')
  const {StdioClientTransport} = fromPackage('@modelcontextprotocol/sdk/client/stdio.js')
  const local = rpc(runtime, 'officialCatalog')
  const expected = {Forcite:[8,907], Analysis:[30,198], Sorption:[5,344], DMol3:[9,1284], CASTEP:[13,2460]}
  const client = new Client({name:'MolNest-offline-smoke', version:'0.2.2'})
  const call = async (name, args = {}) => {
    const res = await client.callTool({name, arguments:args})
    assert(!res.isError, res.content[0]?.text)
    return JSON.parse(res.content[0].text)
  }
  try {
    await client.connect(new StdioClientTransport({
      command:process.execPath, args:[...nodeFlags, join(repo,'src','index.js')], env:process.env,
      cwd:process.cwd()
    }))
    const status = await call('ms_status')
    assert.equal(status.workRoot, process.env.MS_MCP_WORK_ROOT)
    assert.equal(status.installRoot, process.env.MS_INSTALL_ROOT)
    assert.equal(status.runMatScriptExists, false)
    assert.equal(status.projectSessionActive, false)
    const tools = (await client.listTools()).tools.map(t => t.name)
    for (const name of ['ms_official_catalog','ms_official_run']) assert(tools.includes(name), name)
    const {ok, modules} = await call('ms_official_catalog')
    assert.equal(ok, true)
    assert.deepEqual(Object.keys(modules).sort(), Object.keys(expected).sort())
    assert.deepEqual(Object.keys(local).sort(), Object.keys(expected).sort())
    const results = {}
    let tasks = 0, parameters = 0
    for (const [module, names] of Object.entries(modules)) {
      assert.deepEqual([...names].sort(), Object.keys(local[module]).sort())
      let count = 0
      for (const task of names) {
        const detail = await call('ms_official_catalog', {module,task})
        assert.deepEqual([detail.ok, detail.module, detail.task], [true, module, task])
        assert.deepEqual(detail.settings, local[module][task].settings, module + '.' + task)
        count += Object.keys(detail.settings).length
      }
      assert.deepEqual([names.length, count], expected[module], module)
      results[module] = {tasks:names.length, parameters:count}
      tasks += names.length
      parameters += count
    }
    assert.deepEqual([tasks, parameters], [65, 5193])
    return {tasks, parameters, modules:results}
  } finally {
    await client.close()
  }
}

async function main() {
  assert(process.argv[2], '用法 node smoke.cjs <解压后含 MolNest.exe 的目录>')
  const root = fs.realpathSync.native(process.argv[2])
  if (process.argv[3] !== '--isolated') return launch(root)
  const runtime = join(root, 'runtime'), tmp = process.cwd()
  assert.equal(process.execPath, join(runtime, 'node.exe'))
  assert.equal(process.env.LOCALAPPDATA, join(tmp,'profile','AppData','Local'))
  assert.equal(process.env.MS_MCP_WORK_ROOT, join(tmp,'workspace'))
  assert.equal(process.env.MS_INSTALL_ROOT, join(tmp,'no-ms'))
  assert.equal(process.env.MS_MCP_DASHBOARD_AUTOSTART, '0')
  assert.equal(process.env.MS_MCP_DASHBOARD_AUTO_OPEN, '0')
  os.setPriority(0, os.constants.priority.PRIORITY_LOW)
  const app = checkApp(runtime, tmp)
  const mcp = await checkMcp(runtime)
  console.log(JSON.stringify({ok:true, node:process.version, app, mcp, msExecuted:false, guiLaunched:false}))
}

main().catch(err => { console.error(err.stack); process.exitCode = 1 })

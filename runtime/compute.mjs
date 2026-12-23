import {createWorkDir} from './workdir.mjs'
import {assertInstalledTasks,scanInstalledHelp} from './msHelpCheck.mjs'
import {installedTasks} from './preflight.mjs'
import {msCompatibility} from './msCompatibility.mjs'
import fs from 'node:fs'
import {admit,control,digest,dispatch,exclusive,history,queueSnapshot,write} from './queue.mjs'
import {recordSubmission,checkTrajectory,effectiveSettings,trajectoryStamp} from './history.mjs'
import {checkHarmonics,checkWorkflow,checkTrajectorySnapshots,workflowArgs,workflowOutput} from './flowEngine.mjs'
import {forceSummary} from './forceSummary.mjs'
import {verifyStep} from './verification.mjs'
import {officialCatalog,checkOfficial} from './official.mjs'
import {packOptionsSchema} from './MS-MCP/src/packingOptions.js'
import {catalog,checkResearch,groupSummary} from './research.mjs'
import path from 'node:path'
import {isDeepStrictEqual} from 'node:util'
import os from 'node:os'
import { randomBytes } from 'node:crypto'
import { spawn, execFileSync } from 'node:child_process'
import { once } from 'node:events'
import { createRequire } from 'node:module'
import { setTimeout as delay } from 'node:timers/promises'
import { assertInside } from './MS-MCP/src/config.js'

const runtime = import.meta.dirname
const bundled = path.join(runtime, 'MS-MCP')
const entry = path.join(bundled, 'src', 'index.js')
const requireMcp = createRequire(path.join(bundled, 'package.json'))
const iso = () => new Date().toISOString()
const file = (dir, name) => path.join(dir, name)
const read = p => JSON.parse(fs.readFileSync(p, 'utf8'))
function check(ok, message) {
  if (!ok) throw new Error(message)
}
function hasRunner(dir) {
  try { return !!dir && fs.statSync(path.join(dir,'etc/Scripting/bin/RunMatScript.bat')).isFile() }
  catch { return false }
}
function findInstallation(discover=false) {
  const preferred=process.env.MS_INSTALL_ROOT
  if(preferred && (!discover || hasRunner(preferred))) return preferred
  const bases=new Set([process.env.ProgramFiles,process.env['ProgramFiles(x86)'],
    'C:/Program Files','C:/Program Files (x86)','C:/','D:/Program Files','D:/Program Files (x86)','D:/']
    .filter(Boolean).map(p=>path.resolve(p,'BIOVIA')))
  for(const base of bases) {
    try {
      const names=fs.readdirSync(base).filter(n=>/^Materials Studio(?: \d+(?:\.\d+)*)?$/i.test(n))
        .sort((a,b)=>b.localeCompare(a,'en',{numeric:true}))
      for(const name of names) {
        const dir=path.join(base,name)
        if(hasRunner(dir))return dir
      }
    } catch { continue }
  }
  if(discover && process.platform==='win32') {
    // Read only machine-wide installation metadata, never execute an uninstall string.
    try {
      const ps=path.join(process.env.SystemRoot,'System32/WindowsPowerShell/v1.0/powershell.exe')
      const command="[Console]::OutputEncoding=[System.Text.Encoding]::UTF8; Get-ItemProperty -Path 'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*','HKLM:\\SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*' -ErrorAction SilentlyContinue | Where-Object { $_.DisplayName -like '*Materials Studio*' } | Select-Object -ExpandProperty InstallLocation -ErrorAction SilentlyContinue; exit 0"
      const dirs=execFileSync(ps,['-NoProfile','-NonInteractive','-Command',command],
        {encoding:'utf8',windowsHide:true,timeout:4000,stdio:['ignore','pipe','ignore']})
      for(const line of dirs.split(/\r?\n/)){
        const dir=line.trim()
        if(/^[A-Za-z]:[\\/]/.test(dir)&&hasRunner(dir))return path.resolve(dir)
      }
    } catch { /* Manual selection remains available. */ }
  }
  return preferred||''
}
function environment(discover=false) {
  const installRoot=findInstallation(discover)
  try {
    check(fs.statSync(entry).isFile(),'未找到内置 MCP')
    requireMcp.resolve('@modelcontextprotocol/sdk/client/index.js')
    check(hasRunner(installRoot),'未找到 RunMatScript.bat，请选择 Materials Studio 安装目录。')
    return {available:true,installRoot}
  } catch(e) { return {available:false,installRoot,error:e.message} }
}
async function checkConnection(dataDir) {
  const env=environment(true)
  let link, mcp=false
  try {
    const dir=path.resolve(dataDir,'connection')
    fs.mkdirSync(path.join(dir,'ms'),{recursive:true})
    link=await connect(dir,env.installRoot||path.join(dir,'unconfigured'))
    const status=await link.call('ms_status',{})
    check(status.ok!==false && typeof status.installRoot==='string',status.error||'MCP 状态响应无效')
    mcp=true
    check(env.available,env.error)
    check(status.installRootExists && status.runMatScriptExists &&
      path.relative(env.installRoot,status.installRoot)==='' &&
      path.relative(dir,status.workRoot)==='' && status.projectRootExists,
      '请核对 MS 安装路径及工作目录权限。')
    return {...env,mcp,checkedAt:iso()}
  } catch(e) {
    return {...env,mcp,available:false,error:e.message,checkedAt:iso()}
  } finally { if(link)await link.close() }
}

const tasks = {
  DMol3: ['GeometryOptimization'],
  Forcite: ['Energy', 'GeometryOptimization', 'Dynamics'],
  CASTEP: ['Energy', 'GeometryOptimization', 'Dynamics', 'ElasticConstants',
    'Frequency', 'DensityOfStates', 'PartialDensityOfStates', 'BandStructure',
    'BandStructureAndDOS', 'ChargeDensity', 'DensityDifference']
}
export function validate(p,staged=false) {
  check(['pack','compute','adsorption','research','official','workflow'].includes(p.kind), '请选择装填或计算')
  if(p.batch)check(p.batch===true&&p.kind==='research'&&p.module==='trajectory','仅轨迹分析支持组合运行')
  check(typeof p.name === 'string' && p.name.trim(), '请填写任务名称')
  check(typeof p.resultsDir === 'string' && path.isAbsolute(p.resultsDir), '请指定项目结果目录')
  check(['merged', 'separate', 'both'].includes(p.logMode), '日志模式无效')
  check(Number.isInteger(p.cores) && p.cores > 0 && p.cores <= 256, '请指定 1 到 256 的整数核数')
  if(p.module==='Forcite'&&(p.kind==='compute'||p.kind==='official')){
    for(const step of p.tasks||[]){
      const v=step.settings?.MaxIterations
      if(step.task==='GeometryOptimization'&&v!==undefined)check(Number.isSafeInteger(v)&&v>0,'几何优化上限须为正整数步')
    }
  }
  if(p.kind==='workflow')checkWorkflow(p)
  else if(p.kind==='official')checkOfficial(p,staged)
  else if(p.kind==='research')checkResearch(p,staged)
  else if (p.kind==='adsorption') {
    const iso=p.module==='Sorption',a=p.parameters
    check((iso||p.module==='AdsorptionLocator')&&p.tasks?.length===1&&p.tasks[0].task===(iso?'AdsorptionIsotherm':'SimulatedAnnealing'),'无效吸附任务')
    check(Array.isArray(p.components)&&p.components.length>=2&&(!iso||p.components.length===2),'检查吸附剂与吸附质数量')
    check(['Universal','COMPASSIII','Dreiding','cvff','pcff'].includes(p.forcefield)&&['Coarse','Medium','Fine'].includes(p.quality),'请检查吸附力场及精度')
    const integer=(n,max,min=1)=>Number.isInteger(n)&&n>=min&&n<=max
    if(iso){
      check([a.temperatureK,a.startKPa,a.endKPa].every(Number.isFinite)&&a.temperatureK>=.01&&a.startKPa>0&&a.endKPa>a.startKPa,'检查温度及逸度范围')
      check(integer(a.intervals,10000)&&integer(a.equilibrationSteps,1e9,0)&&integer(a.productionSteps,1e9)&&typeof a.logScale==='boolean','检查采样参数')
    }else check(integer(a.cycles,1000)&&p.components.slice(1).every(g=>integer(g.count,2147483647)),'请检查退火循环数和吸附质数量')
  } else if (p.kind === 'pack') {
    if(p.packOptions!==undefined)packOptionsSchema.parse(p.packOptions)
    check(Array.isArray(p.components) && p.components.length, '请添加分子')
    for (const c of p.components) {
      check(Number.isInteger(c.count) && c.count > 0 && c.count <= 2147483647, '分子数须为正整数且不超过 2147483647')
    }
    check((p.targetDensity != null) !== (p.boxLengths != null), '请指定密度或盒尺寸，两者选一')
    if (p.boxLengths != null) {
      check(Array.isArray(p.boxLengths) && p.boxLengths.length === 3 &&
        p.boxLengths.every(n => Number.isFinite(n) && n > 0), '请填写三个正数盒长（Å）')
    } else check(Number.isFinite(p.targetDensity) && p.targetDensity >= 0.0001, '密度至少为 0.0001 g/cm³')
    check(typeof p.forcefield === 'string' && p.forcefield.trim(), '请选择力场')
    check(['Coarse', 'Medium', 'Fine'].includes(p.quality), '装填精度无效')
  } else {
    if (p.module === 'DMol3') check(p.tasks?.length === 1 && p.tasks[0].task === 'GeometryOptimization',
      'DMol³ 仅支持独立单步几何优化（尚未经真实 MS 验证）')
    check(Object.hasOwn(tasks, p.module) && Array.isArray(p.tasks) && p.tasks.length, '请选择计算模块和步骤')
    for (const {task, settings = {}} of p.tasks) {
      check(tasks[p.module].includes(task), '不支持的计算步骤 ' + task)
      check(settings && typeof settings === 'object' && !Array.isArray(settings), '计算参数格式无效')
      for (const [k, v] of Object.entries(settings)) {
        const numbered=p.module==='Forcite'&&/^[23]D/.test(k)&&Object.hasOwn(officialCatalog.Forcite[task].settings,k)
        check((numbered||/^[A-Za-z][A-Za-z0-9_]*$/.test(k)) && !['constructor','prototype'].includes(k)
          && (Number.isFinite(v) || typeof v === 'boolean' || typeof v === 'string' && !v.includes('\0')),
          '计算参数无效 ' + k)
      }
    }
  }
  const inputs = p.kind === 'compute' ? [p] : p.components
  const seen = new Set()
  for (const {inputDocument: src} of inputs) {
    check(typeof src === 'string' && path.isAbsolute(src) && (p.kind==='official'||p.kind==='workflow'||p.kind==='research'||/\.xsd$/i.test(src)), '需要有效的输入路径')
    const stat = fs.statSync(src)
    check(stat.isFile() && stat.size > 0, '需要非空 XSD 结构文件')
    const real = fs.realpathSync.native(src).toLowerCase()
    check(!seen.has(real), '同一结构请合并数量')
    seen.add(real)
  }
  return inputs
}

async function submit(root,p){
  const inputs=validate(p)
  const env=environment()
  check(env.available,env.error)
  assertInstalledTasks(env.installRoot,await installedTasks(p),officialCatalog)
  const id=randomBytes(8).toString('hex')
  const record=file(root,id)
  const state=await exclusive(root,async()=>{
    admit(root,p)
    fs.mkdirSync(p.resultsDir,{recursive:true})
    const disk=fs.statfsSync(p.resultsDir)
    const need=inputs.reduce((sum,{inputDocument:f})=>sum+fs.statSync(f).size+(/\.xtd$/i.test(f)?fs.statSync(f.slice(0,-4)+'.trj').size:0),0)
    check(disk.bavail*disk.bsize>=need,'输出盘空间不足，无法暂存输入文件')
    const name=p.kind==='pack'?'AmorphousCell':p.batch?'TrajectoryAnalysis':p.tasks[0].task
    check(/^[A-Za-z0-9_-]+$/.test(name),'任务标识不支持作为目录名')
    const label=name+(p.tasks?.length>1?'_'+p.tasks.length+'Steps':'')
    const seq=fs.readdirSync(p.resultsDir).reduce((n,v)=>Math.max(n,Number(/^(\d{3,9})_/.exec(v)?.[1]||0)),0)+1
    const jobDir=path.join(p.resultsDir,String(seq).padStart(3,'0')+'_'+label)
    fs.mkdirSync(jobDir)
    const workDir=createWorkDir(jobDir,id)
    const initial={id,name:p.name,kind:p.kind,module:p.module,task:name,status:'preparing',stage:'暂存输入',
      projectId:p.projectId,projectFile:p.projectFile,submittedAt:iso(),jobDir,workDir,cores:p.cores,pid:process.pid,installRoot:env.installRoot,retryOf:p.retryOf,retryStep:p.retryStep,recipeStamp:p.recipeStamp}
    if(p.batch)Object.assign(initial,{batch:true,batchSource:inputs[0].inputDocument,batchTasks:p.tasks,totalSteps:p.tasks.length})
    fs.mkdirSync(record)
    await write(file(record,'status.json'),initial)
    return initial
  })
  const dir=state.workDir
  try{
    await write(file(state.jobDir,'request.json'),p)
    const sources=await recordSubmission(record,p,inputs)
    if(p.recipeTrajectory)check(isDeepStrictEqual(p.recipeTrajectory,sources[0].trajectory),
      '配方核对后轨迹已变化，请重新选择组分')
    const snapshots={},trajectorySnapshots={},trackTrajectory=p.kind==='workflow'||p.batch||!!p.recipeTrajectory
    const stage=async(src,dest,expected=p.fingerprints?.[src])=>{
      await fs.promises.copyFile(src,dest,fs.constants.COPYFILE_EXCL|fs.constants.COPYFILE_FICLONE)
      if(expected){
        check(await digest(dest)===expected,'输入文件已变更，请重新检查 '+src)
        snapshots[path.basename(dest)]=expected
      }else if(p.kind==='pack')snapshots[path.basename(dest)]=await digest(dest)
    }
    const local=[]
    for(const [i,row] of inputs.entries()){
      const {inputDocument,count}=row
      const trajectory=/\.xtd$/i.test(inputDocument)
      const stem=trajectory&&p.kind!=='workflow'?'source':'input'+(i+1)
      const dest=file(dir,stem+(trajectory?'.xtd':'.xsd'))
      if(trajectory)await stage(inputDocument.slice(0,-4)+'.trj',file(dir,stem+'.trj'))
      await stage(inputDocument,dest,p.kind==='workflow'?sources[i].hash:undefined)
      checkTrajectory(sources[i])
      if(trajectory&&trackTrajectory)trajectorySnapshots[path.basename(dest)]=trajectoryStamp(dest)
      local.push(p.kind==='official'?{...row,inputDocument:dest}:{inputDocument:dest,count})
    }
    const args=p.kind!=='compute'?{...p,components:local}:{...p,inputDocument:local[0].inputDocument}
    await write(file(dir,'request.json'),{...args,snapshots,...(trackTrajectory&&{trajectorySnapshots})})
    state.requestDigest=await digest(file(dir,'request.json'))
  }catch(err){
    await write(file(record,'status.json'),{...state,status:'failed',stage:'提交失败',error:err.message,finishedAt:iso()})
    throw err
  }
  return exclusive(root,async()=>{
    await write(file(record,'status.json'),{...state,status:'queued',pid:undefined,stage:'排队中'})
    await dispatch(root)
    return {id}
  })
}

export function resultTarget(job,kind,index) {
  check(job,'任务记录不存在')
  if(kind==='folder'||kind==='raw'){
    const dir=kind==='raw'?job.workDir:job.jobDir
    check(dir && fs.statSync(dir,{throwIfNoEntry:false})?.isDirectory(),'目录不存在，请检查输出盘是否在线')
    return dir
  }
  if(job.batch&&kind==='model'){
    const item=Number.isInteger(index)&&index>=0&&job.steps?.[index]
    check(item?.status==='completed'&&item.step===index+1,'请选择已完成的分析项')
    const target=item.outputDocument
    check(target&&path.extname(target).toLowerCase()==='.std'&&path.relative(job.jobDir,target)===item.base+'.std','无效的分析结果')
    const doc=assertInside(job.jobDir,target)
    const stat=fs.statSync(doc,{throwIfNoEntry:false})
    check(stat?.isFile()&&stat.size,'分析结果已移动或为空')
    return doc
  }
  const project=kind==='project'
  const done=project&&job.steps?.some(s=>s.status==='completed'&&s.base===job.projects?.[index]?.step)
  check(job.status==='completed'||done,'仅能打开已完成步骤的结果')
  const target=project?job.projects?.[index]?.path:job.outputDocument
  const table=job.kind==='adsorption'&&job.module==='Sorption'||job.kind==='research'&&job.module==='trajectory'
  const csv=job.kind==='research'&&(job.module==='force'||job.task==='ContactAngle')
  check((project||kind===(csv?'csv':'model')) && target && path.extname(target).toLowerCase()===(project?'.stp':csv?'.csv':table?'.std':'.xsd'),'无效的结果文件')
  const doc=assertInside(project?job.workDir:job.jobDir,target)
  check(fs.statSync(doc,{throwIfNoEntry:false})?.isFile(),'结果文件已移动或不存在')
  return doc
}

async function openResult(root,{id,kind,index}) {
  const job=history(root).find(j=>j.id===id)
  const target=resultTarget(job,kind,index)
  if(job.batch&&kind==='model')check(await digest(target)===job.steps[index].outputHash,'分析数据表已变化，请到结果文件夹核对')
  check(kind!=='csv','请使用数据预览')
  const folder=kind==='folder'||kind==='raw'
  const exe=folder?path.join(process.env.SystemRoot,'explorer.exe'):path.join(findInstallation(),'bin','MatStudio.exe')
  check(path.isAbsolute(exe)&&fs.statSync(exe,{throwIfNoEntry:false})?.isFile(),folder?'未找到资源管理器':'未找到 MatStudio.exe，请检查 MS 安装目录')
  const child=spawn(exe,[target],{shell:false,detached:true,stdio:'ignore'})
  await once(child,'spawn')
  child.unref()
  return target
}

export async function compute(method, params, dataDir) {
  const root = path.resolve(dataDir, 'compute')
  switch (method) {
    case 'environment':
    case 'connect': {
      const env=method==='environment'?environment():await checkConnection(dataDir)
      const readHelp=params?.readHelp??(method==='connect')
      const support=env.available&&readHelp?scanInstalledHelp(env.installRoot,officialCatalog):undefined
      return {...env,compatibility:msCompatibility(env.installRoot),support}
    }
    case 'submit': return await submit(root, {cores:1,logMode:'merged',...params})
    case 'jobs': return history(root)
    case 'queueSnapshot': return queueSnapshot(root)
    case 'queue': return control(root,params,submit)
    case 'openResult': return openResult(root,params)
    default: throw new Error('未知计算操作 ' + method)
  }
}

async function connect(dir,installRoot=environment().installRoot) {
  const {Client} = requireMcp('@modelcontextprotocol/sdk/client/index.js')
  const {StdioClientTransport} = requireMcp('@modelcontextprotocol/sdk/client/stdio.js')
  const client = new Client({name:'MolNest', version:'1.0.0'})
  const transport = new StdioClientTransport({
    command:process.execPath, args:[entry], cwd:bundled,
    env:{...process.env, MS_INSTALL_ROOT:installRoot, MS_MCP_WORK_ROOT:dir,
      MS_MCP_PROJECT_ROOT:path.join(dir, 'ms'), MS_MCP_DASHBOARD_AUTOSTART:'0',
      MS_MCP_DASHBOARD_AUTO_OPEN:'0', MS_MCP_ALLOW_ARBITRARY_SCRIPT:'0',
      MS_MCP_ALLOW_GUI_QUEUE:'0', MS_MCP_ALLOW_EXTERNAL_INPUTS:'0'}
  })
  try { await client.connect(transport,{timeout:10000}) }
  catch (e) { await client.close(); throw e }
  return {
    async call(name, args) {
      const long = name==='ms_official_run'||Object.values(catalog).some(x=>x.tool===name)||['ms_forcite','ms_castep','ms_dmol3'].includes(name)
      const reply = await client.callTool({name,arguments:args}, undefined,
        {timeout:name==="ms_status" ? 8000 : long ? 2147483647 : 120000})
      const payload = reply.content[0]?.text
      if (reply.isError) return {ok:false,error:payload || 'MS MCP 返回错误'}
      check(payload, 'MS MCP 没有返回数据')
      return JSON.parse(payload)
    },
    close:() => client.close()
  }
}

// Keep the client's lifetime independent of the app and the interactive RPC.
export async function runJob(record, open = connect, pause = delay) {
  const status = file(record,'status.json')
  const state = read(status)
  const dir = state.workDir || record
  const save = patch => { Object.assign(state, patch); return write(status,state) }
  let session, logPaths = [], pending = !!state.reconnecting, current
  state.steps??=[]
  const log = text => {
    for (const dest of logPaths) fs.appendFileSync(dest, '[' + iso() + '] ' + text + '\n')
  }
  try {
    await save({status:'running',pid:process.pid,startedAt:state.startedAt||iso(),progressAt:iso(),stage:state.reconnecting?'重连原任务':'连接 MS MCP'})
    const requestFile=file(dir,'request.json')
    if(state.requestDigest)check(await digest(requestFile)===state.requestDigest,'暂存任务参数已变化，请重新提交')
    const p=read(requestFile)
    if(!state.reconnecting){
      for(const [name,hash] of Object.entries(p.snapshots||{})){
        check(await digest(assertInside(dir,file(dir,name)))===hash,'暂存输入已变化，请重新检查 '+name)
      }
      if(p.kind==='workflow')checkTrajectorySnapshots(dir,p.trajectorySnapshots)
    }
    validate(p,true)
    const pack = p.kind === 'pack', ads=p.kind==='adsorption', table=ads&&p.module==='Sorption'
    const workflow=p.kind==='workflow'
    const research=p.kind==='research'?catalog[p.module]:null
    const steps = pack ? [{task:'AmorphousCell'}] : p.tasks
    let inputDocument = p.inputDocument
    const call = async (tool,args) => {
      pending = true
      const result = await session.call(tool,args)
      pending = false
      return result
    }
    if(state.reconnecting)check((pack||ads)&&state.jobId,'缺少原任务编号，禁止自动重投')
    session = await open(dir)
    for (const [i, {task, settings}] of steps.entries()) {
      const step=steps[i]
      const parameters=p.batch?step.parameters:p.parameters
      const module=workflow?step.module:p.module
      const base = String(i+1).padStart(2,'0') + '-' + task
      const title = (i+1) + '/' + steps.length + ' ' + (pack?'Amorphous Cell':module+' '+task)
      logPaths = []
      if (p.logMode !== 'separate') logPaths.push(file(state.jobDir,'run.log'))
      if (p.logMode !== 'merged') logPaths.push(file(state.jobDir,base+'.log'))
      const inputHash=p.kind==='compute'?await digest(inputDocument):undefined
      const begin=async()=>{
        if(i&&fs.existsSync(file(record,'stop.request'))){
          await save({status:'cancelled',stage:'已在步骤之间停止，保留已完成结果',finishedAt:iso()})
          return false
        }
        current={step:i+1,base,task,status:'running',inputHash,logPath:logPaths.at(-1),startedAt:state.reconnecting?state.startedAt:iso()}
        if(workflow)Object.assign(current,{id:step.id,module,source:step.source})
        if(p.batch)Object.assign(current,{module,parameters,inputDocument:p.components[0].inputDocument})
        state.steps[i]=current
        await save({stage:title,logPath:logPaths[0],step:i+1,totalSteps:steps.length,progressAt:iso()})
        return true
      }
      if(!(i&&state.id?await exclusive(path.dirname(record),begin):await begin()))return
      log(title + ' 开始')
      if (!pack && p.module === 'DMol3') log('独立 DMol³ 接口仅经模拟测试，尚未经真实 MS 验证。')
      let result
      if(workflow||p.kind==='official'){
        const [host,...components]=p.components
        const args=workflow?await workflowArgs(p,step,state,dir,current):
          {module,task,settings,inputDocument:host.inputDocument,components,cores:p.cores,execute:true}
        if(workflow)await save({progressAt:iso()})
        log('ms_official_run '+JSON.stringify(args))
        result=await call('ms_official_run',args)
      }else if(research){
        const [first,second]=p.components
        // Every analysis reads the same staged XTD/TRJ, never a prior result table.
        if(p.batch||p.recipeTrajectory)checkTrajectorySnapshots(dir,p.trajectorySnapshots)
        const args={...parameters,inputDocument:first.inputDocument,cores:p.cores,...(second?{waterDocument:second.inputDocument}:{})}
        log(research.tool+' '+JSON.stringify(args))
        result=await call(research.tool,args)
      }else if (pack||ads) {
        const {components, forcefield, quality, boxLengths, targetDensity} = p
        if(state.reconnecting){
          result={ok:true,status:'submitted',jobId:state.jobId,jobDir:state.nativeDir}
          log('仅查询原作业 '+state.jobId)
        }else if(ads){
          const [host,...guests]=components
          const opts={...p.parameters,substrate:host.inputDocument,forcefield,quality,cores:p.cores,execute:true,
            ...(table?{adsorbate:guests[0].inputDocument}:{components:guests})}
          log('吸附设置 '+JSON.stringify(opts))
          result=await call(table?'ms_sorption_isotherm':'ms_adsorption_locator',opts)
        }else result = await call('ms_amorphous_cell', {components, forcefield, quality, cores:p.cores,
          ...(p.packOptions&&Object.keys(p.packOptions).length?{packOptions:p.packOptions}:{}),
          ...(boxLengths ? {boxLengths} : {targetDensity}), background:true})
        check((ads?result.status==='submitted':result.ok) && result.jobId, result.error || '未收到后台任务编号')
        const jobId = result.jobId
        pending=true
        await save({jobId, nativeDir:result.jobDir})
        log('MS MCP ' + jobId)
        do {
          await pause(5000)
          result = await call(ads?'ms_adsorption_status':'ms_amorphous_cell_status',{jobId})
          pending=!['completed','failed'].includes(result.status)
          if(pending&&!['submitted','running'].includes(result.status))throw Error(result.error||'原生任务状态未知，请重连检查')
          if (result.stage && state.stage !== title + ' · ' + result.stage) {
            await save({stage:title + ' · ' + result.stage,progressAt:iso()})
            log(result.stage)
          }
        } while (result.status === 'submitted' || result.status === 'running')
      } else {
        const tool = {Forcite:'ms_forcite',CASTEP:'ms_castep',DMol3:'ms_dmol3'}[p.module]
        const options = effectiveSettings(p,settings)
        result = await call(tool, {inputDocument, task, settings:options, cores:p.cores, project:true})
      }
      if (result.jobDir) {
        const nativeDir=assertInside(dir,result.jobDir)
        if(workflow||p.batch)check(path.relative(dir,nativeDir)&&!state.steps.some(s=>s.nativeDir&&!path.relative(s.nativeDir,nativeDir)),
          '原生结果目录重复，无法确认本步输出')
        const projects=fs.readdirSync(nativeDir,{withFileTypes:true})
          .filter(d=>d.isFile() && /\.stp$/i.test(d.name))
          .map(d=>({step:base,path:file(nativeDir,d.name)}))
        current.nativeDir=nativeDir
        await save({nativeDir,projects:[...(state.projects||[]).filter(pr=>pr.step!==base),...projects]})
      }
      if(p.batch&&result.ok){
        const table=typeof result.outputDocument==='string'&&assertInside(current.nativeDir||dir,result.outputDocument)
        const stat=table&&/\.std$/i.test(table)&&fs.statSync(table,{throwIfNoEntry:false})
        if(!stat?.isFile()||!stat.size)result={...result,ok:false,error:'未找到本项有效的 .std 结果文件'}
      }
      log(JSON.stringify(result,null,2))
      if (!pack&&!ads&&!research&&p.kind!=='official') {
        const ext = {Forcite:'.txt',CASTEP:'.castep',DMol3:'.outmol'}[module]
        const report = ext && result.jobDir && assertInside(dir,file(result.jobDir,'report'+ext))
        if (report && fs.existsSync(report)) {
          const copy = file(state.jobDir,base+ext)
          fs.copyFileSync(report,copy,fs.constants.COPYFILE_EXCL)
          current.report=copy
          log('原生报告 ' + copy)
        }
      }
      const request=workflow?{...p,kind:'official',module,tasks:[step]}:p.batch?{...p,parameters,tasks:[step]}:p
      const verified=verifyStep({request,task,settings,result,dir:state.jobDir,workDir:dir,base})
      if(p.batch)verified.report.step=i+1
      await save({verification:[...(state.verification||[]),verified.report]})
      // Only a resolved item failure may be skipped. Transport, staging, I/O and
      // path violations escape to the outer handler to stop the whole job.
      if(p.batch&&(!result.ok||verified.block)){
        const error=verified.block||result.error||result.stderr||'分析失败，请查看原生工作目录'
        Object.assign(current,{status:'failed',error,finishedAt:iso()})
        log(title+' 失败 '+error)
        await save({progressAt:iso()})
        current=null
        continue
      }
      if(verified.block)throw Error(verified.block)
      check(ads?result.status==='completed':result.ok && (!pack || result.status === 'completed'),
        result.error || result.stderr || '计算未成功，请查看原生工作目录')
      if(workflow){
        const files=await workflowOutput(step,current,result,state)
        if(current.restraintCheck)log(current.restraintCheck)
        Object.assign(current,files,{status:'completed',finishedAt:iso()})
        const summary=[current.restraintCheck,verified.summary].filter(Boolean).join(' · ')
        await save({lastOutput:files.outputDocument,progressAt:iso(),summary})
        log(title+' 完成 '+files.outputDocument)
        current=null
        continue
      }
      const output = assertInside(dir,result.outputDocument)
      if(p.kind==='official'){
        check(/\.(stp|txt)$/i.test(output)&&fs.statSync(output).isFile(),'未找到原生项目或输出清单')
        Object.assign(current,{status:'completed',finishedAt:iso(),outputDocument:output,outputHash:await digest(output)})
        await save({lastOutput:output,progressAt:iso(),summary:verified.summary||(output.endsWith('.stp')?'结果保存在 MS 原生项目内':'请在原始输出中核对文件清单和结果')})
        log(title+' 完成 '+output)
        continue
      }
      const extension=research&&task!=='Droplet'?research.results:table?'.std':'.xsd'
      check(path.extname(output).toLowerCase() === extension && fs.statSync(output).isFile() && fs.statSync(output).size > 0,
        '未找到有效的 '+extension+' 结果文件')
      if (pack) {
        check(Number.isInteger(result.atomCount) && result.atomCount > 0 &&
          result.lengths?.length === 3 && result.lengths.every(v => Number.isFinite(v) && v > 0),
          '未能核实装填原子数或晶胞尺寸')
      }
      let constraintNote
      if(p.kind==='compute'&&p.module==='Forcite'&&p.verifyHarmonics){
        constraintNote=checkHarmonics(inputDocument,output)
      }else if(research&&task==='Restraints'){
        constraintNote='新增 '+result.addedCount+' 条，已核对全部 '+result.pairs.length+' 条谐和距离约束'
      }
      if(constraintNote){log(constraintNote); current.restraintCheck=constraintNote}
      const dest = file(state.jobDir,research?base+extension:pack ? 'packed.xsd' : ads ? (table?'loading.std':'lowest.xsd') : base+'.xsd')
      if(state.reconnecting&&fs.existsSync(dest))check(await digest(output)===await digest(dest),'结果已存在且和原作业不一致')
      else fs.copyFileSync(output,dest,fs.constants.COPYFILE_EXCL)
      if(!research)inputDocument = output
      const groups=research?groupSummary(parameters,result):''
      const summary=task==='ContactAngle'&&Number.isFinite(result.angleDegrees)?
        '单帧表观接触角 '+result.angleDegrees.toFixed(2)+'° · '+({hydrophilic:'亲水侧',hydrophobic:'疏水侧',neutral:'中性'}[result.classification]||'') :
        task==='Diffusion'&&result.diffusion?'扩散系数 '+result.diffusion+'（单位以 MS 报告为准）'+(result.msdMaxFrameLength===100?' · 短轨迹，MSD 最大滞后范围 100%，仅供流程检查':''):
        task==='Coordination'&&result.coordinationMethod==='framewise'?'逐帧计数 · '+result.frameCount+' 帧':
        task==='Coordination'&&result.coordinationMethod==='rdf'?'恒体积 · RDF 积分':
        task==='Droplet'?'水分子数 '+result.waterCount:undefined
      Object.assign(current,{status:'completed',finishedAt:iso(),outputDocument:dest,outputHash:await digest(dest)})
      if(research&&p.module==='force')state.forceSummary=await forceSummary(dest,p.parameters)
      const detail=[constraintNote,groups,summary||verified.summary].filter(Boolean).join(' · ')
      if(p.batch)Object.assign(current,{summary:detail,groupCounts:result.groupCounts,recipeCounts:result.recipeCounts})
      await save({...(p.batch?{}:{lastOutput:dest,summary:detail}),recipeStamp:p.recipeStamp,progressAt:iso(), ...(pack && {
        atomCount:result.atomCount, lengths:result.lengths,
        moleculeCount:p.components.reduce((n,c) => n+c.count,0)
      })})
      log(title + ' 完成 ' + dest)
      current=null
    }
    if(p.batch){
      const failures=state.steps.filter(s=>s.status==='failed').map(s=>s.step)
      const done=steps.length-failures.length
      const summary=done+' / '+steps.length+' 项已完成'
      const error=failures.length?'第 '+failures.join('、')+' 项分析失败，请查看各项原因':undefined
      await save({status:error?'failed':'completed',stage:error?(done?'部分分析失败':'分析失败'):'已完成',
        partial:!!error&&done>0,summary,error,finishedAt:iso()})
    }else await save({status:'completed', stage:'已完成', outputDocument:state.lastOutput, finishedAt:iso()})
  } catch (e) {
    const error = e.message + (pending ? '。请先核对 MS 作业状态，避免重复提交。' : '')
    if(current?.status==='running')Object.assign(current,{status:pending?'unknown':'failed',error,finishedAt:iso()})
    await save({status:pending?'unknown':'failed', stage:state.stage, error, finishedAt:iso()})
    try { log(error) } catch { /* status.json retains errors when result storage is offline */ }
  } finally {
    await session?.close()
  }
}

if (import.meta.main && process.argv[2] === '--compute-worker') {
  try { os.setPriority(0,os.constants.priority.PRIORITY_LOW) }
  catch (error) {
    const status = file(process.argv[3],'status.json')
    const previous=read(status)
    await write(status,{...previous,status:previous.reconnecting?'unknown':'failed',stage:'未能设置低优先级',error:error.message,finishedAt:iso()})
    process.exit(1)
  }
  const root=path.dirname(process.argv[3])
  try{await runJob(process.argv[3])}
  finally{await exclusive(root,()=>dispatch(root))}
}


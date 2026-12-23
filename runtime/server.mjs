import fs from 'node:fs'
import {officialCatalog,officialSchema} from './official.mjs'
import {workflowSchema,flowRequest} from './flowRequest.mjs'
import {describeOutputs,trajectoryStamp} from './outputs.mjs'
import {assertInside} from './MS-MCP/src/config.js'
import {preflight,recipeStamp,inspectModel} from './preflight.mjs'
import {definitions,researchArgs,trajectoryBatchArgs,maxAnalysisItems} from './research.mjs'
import {packOptionsSchema} from './MS-MCP/src/packingOptions.js'
import {inspectRestraints,validateRestraints} from './MS-MCP/src/restraints.js'
import path from 'node:path'
import crypto from 'node:crypto'
import {fileURLToPath} from 'node:url'
import {createRequire} from 'node:module'
const {z}=createRequire(new URL('./MS-MCP/package.json',import.meta.url))('zod')
const root=path.dirname(fileURLToPath(import.meta.url))
const data=path.join(process.env.LOCALAPPDATA,'MolNest')
fs.mkdirSync(data,{recursive:true})
const cfgFile=path.join(data,'preferences.json')
const read=f=>JSON.parse(fs.readFileSync(f,'utf8').replace(/^\uFEFF/,''))
const prefs=fs.existsSync(cfgFile)?read(cfgFile):{library:path.join(data,'Library'),recent:[],installRoot:''}
prefs.recent=(Array.isArray(prefs.recent)?prefs.recent:[]).filter(f=>
 typeof f==='string'&&path.isAbsolute(f)&&path.extname(f).toLowerCase()==='.molp'&&!/[\x00-\x1f]/.test(f)).slice(0,8)
// Show only files the OS can find now. Do not rewrite preferences during a read:
// disconnected drives and temporary access failures can recover on the next visit.
function recentProjects(){
 return prefs.recent.filter(f=>{
   try{return fs.statSync(f).isFile()}
   catch{return false}
 })
}
if(!fs.existsSync(cfgFile))fs.mkdirSync(prefs.library,{recursive:true})
const builtin=path.join(root,'builtin')
function atomic(file,obj){
 const tmp=file+'.'+crypto.randomUUID()+'.tmp'
 try{fs.writeFileSync(tmp,JSON.stringify(obj,null,2),{flag:'wx'});fs.renameSync(tmp,file)}
 finally{if(fs.existsSync(tmp))fs.unlinkSync(tmp)}
}
function safeName(n){
 if(typeof n!=='string'||!n.trim()||n.length>120||/[\\/:*?"<>|\x00-\x1f]|[ .]$/.test(n)||/^(CON|PRN|AUX|NUL|COM\d|LPT\d)(\.|$)/i.test(n))throw Error('文件名含无效字符')
 return n
}
// The server handles one RPC per process. Verify the same job once when repeated steps share inputs.
const resultJobs=new Map()
import {expandProject,compactProject,getProjectSpace,projectKeys,resolveProjectKey,createProjectLibrary,importProjectXsd} from './projectSpace.mjs'
// Each helper process handles one call. Nested inputPath requests share its saved workspace.
let spaceModel={},spaceFile=''
function output(key){
 const id=/^result\/([a-f0-9]{16})\/[^\\/]+\.(?:xsd|xtd)$/i.exec(key)?.[1]
 if(!id)throw Error('结果引用格式无效')
 if(!resultJobs.has(id)){
   const file=assertInside(data,path.join(data,'compute',id,'status.json'))
   if(!fs.existsSync(file))throw Error('本机任务记录不存在，请重新选择输入')
   const job=read(file)
   if(job.id!==id)throw Error('任务记录与结果引用不符')
   resultJobs.set(id,describeOutputs(job))
 }
 const job=resultJobs.get(id)
 const found=job.outputs.find(o=>o.key===key)
 if(!found)throw Error(job.outputReason||'结果引用失效，请重新选择已完成步骤的结构或轨迹')
 return {...found,projectId:job.projectId,projectFile:job.projectFile,recipeStamp:job.recipeStamp}
}
function resolve(key){
 if(key.startsWith('project/'))return resolveProjectKey(spaceModel,spaceFile,key)
 if(/^result\//i.test(key))return output(key).path
 const [scope,...parts]=key.split('/')
 if(!['builtin','personal'].includes(scope)||!parts.length||!key.toLowerCase().endsWith('.xsd'))throw Error('无效组分路径')
 const dir=scope==='builtin'?builtin:prefs.library
 const f=path.join(dir,...parts.map(safeName))
 const rel=path.relative(fs.realpathSync(dir),fs.realpathSync(f))
 if(rel.startsWith('..')||path.isAbsolute(rel))throw Error('组分超出库目录')
 return f
}
function inspect(key){
 try{
 if(!/\.xsd$/i.test(key))throw Error('组分需要 XSD 结构')
 return {key,...inspectModel(resolve(key))}
 }catch(e){return {key,error:e.code==='ENOENT'?'组分文件缺失':e.message}}
}
function inspectKeys(keys=[]){
 return [...new Set(z.array(z.string()).parse(keys))].map(inspect)
}
function library(){
 const keys=[]
 function scan(dir,prefix){
 for(const e of fs.readdirSync(dir,{withFileTypes:true})){
   if(e.isSymbolicLink())continue
   if(e.isDirectory())scan(path.join(dir,e.name),prefix+e.name+'/')
   if(e.isFile()&&/\.xsd$/i.test(e.name))keys.push(prefix+e.name)
 }}
 scan(builtin,'builtin/')
 if(spaceModel.projectLibrary){
   try{keys.push(...projectKeys(spaceModel,spaceFile))}
   catch(e){library.issue=e.message}
 }
 if(fs.existsSync(prefs.library))scan(prefs.library,'personal/')
 return keys
}
const num=z.number().finite().positive()
const ref=z.object({key:z.string().min(1),hash:z.string().regex(/^[a-f0-9]{64}$/)})
const bounded=(limit)=>num.int().max(limit)
const draft=z.union([num,z.literal('')])
const restraintSource=z.string().refine(f=>path.isAbsolute(f)&&/\.xsd$/i.test(f),'请选择本机 XSD 结构')
const restraintSetup=z.object({
 source:z.union([restraintSource,z.literal('')]).default(''),hash:z.string().regex(/^(?:[a-f0-9]{64})?$/).default(''),
 pairs:z.array(z.object({a:draft,b:draft,distance:draft,force:draft}).strict()).default([])
}).default({})
const conformer=z.object({
 id:bounded(100),energy:z.number().finite().nullable(),status:z.enum(['converged','unconverged','failed','unoptimized'])
})
const buildRecord=ref.extend({
 at:z.string().datetime(),formula:z.string(),charge:z.number().int(),atomCount:num.int(),
 warning:z.string().nullish(),build:z.object({
   builtAt:z.string().datetime().optional(),seed:z.number().nullable().optional(),maxIters:z.number().nullable().optional(),warnings:z.array(z.string()).optional(),
   smiles:z.string().max(4096),repeat:bounded(100),rdkit:z.string(),method:z.enum(['ETKDGv3','singleAtom']),
   optimization:z.enum(['none','MMFF94','UFF']),requestedOptimization:z.string(),
   requested:bounded(100),generated:bounded(100),usable:z.number().int().nonnegative(),converged:z.number().int().nonnegative().nullable(),
   energyUnit:z.literal('kcal/mol').nullable(),candidates:z.array(conformer).min(1).max(100),
   automaticId:bounded(100),selectedId:bounded(100),selection:z.enum(['auto','manual']),reason:z.string(),recordId:ref.shape.hash
 })
})
const analysisValue=z.union([z.number().finite(),z.literal('')])
const trajectoryPlan=z.object({
 active:z.number().int().nonnegative(),
 items:z.array(z.object({
  analysis:z.enum(Object.keys(definitions.catalog.trajectory.items)),
  groupA:z.string().optional(),selectionA:z.string().optional(),
  groupB:z.string().optional(),selectionB:z.string().optional(),
  cutoff:analysisValue.optional(),binWidth:analysisValue.optional(),hb:analysisValue.optional(),minAngle:analysisValue.optional()
 })).max(maxAnalysisItems)
}).refine(v=>v.active<Math.max(1,v.items.length),'当前分析序号不在列表内')
const absolute=z.string().min(1).refine(f=>path.isAbsolute(f)&&!/[\x00-\x1f]/.test(f),'文件路径无效')
const stamp=z.object({size:num,mtimeMs:z.number().finite()})
const attachment=z.object({path:absolute,type:z.enum(['structure','trajectory','project','report','log','other']),
 label:z.string(),stamp:stamp.optional(),trjStamp:stamp.optional()})
const archiveRecord=z.object({
 id:z.string().regex(/^[a-f0-9]{24}$/),name:z.string(),module:z.string(),task:z.string(),at:z.string(),dir:absolute,
 status:z.enum(['completed','unconverged','failed','running','unknown']),evidence:z.string(),files:z.array(attachment).max(240),
 ensemble:z.string().optional(),durationPs:num.optional(),retryOf:z.string().optional(),summary:z.string().optional(),
 standalone:z.boolean().optional(),unavailable:z.boolean().optional()
})
const oxygenPair=z.array(analysisValue).length(2)
const statRequest=z.discriminatedUnion('kind',[
 z.object({kind:z.literal('pair'),a:analysisValue,b:analysisValue,cutoff:analysisValue.optional()}),
 z.object({kind:z.literal('bridge'),center:analysisValue,left:z.string().max(8192),right:z.string().max(8192),cutoff:analysisValue})
])
const segments=z.object({
 stats:z.array(statRequest).max(1024).optional(),
 segments:z.array(z.object({path:absolute,offsetPs:analysisValue.optional(),stepPs:analysisValue.optional()})).max(512),
 bridges:z.array(z.object({ca:analysisValue,left:oxygenPair,right:oxygenPair})).max(1024),cutoff:analysisValue.optional()
})
const project=z.object({
 projectRoot:z.string().optional(),projectLibrary:z.string().optional(),
 archive:z.object({roots:z.array(absolute).max(256),records:z.array(archiveRecord).max(5000)}).optional(),
 segments:segments.optional(),segmentResultId:z.string().regex(/^(?:[a-f0-9]{16})?$/).optional(),
 trajectoryPlan:trajectoryPlan.optional(),
 projectId:z.string().uuid().optional(),goal:z.string().max(2000).default(''),builds:z.array(buildRecord).default([]),
 packOptions:packOptionsSchema.default({}),restraints:restraintSetup,
 official:officialSchema,workflow:workflowSchema,
 research:z.record(z.enum(['trajectory','force','wet']),z.record(z.union([z.string(),z.number().finite()]))).default({}),
 outputRoot:z.string().refine(v=>!v||(/^[a-z]:[\\/]/i.test(v)&&!/[<>:"|?*\x00-\x1f]/.test(v.slice(2))),'请选择本地输出文件夹').default(''),
 version:z.literal(1),name:z.string().trim().min(1).max(120),
 components:z.array(ref.extend({count:num.int().max(2147483647)})),input:ref.extend({recipeStamp:z.string().optional()}).nullable(),
 boxMode:z.enum(['length','density']),box:z.array(num).length(3),density:num.min(0.0001),
 forcefield:z.string().regex(/^[A-Za-z0-9_ -]+$/),quality:z.enum(['Coarse','Medium','Fine']),
 adsorption:z.object({
   guests:z.array(ref.extend({count:bounded(2147483647)})).default([]),guest:ref.nullable().default(null),
   cycles:bounded(1000).default(3),temperatureK:num.min(.01).default(298),
   startKPa:num.default(.1),endKPa:num.default(100),intervals:bounded(10000).default(3),
   scale:z.enum(['log','linear']).default('log'),equilibrationSteps:z.number().int().min(0).max(1e9).default(10000),
   productionSteps:bounded(1e9).default(100000)
 }).default({}),
 module:z.enum(['Forcite','CASTEP','DMol3','AdsorptionLocator','Sorption']),cores:num.int().max(256),packCores:num.int().max(256).default(1),
 choices:z.object({Forcite:z.array(z.string()),CASTEP:z.array(z.string()),DMol3:z.array(z.string())}),
 settings:z.record(z.record(z.union([z.string(),z.boolean(),z.number().finite()]))),
 logMode:z.enum(['merged','separate','both','ask']),
 molecule:z.object({name:z.string(),smiles:z.string(),repeat:bounded(100),conformers:bounded(100),optimization:z.enum(['MMFF94','UFF','none'])})
})
function projectFile(f){
 if(!path.isAbsolute(f)||path.extname(f).toLowerCase()!=='.molp')throw Error('请选择 .molp 项目文件')
 safeName(path.basename(f));return path.resolve(f)
}
function revision(f){return crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex')}
function updateRecent(file){
 prefs.recent=[file,...prefs.recent.filter(f=>f!==file)].slice(0,8);atomic(cfgFile,prefs)
}
const sameFile=(a,b)=>a&&b&&a.size===b.size&&a.mtimeMs===b.mtimeMs
function checkArchivedTrajectories(m,paths){
 if(!m.archive?.records.length)return
 const key=f=>path.resolve(f).toLowerCase()
 const needed=new Set(paths.map(key))
 for(const record of m.archive.records)for(const file of record.files){
   if(file.type!=='trajectory'||!needed.has(key(file.path)))continue
   const [xtd,trj]=trajectoryStamp(file.path)
   if(record.unavailable||!sameFile(file.stamp,xtd)||!sameFile(file.trjStamp,trj))
     throw Error('外部轨迹已变化或来源缺失，请刷新并核对记录 · '+record.name)
 }
}
async function rpc(method,p){
 if(prefs.installRoot)process.env.MS_INSTALL_ROOT=prefs.installRoot
 if(p.space){
   spaceFile=projectFile(p.space.file)
   spaceModel=p.space.project
   const {space,...payload}=p
   p=payload
 }else if(p.file&&p.project){spaceFile=projectFile(p.file);spaceModel=p.project}
 switch(method){
 case 'projectCheck':return getProjectSpace(p.project,projectFile(p.file))
 case 'projectCreate':return createProjectLibrary(p.project,projectFile(p.file))
 case 'projectImport':{
   const key=importProjectXsd(p.project,projectFile(p.file),p.inputPath)
   const item=inspect(key)
   if(item.error)throw Error(item.error)
   return item
 }
 case 'archiveScan':{
   const {scanArchive}=await import('./externalArchive.mjs')
   const records=new Map(),warnings=[]
   for(const source of new Set(z.array(absolute).min(1).max(256).parse(p.paths))){
     let found
     try{found=await scanArchive(source)}catch(e){warnings.push(source+' · '+e.message);continue}
     for(const item of found.records){
       const previous=records.get(item.id)
       if(!previous||item.status==='failed'||previous.status!=='failed'&&
         (previous.status==='unknown'&&item.status!=='unknown'||item.status===previous.status&&item.files.length>previous.files.length))
         records.set(item.id,item)
     }
     if(records.size>5000)throw Error('外部记录过多，请分项目关联')
     warnings.push(...found.warnings)
   }
   return {records:[...records.values()],warnings}
 }
 case 'archiveReveal':{
   const f=absolute.parse(p.path)
   if(!/^[a-z]:[\\/]/i.test(f)||/[:"<>|?*]/.test(f.slice(2)))throw Error('请指定本地文件或文件夹')
   const stat=fs.statSync(f,{throwIfNoEntry:false})
   if(!stat)throw Error('原始位置已不可用，请刷新来源')
   const dir=path.resolve(stat.isDirectory()?f:path.dirname(f))
   const {spawn}=await import('node:child_process')
   const child=spawn(path.join(process.env.SystemRoot,'explorer.exe'),[dir],{windowsHide:true,stdio:'ignore',detached:true})
   await new Promise((ok,fail)=>{child.once('spawn',ok);child.once('error',fail)})
   child.unref();return true
 }
 case 'archiveFile':{
   const item=attachment.parse(p.item),f=item.path
   if(!(item.type==='structure'&&/\.xsd$/i.test(f)||item.type==='trajectory'&&/\.xtd$/i.test(f)))throw Error('请选择外部结构或轨迹')
   const validate=()=>{
     if(!sameFile(fs.statSync(f,{throwIfNoEntry:false}),item.stamp)||
       item.type==='trajectory'&&!sameFile(fs.statSync(f.slice(0,-4)+'.trj',{throwIfNoEntry:false}),item.trjStamp))
       throw Error('外部来源已变化或缺失，请刷新后重新核对')
   }
   validate()
   const result=await rpc('flowFile',{path:f})
   validate()
   return result
 }
 case 'recipeGroups':{
   const m=project.pick({research:true,components:true,archive:true,projectLibrary:true,projectRoot:true}).parse(p.project)
   spaceModel=m
   const source=m.research.trajectory?.source
   if(source){
     if(typeof source!=='string'||!/^[a-z]:[\\/].+\.xtd$/i.test(source))throw Error('请选择本地 XTD 轨迹')
     checkArchivedTrajectories(m,[source])
   }
   const {choices,signature,warning}=(await import('./recipeGroups.mjs')).recipeChoices(m,{resolve})
   return {choices,signature,warning}
 }
 case 'segmentTopology':{
   const f=absolute.parse(p.path)
   if(!/^[a-z]:[\\/].+\.xtd$/i.test(f))throw Error('请选择本地 XTD 轨迹')
   const {atoms,bridges}=await (await import('./xtdTopology.mjs')).readTopology(f)
   return {atoms,bridges}
 }
 case 'segmentStart':{
   const f=projectFile(p.file)
   if(revision(f)!==p.revision)throw Error('磁盘项目已更改，请重新打开')
   const model=project.parse(expandProject(read(f),f))
   const {isDeepStrictEqual}=await import('node:util')
   if(model.projectId!==p.project?.projectId||!isDeepStrictEqual(model.segments,segments.parse(p.project.segments)))
     throw Error('项目或分段参数与磁盘不一致，请保存后重试')
   checkArchivedTrajectories(model,model.segments.segments.map(s=>s.path))
   return (await import('./segmentWorker.mjs')).startSegments(model,f,data)
 }
 case 'segmentStatus':return (await import('./segmentWorker.mjs')).segmentStatus(p.id,data,p.project,projectFile(p.file))
 case 'restraintInfo':{
   const f=restraintSource.parse(p.source)
   const query=z.string().trim().max(100).parse(p.query??'')
   const indices=z.array(z.number().safe().int().positive()).parse(p.indices??[])
   const hash=revision(f)
   if(p.hash&&hash!==p.hash)throw Error('约束源文件已更改，请重新选择并核对原子编号。')
   const info=inspectRestraints(f,indices,query)
   if(hash!==revision(f))throw Error('结构在读取时发生变化，请重新选择。')
   return {...info,hash}
 }
 case 'officialCatalog':return officialCatalog
 case 'flowFile':{
   const ref=z.union([z.object({key:z.string().min(1)}).strict(),z.object({path:z.string().min(1)}).strict()]).parse(p)
   const verified=ref.key&&/^result\//i.test(ref.key)?output(ref.key):null
   const f=verified?.path??(ref.key?resolve(ref.key):ref.path)
   if(!path.isAbsolute(f)||!/\.x[st]d$/i.test(f)||/[\x00-\x1f]/.test(f))throw Error('请选择绝对路径下的 XSD 结构或 XTD 轨迹')
   const stat=fs.statSync(f,{throwIfNoEntry:false})
   if(!stat?.isFile()||!stat.size)throw Error('所选文件缺失或为空')
   if(/\.xtd$/i.test(f)){
     try{return {path:f,trajectoryStamp:verified?.trajectoryStamp??trajectoryStamp(f)}}
     catch{throw Error('请选择 XTD 轨迹和同名非空 TRJ 文件')}
   }
   return {path:f,hash:verified?.hash??inspectModel(f).hash}
 }
 case 'recent':return recentProjects()
 case 'peek':return (await import('./peek.mjs')).peek(p,{recent:prefs.recent,resolve,projectFile,project,data})
 case 'liveProgress':return (await import('./liveProgress.mjs')).liveProgress(path.join(data,'compute'),p)
 case 'activeJobs':{
   const rows=(await import('./queue.mjs')).history(path.join(data,'compute'))
   return rows.filter(j=>j.status==='running'||j.status==='submitted').map(j=>{
    const {id,status,kind,name,module,task,batch,projectFile,jobDir,stage,totalSteps,step,elapsedSeconds,progressAt,alert}=j
    return {id,status,kind,name,module,task,batch,projectFile,jobDir,stage,totalSteps,step,elapsedSeconds,progressAt,alert,
     steps:j.steps?.map(({step,status})=>({step,status}))}
   })
 }
 case 'init':return {prefs:{...prefs,recent:recentProjects()},keys:library(),definitions,
   ...(library.issue?{libraryIssue:library.issue}:{}),items:inspectKeys(p.keys),queueSnapshot:true,liveProgress:true}
 case 'inspect':return inspectKeys(p.keys)
 case 'preferences':{
   const dir=path.resolve(p.dir)
   if(!fs.statSync(dir).isDirectory())throw Error('请选择目录')
   if(p.key==='library')prefs.library=dir
   else if(p.key==='installRoot'){
     if(!fs.existsSync(path.join(dir,'etc/Scripting/bin/RunMatScript.bat')))throw Error('目录中缺少 RunMatScript.bat')
     prefs.installRoot=dir
   }else throw Error('无效路径类型')
   atomic(cfgFile,prefs);return prefs
 }
 case 'history':{
   const file=projectFile(p.file),m=project.parse(p.project)
   return (await import('./history.mjs')).projectHistory(data,{project:m,file,resolve})
 }
 case 'save': case 'open':{
   const f=projectFile(p.file)
   if(method==='save'){
     const exists=fs.existsSync(f)
     if(exists&&revision(f)!==p.revision&&!p.overwrite)throw Error('项目已存在或已在外部更改，请另存为新文件')
     const next=project.parse(p.project)
     if(!exists&&next.name==='未命名项目')next.name=path.parse(f).name
     if(!next.projectId||p.fork)next.projectId=crypto.randomUUID()
     if(p.fork)delete next.segmentResultId
     atomic(f,compactProject(next,f,{fork:p.fork}))
   }
   const model=project.parse(expandProject(read(f),f)); updateRecent(f)
   return {file:f,revision:revision(f),project:model}
 }
 case 'exportXsd':{
   const {key,hash}=ref.parse(p)
   if(!/^(personal|builtin|project)\//.test(key))throw Error('请选择组分库中的 XSD 文件')
   const name=safeName(p.name)
   if(!/^[A-Za-z0-9_-]+$/.test(name))throw Error('文件名只能使用英文字母、数字、下划线和连字符，无需填写 .xsd')
   const localDir=d=>typeof d==='string'&&/^[A-Za-z]:[\\/]/.test(d)&&!/[^\x20-\x7e]|[<>:"|?*]/.test(d.slice(2))
   if(!localDir(p.dir))throw Error('请选择本地盘上的纯英文路径，可含空格')
   if(!fs.statSync(p.dir,{throwIfNoEntry:false})?.isDirectory())throw Error('请选择已存在的文件夹')
   const dir=fs.realpathSync.native(p.dir)
   if(!localDir(dir))throw Error('实际目录不是本地盘上的纯英文路径，请更换文件夹')
   const file=path.join(dir,name+'.xsd')
   const source=resolve(key)
   if(inspectModel(source).hash!==hash)throw Error('组分内容已变化，请重新选择')
   try{fs.copyFileSync(source,file,fs.constants.COPYFILE_EXCL)}
   catch(e){if(e.code==='EEXIST')throw Error('目标文件已存在，请更换文件名');throw e}
   try{
     if(inspectModel(file).hash!==hash)throw Error('导出时组分内容发生变化，请重新选择')
   }catch(e){fs.unlinkSync(file);throw e}
   return {file}
 }
 case 'buildResult':case 'saveConformer':case 'import':case 'buildMolecule':{
   const {chem,buildResult,publishConformer}=await import('./chem.mjs')
   let source
   if(method==='buildResult'||method==='saveConformer'){
     const {key,hash}=ref.parse(p)
     if(!key.startsWith('personal/'))throw Error('请选择个人库中的构建组分')
     const info=inspect(key)
     if(info.error||info.hash!==hash)throw Error(info.error||'原组分内容已变化，请重新选择')
     source={file:resolve(key),hash}
     if(method==='buildResult'){
       const result=buildResult(data,source.file,hash)
       return result?{...info,...result}:null
     }
   }
   const name=safeName(p.name),file=path.join(prefs.library,name+'.xsd')
   if(fs.existsSync(file))throw Error('个人库已有同名文件，请换一个组分名')
   let result={},sourceHash
   if(method!=='import'){
     const saved=await publishConformer(data,file,p,source)
     result=saved.result
     sourceHash=saved.sourceHash
   }else if(/\.xsd$/i.test(p.inputPath)){
     fs.copyFileSync(p.inputPath,file,fs.constants.COPYFILE_EXCL)
   }else{
     if(!/\.pdb$/i.test(p.inputPath))throw Error('请选择 PDB 或 XSD')
     result=await chem('convertPdb',{...p,outputPath:file},data)
   }
   const info=inspect('personal/'+name+'.xsd')
   if(info.error){if(method==='import'&&/\.xsd$/i.test(p.inputPath))fs.unlinkSync(file);throw Error(info.error)}
   if(sourceHash&&info.hash!==sourceHash)throw Error('刚入库的组分内容已变化，请核对个人库')
   return {...info,...result}
 }
 case 'chemStatus':return (await import('./chem.mjs')).chem(method,p,data)
 case 'inputPath':{
   const info=inspect(p.key)
   if(info.error||info.hash!==p.hash)throw Error(info.error||'组分内容已变化，请重新选择')
   return resolve(p.key)
 }
 case 'queue':return (await import('./compute.mjs')).compute('queue',p,data)
 case 'openResult':return (await import('./compute.mjs')).compute(method,p,data)
 case 'csv':{
   const api=await import('./compute.mjs')
   const job=(await api.compute('jobs',{},data)).find(j=>j.id===p.id)
   const f=api.resultTarget(job,'csv')
   const fd=fs.openSync(f,'r')
   try{const b=Buffer.alloc(32*1024),n=fs.readSync(fd,b,0,b.length,0)
     return b.toString('utf8',0,n)+(fs.fstatSync(fd).size>n?'\n… 请打开结果文件夹查看完整 CSV':'')
   }finally{fs.closeSync(fd)}
 }
 case 'log':{
   const jobs=await (await import('./compute.mjs')).compute('jobs',{},data)
   const j=jobs.find(v=>v.id===p.id)
   if(!j?.logPath||path.dirname(j.logPath)!==j.jobDir||!j.logPath.endsWith('.log'))throw Error('找不到日志')
   const fd=fs.openSync(j.logPath,'r')
   try{const buf=Buffer.alloc(48*1024),n=fs.readSync(fd,buf,0,buf.length,Math.max(0,fs.fstatSync(fd).size-buf.length))
     return buf.toString('utf8',0,n).slice(-12000)
   }finally{fs.closeSync(fd)}
 }
 case 'connect':{
   const result=await (await import('./compute.mjs')).compute('connect',{},data)
   if(result.available && prefs.installRoot!==result.installRoot){
     prefs.installRoot=result.installRoot
     atomic(cfgFile,prefs)
   }
   return result
 }
 case 'jobs':case 'queueSnapshot':{
   const result=await (await import('./compute.mjs')).compute(method,{},data)
   const jobs=(method==='jobs'?result:result.jobs).map(j=>describeOutputs(j,{poll:true}))
   return method==='jobs'?jobs:{jobs,info:result.info}
 }
 case 'environment':return (await import('./compute.mjs')).compute(method,{readHelp:!!prefs.installRoot},data)
 case 'preflight':case 'submit':{
   const preview=method==='preflight'
   const file=preview&&!p.file?path.join(data,'未保存.molp'):projectFile(p.file)
   if(!preview&&revision(file)!==p.revision)throw Error('磁盘项目已更改，请重新打开')
   const m=project.parse(preview?p.project:expandProject(read(file),file))
   spaceModel=m;spaceFile=file
   const {compute,validate}=await import('./compute.mjs')
   const dispatch=async args=>{
     const recipe=args.kind==='research'&&args.module==='trajectory'?
       (await import('./recipeGroups.mjs')).validateRecipeGroups(m,!!args.batch,{resolve}):null
     const inputs=validate(args)
     const checks=await preflight(m,args,inputs,{inspect,resolve,output,officialCatalog,compute,data,preview,unsaved:preview&&!p.file&&!m.outputRoot})
     if(recipe){
       checks.fingerprints[inputs[0].inputDocument]=recipe.sourceHash
       args.recipeTrajectory=recipe.stamp
       if(recipe.warning)checks.warnings.push(recipe.warning)
       checks.lines.push('已核对所选配方组分的分子数、元素与首帧成键关系。')
     }
     if(args.kind==='research'&&args.module==='restraints'){
       const {source,hash,pairs}=m.restraints
       if(!hash||checks.fingerprints[source]!==hash)throw Error('约束源文件已更改，请重新选择并核对原子编号。')
       const model=validateRestraints(source,pairs)
       if(preview){
         checks.lines.push('原有 '+model.pairs.length+' 条，新增 '+pairs.length+' 条谐和距离约束')
         checks.restraintAtoms=model.atoms
       }
     }
     if(preview)return checks
     if(checks.stale&&!p.acceptStale)throw Error('装填配方已变化，请重新装填或明确确认沿用旧结构')
     if(p.checkId&&p.checkId!==checks.checkId)throw Error('检查后模型或配置发生变化，请重新检查')
     const advancedIsotherm=args.kind==='official'&&p.kind!=='official'
     let refs=[]
     if(p.kind==='official')refs=[m.official.libraryInput?m.input:null,m.official.libraryGuest?m.adsorption.guest:null]
     else if(args.kind==='pack')refs=m.components
     else if(args.kind!=='research')refs=[m.input,...(args.module==='Sorption'?[m.adsorption.guest]:m.adsorption.guests)]
     const inputKeys=args.inputKeys??inputs.map((x,i)=>refs[i]?.key??null)
     return compute('submit',{...args,projectId:m.projectId,projectFile:file,preflightWarnings:checks.warnings,
       inputKeys,advancedIsotherm,queue:true,verifyHarmonics:checks.verifyHarmonics,recipeStamp:args.kind==='pack'?recipeStamp(m):checks.sourceStamp,fingerprints:checks.fingerprints},data)
   }
   if(m.outputRoot && !fs.statSync(m.outputRoot,{throwIfNoEntry:false})?.isDirectory())throw Error('输出位置不可用，请在我的项目中重新选择文件夹')
   const resultsDir=path.join(m.outputRoot||path.dirname(file),path.parse(file).name+'_Results')
   if(p.kind==='workflow'){
     const args=await flowRequest(m,p,{resolve,inspect,output})
     const saved=new Map(m.workflow.steps.map(s=>[s.id,s.source]))
     for(const s of args.tasks){
       const key=args.inputKeys[s.source.input]
       if(!key?.startsWith('result/')||saved.get(s.id)?.key===key)continue
       const source=output(key)
       const same=source.projectId?source.projectId===m.projectId:
         source.projectFile&&p.file&&!path.relative(source.projectFile,file)
       if(!same)throw Error('不能自动沿用其他项目的结果，请手动选择并确认输入')
     }
     const logMode=m.logMode==='ask'?z.enum(['merged','separate','both']).parse(p.logMode??'merged'):m.logMode
     return dispatch({...args,name:m.name,cores:m.cores,resultsDir,logMode})
   }
   if(p.kind==='official'){
     const o=m.official
     if(o.libraryInput)o.inputDocument=await rpc('inputPath',m.input||{})
     if(o.libraryGuest&&o.components[0])o.components[0].inputDocument=await rpc('inputPath',m.adsorption.guest||{})
     return dispatch({kind:'official',name:m.name,module:o.module,tasks:[{task:o.task,settings:o.settings}],components:[{inputDocument:o.inputDocument},...o.components],cores:m.cores,resultsDir,logMode:m.logMode==='ask'?'merged':m.logMode})
   }
   if(p.kind==='research'){
     if(p.module==='trajectory'&&m.research.trajectory?.source)
       checkArchivedTrajectories(m,[m.research.trajectory.source])
     if(p.batch){
       if(p.batch!==true||p.module!=='trajectory')throw Error('仅轨迹分析支持此组合')
       const logMode=m.logMode==='ask'?z.enum(['merged','separate','both']).parse(p.logMode??'merged'):m.logMode
       return dispatch({...trajectoryBatchArgs(m),name:m.name,cores:m.cores,resultsDir,logMode})
     }
     const args=p.module==='restraints'?{
       module:'restraints',kind:'research',tasks:[{task:'Restraints'}],
       components:[{inputDocument:restraintSource.parse(m.restraints.source)}],
       parameters:{analysis:'Restraints',pairs:m.restraints.pairs}
     }:researchArgs(p.module,m.research[p.module])
     return dispatch({...args,name:m.name,cores:m.cores,resultsDir,logMode:m.logMode==='ask'?'merged':m.logMode})
   }
   const pack=p.kind==='pack'
   const iso=!pack&&m.module==='Sorption'
   const ads=iso||(!pack&&m.module==='AdsorptionLocator')
   const a=m.adsorption
   const rows=pack?m.components:ads?[m.input,...(iso?[a.guest]:a.guests)]:[m.input]
   if(ads&&new Set(rows.filter(Boolean).map(r=>r.hash)).size<rows.filter(Boolean).length)throw Error('吸附剂和各吸附质必须使用不同的结构')
   if(ads&&rows.length<2)throw Error('请添加吸附质')
   if(iso&&a.endKPa<=a.startKPa)throw Error('终止逸度须大于起始逸度')
   if(!rows.length||rows.some(r=>!r))throw Error('缺少输入结构')
   const inputs=rows.map((r,i)=>{
     const info=inspect(r.key)
     if(info.error||info.hash!==r.hash)throw Error('缺失或已变更，请重新选择：'+r.key)
     if(iso&&!i&&!info.cell3d)throw Error('等温线需要三维周期性吸附剂')
     if(ads&&i&&info.symmetry)throw Error('吸附质需要非周期单分子结构')
     if(pack&&info.periodic)throw Error('装填需要非周期组分：'+r.key)
     return {inputDocument:resolve(r.key),count:r.count??1}
   })
   const tasks=ads?[{task:iso?'AdsorptionIsotherm':'SimulatedAnnealing'}]:(m.choices[m.module]||[]).map(task=>({task,settings:m.settings[m.module+'.'+task]||{}}))

   const args={name:m.name,kind:pack?'pack':ads?'adsorption':'compute',module:m.module,quality:m.quality,forcefield:m.forcefield,cores:pack?m.packCores:m.cores,resultsDir,
     logMode:m.logMode==='ask'?z.enum(['merged','separate','both']).parse(p.logMode):m.logMode,
     ...(ads?{tasks,components:inputs,parameters:iso?{
       temperatureK:a.temperatureK,startKPa:a.startKPa,endKPa:a.endKPa,intervals:a.intervals,
       logScale:a.scale==='log',equilibrationSteps:a.equilibrationSteps,productionSteps:a.productionSteps
     }:{cycles:a.cycles}}:pack?{components:inputs,packOptions:m.packOptions,...(m.boxMode==='length'?{boxLengths:m.box}:{targetDensity:m.density})}:{inputDocument:inputs[0].inputDocument,tasks})}
   const advanced=m.settings['Sorption.AdsorptionIsotherm']
   if(ads&&iso&&advanced&&Object.keys(advanced).length){
     const settings={Quality:m.quality,CurrentForcefield:m.forcefield,...advanced,Temperature:a.temperatureK,NumFugacitySteps:a.intervals,
       UseFugacityLogScale:a.scale==='log',NumEquilibrationSteps:a.equilibrationSteps,NumProductionSteps:a.productionSteps}
     return dispatch({kind:'official',name:m.name,module:m.module,tasks:[{task:'AdsorptionIsotherm',settings}],
       components:[{inputDocument:inputs[0].inputDocument},{inputDocument:inputs[1].inputDocument,startKPa:a.startKPa,endKPa:a.endKPa}],cores:m.cores,resultsDir,logMode:args.logMode})
   }
   return dispatch(args)
 }
 default:throw Error('未知请求')
 }}
try{
 let raw='';process.stdin.setEncoding('utf8')
 for await(const chunk of process.stdin)raw+=chunk
 const {method,params}=JSON.parse(raw)
 const result=await rpc(method,params||{})
 process.stdout.write(JSON.stringify({ok:true,data:result}))
}catch(e){process.stdout.write(JSON.stringify({ok:false,error:e.issues?.map(i=>i.path.join('.')+' '+i.message).join('\n')||e.message}))}

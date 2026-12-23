import fs from 'node:fs'
import path from 'node:path'
import {inspectModel} from './preflight.mjs'

const check=(ok,message)=>{if(!ok)throw Error(message)}
const windows=process.platform==='win32'
const keyPrefix=/^(?:builtin|personal|project|result)\//i
const inside=(root,f)=>{
 const rel=path.relative(root,f)
 return rel!=='..'&&!rel.startsWith('..'+path.sep)&&!path.isAbsolute(rel)
}
const validPart=s=>Boolean(s)&&!/[\\/:*?"<>|\x00-\x1f]|[ .]$/.test(s)&&
 !/^(?:CON|PRN|AUX|NUL|CONIN\$|CONOUT\$|COM[\d¹²³]|LPT[\d¹²³]) *(?:\.|$)/i.test(s)

// Never resolve a drive-relative path against the worker's current directory.
// Reject network/device paths, NTFS streams and Windows name aliases.
function local(value,base){
 check(typeof value==='string'&&value,'请指定本地文件或目录')
 const absolute=path.isAbsolute(value)
 check(absolute||base,'需要绝对路径')
 if(windows&&absolute)check(/^[a-z]:[\\/]/i.test(value),'请使用本地磁盘路径')
 const tail=absolute?value.slice(path.parse(value).root.length):value
 check(tail.split(/[\\/]/).every(s=>!s||s==='.'||s==='..'||validPart(s)),'项目路径包含无效名称')
 return path.resolve(base||value,value)
}

// Project references can be temporarily missing, e.g. a disconnected results
// disk. Check every existing ancestor for a junction, including a broken link.
// Memoize only within a single read/write operation, never across IPC calls.
function guard(file,checked=new Set()){
 let p=path.parse(file).root
 for(const part of file.slice(p.length).split(path.sep)){
  if(!part)continue
  p=path.join(p,part)
  if(checked.has(p))continue
  const st=fs.lstatSync(p,{throwIfNoEntry:false})
  check(!st?.isSymbolicLink(),'项目路径不能经过符号链接或目录联接')
  checked.add(p)
 }
 return file
}

function location(m,file,fork=false){
 const checked=new Set()
 const project=guard(local(file),checked)
 check(/\.molp$/i.test(project),'请先将项目另存为 .molp 文件')
 const base=path.dirname(project)
 let root=m.projectRoot?local(m.projectRoot,base):base
 if(fork&&!inside(root,base))root=base
 check(inside(root,base),'项目根目录必须包含项目文件')
 check(root===base||root!==path.parse(root).root,'不能将整个磁盘设为项目根目录')
 function resource(s){
  const p=local(s,base)
  check(path.isAbsolute(s)||inside(root,p),'相对路径超出项目根目录')
  return guard(p,checked)
 }
 const library=m.projectLibrary?resource(m.projectLibrary):''
 check(!library||library!==path.parse(library).root,'不能将整个磁盘作为项目库')
 return {root,base,library,resource}
}

function relative(base,f){
 const rel=path.relative(base,f).split(path.sep).join('/')
 if(!rel)return '.'
 return rel==='..'||rel.startsWith('../')?rel:'./'+rel
}

// Only fields representing filesystem paths are rewritten. In particular,
// do not rewrite keys, source fingerprints, text, settings or archive IDs.
function mapProject(m,file,save,fork){
 const model=structuredClone(m)
 const {root,base,resource}=location(model,file,fork)
 const convert=s=>{
  const abs=resource(s)
  return save&&inside(root,abs)?relative(base,abs):abs
 }
 const field=(obj,k)=>{
  if(typeof obj?.[k]==='string'&&obj[k])obj[k]=convert(obj[k])
 }
 const input=obj=>{
  if(!keyPrefix.test(obj?.inputDocument))field(obj,'inputDocument')
 }
 if(model.projectRoot)model.projectRoot=save?relative(base,root):root
 field(model,'projectLibrary')
 field(model,'outputRoot')
 field(model.restraints,'source')
 for(const step of model.workflow?.steps||[]){
  field(step.source,'path')
  for(const guest of step.guests||[])input(guest)
 }
 input(model.official)
 for(const guest of model.official?.components||[])input(guest)
 for(const item of Object.values(model.research||{})){
  field(item,'source')
  field(item,'water')
 }
 field(model.trajectoryPlan,'source')
 for(const item of model.trajectoryPlan?.items||[]){
  field(item,'source')
  field(item,'path')
 }
 const archive=model.archive
 if(archive?.roots)archive.roots=archive.roots.map(convert)
 for(const record of archive?.records||[]){
  field(record,'dir')
  for(const entry of record.files||[])field(entry,'path')
 }
 for(const segment of model.segments?.segments||[])field(segment,'path')
 return model
}

export function expandProject(m,file){return mapProject(m,file,false,false)}
export function compactProject(m,file,{fork=false}={}){return mapProject(m,file,true,fork)}

function activeLibrary(space){
 const dir=space.library
 check(dir,'请先启用项目组分库')
 check(fs.statSync(dir,{throwIfNoEntry:false})?.isDirectory(),'找不到项目组分库，请重新选择文件夹')
 return dir
}

function scan(dir){
 const keys=[]
 let visited=0
 function walk(folder,prefix,depth){
  check(depth<=64,'项目库目录层级过多，请缩小范围')
  for(const e of fs.readdirSync(folder,{withFileTypes:true})){
   check(++visited<=100000,'项目库文件过多，请选择较小的文件夹')
   if(e.isSymbolicLink()||!validPart(e.name))continue
   if(e.isDirectory())walk(path.join(folder,e.name),prefix+e.name+'/',depth+1)
   else if(e.isFile()&&/\.xsd$/i.test(e.name))keys.push(prefix+e.name)
  }
 }
 walk(dir,'project/',0)
 return keys.sort()
}

export function getProjectSpace(m,file){
 const space=location(m,file)
 const {root,library}=space
 return {root,library,keys:library?scan(activeLibrary(space)):[],readOnly:!!library&&!inside(root,library)}
}
export function projectKeys(m,file){return getProjectSpace(m,file).keys}

export function resolveProjectKey(m,file,key){
 const dir=activeLibrary(location(m,file))
 check(typeof key==='string'&&/^project\/.+\.xsd$/i.test(key),'无效的项目组分引用')
 const parts=key.split('/').slice(1)
 check(parts.every(validPart),'无效的项目组分路径')
 const f=guard(path.join(dir,...parts))
 check(fs.statSync(f,{throwIfNoEntry:false})?.isFile(),'项目组分文件缺失')
 return f
}

// These are the only write operations and must be invoked explicitly.
// Selecting a project or reading a reference never creates a directory.
export function createProjectLibrary(m,file){
 const {root}=location({...m,projectLibrary:''},file)
 const library=guard(path.join(root,'Library'))
 if(!fs.existsSync(library))fs.mkdirSync(library)
 return getProjectSpace({...m,projectLibrary:library},file)
}

export function importProjectXsd(m,file,source,name){
 const space=location(m,file)
 const dir=activeLibrary(space)
 check(inside(space.root,dir),'项目根目录外的组分库为只读，请重新选择项目内的组分库')
 const src=guard(local(source))
 check(/\.xsd$/i.test(src)&&fs.statSync(src,{throwIfNoEntry:false})?.isFile(),'请选择本地 XSD 文件')
 const label=name??path.basename(src)
 check(typeof label==='string'&&validPart(label)&&label.length<=240,'无效的项目组分名称')
 const filename=/\.xsd$/i.test(label)?label:label+'.xsd'
 const dest=guard(path.join(dir,filename))
 inspectModel(src)
 try{fs.copyFileSync(src,dest,fs.constants.COPYFILE_EXCL)}
 catch(e){
  if(e.code==='EEXIST')throw Error('项目库已有同名文件，请更换名称')
  throw e
 }
 return 'project/'+filename
}

import fs from 'node:fs'
import path from 'node:path'
import {isDeepStrictEqual} from 'node:util'
import {z} from './MS-MCP/node_modules/zod/index.js'
import {officialCatalog} from './official.mjs'
import {trajectoryStamp} from './history.mjs'
import {digest} from './queue.mjs'
import {checkWorkflow} from './flowEngine.mjs'

const check=(ok,message)=>{if(!ok)throw Error(message)}
const id=z.string().min(1).refine(v=>v.trim()===v&&!['__proto__','prototype','constructor'].includes(v),'步骤标识无效')
const stamp=z.object({size:z.number().int().positive(),mtimeMs:z.number().finite()}).strict()
const identity={
  hash:z.string().regex(/^[a-f0-9]{64}$/).optional(),
  trajectoryStamp:z.tuple([stamp,stamp]).optional()
}
const key=z.string().regex(/^(?:(?:builtin|personal|project)\/.+\.xsd|result\/[a-f0-9]{16}\/[^\\/]+\.(?:xsd|xtd))$/i)
const file=z.string().refine(f=>path.isAbsolute(f)&&/\.(xsd|xtd)$/i.test(f)&&!/[\x00-\x1f]/.test(f),'请选择 XSD 或 XTD 文件')
const source=z.union([
  z.object({step:id}).strict(),
  z.object({key,...identity}).strict(),
  z.object({path:file,...identity}).strict()
])
const draftValue=z.union([z.number().finite(),z.literal('')]).optional()
const guest=z.object({
  inputDocument:z.string(),loading:draftValue,fugacity:draftValue,startKPa:draftValue,endKPa:draftValue
}).strict()
const step=z.object({
  id,module:z.enum(Object.keys(officialCatalog)),task:z.string().min(1),
  settings:z.record(z.string(),z.union([z.string(),z.boolean(),z.number().finite()])).default({}),
  source:source.nullable().default(null),guests:z.array(guest).default([])
}).strict().refine(s=>Object.hasOwn(officialCatalog[s.module],s.task)&&
  Object.keys(s.settings).every(k=>Object.hasOwn(officialCatalog[s.module][s.task].settings,k)),
  '任务或参数不在本机 MS 目录中')

// A saved draft may still need inputs. Only submission requires a resolved source for each selected step.
export const workflowSchema=z.object({
  auto:z.boolean().default(true),steps:z.array(step).default([])
}).strict().refine(w=>new Set(w.steps.map(s=>s.id)).size===w.steps.length,'步骤标识不能重复').default({})

export async function flowRequest(m,p,ctx){
  const {steps,auto}=workflowSchema.parse(m.workflow)
  const ids=z.array(id).min(1).parse(p.ids)
  const selected=new Set(ids)
  const batch=steps.filter(s=>selected.has(s.id))
  check(batch.length===ids.length&&selected.size===ids.length,'提交列表含重复或不存在的步骤')
  check(p.sources&&typeof p.sources==='object'&&!Array.isArray(p.sources),'缺少步骤来源')
  const tasks=[],components=[],inputKeys=[],files=new Map()

  async function input(ref,saved){
    const result=ref.key?.startsWith('result/')?await ctx.output(ref.key):null
    if(ref.key?.startsWith('result/'))check(result?.key===ref.key,'结果引用失效，请重新选择')
    if(saved?.step)check(result?.stepId===saved.step,'所选结果与指定上游步骤不一致')
    const f=file.parse(ref.path??result?.path??await ctx.resolve(ref.key))
    const trajectory=/\.xtd$/i.test(f)
    if(ref.key)check(trajectory===/\.xtd$/i.test(ref.key),'来源类型与文件不符')
    if(result)check(result.type===(trajectory?'trajectory':'structure'),'结果类型与文件不符')
    const real=fs.realpathSync.native(f).toLowerCase()
    let row=files.get(real)
    if(!row){
      const stat=fs.statSync(f)
      check(stat.isFile()&&stat.size>0,'输入文件为空或不可用')
      row={index:components.length,trajectory}
      if(trajectory)row.stamp=trajectoryStamp(f)
      files.set(real,row)
      components.push({inputDocument:f})
      inputKeys.push(ref.key??null)
    }
    check(trajectory===row.trajectory,'同一输入的文件类型不一致')
    if(ref.key&&!inputKeys[row.index])inputKeys[row.index]=ref.key
    // Never let an omitted client fingerprint erase a saved or previously verified one.
    for(const expected of [saved,ref,result]){
      if(expected?.trajectoryStamp)check(isDeepStrictEqual(expected.trajectoryStamp,row.stamp),'轨迹已变化，请重新选择')
      if(expected?.hash){
        if(!row.hash){
          if(ref.key&&!result&&!trajectory){
            const info=await ctx.inspect(ref.key)
            check(!info.error&&info.hash,info.error||'无法核对模型')
            row.hash=info.hash
          }else row.hash=await digest(f)
        }
        check(expected.hash===row.hash,'结构文件已变化，请重新选择')
      }
    }
    return row.index
  }

  const previous=new Set()
  for(const s of batch){
    const {id,module,task,settings,source:saved}=s
    try{
      check(Object.hasOwn(p.sources,id)&&(auto||saved),'请指定本步输入')
      const requested=source.parse(p.sources[id])
      if(saved?.key)check(saved.key===requested.key,'所选库或结果与指定输入不一致')
      if(saved?.path)check(requested.path&&!path.relative(saved.path,requested.path),'所选文件与指定输入不一致')
      if(saved?.step&&selected.has(saved.step))check(requested.step===saved.step,'请使用本次提交中指定的上游步骤')
      if(requested.step){
        check(!saved||saved.step===requested.step,'指定的上游步骤不一致')
        check(previous.has(requested.step),'请先运行指定的上游步骤')
      }
      const resolved=requested.step?requested:{input:await input(requested,saved)}
      const guests=[]
      for(const {inputDocument,...options} of s.guests){
        const ref=source.parse(path.isAbsolute(inputDocument)?{path:inputDocument}:{key:inputDocument})
        guests.push({input:await input(ref),...options})
      }
      tasks.push({id,module,task,settings,source:resolved,guests})
      previous.add(id)
    }catch(e){throw Error('第 '+(tasks.length+1)+' 步 '+module+' '+task+' · '+e.message)}
  }
  const request={kind:'workflow',module:'Workflow',tasks,components,inputKeys}
  checkWorkflow(request)
  return request
}

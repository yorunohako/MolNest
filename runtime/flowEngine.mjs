import fs from 'node:fs'
import path from 'node:path'
import {isDeepStrictEqual} from 'node:util'
import {officialCatalog,officialSchema,checkGuests} from './official.mjs'
import {trajectoryStamp} from './history.mjs'
import {digest} from './queue.mjs'
import {inspectModel} from './preflight.mjs'
import {assertInside} from './MS-MCP/src/config.js'
import {verifyRestraints} from './MS-MCP/src/restraints.js'

function check(ok,message){
  if(!ok)throw Error(message)
}
export function checkHarmonics(input,output){
  const after=verifyRestraints(input,output)
  check(after.pairs.length>0,'输入中的谐和距离约束无法确认')
  return '已核对 '+after.pairs.length+' 条谐和距离约束的原子对和参数'
}
const xtd=f=>/\.xtd$/i.test(f)
const trj=f=>f.slice(0,-4)+'.trj'
const capabilities=(spec,trajectoryInput)=>({
  structure:spec.structure,
  trajectory:spec.trajectory||!!(spec.trajectoryForXtd&&trajectoryInput)
})
const external=f=>({structure:!xtd(f),trajectory:xtd(f)})

// An analysis can consume a trajectory even when it also accepts a single structure.
// Consecutive simulations normally start from the final model, unless a restart is requested.
function useTrajectory(step,source){
  const {module,task,settings={}}=step
  const {input}=officialCatalog[module][task]
  const restart=module==='Forcite'&&task==='Dynamics'&&[true,'Yes'].includes(settings.TrajectoryRestart)
  if(['TSSearch','TSConfirmation'].includes(task)&&step.source.step)
    throw Error('请单独指定反应路径 XTD，不能直接沿用动力学轨迹')
  if(restart||input==='trajectory'){
    check(source.trajectory,'该步骤需要 XTD 和同名 TRJ 轨迹')
    return true
  }
  if(input==='both'&&source.trajectory&&(module==='Analysis'||!source.structure))return true
  check(source.structure,'该步骤需要 XSD 结构，上游没有可用末态')
  return false
}

function guestsFor(step,components){
  const seen=new Set([step.source.input])
  return (step.guests??[]).map(({input,...options})=>{
    check(Number.isInteger(input)&&components[input]&&!seen.has(input),'吸附质索引无效或重复')
    check(!Object.hasOwn(options,'inputDocument'),'吸附质只允许引用暂存输入')
    seen.add(input)
    return {inputDocument:components[input].inputDocument,...options}
  })
}

// Check only explicit overrides. Documented defaults may depend on quality and are not actual observations.
function checkSetting(key,value,spec){
  const name='参数 '+key+' 无效'
  check(spec&&!(typeof value==='string'&&value.includes('\0')),name)
  const range=spec.values
  if(spec.kind==='boolean')check([true,false,'Yes','No'].includes(value),name+'，请选择 Yes 或 No')
  if(spec.kind==='enum')check(range.split('|').map(v=>v.trim()).includes(value),name+'，可选 '+range)
  if(spec.kind==='number'){
    const n=typeof value==='number'||typeof value==='string'&&/^[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?$/i.test(value.trim())?Number(value):NaN
    check(Number.isFinite(n),name+'，请填写数值')
    if(!range)return
    const message=name+'，范围为 '+range
    const bounds=range.split(' to ').map(Number)
    if(bounds.length===2)check(n>=bounds[0]&&n<=bounds[1],message)
    else{
      const match=/^(>=|≥|≤|>)(.+)$/.exec(range)
      if(match){
        const limit=Number(match[2])
        check(match[1]==='>'?n>limit:match[1]==='≤'?n<=limit:n>=limit,message)
      }
    }
  }
  if(spec.kind==='text')check(typeof value==='string',name)
  if(key==='ParameterFile')check(!/[\\/:]/.test(value),'ParameterFile 只能指定文件名')
  if(key==='CurrentForcefield')check(!/[\\:]/.test(value)&&!value.split('/').includes('..'),'请输入力场名或 MS 项目内力场引用')
}

export function checkWorkflow({module,tasks,components}){
  check(module==='Workflow'&&Array.isArray(tasks)&&tasks.length,'请添加计算步骤')
  check(Array.isArray(components)&&components.length,'请指定流程输入')
  for(const {inputDocument:f} of components){
    check(typeof f==='string'&&path.isAbsolute(f)&&/\.(xsd|xtd)$/i.test(f),'需要 XSD 结构或 XTD 轨迹')
    if(xtd(f)){
      const pair=fs.statSync(trj(f),{throwIfNoEntry:false})
      check(pair?.isFile()&&pair.size,'需要非空的同名 TRJ 轨迹文件')
    }
  }
  const outputs=new Map()
  for(const step of tasks){
    const {id,module,task,settings={},source,guests=[]}=step
    check(typeof id==='string'&&id.trim()&&!outputs.has(id),'步骤标识为空或重复')
    try{
      check(Object.hasOwn(officialCatalog,module)&&Object.hasOwn(officialCatalog[module],task),'任务不在本机 MS 目录中')
      const spec=officialCatalog[module][task]
      check(source&&Object.keys(source).length===1,'请指定唯一的输入来源')
      const upstream=Object.hasOwn(source,'step')?outputs.get(source.step):
        Number.isInteger(source.input)&&components[source.input]&&external(components[source.input].inputDocument)
      check(upstream,'请指定已有输入或位于本步之前的步骤')
      check(Array.isArray(guests),'请核对吸附质列表')
      const resolved=guestsFor(step,components)
      const parsed=officialSchema.parse({module,task,settings,components:resolved})
      checkGuests(parsed,parsed.components)
      for(const [k,v] of Object.entries(settings))checkSetting(k,v,spec.settings[k])
      if(task==='GeometryOptimization'&&settings.MaxIterations!==undefined)
        check(Number.isSafeInteger(Number(settings.MaxIterations))&&settings.MaxIterations>0,'几何优化上限须为正整数步')
      if(task==='Dynamics'&&settings.NumSteps!==undefined)
        check(Number.isSafeInteger(Number(settings.NumSteps))&&settings.NumSteps>0,'动力学步数须为正整数')
      if(module==='Forcite'&&task==='Dynamics'){
        const {NumberOfSteps:n,TimeStep:dt,TrajectoryFrequency:stride}=settings
        check((n===undefined||Number.isSafeInteger(Number(n))&&n>0)&&(dt===undefined||Number(dt)>0)&&
          (stride===undefined||Number.isSafeInteger(Number(stride))&&stride>0),'请核对步数、时间步长与轨迹保存间隔')
      }
      outputs.set(id,capabilities(spec,useTrajectory(step,upstream)))
    }catch(e){throw Error('第 '+(outputs.size+1)+' 步 '+module+' '+task+' · '+e.message)}
  }
}

function readTrajectory(dir,f){
  check(f&&xtd(f),'没有可用的 XTD 轨迹')
  assertInside(dir,f)
  assertInside(dir,trj(f))
  try{return trajectoryStamp(f)}
  catch{throw Error('需要非空的 XTD 轨迹和同名 TRJ')}
}

export function checkTrajectorySnapshots(dir,snapshots){
  for(const [name,stamp] of Object.entries(snapshots||{})){
    const actual=readTrajectory(dir,path.join(dir,name))
    check(isDeepStrictEqual(stamp,actual),'暂存轨迹已变化，请重新检查 '+name)
  }
}

// Resolve the reference again from completed outputs. The published XSD may be on a
// different volume from the MCP root, so use its verified native twin for the call.
export async function workflowArgs(p,step,state,dir,current){
  const {module,task,settings={},source}=step
  const prior=source.step&&state.steps.find(s=>s.id===source.step)
  if(source.step)check(prior?.status==='completed','上游步骤尚未成功完成')
  const externalFile=prior?null:p.components[source.input].inputDocument
  const useXtd=useTrajectory(step,prior?{structure:prior.structureDocument,trajectory:prior.trajectory}:external(externalFile))
  const inputDocument=assertInside(dir,prior?(useXtd?prior.trajectory:prior.structureDocument):externalFile)
  const components=guestsFor(step,p.components)
  if(useXtd){
    const stamp=readTrajectory(dir,inputDocument)
    const expected=prior?prior.trajectoryStamp:p.trajectorySnapshots?.[path.basename(inputDocument)]
    check(!expected||isDeepStrictEqual(stamp,expected),'输入轨迹已变化，已停止后续步骤')
    current.inputTrajectoryStamp=stamp
  }
  current.inputDocument=inputDocument
  // A workflow may branch or switch inputs. Check the XSD selected for this step.
  if(!useXtd&&module==='Forcite'&&officialCatalog[module][task].structure){
    const model=inspectModel(inputDocument)
    current.inputHash=model.hash
    if(model.hasRestraints)current.verifyHarmonics=true
  }else current.inputHash=await digest(inputDocument)
  const expected=prior?(useXtd?undefined:prior.outputHash):p.snapshots?.[path.basename(inputDocument)]
  check(!expected||current.inputHash===expected,'输入文件已变化，已停止后续步骤')
  for(const guest of components){
    const f=assertInside(dir,guest.inputDocument)
    const hash=p.snapshots?.[path.basename(f)]
    check(!hash||await digest(f)===hash,'吸附质文件已变化，已停止后续步骤')
  }
  return {module,task,settings,inputDocument,components,cores:p.cores,execute:true}
}

export async function workflowOutput(step,current,result,state){
  const dir=current.nativeDir
  check(dir&&result.outputDocument,'未收到 MS 原生结果')
  const native=assertInside(dir,result.outputDocument)
  const st=fs.statSync(native,{throwIfNoEntry:false})
  check(/\.(stp|txt)$/i.test(native)&&st?.isFile()&&st.size,'未找到原生项目或输出清单')
  if(/\.stp$/i.test(native))current.project=native
  const spec=officialCatalog[step.module][step.task]
  const expected=capabilities(spec,xtd(current.inputDocument))
  if(expected.structure)check(current.project,'未找到本步 MS 原生项目，不能确认末态')
  if(expected.trajectory){
    current.trajectoryStamp=readTrajectory(dir,result.trajectoryDocument)
    current.trajectory=assertInside(dir,result.trajectoryDocument)
  }
  if(!expected.structure)return {outputDocument:native,outputHash:await digest(native)}
  check(typeof result.structureDocument==='string'&&/\.xsd$/i.test(result.structureDocument),'未取得计算末态 XSD，不能使用输入模型代替')
  const structureDocument=assertInside(dir,result.structureDocument)
  const model=inspectModel(structureDocument)
  if(current.verifyHarmonics)current.restraintCheck=checkHarmonics(current.inputDocument,structureDocument)
  const outputDocument=assertInside(state.jobDir,path.join(state.jobDir,current.base+'.xsd'))
  await fs.promises.copyFile(structureDocument,outputDocument,fs.constants.COPYFILE_EXCL)
  check(await digest(outputDocument)===model.hash,'末态复制期间模型已变化')
  return {structureDocument,outputDocument,outputHash:model.hash}
}

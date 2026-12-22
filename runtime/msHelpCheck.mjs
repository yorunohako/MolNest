import fs from 'node:fs'
import path from 'node:path'
import {assertInside} from './MS-MCP/src/config.js'

const prefixes={Forcite:'forcite',Analysis:'forcite',DMol3:'dmol',CASTEP:'castep',Sorption:'',AmorphousCell:'ac',AdsorptionLocator:'al'}
const forciteRuns={GeometryOptimization:'geomopt',CohesiveEnergyDensity:'cohesive',MechanicalProperties:'mechprop'}
// Settings the two custom scripts can actually pass, including optional overrides.
const extras={
  AmorphousCell:{Construction:['Quality','CurrentForcefield','TargetDensity','LatticeType','LengthA','LengthB',
    'OptimizeGeometry','CheckCloseContacts','CloseContactvdWScale','CheckEnergies']},
  AdsorptionLocator:{SimulatedAnnealing:['Quality','CurrentForcefield','NumberCycles']}
}
const clean=s=>s.replace(/<br\s*\/?>|<\/p>\s*<p>/gi,' | ').replace(/<[^<>]*>/g,'')
  .replace(/&gt;/gi,'>').replace(/&lt;/gi,'<').replace(/&amp;/gi,'&').replace(/&#160;|&nbsp;/gi,' ')
  .replace(/\u2212|&#8209;/g,'-').replace(/\s+/g,' ').trim().replace(/ \|$/,'')
const settingHeader='Setting|Default|Values|Description'
const validName=s=>/^\w{1,128}$/.test(s)&&!['__proto__','prototype','constructor'].includes(s)

function tablesOf(html){
  const tables=[]
  for(const tag of ['table','tr','td','th']){
    if((html.match(new RegExp('<'+tag+'\\b','gi'))||[]).length!==(html.match(new RegExp('</'+tag+'>','gi'))||[]).length)return null
  }
  for(const [,body] of html.matchAll(/<table\b[^>]*>([\s\S]*?)<\/table>/gi)){
    if(/<table\b/i.test(body))return null
    const rows=[]
    for(const [,row] of body.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)){
      const cells=[...row.matchAll(/<t[hd]\b[^>]*>([\s\S]*?)<\/t[hd]>/gi)].map(m=>m[1])
      if(!cells.length||cells.length!==(row.match(/<t[hd]\b/gi)||[]).length)return null
      rows.push({cells,row})
    }
    if(!rows.length||rows.length!==(body.match(/<tr\b/gi)||[]).length)return null
    tables.push({header:rows[0].cells.map(clean).join('|'),rows})
  }
  return tables
}

// A missing name is evidence only in an explicitly exhaustive, well-formed task index.
// A topic link is validated as markup only. It is never followed.
function taskIndex(html,api,tables,module){
  const analysis=module==='Analysis'
  const title=analysis?'Name|Description':'Task|Remarks'
  const intro=analysis?/The types of analysis are listed below/i:/Currently supported tasks are\s*:/i
  const expected=analysis?'Modules->Forcite->Analysis':'Modules->'+module
  if(api!==expected||!tables||!intro.test(clean(html)))return null
  const indexes=tables.filter(t=>t.header===title)
  if(indexes.length!==1||tables.some(t=>t.header!==title&&(!analysis||t.header!==settingHeader)))return null
  const names=new Set()
  for(const {cells,row} of indexes[0].rows.slice(1)){
    if(analysis&&cells.length===1&&/<th\b[^>]*\bcolspan=["']2["']/i.test(row))continue
    const name=clean(cells[0]).toLowerCase()
    const link=/<a\s+[^>]*\bhref=["'](api\w+\.htm)["'][^>]*>/i.exec(cells[0])?.[1].toLowerCase()
    const prefix=module==='DMol3'&&name==='files'?'':prefixes[module]
    if(cells.length!==2||!validName(name)||names.has(name)||!clean(cells[1])||
      link!=='api'+prefix+name+'.htm')return null
    names.add(name)
  }
  return names.size?names:null
}

function settingRows(tables,module){
  if(!tables)return null
  const result=new Map()
  let previous=''
  for(const {header,rows} of tables){
    const prior=previous
    previous=header
    if(header==='Parameter|Optional/Required|Default value|Description'||header==='Name|Type|Description'||
      header==='Name|Description'||/^Value\|Coarse\|Medium\|Fine\|Ultra-fine$/i.test(header))continue
    if(module==='DMol3'&&header==='Setting|Coarse|Medium|Fine')continue
    // Some Forcite quality examples end with a separate row of four numeric values.
    if(/^Value\|Coarse\|Medium\|Fine\|Ultra-fine$/i.test(prior)&&rows.length===1&&
      rows[0].cells.length===5&&rows[0].cells.slice(1).every(s=>/^\d+(?:\.\d+)?$/.test(clean(s))))continue
    // Adsorption Locator splits settings across adjacent tables. Each first
    // cell in a continuation must name its own anchor.
    const continued=module==='AdsorptionLocator'&&prior===settingHeader&&!/<th\b/i.test(rows[0].row)
    if(!continued&&(header!==settingHeader||rows.length<2))return null
    for(const {cells} of rows.slice(continued?0:1)){
      const key=clean(cells[0])
      if(cells.length!==4||!validName(key))return null
      if(continued&&/^\s*<a\s+name=["'](\w+)["']/i.exec(cells[0])?.[1]!==key)return null
      const value=clean(cells[1]),values=clean(cells[2])
      const duplicate=result.get(key)
      if(duplicate&&(duplicate.value!==value||duplicate.values!==values))return null
      result.set(key,{value,values})
    }
  }
  return result.size?result:null
}

function describeSettings(rows,spec,extra){
  const keys=[...rows.keys()]
  const expected=extra||Object.keys({...spec?.settings,...spec?.preset})
  const missing=expected.filter(key=>!rows.has(key))
  const defaults={},choices={}
  const literal=s=>/^[\w+][\w .+'()/&*-]{0,95}$/.test(s)&&!/\b(?:dependent|unknown|variable|N\/A)\b/i.test(s)
  for(const [key,{value,values}] of rows){
    const options=values.split(' | ')
    const kind=spec?.settings?.[key]?.kind
    // Named project force fields are open-ended, even when examples are listed.
    const discrete=key!=='CurrentForcefield'&&kind!=='text'&&kind!=='number'&&
      (options.length>1||kind==='enum')&&options.includes(value)&&options.every(literal)&&
      options.length<=128&&new Set(options).size===options.length
    if(discrete)choices[key]=options
    if(discrete||/^[-+]?(?:\d+\.?\d*|\.\d+)(?:[Ee][-+]?\d+)?$/.test(value)&&Number.isFinite(Number(value))||
      key==='CurrentForcefield'&&literal(value))defaults[key]=value
  }
  return {keys,missing,defaults,choices}
}

// Cache only for one request, including CASTEP presets that share the Energy page.
function installedHelp(installRoot,catalog){
  const pages=new Map()
  function page(module,stem,runOnly=false){
    const folder=(module==='Analysis'?'Forcite':module).toLowerCase()+'scripting'
    const rel=path.join('share/doc/content/scripting',folder,'api'+stem+'.htm')
    if(pages.has(rel))return pages.get(rel)
    const result={}
    pages.set(rel,result)
    if(!installRoot||!path.isAbsolute(installRoot))return result
    let html
    try{
      const file=assertInside(installRoot,path.join(installRoot,rel))
      const stat=fs.statSync(file)
      if(!stat.isFile()||stat.size>512*1024)return result
      html=fs.readFileSync(file,'utf8')
    }catch(e){
      result.absent=e.code==='ENOENT'
      return result
    }
    if(html.includes('\ufffd')||/<html\b/i.test(html)&&!/<\/html>\s*$/i.test(html))return result
    html=html.replace(/<!--[\s\S]*?-->|<script\b[^>]*>[\s\S]*?<\/script>/gi,'')
    const signatures=[...html.matchAll(/<pre\b[^>]*\bclass=["']api["'][^>]*>([\s\S]*?)<\/pre>/gi)]
    if(signatures.length!==1)return result
    result.api=clean(signatures[0][1]).replace(/\s+/g,'').replace(/^object=/,'').replace(/^modules->/,'Modules->')
    if(!runOnly){
      const tables=tablesOf(html)
      if(stem===module.toLowerCase()||stem==='forciteanalysis')result.index=taskIndex(html,result.api,tables,module)
      result.settings=settingRows(tables,module)
    }
    return result
  }
  return function inspect(module,task){
    const spec=Object.hasOwn(catalog?.[module]||{},task)?catalog[module][task]:null
    const extra=Object.hasOwn(extras[module]||{},task)?extras[module][task]:null
    const run=spec?.runTask||task
    const uncertain={state:'unknown',reason:'本机 MaterialsScript 帮助缺失或格式不符，无法核实方法签名。',keys:[],missing:[],unknownSettings:true}
    if(!Object.hasOwn(prefixes,module)||!validName(run)||(!spec&&!extra)){
      return {...uncertain,reason:'暂无法从本机 MaterialsScript 帮助核实该任务。'}
    }
    const prefix=prefixes[module],name=run.toLowerCase(),analysis=module==='Analysis'
    const method='Modules->'+(analysis?'Forcite->Analysis':module)+'->'+run
    const args=module==='AmorphousCell'?'(<settings>)':module==='CASTEP'?'(<system>,<settings>)':'(<document>,<settings>)'
    const index=page(module,analysis?'forciteanalysis':module.toLowerCase())
    const detail=page(module,prefix+name)
    const runPage=module==='Forcite'?'runforcite'+(forciteRuns[run]||name):prefix+'run'+name
    const action=analysis?detail:page(module,runPage,true)
    if(index.index&&!index.index.has(name)){
      if(detail.absent&&action.absent)return {...uncertain,state:'unsupported',reason:'本机 MaterialsScript 的完整任务索引未列出 '+run+'。'}
      return {...uncertain,reason:'本机 MaterialsScript 任务索引与方法页不一致，无法核实方法签名。'}
    }
    if(detail.api!==method+(analysis?args:'')||!analysis&&action.api!==method+'->Run'+args)return uncertain
    if(!detail.settings||analysis&&(!index.settings||index.api!=='Modules->Forcite->Analysis')){
      return {...uncertain,state:'available',reason:'本机帮助已列出方法，无法核实参数表。'}
    }
    const rows=analysis?new Map([...index.settings,...detail.settings]):detail.settings
    return {state:'available',reason:'本机帮助已列出方法及参数表。',...describeSettings(rows,spec,extra)}
  }
}

// This describes installed documentation, not the runtime, license, or scientific suitability.
export function scanInstalledHelp(installRoot,catalog){
  const inspect=installedHelp(installRoot,catalog),tasks={}
  for(const module of Object.keys(prefixes)){
    const names=Object.keys(extras[module]||catalog?.[module]||{})
    tasks[module]=Object.fromEntries(names.map(task=>[task,inspect(module,task)]))
  }
  return {tasks}
}

function* taskChecks(installRoot,tasks,catalog){
  const inspect=installedHelp(installRoot,catalog)
  for(const {module,task,settings:given={}} of tasks){
    const spec=Object.hasOwn(catalog?.[module]||{},task)?catalog[module][task]:null
    const label=module+' '+task+(spec?.runTask&&spec.runTask!==task?'（'+spec.runTask+'）':'')
    const item=inspect(module,task)
    // Match the setting order and omission of nulls in the actual script generator.
    const entries=Object.entries({...spec?.preset,...given}).filter(([,v])=>v!=null)
    const absent=item.unknownSettings?[]:entries.map(([k])=>k).filter(k=>!item.keys.includes(k))
    yield {module,task,label,item,entries,absent}
  }
}

export function assertInstalledTasks(installRoot,tasks,catalog){
  for(const check of taskChecks(installRoot,tasks,catalog))assertSupported(check)
}

function assertSupported({label,item,entries,absent}){
    if(item.state==='unsupported')throw Error(label+' · '+item.reason)
    if(item.state!=='available'||item.unknownSettings)return
    if(absent.length)throw Error(label+' · 本机帮助的参数表未列出 '+absent.join('、')+'，请核对该版本的参数名后再提交。')
    for(const [key,value] of entries){
      const choices=item.choices[key]
      if(!Array.isArray(choices))continue
      const actual=typeof value==='boolean'?(value?'Yes':'No'):String(value)
      if(!choices.includes(actual))throw Error(label+' · 本机帮助未列出 '+key+' 的取值“'+actual+'”，可选值为 '+choices.join('、')+'。')
    }
}

export function reviewInstalledHelp(installRoot,tasks,catalog,{strict=false,localDefaults}={}){
  const lines=new Set(),warnings=new Set()
  for(const check of taskChecks(installRoot,tasks,catalog)){
    const {module,task,label,item,entries,absent}=check
    if(strict)assertSupported(check)
    if(localDefaults&&item.defaults)localDefaults.set(module+'.'+task,item.defaults)
    const count=entries.length
    if(item.state!=='available'||count&&item.unknownSettings){
      warnings.add(label+' · '+item.reason)
      continue
    }
    lines.add(label+' · 本机帮助已列出方法'+(count?'，参数名匹配 '+(count-absent.length)+'/'+count:''))
    if(absent.length)warnings.add(label+' · 本机帮助的参数表未列出 '+absent.join('、')+'，请核对该版本的参数名。')
  }
  return {lines:[...lines],warnings:[...warnings]}
}

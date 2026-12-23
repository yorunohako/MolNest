import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import vm from 'node:vm'
import {definitions} from '../runtime/research.mjs'
import {officialCatalog} from '../runtime/official.mjs'

function fixture(){
 const eventTarget={addEventListener(){}}
 const m={goal:'测试混合体系的扩散趋势',builds:[],components:[],boxMode:'density',density:0.95,forcefield:'COMPASSIII',quality:'Coarse',cores:2,packCores:1,
  molecule:{name:'乙醇',smiles:'CCO',conformers:10,optimization:'MMFF94',repeat:1},
  module:'Forcite',choices:{Forcite:['GeometryOptimization']},settings:{'Forcite.GeometryOptimization':{MaxIterations:1200}},
  research:{force:{analysis:'Compare',source:'D:/sensitive/ethanol.xsd'}},restraints:{source:'',pairs:[]},adsorption:{guests:[]},official:{}}
 const ctx=vm.createContext({m,officialCatalog,document:eventTarget,window:eventTarget,matchMedia:()=>eventTarget,info:{},env:{},keys:[],file:'',chemState:'就绪',buildProblem:null})
 for(const script of ['views','workspace','research','restraints','official','unified','guidance'])
  vm.runInContext(readFileSync(new URL('../ui/'+script+'.js',import.meta.url),'utf8'),ctx,{filename:script+'.js'})
 ctx.catalogData=definitions
 vm.runInContext('definitions=catalogData',ctx)
 ctx.officialState()
 const ask=(page,history=[])=>{ctx.page=page;return ctx.makeGuidance(history)}
 return {ctx,m,ask}
}
test('all pages use current form values without paths, associated projects or mutations',()=>{
 const {m,ask,ctx}=fixture()
 ctx.jobs=[{name:'unrelated',error:'confidential'}]
 const before=JSON.stringify(m)
 for(let i=0;i<13;i++){
  const q=ask(i)
  assert.match(q,/测试混合体系的扩散趋势/)
  assert.doesNotMatch(q,/sensitive|confidential|unrelated|undefined|NaN/)
 }
 assert.equal(JSON.stringify(m),before)
 assert.match(ask(4),/MaxIterations=1200/)
 assert.match(ask(11),/GeometryOptimization/)
 assert.match(ask(9),/未找到本项目的力场验证记录/)
 assert.match(ask(9,null),/执行情况未知/)
 assert.match(ask(3),/0.95 g\/cm³/)
 m.module='Sorption'
 Object.assign(m.adsorption,{temperatureK:300,startKPa:1,endKPa:100,scale:'log',intervals:3,equilibrationSteps:100,productionSteps:300})
 assert.match(ask(4),/逸度 1 → 100 kPa/)
})
test('generated hints match the actual task center actions for available outputs',()=>{
 const {ask}=fixture()
 const j={kind:'workflow',module:'Forcite',status:'completed',validity:'current',steps:[{step:1,status:'completed'}],
  outputDocument:'D:/sensitive/work.stp',outputs:[{type:'structure',step:1},{type:'trajectory',step:1}]}
 const text=ask(5,[j])
 assert.match(text,/「使用末态结构」或「使用轨迹」/)
 assert.doesNotMatch(text,/sensitive|用于下一步计算/)
 assert.doesNotMatch(ask(5,[{...j,outputs:[j.outputs[1]]}]),/使用末态结构/)
 assert.doesNotMatch(ask(5,[{...j,outputs:[],outputDocument:'D:/sensitive/file.xsd'}]),/使用末态结构|使用轨迹/)
 assert.doesNotMatch(ask(5,[{...j,steps:[{step:1,status:'failed'}],status:'failed'}]),/使用末态结构|使用轨迹/)
})
test('force completion asks whether to pack and separates changed, failed and active attempts',()=>{
 const {ask,m,ctx}=fixture()
 const key='builtin/HOH.xsd'
 m.components=[{key,hash:'ok',count:50}]
 ctx.info[key]={hash:'ok',atoms:3,charge:0}
 const j={kind:'research',module:'force',task:'Compare',status:'completed',validity:'current',parameters:{forcefields:['COMPASSIII','Universal']},
  forceSummary:['COMPASSIII 最大受力 3.72 kcal/mol/Å'],outputDocument:'D:/sensitive/report.csv',inputs:[{path:'D:/sensitive/ethanol.xsd'}]}
 const q=ask(9,[j])
 for(const s of ['已完成','查看数据','需要分子装填吗','若不需要','× 50','COMPASSIII、Universal','最大受力 3.72'])assert.ok(q.includes(s),s)
 assert.doesNotMatch(q,/sensitive|力场验证通过/)
 assert.match(ask(9,[{...j,validity:'review',reviewReasons:['输入已变更']}]),/需复核.*输入已变更/)
 assert.match(ask(9,[{...j,status:'failed',error:'无可用许可证'}]),/失败.*无可用许可证/)
 for(const status of ['running','submitted','queued','preparing','unknown']){
  const text=ask(9,[{...j,status,error:'C:\\sensitive\\job.log'}])
  assert.match(text,/避免重复提交/)
  assert.doesNotMatch(text,/已完成|查看数据|sensitive/)
 }
})
test('distinguishes automatic, manual and failed builds without inferring force-field validation',()=>{
 const {ask,m,ctx}=fixture()
 const b={...m.molecule,requested:10,generated:4,usable:3,converged:2,selection:'auto',method:'ETKDGv3',energyUnit:'kcal/mol',selectedId:2,
  candidates:[{id:2,energy:-4},{id:3,energy:0}],reason:'采用收敛构象中的最低能量'}
 m.builds=[{key:'personal/乙醇.xsd',build:b}]
 assert.match(ask(1),/收敛 2 个，自动选择 #2，能量 -4 kcal\/mol/)
 assert.match(ask(6),/已加入个人库/)
 b.selection='manual';b.selectedId=3
 assert.match(ask(1),/手选 #3，能量 0 kcal\/mol/)
 assert.doesNotMatch(ask(1),/最低能量/)
 ctx.buildProblem={...b,message:'生成失败'}
 assert.match(ask(1),/最近构建失败/)
})

test('packing uses only the active recipe and updates edits without adding unrelated sodium',()=>{
 const {ask,m,ctx}=fixture()
 m.input={key:'builtin/SOD.xsd',hash:'na'}
 m.components=[{key:'personal/ethanol.xsd',count:18,hash:'ethanol'},{key:'builtin/HOH.xsd',count:360,hash:'water'}]
 for(const [i,c] of m.components.entries())ctx.info[c.key]={hash:c.hash,charge:0,atoms:[9,3][i]}
 m.density=0.96
 const j={kind:'compute',module:'Forcite',task:'Energy',status:'completed',inputs:[m.input]}
 const q=ask(3,[j])
 assert.doesNotMatch(q,/钠离子|Na⁺|SOD.xsd|项目计算输入|\d+ 号方案/)
 for(const t of ['× 18','× 360','0.96 g/cm³','1,242','MolNest默认推荐方案','近接触检查 MS 默认（关）','装填时能量检查 MS 默认（开）','当前不启用','逐项'])assert.ok(q.includes(t),t)
 m.components[1].count=128
 m.packOptions={CheckCloseContacts:'Yes',CloseContactvdWScale:.61}
 m.boxMode='length';m.box=[30,30,30]
 const next=ask(3)
 assert.match(next,/× 128/)
 assert.match(next,/缩放系数 0.61/)
 assert.doesNotMatch(next,/× 360|0.96 g/)
 assert.match(ask(4),/钠离子/)
 assert.doesNotMatch(ask(9),/钠离子/)
})

test('ion identity follows real charge, custom names, stale files and current selection',()=>{
 const {ask,m,ctx}=fixture()
 const rows=[['builtin/SOD.xsd','Na',1,'钠离子 · Na⁺'],['personal/我的镁.xsd','Mg',2,'我的镁 · Mg²⁺'],['personal/Cl.xsd','Cl',-1,'Cl · Cl⁻'],['personal/硫酸根.xsd','SO4',-2,'硫酸根 · SO₄²⁻'],['personal/Cu.xsd','Cu',null,'电荷未确认']]
 m.components=rows.map(([key,formula,charge],i)=>{ctx.info[key]={hash:key,formula,charge,atoms:1};return {key,hash:key,count:i+1}})
 const q=ask(3)
 for(const [,,,label] of rows)assert.ok(q.includes(label),label)
 m.input=m.components[1]
 m.components=[]
 assert.match(ask(4),/Mg²⁺/)
 m.input={key:'personal/Cl.xsd',hash:'old'}
 assert.doesNotMatch(ask(4),/Mg²⁺|Cl⁻/)
 assert.match(ask(4),/引用待核对/)
})

test('segment prompts avoid path fragments, raw filenames and identifiers',()=>{
 const {m,ctx}=fixture()
 vm.runInContext(readFileSync(new URL('../ui/segments.js',import.meta.url),'utf8'),ctx)
 m.goal='P:/hidden/goal.txt'
 m.segments={segments:[{path:'P:/hidden/sample.xtd',offsetPs:0,stepPs:0.1}],bridges:[],
   stats:[{kind:'bridge',center:1,left:'P:/hidden/group',right:'2,3',cutoff:3},{kind:'pair',a:2,b:5,cutoff:4}]}
 const q=ctx.segmentsQuestion()
 assert.doesNotMatch(q,/hidden|sample\.xtd|goal\.txt/)
 assert.match(q,/0\.1 ps/)
 assert.match(q,/原子对 2–5/)
})

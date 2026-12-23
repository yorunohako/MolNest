import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
import {officialCatalog as catalog} from '../runtime/official.mjs'

function load(extra={}){
 const ctx=vm.createContext(extra)
 vm.runInContext(fs.readFileSync(new URL('../ui/flowGuide.js',import.meta.url),'utf8'),ctx)
 return ctx.flowGuide
}
function sample(){
 const project={projectId:'mine',goal:'测试混合体系的扩散趋势',quality:'Fine',forcefield:'COMPASSIII',
   boxMode:'density',density:0.96,input:{key:'builtin/SOD.xsd'},components:[
     {key:'personal/ethanol.xsd',count:18},{key:'builtin/HOH.xsd',count:360}
   ]}
 const first={id:'opt',module:'Forcite',task:'GeometryOptimization',
   source:null,settings:{Quality:'Fine',CurrentForcefield:'COMPASSIII',MaxIterations:5000,OptimizeCell:'No'}}
 const steps=[first,{id:'warm',module:'Forcite',task:'Dynamics',settings:{Ensemble3D:'NPT'},source:{step:'opt'}},
   {id:'sample',module:'Forcite',task:'Dynamics',settings:{Ensemble3D:'NVT'},source:{step:'warm'}},
   {id:'check',module:'Analysis',task:'MeanSquareDisplacement',settings:{},source:{step:'sample'}}]
 return {project,steps,active:first,history:[],auto:true,cores:2,source:'已装填的三维周期盒 · 1242 原子',catalog}
}
function setting(text,k){
 const row=text.split('\n').find(line=>line.startsWith(k+'='))
 assert.ok(row,'missing setting '+k)
 return row
}

test('all task settings are readable without the editor, including untouched advanced fields',()=>{
 const guide=load()
 for(const [module,tasks] of Object.entries(catalog))for(const [task,spec] of Object.entries(tasks)){
   const active={id:'single',module,task,settings:{}}
   const input={...sample(),active,steps:[active],source:'',history:null}
   const text=guide(input)
   assert.equal(typeof text,'string')
   assert.ok(text.includes(module)&&text.includes(task))
   const rows=new Map(text.split('\n').map(line=>[line.split('=')[0],line]))
   for(const [k,d] of Object.entries(spec.settings)){
     const row=rows.get(k)
     assert.ok(row,module+' '+task+' missing '+k)
     assert.ok(row.includes(Object.hasOwn(spec.preset||{},k)?String(spec.preset[k]):'未指定'),row)
     if(d.default)assert.ok(row.includes(String(d.default)),row)
     if(d.values)assert.ok(row.includes(d.values),row)
     if(d.unit)assert.ok(row.includes(d.unit),row)
   }
   assert.doesNotMatch(text,/undefined|NaN|演示|钠离子|SOD\.xsd/)
 }
})

test('reads the current form and workflow ordering without confusing project defaults or Fine with measurements',()=>{
 const q=sample(),guide=load()
 const before=JSON.stringify(q)
 const text=guide(q)
 assert.equal(JSON.stringify(q),before)
 for(const word of [q.project.goal,'ethanol','× 18','× 360','0.96 g/cm³','1242 原子','2 核','NPT','NVT',
   'MeanSquareDisplacement','文档默认','精度联动','未指定','读回'])assert.ok(text.includes(word),word)
 assert.doesNotMatch(text,/SOD\.xsd|Na⁺|钠离子|\d+ 号方案|演示/)
 assert.match(setting(text,'Quality'),/^Quality=Fine.*显式/)
 assert.match(setting(text,'MaxIterations'),/^MaxIterations=5000.*500/)
 assert.match(setting(text,'MaxForce'),/^MaxForce=未指定.*精度联动.*kcal\/mol\/Å/)
 assert.match(setting(text,'3DPeriodicElectrostaticSummationMethod'),/=未指定.*Ewald/)
 assert.match(setting(text,'3DPeriodicvdWSummationMethod'),/=未指定.*Atom based/)
 q.active.settings={MaxForce:0.002,UseMaxForce:'Yes',AssignForcefieldTypes:false,ExternalPressure:0}
 q.project.components[1].count=113
 const next=guide(q)
 assert.match(next,/× 113/)
 assert.doesNotMatch(next,/× 360/)
 assert.match(setting(next,'Quality'),/^Quality=未指定/)
 assert.match(setting(next,'CurrentForcefield'),/^CurrentForcefield=未指定/)
 assert.match(setting(next,'MaxForce'),/^MaxForce=0\.002.*显式/)
 assert.match(setting(next,'ExternalPressure'),/^ExternalPressure=0.*显式/)
 assert.match(setting(next,'AssignForcefieldTypes'),/^AssignForcefieldTypes=(?:false|No).*显式/)
})

test('preset values and explicit overrides use the actual execution priority',()=>{
 const guide=load(),active={id:'q',task:'Frequency',module:'CASTEP',settings:{CalculatePhononDOS:'Partial'}}
 const text=guide({...sample(),active,steps:[active]})
 assert.match(text,/CASTEP.*Energy/)
 assert.match(setting(text,'CalculatePhononDOS'),/^CalculatePhononDOS=Partial.*显式/)
 assert.match(setting(text,'CalculatePhononDispersion'),/^CalculatePhononDispersion=DispersionAndDos.*预设/)
})

test('history is scoped to the project, only final observations are attributed to past runs and private paths stay local',()=>{
 const guide=load(),q=sample(),id='c'.repeat(16),key='result/'+id+'/input1.xsd'
 q.project.goal+='，输入在 C:\\fixtures\\sensitive name\\private.xsd。'
 q.source='优化末态 #017，D:/sensitive/project/secret.xsd'
 q.active=q.steps[1]
 q.active.source={key}
 q.active.settings.CurrentForcefield='/private/secret'
 q.history=[
   {projectId:'elsewhere',module:'Forcite',task:'GeometryOptimization',status:'completed',summary:'unrelated',
     verification:[{rows:[['末态势能','—','-123456','kcal/mol']]}]},
   {projectId:'mine',id,kind:'official',module:'Forcite',task:'GeometryOptimization',status:'completed',validity:'review',
     jobDir:'D:/private path/017_test',modelKey:key,verification:[{rows:[['几何收敛','收敛','已收敛',''],
       ['末态势能','—','-237.125','kcal/mol'],['力场','COMPASSIII','COMPASSIII (Version 1.2)','']]}]}
 ]
 const text=guide(q)
 for(const word of ['扩散','已收敛','-237.125','kcal/mol','需复核','NPT','NVT','轨迹'])assert.ok(text.includes(word),word)
 assert.doesNotMatch(text,/sensitive|secret|private|cccccccc|result\/|unrelated|-123456|D:|C:\\|SOD\.xsd/)
 q.history=null
 assert.match(guide(q),/执行情况未知/)
})

test('Sorption and analysis expose guest quantities or trajectory requirements without file names',()=>{
 const guide=load(),q=sample()
 q.active={module:'Sorption',task:'AdsorptionIsotherm',id:'ads',settings:{Temperature:279},
   source:{path:'C:/private/ads.xsd'},guests:[{inputDocument:'\\\\server\\private\\gas.xsd',startKPa:1,endKPa:50}]}
 q.steps=[q.active]
 let text=guide(q)
 assert.match(text,/1 kPa/)
 assert.match(text,/50 kPa/)
 assert.doesNotMatch(text,/server|private|gas\.xsd/)
 q.active={module:'Analysis',task:'MeanSquareDisplacement',id:'ana',settings:{MSDSetA:'oxygen'}}
 q.steps=[q.active]
 text=guide(q)
 assert.match(text,/XTD.*TRJ/)
 assert.match(setting(text,'MSDSetA'),/oxygen/)
 assert.doesNotMatch(text,/COMPASSIII|钠离子/)
})

test('the real editor and generated prompt agree on units and linked parameters across every task',()=>{
 const target={addEventListener(){}}
 const ctx=vm.createContext({officialCatalog:catalog,m:{},document:target,window:target,matchMedia:()=>target})
 for(const script of ['official','unified','flowParams','flowGuide'])
   vm.runInContext(fs.readFileSync(new URL('../ui/'+script+'.js',import.meta.url),'utf8'),ctx)
 for(const [module,tasks] of Object.entries(catalog))for(const [task,spec] of Object.entries(tasks)){
   const active={module,task,id:'one',settings:{}}
   const text=ctx.flowGuide({...sample(),active,steps:[active]})
   const rows=new Map(text.split('\n').map(line=>[line.split('=')[0],line]))
   for(const [k,d] of Object.entries(spec.settings)){
     const meta=ctx.flowParamMeta(active,k,d)
     const row=rows.get(k)
     assert.equal(row.split('｜')[1],meta.unit||'—',module+'.'+task+'.'+k)
     if(ctx.flowParamQualityLinked(active,k))assert.ok(row.includes('精度联动'),row)
   }
 }
 const q=sample()
 q.active.settings.MaxIterations=''
 const row=setting(ctx.flowGuide(q),'MaxIterations')
 assert.match(row,/待修正|无效|请输入有效数字/)
})

test('a running source is described consistently in the plan and the active step',()=>{
 const input=sample(), source={step:'nvt'}
 const active={id:'next',module:'Analysis',task:'RadialDistributionFunction',settings:{},source}
 const text=load()({...input,active,steps:[active],source:'等待上游',history:[{
    kind:'workflow',projectId:'mine',status:'running',jobDir:'X:/fixtures/019_Dynamics',
    parameters:{tasks:[{id:'nvt',module:'Forcite',task:'Dynamics'}]}
 }]})
 assert.match(text,/等待.*#019.*第 1 步/)
 assert.doesNotMatch(text,/指定来源已失效/)
})

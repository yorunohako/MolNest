// Local bridge with simulated MaterialsScript capabilities. No calculation RPCs.
const assert=require('node:assert/strict')
const path=require('node:path')
const {pathToFileURL}=require('node:url')
const {chromium}=require('playwright')
const catalog=require('../runtime/MS-MCP/src/official.json')

async function main(){
 const browser=await chromium.launch({headless:true,executablePath:process.env.EDGE_PATH||'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'})
 try{
  const p=await browser.newPage({viewport:{width:1120,height:730},reducedMotion:'reduce'})
  p.setDefaultTimeout(5000)
  const errors=[]
  p.on('pageerror',e=>errors.push(e.message))
  await p.addInitScript(data=>{
   window.mockRestricted=true
   window.badCalls=[]
   const support=()=>{
    const unavailable={state:'unsupported',reason:'本机方法表不含该任务',missing:[]}
    const tasks={}
    for(const [mod,group] of Object.entries(data)){
     tasks[mod]={}
     for(const [task,{settings}] of Object.entries(group)){
      tasks[mod][task]={state:'available',reason:'',keys:Object.keys(settings),missing:[]}
     }
    }
    if(mockRestricted){
     for(const k in tasks.DMol3)tasks.DMol3[k]=unavailable
     tasks.AdsorptionLocator={SimulatedAnnealing:unavailable}
     tasks.CASTEP.Energy={state:'unknown',reason:'未安装此项帮助',unknownSettings:true,keys:[],missing:[]}
     tasks.Analysis.RadialDistributionFunction=unavailable
     const dynamics=tasks.Forcite.Dynamics
     dynamics.keys=dynamics.keys.filter(k=>!['Pressure','TrajectoryRestart'].includes(k))
     dynamics.missing=['Pressure','TrajectoryRestart']
     dynamics.choices={Ensemble3D:['NVT','NVE']}
     dynamics.defaults={Temperature:'315'}
    }
    return {tasks}
   }
   window.__TAURI__={core:{invoke:async(cmd,{method}={})=>{
    if(cmd==='rpc'){
     if(method==='recent')return []
     if(method==='init')return {prefs:{recent:[],library:'fixture'},keys:[],definitions:{}}
     if(method==='environment'||method==='chemStatus')return {available:false}
     if(method==='connect')return {available:true,mcp:true,checkedAt:new Date().toISOString(),installRoot:'fixture',support:support(),
      compatibility:{version:'20.1',level:'other',source:'MatStudio.exe'}}
     if(method==='officialCatalog')return data
     if(method==='history'||method==='jobs')return []
     if(method==='queue')return {maxCores:1}
    }
    badCalls.push([cmd,method])
    throw Error('unexpected bridge action')
   }}}
  },catalog)
  const idle=()=>p.waitForFunction(()=>!busy)
  const op=key=>p.locator('[data-op="'+key+'"]').first()
  const click=async key=>{await op(key).click();await idle()}
  const field=key=>p.locator('[data-flow-setting="'+key+'"]')
  const pick=task=>p.locator('dialog[open] [data-wf-task="'+task+'"]')
  const closeDialog=async()=>{await p.keyboard.press('Escape');await idle()}
  await p.goto(pathToFileURL(path.resolve(__dirname,'../ui/index.html')).href)
  await op('connect').waitFor();await idle()
  await click('connect');await click('goto:4')
  assert(await op('wf:quick:DMol3:GeometryOptimization').isDisabled())
  assert(await op('wf:quick:CASTEP:Energy').isEnabled())
  assert.match(await op('wf:quick:CASTEP:Energy').getAttribute('title'),/帮助/)
  await op('wf:add').click()
  await p.fill('#wfFind','DMol3')
  const disabled=pick('DMol3.GeometryOptimization')
  assert(await disabled.isDisabled())
  const wrapper=disabled.locator('..')
  await wrapper.hover()
  assert.match(await wrapper.getAttribute('data-ms-reason'),/任务/)
  await p.press('#wfFind','Enter')
  assert(await p.locator('dialog[open]').isVisible())
  assert.equal(await p.evaluate(()=>m.workflow.steps.length),0)
  await p.fill('#wfFind','AdsorptionLocator')
  assert(await pick('AdsorptionLocator').isDisabled())
  await closeDialog()
  await op('wf:combo').click()
  assert(await p.locator('dialog[open] [data-key="chain"] option[value="full"]').evaluate(node=>node.disabled))
  assert(await p.locator('dialog[open] #yes').isDisabled())
  await closeDialog()
  await click('wf:quick:Forcite:Dynamics')
  assert(await field('Pressure').isDisabled())
  assert(await field('Ensemble3D').locator('option[value="NPT"]').evaluate(node=>node.disabled))
  assert(await field('Ensemble3D').locator('option[value="NVT"]').evaluate(node=>!node.disabled))
  assert.match(await field('Temperature').getAttribute('placeholder'),/315/)
  await p.fill('#flowSearch','TrajectoryRestart')
  assert(await field('TrajectoryRestart').isVisible())
  assert(await field('TrajectoryRestart').isDisabled())
  await p.fill('#flowSearch','')
  await p.evaluate(()=>{
   Object.assign(m.workflow.steps[0].settings,{Pressure:0.6,Ensemble3D:'NPT'})
   draw(false)
  })
  assert(await op('wf:run').isDisabled())
  assert(await op('wf:single').isDisabled())
  assert.equal(await field('Pressure').inputValue(),'0.6')
  assert.equal(await field('Ensemble3D').inputValue(),'NPT')
  await click('wf:clear:Pressure')
  assert(await op('wf:run').isDisabled())
  await field('Ensemble3D').selectOption('NVT')
  assert(await op('wf:run').isEnabled())
  assert(await op('wf:single').isEnabled())
  assert.equal(await p.evaluate(()=>Object.hasOwn(m.workflow.steps[0].settings,'Pressure')),false)
  await click('wf:undo');await click('wf:undo')
  assert.equal(await field('Pressure').inputValue(),'0.6')
  await click('goto:0')
  await p.evaluate(()=>{mockRestricted=false})
  await click('connect');await click('goto:4')
  assert(await field('Pressure').isEnabled())
  assert.equal(await field('Pressure').inputValue(),'0.6')
  assert.equal(await field('Ensemble3D').inputValue(),'NPT')
  assert(await op('wf:run').isEnabled())
  assert.deepEqual(await p.evaluate(()=>badCalls),[])
  assert.deepEqual(errors,[])
  console.log('PASS connection, task picker, disabled and unverified tasks, templates, enum values, local default, search, preserved draft, undo and reconnect')
 }finally{await browser.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1})
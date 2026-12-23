// Offline Edge, real parameter catalog, synthetic in-memory projects.
const assert=require('node:assert/strict')
const path=require('node:path')
const {pathToFileURL}=require('node:url')
const {chromium}=require('playwright')
const catalog=require('../runtime/MS-MCP/src/official.json')

async function run(){
 const {definitions}=await import('../runtime/research.mjs')
 const browser=await chromium.launch({headless:true,...(process.env.EDGE_PATH?{executablePath:process.env.EDGE_PATH}:{channel:'msedge'})})
 try{
  const p=await browser.newPage({offline:true,viewport:{width:970,height:590}})
  const errors=[]
  p.on('pageerror',e=>errors.push(e.message))
  p.setDefaultTimeout(4500)
  await p.addInitScript(({catalog,definitions})=>{
   window.mock={unexpected:[],personal:['personal/样本.xsd'],library:['project/样本.xsd','project/单体.xsd']}
   window.__TAURI__={core:{invoke:async(cmd,{method,params}={})=>{
    if(cmd==='rpc'){
     if(method==='init'){
      const keys=mock.personal.concat(params.space?mock.library:[])
      return {keys,definitions,prefs:{recent:[]},items:keys.map(key=>({key,hash:'test',atoms:1,charge:0}))}
     }
     if(method==='environment'||method==='chemStatus')return {available:false}
     if(method==='history'||method==='recent')return []
     if(method==='officialCatalog')return catalog
    }
    mock.unexpected.push([cmd,method])
    throw Error('Unexpected request '+cmd+' '+method)
   }}}
  },{catalog,definitions})
  await p.goto(pathToFileURL(path.resolve(__dirname,'../ui/index.html')).href)
  const idle=()=>p.waitForFunction(()=>!busy)
  const nav=async n=>{await p.click('aside [data-op="goto:'+n+'"]');await idle()}
  const open=async()=>{await p.keyboard.press('Control+k');await p.waitForSelector('dialog[open] #globalSearch:focus')}
  const choose=async row=>{await row.click();await idle()}
  const rows=()=>p.locator('#matches button').evaluateAll(list=>list.map(b=>[b.firstElementChild.textContent,b.lastElementChild.textContent]))
  const catalogSize=()=>p.locator('#findCount').evaluate(el=>parseInt(el.textContent))
  const findField=async key=>{
   await p.fill('#globalSearch','Forcite Dynamics '+key)
   await choose(p.locator('#matches button').filter({hasText:'Forcite / 分子动力学'}).filter({has:p.locator('span').filter({hasText:new RegExp('· '+key+'$')})}))
   const field=p.locator('[data-flow-setting="'+key+'"]')
   assert(await field.evaluate(el=>{
    const box=el.getBoundingClientRect(),pane=el.closest('.work').getBoundingClientRect()
    const bar=el.closest('.flowParams').querySelector('.fpToolbar').getBoundingClientRect()
    return el===document.activeElement&&box.top>=Math.max(pane.top,bar.bottom)&&box.bottom<=pane.bottom
   }),'focused parameter must be visible below the sticky toolbar')
   return field.evaluate(el=>{
    const css=getComputedStyle(el.closest('.fpControl'))
    return [css.animationName,css.outlineStyle]
   })
  }
  await idle()
  await p.evaluate(async()=>{
   file='mock.molp';m.projectLibrary='library'
   m.components=[{key:'project/样本.xsd',count:1,hash:'test'}]
   await refresh()
  })
  await nav(2);await nav(3);await open()
  await p.waitForFunction(()=>!!officialCatalog)
  const total=await catalogSize()
  assert(total>5000)
  assert.deepEqual((await rows()).slice(0,4),[
   ['组分配方','最近访问'],['我的项目','最近访问'],['样本','本项目配方'],['单体','项目组分库']
  ])
  await p.fill('#globalSearch','样本')
  assert.equal(await catalogSize(),2)
  await p.fill('#globalSearch','')
  assert.equal(await catalogSize(),total)
  await choose(p.locator('#matches button').filter({hasText:'本项目配方'}))
  assert.deepEqual(await p.evaluate(()=>[page,$('#filter').value]),[6,'project/样本.xsd'])
  assert.equal(await p.locator('.libraryRow:visible').count(),1)

  await open()
  assert.deepEqual(await findField('Temperature'),['mnFindHit','solid'])
  await p.click('.fpModified')
  assert.equal(await p.locator('[data-flow-setting="Temperature"]').isVisible(),false)
  await p.emulateMedia({reducedMotion:'reduce'})
  await open()
  const recent=await rows()
  assert.equal(recent.filter(([name,section])=>name.endsWith('· Temperature')&&section.includes('最近 · Forcite / 分子动力学')).length,1)
  assert.equal(await catalogSize(),total)
  assert.deepEqual(await findField('StopIfMissingStretchBendStretch'),['none','solid'])
  assert.equal(await p.locator('.fpModified').getAttribute('aria-pressed'),'false')
  assert.equal(await p.locator('.wfDrafts .wfStep').count(),1)
  await p.fill('#flowSearch','NumberOfSteps')
  await p.focus('[data-flow-setting="NumberOfSteps"]')
  await open()
  assert((await rows()).some(([name,section])=>name.endsWith('· NumberOfSteps')&&section.startsWith('最近')))
  await p.keyboard.press('Escape');await idle()
  await p.evaluate(async()=>{mock.library.pop();await refresh()})
  await open()
  assert(!(await rows()).some(([name])=>name==='单体'))
  await p.fill('#globalSearch','RDF')
  await p.keyboard.press('Enter');await idle()
  await open()
  assert((await rows()).some(([name,section])=>name.includes('RDF')&&section==='最近 · 轨迹分析'))
  await p.keyboard.press('Escape');await idle()

  await nav(0)
  await p.click('[data-op=new]');await p.click('dialog #yes');await idle()
  await open()
  assert(!(await rows()).some(([,section])=>/最近|本项目配方|项目组分库/.test(section)))
  await p.fill('#globalSearch','样本')
  assert.equal(await catalogSize(),1)
  assert.deepEqual(await p.evaluate(()=>mock.unexpected),[])
  assert(await p.evaluate(()=>![JSON.stringify(localStorage),JSON.stringify(sessionStorage)].some(t=>/样本|单体|Temperature|NumberOfSteps/.test(t))))
  assert.deepEqual(errors,[])
  console.log('PASS recent pages and fields, live project library, exact focus, reduced motion, project isolation')
 }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})

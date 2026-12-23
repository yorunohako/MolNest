// Real app + offline, headless Edge. No filesystem RPC or clipboard access.
const {chromium}=require('playwright')
const path=require('node:path'),assert=require('node:assert/strict')
const {pathToFileURL}=require('node:url')
const {definitions}=require('../runtime/research.mjs')
const catalog=require('../runtime/MS-MCP/src/official.json')

async function run(){
 const browser=await chromium.launch({...(process.env.EDGE_PATH?{executablePath:process.env.EDGE_PATH}:{channel:'msedge'}),headless:true})
 const errors=[]
 try{
  const p=await browser.newPage({offline:true,reducedMotion:'reduce',viewport:{width:982,height:675}})
  p.setDefaultTimeout(4200)
  p.on('pageerror',e=>errors.push(e.message))
  const root='Z:\\示例 & 演示\\'+'路径中段\\'.repeat(23)
  const paths={recent:root+'水分子输入.molp',library:root+'Library',job:root+'007_Dynamics',
    file:root+'初始坐标.xsd',traj:root+'后段轨迹.xtd',key:'personal/'+'water/'.repeat(16)+'分子.xsd'}
  await p.addInitScript(({paths,definitions,catalog})=>{
   window.fake={opened:[],copied:[],unexpected:[],picks:[]}
   Object.defineProperty(navigator,'clipboard',{value:{writeText:async s=>{
    if(fake.deny)throw Error('Mock denied')
    fake.copied.push(s)
   }}})
   window.__TAURI__={core:{invoke:async(cmd,{method,params,kind})=>{
    if(cmd==='pick_file'){fake.picks.push(kind);return null}
    if(cmd==='rpc'){
     if(method==='init')return {keys:[paths.key],prefs:{recent:[paths.recent],library:paths.library},definitions,queueSnapshot:true}
     if(method==='chemStatus'||method==='environment')return {available:true}
     if(method==='recent')return [paths.recent]
     if(method==='officialCatalog')return catalog
     if(method==='queueSnapshot')return {jobs:[{id:'demo',jobDir:paths.job,kind:'pack',status:'completed',cores:1}],info:{availableCores:4,waiting:0,maxCores:2}}
     if(method==='openResult'){fake.opened.push(params);return true}
    }
    fake.unexpected.push([cmd,method])
    throw Error('Unexpected command '+cmd+'/'+method)
   }}}
  },{paths,definitions,catalog})
  await p.goto(pathToFileURL(path.resolve(__dirname,'../ui/index.html')).href)
  const idle=()=>p.waitForFunction(()=>!busy)
  const nav=async i=>{await p.locator('aside [data-op="goto:'+i+'"]').click();await idle()}
  const panel=p.locator('.mnPathPanel'),copy=panel.getByRole('button',{name:'复制路径'}),folder=panel.getByRole('button',{name:'打开所在文件夹'})
  const check=async(full,canOpen=false)=>{
   await panel.waitFor()
   assert.equal(await panel.locator('.mnPathText').textContent(),full)
   assert.equal(await folder.count(),+canOpen)
   assert(await panel.evaluate(el=>{
    const r=el.getBoundingClientRect()
    return r.left>=0&&r.right<=innerWidth&&r.top>=0&&r.bottom<=innerHeight&&el.scrollWidth<=el.clientWidth+1
   }))
  }
  await idle()
  const recent=p.locator('[data-recent-file] .mnPath')
  await recent.scrollIntoViewIfNeeded()
  const display=await recent.evaluate(el=>{
   const s=window.getSelection()
   s.selectAllChildren(el)
   const value=String(s)
   s.removeAllRanges()
   return {value,width:el.parentElement.scrollWidth<=el.parentElement.clientWidth+1,clipped:el.scrollWidth>el.clientWidth,
    single:el.clientHeight<=parseFloat(getComputedStyle(el).lineHeight)+2}
  })
  assert.deepEqual(display,{value:paths.recent,width:true,clipped:true,single:true})
  await recent.hover()
  await check(paths.recent)
  await copy.click()
  assert.deepEqual(await p.evaluate(()=>fake.copied),[paths.recent])
  await p.keyboard.press('Escape')
  assert(await recent.evaluate(el=>el===document.activeElement))
  assert(!await panel.count())
  await p.keyboard.press('Space')
  assert(await copy.evaluate(el=>el===document.activeElement))
  await p.keyboard.press('Escape')
  await p.evaluate(dir=>{void ask('预检',hint(dir)+hint(dir+' · 1 核'),'继续','取消')},paths.job)
  assert.equal(await p.locator('dialog .mnPath,.mnPathPanel').count(),0)
  assert(await p.locator('dialog #no').evaluate(el=>el===document.activeElement))
  await p.locator('dialog #no').click()
  assert.equal(await p.locator('dialog[open]').count(),0)
  await nav(6)
  const lib=p.locator('.libraryRow .mnPath')
  await lib.focus()
  await check(paths.key)
  await p.keyboard.press('Tab')
  assert(await copy.evaluate(el=>el===document.activeElement))
  await p.keyboard.press('Tab')
  assert(await p.locator('.libraryRow .rowActions button').first().evaluate(el=>el===document.activeElement))
  assert(!await panel.count())
  await p.locator('.prop .mnPath').focus()
  await check(paths.library)
  await p.evaluate(()=>fake.deny=true)
  await copy.click()
  await panel.getByText(/复制失败/).waitFor()
  await p.evaluate(paths=>{
   m.research.force={source:paths.file}
   m.research.trajectory={source:paths.traj,analysis:'RDF'}
   m.workflow.steps=[{id:'a',module:'Forcite',task:'GeometryOptimization',source:{path:paths.file},guests:[],settings:{}}]
  },paths)
  await nav(9)
  await p.locator('.work .sheet .mnPath').first().focus()
  await check(paths.file)
  await nav(4)
  await p.locator('.wfSource').focus()
  await check(paths.file)
  await nav(8)
  await p.locator('.wfSource').focus()
  await check(paths.traj)
  await p.keyboard.press('Enter')
  await idle()
  assert.deepEqual(await p.evaluate(()=>fake.picks),['trajectory'])
  assert(!await panel.count())
  await nav(5)
  const job=p.locator('[data-job] .fold .mnPath')
  const fold=p.locator('[data-job] [data-op="fold"]')
  if(await fold.getAttribute('aria-expanded')==='false')await fold.click()
  await job.focus()
  await check(paths.job,true)
  assert(await job.evaluate(el=>{
   renderQueueUpdate(structuredClone(jobs),{...queueInfo,maxCores:3})
   return el.isConnected
  }),'Refreshing an unchanged job should retain its path')
  await folder.click()
  await idle()
  assert.deepEqual(await p.evaluate(()=>fake.opened),[{id:'demo',kind:'folder',index:0}])
  await job.hover()
  await check(paths.job,true)
  await p.evaluate(()=>jobs[0].id='new-job')
  await folder.click()
  assert.equal(await p.evaluate(()=>fake.opened.length),1)
  await panel.getByText(/任务已变更/).waitFor()
  await nav(0)
  await p.evaluate(async path=>{
   showRecent(Array.from({length:25},(_,i)=>i===24?path:'Z:/test/item'+i+'.molp'))
   document.querySelector('#recentProjects .card:last-child .mnPath').focus()
   await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))
  },paths.recent)
  await check(paths.recent)
  await p.keyboard.press('Escape')
  await p.evaluate(()=>showRecent(['https://example.invalid/f.molp','file:///test','ms-settings:','Z:\\<svg onload=bad()>\\a.molp']))
  assert.equal(await p.locator('#recentProjects .mnPath').count(),1)
  assert.equal(await p.locator('#recentProjects .mnPath svg').count(),0)
  assert.deepEqual(await p.evaluate(()=>fake.unexpected),[])
  assert.deepEqual(errors,[])
  console.log('PASS path clipping, full text selection, keyboard traversal, clipboard mock, input actions, job identity and stale command rejection')
 }finally{
  if(errors.length)console.error(errors)
  await browser.close()
 }
}
run().catch(e=>{console.error(e);process.exitCode=1})

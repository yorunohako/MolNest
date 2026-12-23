// Offline page and model identity checks. Only the in-memory bridge is accessible.
const assert=require('node:assert/strict')
const path=require('node:path')
const {pathToFileURL}=require('node:url')
const {chromium}=require('playwright')
const {definitions}=require('../runtime/research.mjs')
const {Forcite:{Energy}}=require('../runtime/MS-MCP/src/official.json')
const url=pathToFileURL(path.resolve(__dirname,'../ui/index.html')).href

async function scenario(browser,name,test){
 const p=await browser.newPage({offline:true,reducedMotion:'reduce',viewport:{width:1240,height:760}})
 const errors=[]
 p.setDefaultTimeout(5000)
 p.on('pageerror',e=>errors.push(e.message))
 try{
  await p.addInitScript(({definitions,Energy})=>{
   const f=window.fixture={keys:['personal/B.xsd'],project:'A',unexpected:[]}
   window.__TAURI__={core:{invoke:async(cmd,{method,kind,params}={})=>{
    if(cmd==='pick_file'&&kind==='project')return 'C:/fixture/'+f.project+'.molp'
    if(cmd==='rpc'){
     if(method==='open'){
      const project={...blank(),name:f.project,projectLibrary:'C:/fixture/Library'+f.project,
       input:{key:'project/'+f.project+'.xsd',hash:'b'.repeat(64)}}
      return {project,file:params.file,revision:'rev'+f.project}
     }
     const space=params.space||params,keys=[...f.keys]
     for(const name of ['A','B']){
      if(space.file==='C:/fixture/'+name+'.molp'&&space.project?.projectLibrary==='C:/fixture/Library'+name)
       keys.push('project/'+name+'.xsd')
     }
     const info=key=>keys.includes(key)?{key,hash:'b'.repeat(64),atoms:3,charge:0}:{key,error:'组分文件缺失'}
     if(method==='init'){
      const data={prefs:{recent:[],library:'C:/fixture/Library'},keys,definitions,
       items:(params.keys||[]).map(info)}
      if(f.hold){
       f.hold=false
       await new Promise(resolve=>{f.release=resolve})
      }
      if(f.fail)throw Error('fixture library unavailable')
      return data
     }
     if(method==='officialCatalog')return {Forcite:{Energy}}
     if(method==='history'||method==='recent')return []
     if(method==='inspect')return params.keys.map(info)
     if(method==='environment'||method==='chemStatus')return {available:false}
    }
    f.unexpected.push([cmd,method])
    throw Error('Unexpected call '+cmd+' '+method)
   }}}
  },{definitions,Energy})
  const idle=()=>p.waitForFunction(()=>!busy)
  const click=async selector=>{await p.locator(selector).first().click();await idle()}
  const nav=i=>click('aside [data-op="goto:'+i+'"]')
  const hold=async()=>{
   await p.evaluate(()=>{fixture.hold=true})
   await p.click('aside [data-op="goto:6"]')
   await p.waitForFunction(()=>!!fixture.release)
  }
  const release=()=>p.evaluate(async()=>{
   fixture.release()
   await new Promise(requestAnimationFrame)
  })
  await p.goto(url)
  await idle()
  await test({p,idle,click,nav,hold,release})
  assert.deepEqual(await p.evaluate(()=>fixture.unexpected),[])
  assert.deepEqual(errors,[])
  console.log('PASS',name)
 }finally{await p.close()}
}

const cases={
 async locator({p,nav,click,hold,release}){
  await p.evaluate(()=>{
   fixture.keys.push('personal/original.xsd')
   m.workflow.steps=[{id:'ordinary',module:'Forcite',task:'Energy',settings:{},guests:[],source:{key:'personal/original.xsd'}}]
  })
  await nav(4)
  await p.locator('[data-op="wf:add"]').first().click()
  await click('[data-wf-task="AdsorptionLocator"]')
  await hold()
  await p.keyboard.press('Control+k')
  await p.locator('#globalSearch').waitFor()
  await p.keyboard.press('Escape')
  await p.waitForFunction(()=>!busy)
  await release()
  await p.click('[data-op="adsPick:host"]')
  await p.selectOption('dialog[open] select','personal/B.xsd')
  await click('#yes')
  assert.deepEqual(await p.evaluate(()=>[m.input?.key,m.workflow.steps[0].source.key]),['personal/B.xsd','personal/original.xsd'])
  assert(await p.isVisible('[data-op="adsPick:host"]'))
  await nav(6)
  await nav(4)
  assert(await p.isVisible('.wfEditor'))
 },
 async project({p,click}){
  await click('header [data-op="open"]')
  await p.fill('[data-key="goal"]','keep this draft')
  await p.evaluate(()=>{fixture.project='B';fixture.fail=true})
  await p.click('header [data-op="open"]')
  await p.click('dialog[open] #yes')
  await p.getByText('fixture library unavailable',{exact:false}).waitFor()
  await click('dialog[open] #yes')
  const state=()=>p.evaluate(()=>[document.querySelector('header b').textContent,m.name,file,revision,m.goal,dirty,info[m.input.key]?.key])
  assert.deepEqual(await state(),['A','A','C:/fixture/A.molp','revA','keep this draft',true,'project/A.xsd'])
  await p.evaluate(()=>{fixture.fail=false})
  await p.click('header [data-op="open"]')
  await click('dialog[open] #yes')
  assert.deepEqual(await state(),['B','B','C:/fixture/B.molp','revB','',false,'project/B.xsd'])
 },
 async library({p,nav,click,idle}){
  await nav(6)
  const row=p.locator('.libraryRow').filter({hasText:'personal/B.xsd'})
  await row.waitFor()
  await p.evaluate(()=>fixture.keys.unshift('personal/A.xsd'))
  await p.click('[data-op="ask"]')
  await click('dialog[open] #no')
  await row.getByRole('button',{name:'＋ 配方'}).click()
  await idle()
  assert.deepEqual(await p.evaluate(()=>m.components.map(r=>r.key)),['personal/B.xsd'])
  await nav(6)
  await p.evaluate(()=>{fixture.keys=['personal/A.xsd','personal/C.xsd']})
  await p.click('[data-op="ask"]')
  await click('dialog[open] #no')
  if(await row.count()){
   await row.getByRole('button',{name:'＋ 配方'}).click()
   await p.waitForFunction(()=>!busy||dialog.open)
   assert.match(await p.locator('dialog[open],.toast').first().innerText(),/刷新|重新选择|重新打开|文件缺失/)
  }
  assert.deepEqual(await p.evaluate(()=>m.components.map(r=>[r.key,r.count])),[['personal/B.xsd',1]])
 },
 async scroll({p,nav,hold,release}){
  await p.evaluate(()=>{fixture.keys=Array.from({length:60},(_,i)=>'personal/M'+i+'.xsd')})
  await nav(6)
  const pane=p.locator('.work')
  await pane.evaluate(el=>{el.scrollTop=42})
  await hold()
  await nav(2)
  await nav(6)
  assert.equal(await pane.evaluate(el=>el.scrollTop),42)
  await pane.evaluate(el=>{el.scrollTop=238})
  await release()
  assert.equal(await pane.evaluate(el=>el.scrollTop),238)
 }
}

;(async()=>{
 const browser=await chromium.launch({headless:true,...(process.env.EDGE_PATH?{executablePath:process.env.EDGE_PATH}:{channel:'msedge'})})
 try{
  for(const [name,test] of Object.entries(cases)){
   try{await scenario(browser,name,test)}
   catch(e){console.error('FAIL',name,e);process.exitCode=1}
  }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})

// End-to-end navigation and project library tests. No real IPC, project or job.
const assert=require('node:assert/strict')
const path=require('node:path')
const {pathToFileURL}=require('node:url')
const {chromium}=require('playwright')

async function run(){
 const browser=await chromium.launch({headless:true,...(process.env.EDGE_PATH?{executablePath:process.env.EDGE_PATH}:{channel:'msedge'})})
 const errors=[]
 try{
  const p=await browser.newPage({viewport:{width:1240,height:750},offline:true,reducedMotion:'reduce'})
  p.setDefaultTimeout(4600)
  p.on('pageerror',e=>errors.push(e.message))
  const logged=[]
  p.on('console',m=>{if(m.type()==='error')logged.push(m.text())})
  await p.addInitScript(()=>{
   const root='D:\\fixture',file=root+'\\Projects\\Demo.molp'
   const primary=root+'\\Library',secondary=root+'\\Independent workspace\\'+'long'.repeat(19)+'\\Models'
   const external='D:\\fixture-other\\Library'
   const water='project/Pure/Water.xsd',salt='project/Pure/Salt.xsd'
   const stock={'personal/Pure/Water.xsd':'a'.repeat(64),'personal/Pure/Salt.xsd':'b'.repeat(64),'builtin/HOH.xsd':'d'.repeat(64)}
   window.fixture={
    file,root,primary,secondary,external,stock,
    folder:root,savePath:'',store:{},unexpected:[],calls:[],
    libs:{[primary]:{[water]:stock['personal/Pure/Water.xsd'],[salt]:'c'.repeat(64)},[secondary]:{[water]:'a'.repeat(64)},[external]:{[water]:'e'.repeat(64)}}
   }
   window.__TAURI__={core:{invoke:async(cmd,{method,params,kind}={})=>{
    const f=fixture
    if(cmd==='save_file')return f.savePath
    if(cmd==='pick_file'&&kind==='project')return file
    if(cmd==='pick_file'&&kind==='xsd')return root+'\\Add.xsd'
    if(cmd==='select_folder')return f.folder
    if(cmd==='rpc'){
     const ctx=params.space||params
     const dir=ctx.project?.projectLibrary
     const lib=f.libs[dir]||{}
     const db={...stock,...lib}
     f.calls.push([method,dir||''])
     if(method==='init')return {prefs:{recent:[],library:'Z:\\global'},keys:Object.keys(db),definitions:{}}
     if(method==='chemStatus'||method==='environment')return {available:false}
     if(method==='recent')return []
     if(method==='inspect')return params.keys.map(key=>db[key]?{key,hash:db[key],atoms:3,charge:0,periodic:false}:{key,error:'组分文件缺失'})
     if(method==='projectCheck')return {root,library:dir,keys:Object.keys(lib),readOnly:dir===external}
     if(method==='projectCreate')return {root,library:primary,keys:Object.keys(f.libs[primary]),readOnly:false}
     if(method==='projectImport'){
      if(dir!==secondary)throw Error('Wrong import target')
      const key='project/Add.xsd'
      lib[key]='f'.repeat(64)
      return {key,hash:lib[key]}
     }
     if(method==='save'){
      const copy=structuredClone({...params.project,projectId:params.fork?'fork':'fixture'})
      f.store[params.file]=copy
      return {file:params.file,project:structuredClone(copy),revision:'rev'}
     }
     if(method==='open')return {file:params.file,project:structuredClone(f.store[params.file]),revision:'rev'}
    }
    f.unexpected.push([cmd,method])
    throw Error('unexpected '+cmd+' '+method)
   }}}
  })
  await p.goto(pathToFileURL(path.resolve(__dirname,'../ui/index.html')).href)
  const op=x=>p.locator('[data-op="'+x+'"]')
  const idle=()=>p.waitForFunction(()=>!busy)
  const click=async target=>{await target.click();await idle()}
  const space=x=>op('space:'+x)
  const nav=i=>click(p.locator('aside [data-op="goto:'+i+'"]'))
  const header=x=>click(p.locator('header [data-op="'+x+'"]'))
  const row=k=>p.locator('.libraryRow').filter({hasText:k})
  const add=k=>click(row(k).locator('button[data-op^="add:"]'))
  const dialog=p.locator('dialog')
  const close=yes=>click(dialog.locator(yes?'#yes':'#no'))
  const layout=async()=>{
   const bad=await p.evaluate(()=>{
    const nodes=[...document.querySelectorAll('.psTools,.psPanel,.psActions,.psLocation,.libraryRow,.work,.prop,.psLinks')]
    return nodes.filter(el=>el.clientWidth&&el.scrollWidth>el.clientWidth+2)
     .map(e=>[e.className,e.scrollWidth,e.clientWidth])
   })
   assert.deepEqual(bad,[])
   const overlaps=await p.evaluate(()=>[...document.querySelectorAll('.psActions,.libraryRow .rowActions')].some(group=>{
    const boxes=[...group.querySelectorAll('button')].filter(b=>b.offsetWidth).map(b=>b.getBoundingClientRect())
    return boxes.some((a,i)=>boxes.slice(i+1).some(b=>a.left<b.right&&b.left<a.right&&a.top<b.bottom&&b.top<a.bottom))
   }))
   assert.equal(overlaps,false)
  }
  const panel=p.locator('.prop [data-op="fold"]').filter({hasText:'项目工作区'})
  await panel.waitFor()
  await idle()
  await click(panel)
  await click(space('root'))
  assert.equal(await p.evaluate(()=>file),'')
  await p.evaluate(()=>fixture.savePath=fixture.file)
  await click(space('root'))
  assert.deepEqual(await p.evaluate(()=>[file===fixture.file,m.projectRoot===fixture.root,dirty]),[true,true,true])
  await click(space('create'))
  assert.equal(await p.evaluate(()=>m.projectLibrary===fixture.primary),true)
  await layout()
  await nav(6)
  assert.deepEqual(await p.locator('.work h3.hgroup').allTextContents(),['项目组分库','个人组分库','内置组分库'])
  assert.equal(await row('project/Pure/Water.xsd').count(),1)
  await add('personal/Pure/Water.xsd')
  await nav(6)
  await add('personal/Pure/Salt.xsd')
  await header('save')
  await p.evaluate(()=>delete fixture.stock['personal/Pure/Water.xsd'])
  await nav(6)
  await space('link').click()
  await dialog.waitFor()
  assert.match(await dialog.innerText(),/→ project\/Pure\/Water.xsd/)
  assert.match(await dialog.innerText(),/保留原引用/)
  await close(false)
  assert.equal(await p.evaluate(()=>dirty),false)
  await space('link').click()
  await close(true)
  assert.deepEqual(await p.evaluate(()=>m.components.map(r=>r.key)),['project/Pure/Water.xsd','personal/Pure/Salt.xsd'])
  await p.evaluate(()=>fixture.folder=fixture.external)
  await space('library').click()
  await dialog.waitFor()
  assert.match(await dialog.innerText(),/无法核对 project\/Pure\/Water.xsd/)
  await close(true)
  assert.equal(await p.evaluate(()=>m.projectLibrary===fixture.primary),true)
  assert.match(logged.shift()||'',/无法核对 project\/Pure\/Water.xsd/)
  await p.evaluate(()=>fixture.folder=fixture.secondary)
  await space('library').click()
  await close(true)
  assert.equal(await p.evaluate(()=>m.projectLibrary===fixture.secondary),true)
  await click(space('import'))
  assert.equal(await row('project/Add.xsd').count(),1)
  await layout()
  await p.setViewportSize({width:980,height:680})
  await layout()
  await header('save')
  await header('open')
  assert.deepEqual(await p.evaluate(()=>[dirty,m.projectLibrary===fixture.secondary,prefs.library,m.components.map(bad)]),[false,true,'Z:\\global',['','']])
  await click(panel)
  await layout()
  await nav(6)
  assert.equal(await row('project/Pure/Water.xsd').count(),1)
  await p.locator('#filter').fill('Add')
  assert.equal(await row('project/Pure/Water.xsd').isVisible(),false)
  assert.equal(await row('project/Add.xsd').isVisible(),true)
  await add('project/Add.xsd')
  assert.deepEqual(await p.evaluate(()=>[page,m.components.length,m.components.at(-1).hash]),[2,3,'f'.repeat(64)])
  await p.evaluate(()=>fixture.savePath=fixture.root+'\\Projects\\Fork.molp')
  await header('saveas')
  assert.deepEqual(await p.evaluate(()=>[file===fixture.savePath,m.projectId,fixture.store[fixture.file].components.length,m.projectLibrary===fixture.secondary]),[true,'fork',2,true])
  await nav(6)
  await layout()
  await nav(0)
  await click(op('new'))
  await nav(6)
  assert.equal(await row('project/Pure/Water.xsd').count(),0)
  await p.evaluate(()=>{fixture.folder=fixture.external;fixture.savePath=fixture.root+'\\New.molp'})
  await click(space('library'))
  assert.match(await p.locator('.psTools').innerText(),/只读/)
  assert.equal(await space('import').count(),0)
  assert.equal(await row('project/Pure/Water.xsd').count(),1)
  await nav(0)
  if(!await panel.evaluate(el=>el.classList.contains('open')))await click(panel)
  await click(space('detach'))
  await nav(6)
  assert.equal(await row('project/Pure/Water.xsd').count(),0)
  assert.deepEqual(await p.evaluate(()=>[prefs.library,dirty]),['Z:\\global',true])
  assert.deepEqual(await p.evaluate(()=>fixture.unexpected),[])
  assert.deepEqual(logged,[])
  assert.deepEqual(errors,[])
  console.log('PASS workspace UI, isolated Edge: setup, library navigation, matching/filtering, cancel, mismatch rejection, switch, read-only, detach, import, save/reopen, save as, 1240/980 layout')
 }finally{
  if(errors.length)console.error(errors)
  await browser.close()
 }
}
run().catch(e=>{console.error(e);process.exitCode=1})

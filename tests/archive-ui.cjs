// Portable UI test: real page and dialogs, fixture-only IPC. Never access user files.
const assert=require('node:assert/strict')
const path=require('node:path')
const {pathToFileURL}=require('node:url')
const {chromium}=require('playwright')

async function run(){
 const browser=await chromium.launch({headless:true,...(process.env.EDGE_PATH?{executablePath:process.env.EDGE_PATH}:{channel:'msedge'})})
 try{
  const p=await browser.newPage({viewport:{width:980,height:680},offline:true,reducedMotion:'reduce'})
  p.setDefaultTimeout(4800)
  const errors=[]
  p.on('pageerror',e=>errors.push(e.message))
  await p.addInitScript(catalog=>{
   window.operations=[];window.used=[]
   const dir='D:\\fixture\\source'
   const entry=(id,status)=>({id,name:'Run '+id,status,module:'Forcite',task:'Dynamics',dir:dir+'\\'+id,
    ensemble:'NVT',durationPs:4,evidence:'<img src="never"> verified',files:[{type:'trajectory',stamp:{size:32,mtimeMs:120},trjStamp:{size:256,mtimeMs:168},path:dir+'\\'+id+'\\out.xtd',label:'轨迹'}]})
   window.found=[entry('a','completed'),{...entry('b','failed'),retryOf:'a'},entry('c','unconverged'),entry('d','running'),entry('e','unknown')]
   found[0].files.push({type:'project',path:dir+'\\a\\run.stp',label:'run.stp'},
    {type:'report',path:dir+'\\a\\report.txt',label:'report.txt'},
    ...['input.json','output.json','original.log'].map(label=>({type:'log',path:dir+'\\a\\'+label,label})))
   window.__TAURI__={core:{invoke:async(cmd,{method,params,kind}={})=>{
    if(cmd==='select_folder')return dir
    if(cmd==='pick_file'&&kind==='archive')return dir+'\\f.xsd'
    if(cmd==='rpc'){
     if(method==='init')return {prefs:{recent:[],library:'fixture'},keys:[],definitions:{}}
     if(method==='chemStatus'||method==='environment')return {available:false}
     if(method==='officialCatalog')return catalog
     if(method==='archiveScan'){
      operations.push(params.paths)
      return structuredClone({records:found,warnings:['警告 <img src="never">']})
     }
     if(method==='archiveFile'){
      if(window.stale)throw Error('外部来源已变化或缺失，请刷新后重新核对')
      used.push(params.item.path)
      return {path:params.item.path,hash:'a'.repeat(64)}
     }
     if(method==='archiveReveal'){operations.push(params.path);return true}
     if(method==='recent')return []
    }
    operations.push('unexpected '+cmd+' '+(method||''))
    throw Error('unexpected '+cmd+' '+(method||''))
   }}}
  },require('../runtime/MS-MCP/src/official.json'))
  await p.goto(pathToFileURL(path.resolve(__dirname,'../ui/index.html')).href)
  const op=x=>p.locator('[data-op="archive:'+x+'"]')
  const idle=()=>p.waitForFunction(()=>!busy)
  const check=p.locator('[data-arc-check]')
  const confirm=p.locator('dialog #yes')
  const click=async x=>{await op(x).click();await idle()}
  await op('directory').waitFor();await idle()
  const cancel=async()=>{await p.locator('dialog #no').click();await idle()}
  await op('directory').click()
  await confirm.waitFor()
  assert.equal(await check.count(),5)
  assert.equal(await p.locator('dialog img').count(),0)
  await p.locator('#arcAll').uncheck()
  assert(await confirm.isDisabled())
  await p.locator('#arcAll').check()
  await check.nth(3).uncheck()
  await confirm.click();await idle()
  assert.deepEqual(await p.evaluate(()=>[dirty,m.archive.records.length,m.archive.roots.length]),[true,4,1])
  await click('toggle:0')
  await click('toggle:1')
  await click('toggle:2')
  await click('toggle:3')
  assert.equal(await p.locator('.arcDetail img').count(),0)
  assert.equal(await p.locator('[data-op^="archive:use:"]').count(),1)
  assert.match(await p.locator('.mnArchive').innerText(),/重试自 Run a/)
  assert.match(await p.locator('.mnArchive').innerText(),/NVT · 4 ps/)
  assert.match(await p.locator('.mnArchive').innerText(),/配套轨迹.*out\.trj/)
  assert.match(await p.locator('.mnArchive').innerText(),/配套目录.*run_Files/)
  await p.locator('.arcExtra summary').click()
  assert.match(await p.locator('.mnArchive').innerText(),/original\.log/)
  await p.evaluate(async()=>{await archiveAction('archive:use:1:0');await archiveAction('archive:use:0:1')})
  assert.equal(await p.evaluate(()=>used.length),0)
  await p.evaluate(()=>{window.stale=true})
  await op('use:0:0').click();await confirm.waitFor()
  assert.match(await p.locator('dialog').innerText(),/外部来源已变化/)
  await confirm.click();await idle()
  await p.evaluate(()=>{window.stale=false})
  await op('use:0:0').click();await confirm.waitFor()
  assert.match(await p.locator('dialog').innerText(),/外部轨迹继续计算/)
  await cancel()
  assert.deepEqual(await p.evaluate(()=>[page,m.workflow.steps.length]),[0,0])
  await click('reveal:0:0')
  assert.deepEqual(await p.evaluate(()=>used),['D:\\fixture\\source\\a\\out.xtd'])
  assert.equal(await p.evaluate(()=>operations.at(-1)),'D:\\fixture\\source\\a\\out.xtd')
  await click('filter:failed')
  assert.equal(await p.locator('.arcRecord').count(),1)
  await click('filter:all')
  await p.evaluate(()=>{dirty=false;found.splice(1,1);found[0].evidence='changed';found[0].files[0].trjStamp.size++})
  await op('refresh').click()
  await confirm.waitFor()
  assert.equal(await check.count(),3)
  assert(await confirm.isDisabled())
  assert.match(await p.locator('dialog').innerText(),/来源缺失/)
  assert.match(await p.locator('dialog').innerText(),/配套轨迹变更 out.xtd/)
  await p.locator('#no').click();await idle()
  assert.deepEqual(await p.evaluate(()=>[dirty,m.archive.records[0].evidence.endsWith('verified')]),[false,true])
  await op('refresh').click()
  await check.nth(0).check()
  await check.nth(1).check()
  assert.equal(await check.nth(2).isChecked(),false)
  await confirm.click();await idle()
  assert.deepEqual(await p.evaluate(()=>[m.archive.records[0].evidence,m.archive.records[1].unavailable,m.archive.records.length]),['changed',true,4])
  assert.equal(await op('use:1:0').count(),0)
  await p.evaluate(()=>{found[0].id='moved-a'})
  await op('refresh').click();await confirm.waitFor()
  assert.equal(await check.count(),1)
  assert(await confirm.isDisabled())
  await check.first().check()
  await confirm.click();await idle()
  assert.deepEqual(await p.evaluate(()=>m.archive.records.map(r=>r.id)),['d','a','b','c','e'])
  await op('refresh').click();await confirm.waitFor()
  assert.equal(await check.count(),0)
  assert.match(await p.locator('dialog').innerText(),/没有变化/)
  await confirm.click();await idle()
  await p.evaluate(()=>{found=[{id:'f',name:'standalone',standalone:true,status:'unknown',files:[{type:'structure',path:'D:\\fixture\\source\\f.xsd'}]}]})
  await op('file').click();await confirm.click();await idle()
  await click('toggle:0')
  await op('use:0:0').click();await confirm.waitFor()
  assert.match(await p.locator('dialog').innerText(),/独立文件没有完成凭据/)
  await cancel()
  assert.equal(await p.evaluate(()=>used.at(-1)),'D:\\fixture\\source\\f.xsd')
  await op('unlink:0').click();await confirm.click();await idle()
  assert.deepEqual(await p.evaluate(()=>[m.archive.records.length,m.archive.roots.length]),[5,1])
  assert.equal(await p.evaluate(()=>document.querySelector('.mnArchive').scrollWidth>document.querySelector('.mnArchive').clientWidth+1),false)
  await p.evaluate(()=>{file='D:\\fixture\\project.molp';page=5;jobFilter='project';draw(false)})
  await op('directory').waitFor()
  assert.equal(await p.locator('.arcRecord').count(),5)
  assert.deepEqual(await p.evaluate(()=>operations.filter(x=>typeof x==='string'&&x.startsWith('unexpected'))),[])
  assert.deepEqual(errors,[])
  console.log('archive UI: batch, selection, evidence, refresh, file reuse, unlink and task center passed')
 }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})

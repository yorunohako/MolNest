const {chromium}=require('playwright')
const assert=require('node:assert/strict')
const fs=require('node:fs'),path=require('node:path'),os=require('node:os')
const {spawnSync}=require('node:child_process')
const {randomUUID}=require('node:crypto')
const root=path.resolve(__dirname,'..')
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'MN Journal-'))
const project=path.join(temp,'示例.molp'),library=path.join(temp,'MolNest','Library')
const goal='比较乙醇的候选构象',smiles='CCO'
const original=path.join(library,'乙醇.xsd'),manual=path.join(library,'乙醇备选.xsd')
const errors=[],jobs=[]
const env={...process.env,LOCALAPPDATA:temp}
delete env.MOLNEST_PYTHON
delete env.MS_INSTALL_ROOT

// Exercise the actual local app service. Never call installation discovery,
// the job dispatcher, the clipboard or the live Materials Studio environment.
function bridge(cmd,{method,params,kind}={}){
 if(cmd==='save_file')return project
 if(cmd==='pick_file'){assert.equal(kind,'project');return project}
 if(cmd==='select_folder')return temp
 assert.equal(cmd,'rpc')
 if(method==='environment')return {available:false}
 if(method==='jobs')return jobs
 if(method==='queueSnapshot')return {jobs,info:{maxCores:1,availableCores:1,waiting:0}}
 if(method==='queue'&&params.action==='info')return {maxCores:1,availableCores:1,waiting:0}
 if(!['init','inspect','chemStatus','buildMolecule','buildResult','inputPath','saveConformer','save','open','exportXsd','history'].includes(method)){
   errors.push('Unexpected RPC '+method)
   throw Error(errors.at(-1))
 }
 if(['open','save','history'].includes(method))assert.equal(params.file,project)
 if(method==='exportXsd')assert.equal(params.dir,temp)
 const child=spawnSync(process.execPath,[path.join(root,'runtime','server.mjs')],{
   input:JSON.stringify({method,params}),encoding:'utf8',env,windowsHide:true,timeout:30000
 })
 assert.equal(child.status,0,String(child.error||child.stderr))
 const reply=JSON.parse(child.stdout)
 if(!reply.ok)throw Error(reply.error)
 return reply.data
}

// Supply completed, inert records from two projects. The history RPC still
// performs real ownership, file fingerprint, and current recipe checks.
function seedHistory(model){
 const component=model.components[0]
 for(const [id,projectId,summary] of [['a'.repeat(16),model.projectId,'当前项目装填样本'],['b'.repeat(16),randomUUID(),'其他项目装填样本']]){
   const jobDir=path.join(temp,'MolNest','compute',id)
   fs.mkdirSync(jobDir,{recursive:true})
   const outputDocument=path.join(jobDir,'fixture.xsd')
   fs.copyFileSync(manual,outputDocument)
   const job={id,projectId,jobDir,outputDocument,summary,name:summary,kind:'pack',status:'completed',
     submittedAt:new Date().toISOString(),steps:[{task:'Construction',status:'completed',outputDocument,outputHash:component.hash}]}
   const record={inputs:[{path:manual,...component}],parameters:{
     forcefield:model.forcefield,quality:model.quality,packOptions:model.packOptions,boxLengths:model.box,
   }}
   fs.writeFileSync(path.join(jobDir,'status.json'),JSON.stringify(job))
   fs.writeFileSync(path.join(jobDir,'history.json'),JSON.stringify(record))
   jobs.push(job)
 }
}

async function verify(p){
 p.setDefaultTimeout(12000)
 p.on('pageerror',e=>errors.push(e.message))
 p.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
 await p.exposeFunction('callRpc',bridge)
 await p.addInitScript(()=>window.__TAURI__={core:{invoke:window.callRpc}})
 await p.goto(require('node:url').pathToFileURL(path.join(root,'ui','index.html')).href)
 const dialog=p.locator('dialog[open]')
 const action=name=>p.locator('[data-op="'+name+'"]').first()
 const idle=async()=>{
   await p.waitForFunction(()=>!busy||document.querySelector('dialog[open]'))
   if(await dialog.count())throw Error('Unexpected dialog '+await dialog.innerText())
 }
 const go=async name=>{await action(name).click();await idle()}
 const fill=(key,value)=>p.locator('.panel [data-key="'+key+'"]').fill(value)
 const question=async()=>{
   await action('ask').click()
   const box=dialog.locator('textarea[data-key="text"]')
   const text=await box.inputValue()
   assert.equal(await box.isEditable(),true)
   await box.fill('本次编辑仅用于提问')
   await dialog.locator('#no').click()
   await idle()
   assert.ok(text.includes(goal))
   assert.ok(!text.includes(temp))
   return text
 }
 const journal=p.locator('.journal'),note=p.locator('.buildNote')
 const run=journal.locator('[data-op^="runInfo:"]')
 const choices=dialog.locator('.energyList tbody tr')
 await idle()
 await fill('name','乙醇建模验证')
 await fill('goal',goal)
 await go('goto:1')
 await fill('molecule.name','乙醇')
 await fill('molecule.smiles',smiles)
 await go('build')
 const savedOriginal=fs.readFileSync(original)
 const message=await note.innerText()
 for(const part of ['乙醇','C2H6O','ETKDGv3','MMFF94','10 / 10','自动选择','kcal/mol','力场验证'])assert.ok(message.includes(part),message)
 const prompt=await question()
 for(const part of [smiles,'COMPASSIII','MMFF94','已加入个人库','生成 10 个','自动选择','kcal/mol','组分配方','未找到本项目的力场验证记录'])assert.ok(prompt.includes(part),prompt)
 await action('detail:0').click()
 await choices.first().waitFor()
 assert.equal(await choices.count(),10)
 const recommended=await dialog.locator('select[data-key="candidate"]').inputValue()
 const other=recommended==='1'?'2':'1'
 assert.match(await choices.nth(Number(recommended)-1).innerText(),/推荐.*入库/)
 await dialog.locator('select[data-key="candidate"]').selectOption(other)
 await dialog.locator('[data-key="name"]').fill('乙醇备选')
 await dialog.locator('#yes').click()
 await idle()
 assert.match(await note.innerText(),/手选另存/)
 assert.ok((await note.innerText()).includes('#'+other))
 assert.deepEqual(fs.readFileSync(original),savedOriginal)
 const bytes=fs.readFileSync(manual)
 assert.notDeepEqual(bytes,savedOriginal)
 assert.ok((await question()).includes('手选 #'+other))
 await go('builtForce:1')
 assert.equal(await p.evaluate(()=>m.research.force.source),manual)
 assert.match(await question(),/需要分子装填吗/)
 await go('goto:6')
 const originalSize=p.viewportSize()
 const longName='Ethanol_demo_'.repeat(8)+'.xsd'
 fs.copyFileSync(original,path.join(library,longName))
 await go('goto:6')
 for(const width of [940,1024,1180,1360,1920]){
   await p.setViewportSize({width,height:760})
   await p.waitForTimeout(320)
   const issues=await p.evaluate(()=>{
     const cols={},bad=[]
     for(const row of document.querySelectorAll('.libraryRow')){
       const info=row.querySelector('div').getBoundingClientRect()
       for(const b of row.querySelectorAll('button')){
         const rect=b.getBoundingClientRect(),key=b.dataset.op.split(':')[0]
         if(Math.abs((cols[key]??=rect.x)-rect.x)>1)bad.push(key)
         if(rect.left<info.right-1&&rect.top<info.bottom-1)bad.push('overlap')
       }
       if(row.scrollWidth>row.clientWidth+1)bad.push('overflow')
     }
     if(Object.keys(cols).length!==4)bad.push('missing action')
     return bad
   })
   assert.deepEqual(issues,[],String(width))
 }
 await p.setViewportSize(originalSize)
 await go('builtAdd:1')
 assert.match(await p.locator('.table:not(.thead)').innerText(),/乙醇备选/)
 await go('plus:0')
 await go('goto:3')
 await go('box:1')
 await fill('density','0.96')
 const firstPack=await question()
 for(const t of ['0.96 g/cm³','CPU 核心数','精度','装填后几何优化','近接触检查','当前不启用','MolNest默认推荐方案'])assert.ok(firstPack.includes(t),t)
 await p.locator('.section button').filter({hasText:'高级装填选项'}).click()
 await go('packPreset:recommended')
 const recommendedPack=await question()
 assert.match(recommendedPack,/近接触检查 开，范德华半径缩放系数 0.55/)
 await go('packPreset:reset')
 await go('box:0')
 await go('goto:2')
 await go('save')
 const model=JSON.parse(fs.readFileSync(project,'utf8'))
 assert.equal(model.goal,goal)
 assert.equal(model.builds.length,2)
 assert.equal(model.builds[1].build.selectedId,Number(other))
 assert.deepEqual(model.components,[{key:model.builds[1].key,hash:model.builds[1].hash,count:2}])
 seedHistory(model)

 await p.reload()
 await idle()
 await go('open')
 assert.equal(await p.locator('.panel [data-key="goal"]').inputValue(),goal)
 await go('currentJobs')
 assert.match(await journal.innerText(),/本项目记录/)
 assert.equal(await journal.locator('[data-op^="detail:"]').count(),2)
 assert.equal(await run.count(),1)
 assert.doesNotMatch(await journal.innerText(),/读取失败|需复核/)
 await run.click()
 assert.match(await dialog.innerText(),/当前项目装填样本/)
 await dialog.locator('#yes').click()
 await idle()
 await action('detail:1').click()
 assert.equal(await dialog.locator('select[data-key="candidate"]').inputValue(),other)
 await dialog.locator('#no').click()
 await idle()
 const history=await question()
 assert.match(history,/当前项目装填样本/)
 assert.doesNotMatch(history,/其他项目装填样本/)
 await go('goto:6')
 const card=p.locator('[data-filter^="personal/乙醇备选.xsd "]')
 await card.locator('[data-op^="libraryInfo:"]').click()
 assert.equal(await dialog.locator('select[data-key="candidate"]').inputValue(),other)
 await dialog.locator('#no').click()
 await idle()
 await card.locator('[data-op^="exportXsd:"]').click()
 await dialog.locator('[data-key="stem"]').fill('Ethanol_Demo')
 await dialog.locator('#yes').click()
 await dialog.getByText('已导出 XSD',{exact:true}).waitFor()
 assert.match(await dialog.innerText(),/Ethanol_Demo\.xsd/)
 assert.deepEqual(fs.readFileSync(path.join(temp,'Ethanol_Demo.xsd')),bytes)
 await dialog.locator('#yes').click()
 await idle()

 await go('goto:2')
 await go('plus:0')
 await go('goto:5')
 assert.match(await journal.innerText(),/需复核/)
 await run.click()
 assert.match(await dialog.innerText(),/数量已变化/)
 await dialog.locator('#yes').click()
 await idle()
 await go('goto:2')
 await go('minus:0')
 await go('goto:5')
 assert.doesNotMatch(await journal.innerText(),/需复核/)
 fs.appendFileSync(manual,'\n')
 await go('jobs')
 assert.match(await journal.innerText(),/文件已更改/)
 assert.match(await journal.innerText(),/输入内容已变化/)
 assert.match(await question(),/库文件需复核/)
 await go('goto:6')
 assert.equal(await action('builtAdd:1').isDisabled(),true)
 assert.equal(await action('builtInput:1').isDisabled(),true)
 await go('goto:2')
 assert.equal(await p.locator('footer [data-op="goto:3"]').isDisabled(),true)
 fs.writeFileSync(manual,bytes)
 await go('goto:5')
 assert.doesNotMatch(await journal.innerText(),/需复核/)
 assert.deepEqual(errors,[])
}

;(async()=>{
 let browser
 try{
   browser=await chromium.launch({...(process.env.EDGE_PATH?{executablePath:process.env.EDGE_PATH}:{channel:'msedge'}),headless:true})
   const page=await browser.newPage({viewport:{width:1360,height:840},reducedMotion:'reduce',offline:true})
   await verify(page)
   console.log('PASS journal UI: goal, ethanol, guidance, conformer, recipe, reopen, ownership, stale inputs, ASCII export')
 }catch(e){
   if(errors.length)console.error(errors)
   throw e
 }finally{
   await browser?.close()
   if(path.dirname(temp)===os.tmpdir()&&path.basename(temp).startsWith('MN Journal-'))
     fs.rmSync(temp,{recursive:true,force:true,maxRetries:3})
 }
})().catch(e=>{console.error(e);process.exitCode=1})


const assert=require('node:assert/strict')
const path=require('node:path')
const {chromium}=require('playwright')
const catalog=require('../runtime/MS-MCP/src/official.json')
const ui=file=>path.resolve(__dirname,'../ui',file)

async function check(){
 const browser=await chromium.launch({headless:true,...(process.env.EDGE_PATH?{executablePath:process.env.EDGE_PATH}:{channel:'msedge'})})
 try{
  const p=await browser.newPage({offline:true,viewport:{width:320,height:280}})
  const errors=[]
  p.on('pageerror',e=>errors.push(e.message))
  p.setDefaultTimeout(3000)
  await p.setContent('<!doctype html><html lang="zh-CN"><body><article style="position:absolute;bottom:0;right:0;width:135px;overflow:hidden"></article><dialog style="width:220px"></dialog></body></html>')
  for(const file of ['style.css','workspace.css','workbench.css'])await p.addStyleTag({path:ui(file)})
  for(const file of ['views.js','official.js','workbench.js'])await p.addScriptTag({path:ui(file)})
  await p.evaluate(c=>{window.officialCatalog=c;window.page=4;window.dialog=document.querySelector('dialog')},catalog)

  await p.addScriptTag({path:ui('stepHelp.js')})

  await p.addStyleTag({path:ui('stepHelp.css')})
  await p.evaluate(()=>{
   const help=flowStepHelp({module:'Forcite',task:'Dynamics',settings:{Ensemble3D:'NPT',TrajectoryRestart:'Yes'}})
   document.querySelector('article').innerHTML='<button data-op="pick">步骤一</button>'+help+'<button aria-current="step" data-op="pick">步骤二</button>'
   dialog.innerHTML=help+'<button data-op="add">添加</button>'
   window.actions=[]
   document.addEventListener('click',e=>{if(e.target.closest('[data-op]'))actions.push(e.target.closest('[data-op]').dataset.op)})
  })
  const trigger=p.locator('article .wfHelp'),panel=p.locator('.wfHelpPanel')
  const press=k=>p.keyboard.press(k)
  await p.locator('article button').first().focus()
  await press('Tab')
  for(const key of ['Enter','Space']){
   assert.equal(await trigger.evaluate(b=>b===document.activeElement),true)
   await press(key)
   assert.match(await panel.innerText(),/NPT/)
   assert.match(await panel.innerText(),/XTD.*TRJ/)
   assert.doesNotMatch(await panel.innerText(),/XSD/)
   assert.equal(await panel.evaluate(n=>{const r=n.getBoundingClientRect();return r.x>=0&&r.y>=0&&r.right<=innerWidth&&r.bottom<=innerHeight&&n.scrollWidth<=n.clientWidth}),true)
   await press('Escape')
   assert.equal(await panel.isVisible(),false)
  }
  await trigger.click()
  await p.mouse.click(1,1)
  assert.equal(await panel.isVisible(),false)
  await trigger.click()
  await press('Tab')
  assert.equal(await panel.isVisible(),false)
  assert.equal(await p.locator('[aria-current=step]').evaluate(el=>el===document.activeElement),true)
  await press('Shift+Tab')
  await press('Enter')
  await press('Shift+Tab')
  assert.equal(await trigger.evaluate(el=>el===document.activeElement),true)
  assert.equal(await panel.isVisible(),false)
  await trigger.click()
  await trigger.click()
  assert.equal(await panel.isVisible(),false)
  await p.evaluate(()=>dialog.showModal())
  const preview=p.locator('dialog .wfHelp')
  await preview.click()
  assert.equal(await panel.isVisible(),true)
  await press('Escape')
  assert.equal(await panel.isVisible(),false)
  assert.equal(await preview.evaluate(b=>b===document.activeElement),true)
  await press('Escape')
  await p.locator('dialog').waitFor({state:'hidden'})
  assert.deepEqual(await p.evaluate(()=>actions),[])
  const count=await p.evaluate(()=>{
   const host=document.querySelector('article')
   let count=0
   for(const [module,tasks] of Object.entries(officialCatalog))for(const [task,spec] of Object.entries(tasks)){
    const cases=task==='Dynamics'?['NVT','NVE',...(module==='DMol3'?[]:['NPT','NPH'])]:['']
    for(const ensemble of cases){
     const settings={[module==='Forcite'?'Ensemble3D':'Ensemble']:ensemble}
     host.innerHTML=flowStepHelp({module,task,settings})
     host.querySelector('button').click()
     const content=[...document.querySelectorAll('.wfHelpPanel dd')].map(x=>x.innerText)
     const [purpose,input,output]=content
     if(!purpose||!input||!output||content.join('').includes('undefined')||
        !purpose.includes(ensemble)||!input.includes(spec.input==='trajectory'?'TRJ':'XSD')||
        (spec.input==='both'&&!input.includes('TRJ'))||!document.querySelector('.wfHelpPanel').innerText.includes(officialTasks[task]))
      throw Error(module+'.'+task+' '+content)
     count++
    }
   }
   return count
  })
  await press('Escape')
  await p.evaluate(()=>{HTMLElement.prototype.showPopover=undefined})
  await trigger.press('Enter')
  assert.equal(await panel.evaluate(n=>n===document.activeElement&&document.elementFromPoint(n.getBoundingClientRect().x+20,n.getBoundingClientRect().y+20)?.closest('.wfHelpPanel')===n),true)
  await press('Escape')
  assert.equal(await trigger.evaluate(b=>b===document.activeElement),true)
  await p.evaluate(()=>dialog.showModal())
  await preview.press('Space')
  assert.equal(await panel.evaluate(n=>n===document.activeElement),true)
  await press('Escape')
  assert.equal(await preview.evaluate(b=>b===document.activeElement),true)
  await press('Escape')
  await p.locator('dialog').waitFor({state:'hidden'})
  async function products(task,settings){
   return p.evaluate(({task,settings})=>{
    const host=document.querySelector('article')
    host.innerHTML=flowStepHelp({module:'CASTEP',task,settings})
    host.querySelector('button').click()
    return document.querySelector('.wfHelpPanel dd:last-child').innerText
   },{task,settings})
  }
  const bands=(CalculateBandStructure,CalculateDOS)=>products('BandStructureAndDOS',{CalculateBandStructure,CalculateDOS})
  assert.match(await products('BandStructureAndDOS',{}),/能带.*总态密度/)
  const none=await bands('None','None')
  assert.match(none,/单点能/)
  assert.doesNotMatch(none,/能带|态密度/)
  assert.doesNotMatch(await bands('Dispersion','None'),/态密度/)
  assert.match(await bands('DispersionAndDos','None'),/能带.*态密度/)
  assert.match(await bands('None','Partial'),/分波态密度/)
  assert.doesNotMatch(await bands('None','Full'),/能带/)
  assert.doesNotMatch(await products('Frequency',{CalculatePhononDispersion:'None',CalculatePhononDOS:'None'}),/声子/)
  assert.match(await products('ChargeDensity',{}),/电荷密度场和等值面/)
  assert.doesNotMatch(await products('ChargeDensity',{CalculateChargeDensity:'Field'}),/等值面/)
  assert.doesNotMatch(await products('DensityDifference',{CalculateDensityDifference:'None'}),/差分/)
  assert.deepEqual(errors,[])
  console.log('PASS step help',count,'catalog/ensemble cases, keyboard, dialog, narrow viewport, outside dismissal, no action, CASTEP overrides, popover fallback')
 }finally{await browser.close()}
}
check().catch(e=>{console.error(e);process.exitCode=1})

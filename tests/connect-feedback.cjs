// Real DOM, isolated bridge. No file pickers, calculations or user preferences.
const assert=require('node:assert/strict')
const path=require('node:path')
const {pathToFileURL}=require('node:url')
const {chromium}=require('playwright')

async function main(){
 const browser=await chromium.launch({headless:true,...(process.env.EDGE_PATH?{executablePath:process.env.EDGE_PATH}:{channel:'msedge'})})
 try{
  const p=await browser.newPage({viewport:{width:960,height:660},reducedMotion:'no-preference'})
  p.setDefaultTimeout(4000)
  const errors=[]
  p.on('pageerror',e=>errors.push(e.message))
  await p.addInitScript(catalog=>{
   window.checks=0
   window.unexpected=[]
   window.__TAURI__={core:{invoke:async(cmd,{method}={})=>{
    if(cmd==='rpc'){
     if(method==='init')return {prefs:{recent:[],library:'fixture'},keys:[],definitions:{}}
     if(method==='chemStatus'||method==='environment')return {available:false}
     if(method==='officialCatalog')return catalog
     if(method==='connect'){
      checks++
      return new Promise((resolve,reject)=>{
       window.finish=result=>{
        if(result==='reject')return reject(Error('模拟桥接失败 <test>'))
        const base={mcp:true,checkedAt:new Date().toISOString(),installRoot:'fixture',compatibility:{level:'reference',version:'23.1'}}
        if(result==='missing')return resolve({...base,available:false,error:'找不到运行脚本'})
        resolve({...base,available:true,support:{tasks:{
         Forcite:{Energy:{state:'available'},Dynamics:{state:'available',missing:['Pressure']}},
         CASTEP:{Energy:{state:'unknown',reason:'缺少方法页'},Dynamics:{state:'available',unknownSettings:true,reason:'缺少参数表'}},
         DMol3:{GeometryOptimization:{state:'unsupported',reason:'索引没有此任务'}}
        }}})
       }
      })
     }
    }
    unexpected.push([cmd,method])
    throw Error('unexpected call')
   }}}
  },require('../runtime/MS-MCP/src/official.json'))
  const idle=()=>p.waitForFunction(()=>!busy)
  const op=name=>p.locator('[data-op="'+name+'"]').first()
  const finish=async result=>{await p.evaluate(value=>finish(value),result);await idle()}
  const button=op('connect'),status=p.locator('.msStatus'),card=p.locator('.msConnection')
  const spin=()=>button.locator('.mnRing .mnCursor').evaluate(el=>getComputedStyle(el).animationName)
  const focused=el=>el.evaluate(node=>document.activeElement===node)
  await p.goto(pathToFileURL(path.resolve(__dirname,'../ui/index.html')).href)
  await button.waitFor();await idle()
  await button.focus();await p.keyboard.press('Space')
  assert.match(await status.innerText(),/正在检查/)
  assert(await button.isDisabled()&&await focused(button))
  await p.locator('.msSlow').waitFor()
  assert.equal(await spin(),'mnLight')
  assert.equal(await button.locator('.mnRing').evaluate(el=>el.getBoundingClientRect().width),18)
  assert(!await p.locator('.wait').isVisible())
  await finish('ok')
  assert(await focused(button)&&await button.isEnabled())
  assert.equal(await p.locator('.toast,.msSlow').count(),0)
  assert.match(await card.innerText(),/检查通过[\s\S]+本机帮助列出 3\/5 项方法[\s\S]+未验证模块许可/)
  const summary=p.locator('.msSummary summary')
  await summary.click()
  const text=await p.locator('.msSummary').innerText()
  assert(text.indexOf('需关注')<text.indexOf('按模块统计'))
  for(const word of ['任务已禁用','方法待核实，仍可选','参数待核实，仍可选','Pressure'])assert(text.includes(word))
  await p.emulateMedia({reducedMotion:'reduce'})
  await button.click()
  await p.locator('.msSlow').waitFor()
  assert.equal(await spin(),'none')
  await p.evaluate(()=>document.querySelector('[data-op=connect]').click())
  await op('goto:7').click()
  assert.deepEqual(await p.evaluate(()=>[checks,page]),[2,0])
  assert.match(await p.locator('.toast').innerText(),/检查/)
  const input=p.locator('[data-key=name]')
  await input.fill('尚未保存')
  await finish('ok')
  assert(await focused(input)&&await p.locator('.msSummary[open]').isVisible())
  assert.equal(await input.inputValue(),'尚未保存')
  await op('goto:7').click();await idle()
  await button.click();await finish('missing')
  assert.match(await card.innerText(),/检查未通过[\s\S]+找不到运行脚本[\s\S]+已响应/)
  assert.equal(await p.locator('[data-ms-check]').innerText(),'未通过')
  assert.equal(await summary.count(),0)
  await button.click();await finish('reject')
  assert.match(await card.innerText(),/模拟桥接失败 <test>[\s\S]+未确认/)
  assert(await focused(button)&&await button.isEnabled())
  await button.click();await finish('ok')
  assert.equal(await p.locator('[data-ms-check]').innerText(),'通过')
  assert.match(await p.locator('footer .number').innerText(),/就绪/)
  await op('goto:4').click();await idle()
  await op('wf:add').click()
  await p.fill('#wfFind','DMol3')
  const host=p.locator('[data-wf-task="DMol3.GeometryOptimization"]').locator('..')
  const title=await host.getAttribute('title')
  assert.match(title,/索引没有此任务/)
  await host.hover()
  const tip=p.locator('dialog [role=tooltip]')
  await tip.waitFor()
  assert.equal(await host.getAttribute('title'),'')
  assert.equal(await tip.innerText(),title)
  await tip.hover();await p.waitForTimeout(250)
  assert(await tip.isVisible())
  assert.equal(await host.getAttribute('title'),title)
  await p.keyboard.press('Escape')
  assert.equal(await tip.count(),0)
  assert(await p.locator('dialog[open]').isVisible())
  await host.focus()
  await tip.waitFor()
  await p.keyboard.press('Escape')
  assert(await focused(host)&&await p.locator('dialog[open]').isVisible())
  await p.keyboard.press('Escape');await idle()
  assert.equal(await p.locator('dialog[open]').count(),0)
  assert.deepEqual(await p.evaluate(()=>unexpected),[])
  assert.deepEqual(errors,[])
  console.log('PASS MS check status, motion, focus, mutual exclusion, recovery, help summary and keyboard/pointer tooltip')
 }finally{await browser.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1})

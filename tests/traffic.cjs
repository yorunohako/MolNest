// Isolated Edge page with a mock window bridge. Screenshots stay in memory.
const {chromium}=require('playwright')
const assert=require('node:assert/strict')
const {pathToFileURL}=require('node:url'),path=require('node:path')
;(async()=>{
 const browser=await chromium.launch({channel:'msedge',headless:true})
 try{
  const p=await browser.newPage({offline:true,viewport:{width:1360,height:840},reducedMotion:'reduce'})
  const errors=[]
  p.setDefaultTimeout(3400)
  p.on('pageerror',e=>errors.push(e.message))
  await p.addInitScript(()=>{
   let full=false
   window.events=[]
   window.__TAURI_INTERNALS__={}
   window.__TAURI__={core:{invoke:async(cmd,{action,method}={})=>{
    if(cmd==='window_action'){
     events.push(action)
     if(action==='close')void window.requestClose()
     if(action==='toggle_fullscreen')full=!full
     if(action==='leave_fullscreen')full=false
     return full
    }
    if(cmd==='close_confirmed'){events.push(cmd);return}
    if(cmd==='rpc'){
     if(method==='init')return {prefs:{recent:[],library:'Library'},keys:[]}
     if(method==='environment'||method==='chemStatus')return {available:false}
     if(method==='history')return []
    }
    throw Error(cmd+' '+method)
   }}}
  })
  await p.goto(pathToFileURL(path.resolve(__dirname,'../ui/index.html')).href)
  await p.waitForFunction(()=>!busy)
  await p.addStyleTag({content:'html{height:100vh;background:linear-gradient(108deg,#a0c1c9,#91a7b1 32%,#cacfcf 52%,#b4aca5 75%,#a1b8c7)}'})
  await p.fill('[data-key=name]','示例项目')
  await p.evaluate(()=>document.activeElement.blur())
  const divider=p.locator('[data-divider=nav]')
  const button=action=>p.locator('[data-window='+action+']')
  async function check(width,longName=false){
   const g=await p.evaluate(()=>{
    const rect=s=>document.querySelector(s).getBoundingClientRect()
    const overflow=s=>{const el=document.querySelector(s);return el.scrollWidth-el.clientWidth}
    return {
     edges:['.glassTitle','aside'].map(s=>rect(s).right).concat(rect('header').left),
     heights:['.glassTitle','header'].map(s=>rect(s).height),
     gap:rect('header [data-op=open]').left-rect('header small').right,
     brandGap:rect('.brand').left-rect('.windowTools').right,
     dots:Array.from(document.querySelectorAll('[data-window] span'),e=>e.clientWidth),
     overflow:['.glassTitle','header','header small','header .muted'].map(overflow),
     clip:overflow('header b')>0&&getComputedStyle(document.querySelector('header b')).textOverflow==='ellipsis'
    }
   })
   assert.deepEqual(g.edges,[width,width,width])
   assert.deepEqual(g.heights,[44,44])
   assert.deepEqual(g.dots,[12,12,12])
   assert.deepEqual(g.overflow,[0,0,0,0])
   assert(g.brandGap>0&&g.gap>=10&&g.gap<=12)
   assert.equal(g.clip,longName)
   // Sample two adjacent rows away from controls. Averaging removes the grain.
   const pixels=await p.screenshot({clip:{x:0,y:g.heights[0]-1,width:width-8,height:2}})
   const jump=await p.evaluate(async data=>{
    const png=new Image()
    png.src='data:image/png;base64,'+data
    await png.decode()
    const canvas=document.createElement('canvas')
    canvas.width=png.width
    const ctx=canvas.getContext('2d')
    ctx.drawImage(png,0,0)
    const two=ctx.getImageData(0,0,png.width,2).data
    const delta=[0,0,0]
    for(let i=0;i<png.width*4;i+=4)
     for(let c=0;c<3;c++)delta[c]+=two[i+c]-two[i+c+png.width*4]
    return Math.max(...delta.map(n=>Math.abs(n/png.width)))
   },pixels.toString('base64'))
   assert(jump<2,'sidebar seam RGB jump '+jump)
  }
  await check(220)
  await p.mouse.move(220,22)
  await p.mouse.down()
  await p.mouse.move(264,22,{steps:4})
  await p.mouse.up()
  await check(264)
  await p.setViewportSize({width:940,height:620})
  await p.fill('[data-key=name]','非常长的项目名 ABC-0123456789'.repeat(10))
  await divider.press('Home')
  await check(180,true)
  await divider.press('End')
  await check(Number(await divider.getAttribute('aria-valuemax')),true)
  await p.locator('.glassTitle').dblclick({position:{x:80,y:19}})
  await p.keyboard.press('F11')
  await p.getByRole('button',{name:'退出全屏'}).waitFor()
  await p.keyboard.press('Escape')
  await p.getByRole('button',{name:'进入全屏'}).waitFor()
  await button('close').click()
  await p.getByRole('button',{name:'取消关闭'}).click()
  const calls=await p.evaluate(()=>events)
  for(const op of ['drag','toggle_maximize','toggle_fullscreen','leave_fullscreen','close'])assert(calls.includes(op))
  assert(!calls.includes('close_confirmed'))
  const session=await p.context().newCDPSession(p)
  await session.send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-transparency',value:'reduce'}]})
  assert(await p.evaluate(()=>matchMedia('(prefers-reduced-transparency:reduce)').matches&&
   [getComputedStyle(document.querySelector('header')),getComputedStyle(document.querySelector('.shell'),'::before')]
   .every(x=>x.backdropFilter==='none'&&x.backgroundColor.startsWith('rgb('))))
  await session.detach()
  for(const colorScheme of ['dark','light']){
   await p.emulateMedia({forcedColors:'active',colorScheme})
   const icon=await button('toggle_fullscreen').locator('svg').evaluate(el=>{
    const style=getComputedStyle(el)
    return [style.fill,style.stroke,style.opacity,getComputedStyle(el.closest('button')).color]
   })
   assert.deepEqual(icon.slice(0,3),[icon[3],'none','1'])
  }
  assert.deepEqual(errors,[])
  console.log('PASS unified sidebar, resizing, narrow window, window commands, reduced transparency and forced colors')
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})

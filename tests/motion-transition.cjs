// Exercise the shipped DOM and animation API offline, with an in-memory bridge.
const assert=require('node:assert/strict')
const path=require('node:path')
const {pathToFileURL}=require('node:url')
const {chromium}=require('playwright')
const catalog=require('../runtime/MS-MCP/src/official.json')
const {definitions}=require('../runtime/research.mjs')

async function run(){
 const browser=await chromium.launch({headless:true,...(process.env.EDGE_PATH?{executablePath:process.env.EDGE_PATH}:{channel:'msedge'})})
 try{
  const p=await browser.newPage({offline:true,viewport:{width:1180,height:735}})
  const errors=[]
  p.setDefaultTimeout(4500)
  p.on('pageerror',err=>errors.push(err.message))
  await p.addInitScript(({catalog,definitions})=>{
   window.unexpected=[]
   window.__TAURI__={core:{invoke:async(cmd,{method}={})=>{
    if(cmd==='rpc'){
     if(method==='init')return {prefs:{recent:[]},keys:[],definitions}
     if(method==='officialCatalog')return catalog
     if(method==='environment'||method==='chemStatus')return {available:true}
     if(['jobs','history','recent'].includes(method))return []
    }
    unexpected.push([cmd,method]);throw Error('Blocked bridge action '+cmd+' '+method)
   }}}
   // Record actual browser animations without relying on timing or pausing them.
   const animate=Element.prototype.animate
   window.transitions=[]
   Element.prototype.animate=function(...args){
    const animation=animate.apply(this,args)
    if(this.matches('.wfStep,.mn-travel,.mn-row-exit')){
     const frames=animation.effect.getKeyframes()
     const box=this.getBoundingClientRect()
     transitions.push({
      node:this.tagName,index:this.dataset.wfIndex??this.dataset.taIndex,
      exit:this.matches('.mn-row-exit'),interactive:getComputedStyle(this).pointerEvents!=='none',
      clickable:!!this.querySelector('[data-op],button'),inert:this.inert,
      transform:frames[0].transform,opacity:frames[0].opacity,x:box.left,y:box.top+box.height/2
     })
    }
    return animation
   }
  },{catalog,definitions})
  await p.goto(pathToFileURL(path.resolve(__dirname,'../ui/index.html')).href)
  const idle=()=>p.waitForFunction(()=>!busy)
  const read=()=>p.evaluate(()=>transitions.splice(0))
  const op=k=>p.locator('[data-op="'+k+'"]').first()
  const action=async k=>{
   await read()
   await op(k).click()
   await idle()
   return read()
  }
  const rows=log=>log.filter(v=>v.index!=null).map(v=>v.index).sort()
  const inserted=(log,index)=>assert.ok(log.some(v=>v.index===String(index)&&Number(v.opacity)===0),JSON.stringify(log))
  const removed=log=>assert.ok(log.some(v=>v.exit&&v.inert&&!v.clickable&&!v.interactive),JSON.stringify(log))
  const order=()=>p.evaluate(()=>m.workflow.steps.map(s=>s.id))
  await idle()
  await action('goto:4')
  await action('wf:manual')
  await p.waitForFunction(()=>!document.querySelector('.work').getAnimations().length)
  const quick='wf:quick:Forcite:GeometryOptimization'
  const box=await op(quick).locator('b').boundingBox()
  const start=await action(quick),head=start.find(v=>v.node==='H1')
  assert(head&&!head.interactive&&head.transform!=='none',JSON.stringify(start))
  assert(Math.abs(head.x-box.x)<3&&Math.abs(head.y-box.y-box.height/2)<3)
  inserted(start,0)
  const back=await action('wf:back')
  assert(back.some(v=>v.node==='B'&&!v.interactive&&v.transform!=='none'))
  assert(await p.locator('.wfIntro h1').evaluate(el=>el===document.activeElement))
  await action(quick)
  await action('wf:pick:0')
  const original=await order()
  const copy=await action('wf:dup')
  inserted(copy,1)
  assert.deepEqual(rows(copy),['1','2'])
  const duplicate=(await order())[1]
  const arrow=await action('wf:up:1')
  assert.deepEqual(rows(arrow),['0','1'])
  assert.deepEqual(await order(),[duplicate,...original])
  const remove=await action('wf:remove:0')
  removed(remove)
  assert.deepEqual(rows(remove),['0','1'])
  inserted(await action('wf:undo'),0)
  assert.deepEqual(await order(),[duplicate,...original])
  assert.equal(await p.locator('.mn-row-exit').count(),0)
  // Two operations, same final count, changed identity at both ends.
  await action('wf:remove:0')
  await action('wf:dup')
  await op('wf:history').click()
  await p.click('dialog [data-wf-undo-count="2"]')
  await idle()
  const restore=await read()
  removed(restore)
  inserted(restore,0)
  assert.deepEqual(await order(),[duplicate,...original])
  await action('wf:auto')
  await op('wf:remove:0').click()
  await p.click('dialog #no')
  await idle()
  assert.deepEqual(await read(),[])
  assert.deepEqual(await order(),[duplicate,...original])
  await action('goto:8')
  await op('ta:add').click()
  await p.click('dialog #yes')
  await idle()
  const added=await read()
  inserted(added,1)
  assert(added.some(v=>v.node==='H1'&&!v.interactive))
  await action('ta:pick:0')
  const taCopy=await action('ta:copy')
  inserted(taCopy,1)
  assert.deepEqual(rows(taCopy),['1','2'])
  assert.deepEqual(rows(await action('ta:down:1')),['1','2'])
  removed(await action('ta:remove:0'))
  await p.click('.mnUndoToast button')
  await idle()
  inserted(await read(),0)
  assert.equal(await p.locator('.taRail .wfStep').count(),3)
  await action('ta:pick:0')
  await op('ta:combo').click()
  await p.check('dialog [data-ta-replace]')
  await p.fill('dialog [data-ta-group="A"] textarea','1,2')
  for(const field of await p.locator('dialog [data-ta-group="B"] input:enabled').all())await field.fill('3,4')
  await p.click('dialog #yes')
  await idle()
  const combo=await read()
  removed(combo)
  for(let i=0;i<3;i++)inserted(combo,i)
  assert.equal(await p.locator('.taRail .wfStep').count(),5)
  // A long list scrolled near its end should animate just the visible swap.
  await p.evaluate(()=>{
   trajectoryUI.restore('',Array.from({length:64},(_,i)=>({analysis:'RDF',cutoff:i+1})),61)
   draw(false)
  })
  assert.deepEqual(rows(await action('ta:up:61')),['60','61'])
  assert.equal(await p.evaluate(()=>trajectoryUI.items()[60].cutoff),62)
  await p.emulateMedia({reducedMotion:'reduce'})
  assert.deepEqual(await action('ta:remove:0'),[])
  assert.deepEqual(await action('ta:up:1'),[])
  await action('goto:4')
  assert.deepEqual(await action('wf:back'),[])
  assert.deepEqual(await action(quick),[])
  assert.equal(await p.locator('.mn-travel,.mn-row-exit').count(),0)
  assert.deepEqual(await p.evaluate(()=>unexpected),[])
  assert.deepEqual(errors,[])
  console.log('PASS shared label geometry and return, identical step names, both rails, cancel, undo, hit targets, reduced motion')
 }finally{await browser.close()}
}
run().catch(error=>{console.error(error);process.exitCode=1})

// Offline Edge, real catalog, synthetic library and a deliberately delayed Tauri bridge.
// Pass the old ui directory as the sole argument to run only the comparable timings.
const assert=require('node:assert/strict')
const path=require('node:path')
const {pathToFileURL}=require('node:url')
const {chromium}=require('playwright')
const catalog=require('../runtime/MS-MCP/src/official.json')
const before=process.argv[2]
const url=pathToFileURL(path.resolve(before||path.join(__dirname,'../ui'),'index.html')).href
const keys=['builtin/CAL.xsd','builtin/HOH.xsd','builtin/SOD.xsd','personal/'+'很长的组分名'.repeat(20)+'最后一项.xsd']
const delay=180

async function run(){
 const {definitions}=await import('../runtime/research.mjs')
 const browser=await chromium.launch({headless:true,...(process.env.EDGE_PATH?{executablePath:process.env.EDGE_PATH}:{channel:'msedge'})})
 try{
  const p=await browser.newPage({offline:true,viewport:{width:1360,height:840},reducedMotion:'reduce'})
  const errors=[]
  p.on('pageerror',e=>errors.push(e.message))
  p.setDefaultTimeout(6000)
  await p.addInitScript(({catalog,definitions,keys,delay})=>{
   window.bridge={pending:[],blocked:[],manual:false,keys,catalog}
   window.__TAURI__={core:{invoke:async(cmd,{method}={})=>{
    if(cmd==='rpc'){
     if(method==='init')return {definitions,keys:bridge.keys,prefs:{recent:[]}}
     if(method==='environment'||method==='chemStatus')return {available:false}
     if(method==='officialCatalog'){
      if(bridge.manual)return new Promise((resolve,reject)=>bridge.pending.push({resolve,reject}))
      await new Promise(done=>setTimeout(done,delay))
      return catalog
     }
    }
    bridge.blocked.push([cmd,method]);throw Error('Unexpected bridge request '+cmd+' '+method)
   }}}
  },{catalog,definitions,keys,delay})
  const idle=()=>p.waitForFunction(()=>!busy)
  const start=async()=>{
   assert.deepEqual(await p.evaluate(()=>window.bridge?.blocked||[]),[])
   await p.goto(url);await idle()
  }
  const timings=[]
  for(let i=0;i<3;i++){
   await start()
   timings.push(await p.evaluate(async()=>{
    // Dispatch to synchronous layout, excluding paint and the Playwright round trip.
    const time=()=>performance.now(),deadline=time()+15000
    const frame=()=>{
     if(time()>deadline)throw Error('Search did not settle')
     return new Promise(requestAnimationFrame)
    }
    const input=()=>document.querySelector('#globalSearch')
    const key=(target,key,ctrlKey=false)=>target.dispatchEvent(new KeyboardEvent('keydown',{key,ctrlKey,bubbles:true,cancelable:true}))
    const box=()=>document.querySelector('#matches')
    const flush=()=>box().getBoundingClientRect()
    const open=async()=>{
     const t=time()
     key(document.body,'k',true)
     while(!dialog.open||document.activeElement!==input())await frame()
     flush()
     const focused=time()-t
     while(!officialCatalog||!document.querySelector('#matches button'))await frame()
     flush()
     return [focused,time()-t]
    }
    const [coldFocus,coldFull]=await open()
    key(input(),'Escape')
    while(dialog.open||busy)await frame()
    const [hotFocus]=await open()
    const total=parseInt(document.querySelector('#findCount').textContent),buttons=box().querySelectorAll('button').length
    const typing=[]
    for(const value of ['a','e','力','温','a','']){
     await frame()
     const t=time()
     input().value=value;input().dispatchEvent(new Event('input',{bubbles:true}));flush()
     typing.push([value,time()-t,parseInt(document.querySelector('#findCount').textContent)])
    }
    await frame()
    const nav=[]
    for(let j=0;j<30;j++){
     const t=time()
     key(input(),'ArrowDown');flush()
     nav.push(time()-t)
    }
    return {total,buttons,coldFocus,coldFull,hotFocus,typing,nav,blocked:bridge.blocked}
   }))
  }
  const median=values=>Number(values.sort((a,b)=>a-b)[Math.floor(values.length/2)].toFixed(2))
  const metric=name=>median(timings.map(t=>t[name]))
  assert.deepEqual(timings.flatMap(t=>t.blocked),[])
  assert.deepEqual(errors,[])
  console.log(JSON.stringify({edge:browser.version(),before:!!before,delay,runs:timings.length,
   total:metric('total'),buttons:metric('buttons'),coldFocus:metric('coldFocus'),coldFull:metric('coldFull'),hotFocus:metric('hotFocus'),
   input:timings[0].typing.map(([q,,count],i)=>[q,median(timings.map(t=>t.typing[i][1])),count]),
   arrow:median(timings.flatMap(t=>t.nav)),thirtyArrows:median(timings.map(t=>t.nav.reduce((a,b)=>a+b,0)))}))
  if(before)return
  for(const t of timings){
   assert(t.total>5000&&t.buttons<=50)
   assert(t.coldFocus<t.coldFull-delay/2)
  }
  const open=async()=>{await p.keyboard.press('Control+k');await p.waitForSelector('dialog[open] #globalSearch:focus')}
  const close=async()=>{await p.keyboard.press('Escape');await idle()}
  const fill=text=>p.fill('#globalSearch',text)
  const choice=()=>p.locator('#matches .current')
  const count=()=>p.locator('#findCount').textContent()
  const press=key=>p.keyboard.press(key)
  const findTemp=()=>p.locator('#matches button').filter({hasText:'Forcite / 分子动力学'}).filter({has:p.locator('span').filter({hasText:/· Temperature$/})})

  // All rows, including the last, can be reached from the scrollbar. Test
  // actual positions and displayed names, not an internal window boundary.
  await fill('力');await fill('')
  const coverage=await p.evaluate(()=>{
   const box=$('#matches'),all=searchItems(),seen=new Set()
   const height=box.querySelector('button').offsetHeight,step=Math.floor(box.clientHeight/height)
   if(!(step>0&&Number.isFinite(step)))throw Error('No visible rows')
   for(let i=0;i<all.length;i+=step){
    box.scrollTop=i*height;box.dispatchEvent(new Event('scroll'))
    const view=box.getBoundingClientRect()
    for(const row of box.querySelectorAll('button')){
     const n=+row.dataset.index,r=row.getBoundingClientRect()
     if(r.bottom<=view.top||r.top>=view.bottom)continue
     if(row.firstElementChild.textContent!==all[n].name||row.lastElementChild.textContent!==all[n].section||
        Math.abs(r.top-view.top+box.scrollTop-height*n)>1)throw Error('Wrong row at '+n)
     seen.add(n)
    }
   }
   return seen.size
  })
  assert.equal(coverage,metric('total'))
  await press('ArrowUp')
  assert.match(await choice().textContent(),/最后一项/)
  await press('ArrowDown')
  assert.equal(await choice().getAttribute('data-index'),'0')
  await p.setViewportSize({width:760,height:540})
  await p.locator('#matches').evaluate(el=>{el.scrollTop=el.scrollHeight})
  const tail=p.locator('#matches button').filter({hasText:'最后一项'})
  await tail.waitFor()
  assert.match(await tail.getAttribute('title'),/最后一项/)
  assert(await tail.evaluate(b=>b.scrollWidth<=b.clientWidth&&b.closest('#matches').scrollWidth<=b.closest('#matches').clientWidth))
  await tail.click();await idle()
  assert.deepEqual(await p.evaluate(()=>[page,document.activeElement.id,$('#filter').value]),[6,'filter',keys.at(-1)])
  assert.equal(await p.locator('.libraryRow:visible').count(),1)

  // Changing the library or MS connection must not reuse the previous matches.
  await p.evaluate(()=>{
   keys=bridge.keys=['personal/新样本.xsd']
   env={available:true,compatibility:{version:'23.1'},support:{tasks:{Forcite:{Dynamics:{state:'available',missing:['Temperature']}}}}}
  })
  await open();await fill('最后一项')
  assert.equal(await p.locator('#matches button').count(),0)
  await press('Enter')
  await fill('新样本')
  assert.match(await choice().textContent(),/新样本/)
  await fill('Dynamics Temperature')
  const disabled=findTemp()
  assert.equal(await disabled.getAttribute('aria-disabled'),'true')
  const pos=await disabled.boundingBox()
  await p.mouse.click(pos.x+12,pos.y+12)
  assert.match(await count(),/23.1.*Temperature/)
  await press('Enter')
  assert(await p.isVisible('dialog[open] #globalSearch:focus'))
  assert.equal(await p.evaluate(()=>m.workflow.steps.length),0)
  await close()

  await p.evaluate(()=>{env.support.tasks.Forcite.Dynamics={state:'unsupported',reason:'此版本缺失'}})
  await open();await fill('分子动力学');await press('Enter')
  assert.match(await count(),/此版本缺失/)
  assert.equal(await p.evaluate(()=>m.workflow.steps.length),0)
  await close()
  await p.evaluate(()=>{env.support.tasks={}})
  await open();await fill('Dynamics Temperature')
  assert.match(await count(),/核实/)
  assert.equal(await findTemp().getAttribute('aria-disabled'),null)
  await close()

  // Keyboard composition must not navigate, confirm or close the dialog.
  await p.evaluate(()=>{env={available:false}})
  await open();await fill('分子')
  const composition=await p.evaluate(()=>{
   const el=$('#globalSearch'),active=()=>el.getAttribute('aria-activedescendant')
   const first=active()
   for(const key of ['ArrowDown','Enter','Escape'])el.dispatchEvent(new KeyboardEvent('keydown',{key,bubbles:true,isComposing:true}))
   return dialog.open&&first===active()
  })
  assert(composition)
  await fill('Dynamics Temperature')
  assert.equal(await findTemp().getAttribute('aria-disabled'),null)
  await findTemp().click();await idle()
  assert.deepEqual(await p.evaluate(()=>[page,m.workflow.steps.map(s=>s.module+'.'+s.task),document.activeElement.dataset.flowSetting]),[4,['Forcite.Dynamics'],'Temperature'])
  await open();await fill('RDF');await press('Enter');await idle()
  assert.deepEqual(await p.evaluate(()=>[page,analysisPage().analysis]),[8,'RDF'])

  // Resolve closed requests after reopening, both before and after the fresh
  // response. A failure leaves local navigation usable and reopening retries.
  await start()
  await p.evaluate(()=>{bridge.manual=true})
  await open();await fill('RDF')
  assert.match(await choice().textContent(),/RDF/)
  await close()
  await open();await fill('Dynamics Temperature')
  await p.evaluate(()=>bridge.pending[0].resolve(bridge.catalog))
  assert(await p.evaluate(()=>!officialCatalog&&$('#globalSearch').value==='Dynamics Temperature'&&!$('#matches button')))
  await p.evaluate(()=>bridge.pending[1].reject(Error('测试中断')))
  await p.waitForFunction(()=>$('#findCount').textContent.includes('测试中断'))
  await fill('RDF');await press('Enter');await idle()
  assert.equal(await p.evaluate(()=>page),8)
  await open();await close();await open()
  await fill('Dynamics Temperature')
  await p.evaluate(()=>bridge.pending[3].resolve(bridge.catalog))
  await findTemp().waitFor()
  await p.evaluate(()=>bridge.pending[2].resolve({}))
  assert(await p.evaluate(()=>officialCatalog===bridge.catalog&&document.activeElement.id==='globalSearch'))
  await close()

  // A late exact match must not change what Enter opens, even before the user
  // moves the default highlight with an arrow key.
  await start()
  await p.evaluate(()=>{bridge.manual=true})
  await open();await fill('密度')
  assert.match(await choice().textContent(),/分子装填/)
  await p.evaluate(()=>bridge.pending[0].resolve(bridge.catalog))
  await p.waitForFunction(()=>!!officialCatalog)
  assert.match(await choice().textContent(),/分子装填/)
  await press('Enter');await idle()
  assert.deepEqual(await p.evaluate(()=>[page,m.workflow.steps.length]),[3,0])

  // Keep the visible rows still when the local matches already scroll.
  // The next edit ranks the entire catalog normally.
  await start()
  await p.evaluate(()=>{
   bridge.manual=true
   keys=bridge.keys=Array.from({length:80},(_,i)=>'personal/测试样本'+i+'密度.xsd')
  })
  await open();await fill('密度')
  await p.locator('#matches').evaluate(el=>{el.scrollTop=1040})
  await p.waitForSelector('#matches [data-index="25"]')
  const visible=()=>p.evaluate(()=>{
   const box=$('#matches'),bounds=box.getBoundingClientRect()
   return [box.scrollTop,$('#matches .current').title,...[...box.querySelectorAll('button')].filter(b=>{
    const r=b.getBoundingClientRect()
    return r.top<bounds.bottom&&r.bottom>bounds.top
   }).map(b=>b.title)]
  })
  const stable=await visible(),oldCount=parseInt(await count())
  await p.evaluate(()=>bridge.pending[0].resolve(bridge.catalog))
  await p.waitForFunction(()=>!!officialCatalog)
  assert(parseInt(await count())>oldCount)
  assert.deepEqual(await visible(),stable)
  const fullCount=parseInt(await count())
  await fill('密');await fill('密度')
  assert.equal(parseInt(await count()),fullCount)
  assert.match(await choice().textContent(),/Forcite 分析/)
  assert.equal((await visible())[0],0)
  await close()

  // Keep an explicit keyboard choice when new results shift its index.
  await start()
  await p.evaluate(()=>{bridge.manual=true})
  await p.click('[data-op=search]')
  await press('ArrowUp')
  assert.match(await choice().textContent(),/最后一项/)
  await p.evaluate(()=>bridge.pending[0].resolve(bridge.catalog))
  await p.waitForFunction(()=>+$('.finder .current').dataset.index>5000)
  assert.match(await choice().textContent(),/最后一项/)
  await close()
  assert.deepEqual(await p.evaluate(()=>bridge.blocked),[])
  assert.deepEqual(errors,[])
  console.log('PASS',coverage,'reachable rows, click/keyboard focus, IME, MS compatibility, library refresh, delayed responses and retry')
 }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})

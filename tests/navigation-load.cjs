// Exercise the real click guard and navigation code without launching the app or running MS.
const {test}=require('node:test')
const assert=require('node:assert/strict')
const {readFileSync}=require('node:fs')
const path=require('node:path')
const vm=require('node:vm')
const flush=()=>new Promise(resolve=>setImmediate(resolve))

async function fixture(){
  const handlers={},requests=[],draws=[],timers=new Set(),errors=[]
  const wait={hidden:true},dialog={open:false,querySelector:q=>q==='#yes'?{}:null,showModal(){this.onclose()}},head={}
  const values={init:{keys:['initial'],definitions:{},prefs:{recent:[]}},environment:{available:true},chemStatus:{}}
  let startup=true,active=0,peak=0
  const invoke=async(cmd,{method,params})=>{
    if(cmd==='pick_file')return 'B.molp'
    assert.equal(cmd,'rpc')
    if(startup)return values[method]
    active++;peak=Math.max(peak,active)
    try{return await new Promise((resolve,reject)=>requests.push({method,params,resolve,reject}))}
    finally{active--}
  }
  const ctx=vm.createContext({
    document:{addEventListener:(k,f)=>handlers[k]=f,querySelectorAll:()=>[]},
    window:{addEventListener(){},__TAURI__:{core:{invoke}}},console:{error:e=>errors.push(e.message)},
    setTimeout:f=>{timers.add(f);return f},clearTimeout:f=>timers.delete(f),setInterval(){},
    $:q=>({'dialog':dialog,'.wait':wait,'header small':head}[q]),
    flowUI:{leave(){},isLocator:()=>false,attach:r=>draws.push('attached '+r.key)},
    draw:()=>draws.push(run('page===4&&workbenchLoading()?"loading":page')),bad:()=>'',hint:s=>s,
    esc:s=>s,bar:()=>'',officialTasks:{},base:s=>s.split('/').at(-1),nameOf:s=>s,flowParamError:()=>'',removedJob:()=>false
  })
  const run=src=>vm.runInContext(src,ctx)
  for(const f of ['journal','app'])run(readFileSync(path.join(__dirname,'../ui',f+'.js'),'utf8'))
  await flush()
  startup=false
  run('file="A.molp";m.name="A";m.input={key:"personal/input.xsd"}')
  const click=async op=>{handlers.click({target:{closest:()=>({dataset:{op},closest:()=>({dataset:{libraryKey:'initial'}})})}});await flush()}
  const take=name=>{
    const i=requests.findIndex(r=>r.method===name)
    assert.notEqual(i,-1,'expected '+name+', pending '+requests.map(x=>x.method).join(','))
    return requests.splice(i,1)[0]
  }
  const finish=async(name,data)=>{take(name).resolve(data);await flush()}
  return {click,take,finish,run,draws,errors,wait,timers,requests,peak:()=>peak}
}

test('cold workbench navigation paints immediately, loads catalog and history together, and does not cover navigation',async()=>{
  const f=await fixture()
  await f.click('workbench')
  assert.equal(f.draws.at(-1),'loading')
  assert.deepEqual(f.requests.map(r=>r.method).sort(),['history','officialCatalog'])
  for(const timer of f.timers)timer()
  assert.equal(f.wait.hidden,true)
  await f.click('goto:4')
  assert.equal(f.requests.length,2)
  await f.finish('history',[{id:'already-submitted'}])
  await f.finish('officialCatalog',{Forcite:{}})
  assert.equal(f.draws.at(-1),4)
  assert.equal(f.run('busy'),false)
  assert.equal(f.run('projectRuns[0].id'),'already-submitted')
  await f.finish('init',{keys:['refreshed'],prefs:{},definitions:{}})
  await f.finish('inspect',[{key:'personal/input.xsd',atoms:7}])
  assert.equal(f.run('info[m.input.key].atoms'),7)
  assert.equal(f.run('keys[0]'),'refreshed')
  assert.equal(f.peak(),2)
  assert.deepEqual(f.errors,[])
})

test('rapid navigation drops superseded reads and only the latest project history can reach the editor',async()=>{
  const f=await fixture()
  await f.click('goto:4')
  const old=f.take('history'),catalog=f.take('officialCatalog')
  for(let i=0;i<6;i++){
    await f.click('goto:2')
    assert.equal(f.run('page'),2)
    await f.click('goto:4')
  }
  assert.equal(f.peak(),2)
  catalog.resolve({Forcite:{}})
  await flush()
  old.resolve([{id:'old'}])
  await flush()
  assert.equal(f.run('projectRuns.length'),0)
  assert.equal(f.run('busy'),true)
  if(f.requests.some(r=>r.method==='officialCatalog'))await f.finish('officialCatalog',{Forcite:{}})
  await f.finish('history',[{id:'latest'}])
  assert.equal(f.run('projectRuns[0].id'),'latest')
  assert.equal(f.run('busy'),false)
  assert.equal(f.peak(),2)
  assert.deepEqual(f.errors,[])
})

test('opening another project discards late history and late library responses',async()=>{
  const f=await fixture()
  f.run('officialCatalog={Forcite:{}}')
  await f.click('goto:4')
  const old=f.take('history'),library=f.take('init')
  await f.click('open')
  await f.finish('open',{file:'B.molp',revision:'b',project:f.run('({...blank(),name:"B"})')})
  await f.finish('init',{keys:['B'],prefs:{},definitions:{}})
  assert.equal(f.run('page'),0)
  const count=f.draws.length
  old.reject(Error('stale history'))
  library.resolve({keys:['old'],prefs:{},definitions:{}})
  await flush()
  assert.equal(f.draws.length,count)
  assert.equal(f.run('m.name'),'B')
  assert.equal(f.run('keys[0]'),'B')
  assert.equal(f.run('historyError'),'')
  assert.equal(f.requests.length,0)
  assert.deepEqual(f.errors,[])
})

test('warm entry with no saved file skips the placeholder and never overwrites a later refresh',async()=>{
  const f=await fixture()
  f.run('officialCatalog={Forcite:{}}; file=""')
  await f.click('goto:4')
  assert.equal(f.draws.includes('loading'),false)
  assert.equal(f.draws.at(-1),4)
  assert.equal(f.run('busy'),false)
  const init=f.take('init')
  assert.equal(f.requests.length,0)
  assert.deepEqual([...init.params.keys],['personal/input.xsd'])
  await f.click('goto:6')
  await f.finish('init',{keys:['new'],prefs:{},definitions:{},items:[{key:'personal/input.xsd',atoms:11}]})
  init.resolve({keys:['stale'],prefs:{},definitions:{},items:[{key:'personal/input.xsd',atoms:2}]})
  await flush()
  assert.equal(f.run('page'),6)
  assert.equal(f.requests.length,0)
  assert.equal(f.run('keys[0]'),'new')
  assert.equal(f.run('info[m.input.key].atoms'),11)
})

test('a dependent use action waits for all reads, with no navigation bypass while it is active',async()=>{
  const f=await fixture()
  await f.click('input:0')
  await f.finish('inspect',[{key:'initial',hash:'abc'}])
  await f.click('goto:2')
  assert.equal(f.run('page'),0)
  await f.finish('officialCatalog',{Forcite:{}})
  await f.finish('history',[])
  assert.equal(f.draws.some(x=>typeof x==='string'&&x.startsWith('attached')),false)
  await f.finish('init',{keys:['initial'],prefs:{},definitions:{}})
  await f.finish('inspect',[{key:'initial',hash:'abc'}])
  assert.deepEqual(f.draws.slice(-2),[4,'attached initial'])
  assert.equal(f.run('busy'),false)
})

test('only a newer navigation can interrupt pending page reads, not a stale completion',async()=>{
  const f=await fixture()
  await f.click('goto:4')
  await f.click('goto:6')
  await f.finish('officialCatalog',{Forcite:{}})
  await f.finish('history',[{id:'stale'}])
  assert.equal(f.run('busy'),true)
  await f.click('save')
  assert.deepEqual(f.requests.map(r=>r.method),['init'])
  await f.click('goto:2')
  assert.equal(f.run('page'),2)
  assert.equal(f.run('busy'),false)
  await f.finish('init',{keys:['stale'],prefs:{},definitions:{}})
  assert.equal(f.run('page'),2)
  assert.equal(f.run('keys[0]'),'initial')
  assert.equal(f.requests.length,0)
  assert.equal(f.run('projectRuns.length'),0)
})

test('catalog errors restore the old page and permit a new attempt',async()=>{
  const f=await fixture()
  await f.click('goto:4')
  f.take('officialCatalog').reject(Error('catalog unavailable'))
  await flush()
  assert.deepEqual(f.errors,['catalog unavailable'])
  assert.equal(f.run('busy'),false)
  assert.equal(f.run('page'),0)
  assert.equal(f.run('workbenchLoading()'),false)
  await f.finish('history',[])
  await f.click('goto:4')
  await f.finish('officialCatalog',{Forcite:{}})
  await f.finish('history',[])
  assert.equal(f.draws.at(-1),4)
})

test('history failure is visible, and real workflow submission rechecks submitted IDs while rejecting duplicate clicks',async()=>{
  const f=await fixture()
  f.run(readFileSync(path.join(__dirname,'../ui/workbench.js'),'utf8'))
  f.run('m.workflow.steps=[{id:"step1",module:"Forcite",task:"Energy",source:{path:"C:/fixture/a.xsd"},settings:{}}]')
  await f.click('goto:4')
  f.take('history').reject(Error('history unavailable'))
  await f.finish('officialCatalog',{Forcite:{Energy:{input:'structure',structure:true,settings:{}}}})
  assert.equal(f.run('historyError'),'history unavailable')
  assert.equal(f.run('flowUI.ensure().length'),1)
  await f.click('wf:run')
  assert.deepEqual(f.errors,[])
  await f.click('wf:run')
  await f.click('goto:0')
  assert.equal(f.run('page'),4)
  assert.equal(f.requests.filter(r=>r.method==='history').length,1)
  await f.finish('history',[{id:'queued',kind:'workflow',status:'queued',parameters:{tasks:[{id:'step1'}]}}])
  assert.equal(f.run('historyError'),'')
  assert.equal(f.run('flowUI.ensure().length'),0)
  assert.match(f.errors[0],/请添加待运行步骤/)
  assert.equal(f.requests.some(r=>['preflight','submit'].includes(r.method)),false)
  assert.equal(f.run('busy'),false)
})

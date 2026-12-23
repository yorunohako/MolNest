import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import {join} from 'node:path'
import {execFileSync} from 'node:child_process'

const server=join(import.meta.dirname,'../runtime/server.mjs')
const xsd='<XSD><Atom3d Components="O" FormalCharge="0"/></XSD>'
function setup(t){
 const tmp=fs.mkdtempDisposableSync(join(os.tmpdir(),'mn-snapshot-'))
 t.after(()=>tmp.remove())
 const root=tmp.path,data=join(root,'MolNest'),library=join(data,'Library'),file=join(root,'示例.molp')
 fs.mkdirSync(library,{recursive:true})
 fs.writeFileSync(file,'{}')
 const cfg=join(data,'preferences.json'),prefs=JSON.stringify({library,installRoot:'',recent:[file]})
 fs.writeFileSync(cfg,prefs)
 const rpc=(method,params={})=>{
   const reply=JSON.parse(execFileSync(process.execPath,[server],{
     input:JSON.stringify({method,params}),encoding:'utf8',windowsHide:true,timeout:12000,
     env:{...process.env,LOCALAPPDATA:root,MS_INSTALL_ROOT:join(root,'none'),MS_MCP_WORK_ROOT:root}
   }))
   if(!reply.ok)throw Error(reply.error)
   return reply.data
 }
 return {root,data,library,file,cfg,prefs,rpc}
}

test('init preserves library fields and inspects distinct references within the selected project',t=>{
 const {root,library,file,cfg,prefs,rpc}=setup(t)
 const projectLibrary=join(root,'项目库'),space={file,project:{projectLibrary}}
 fs.mkdirSync(projectLibrary)
 fs.writeFileSync(join(projectLibrary,'样品.xsd'),xsd)
 fs.writeFileSync(join(library,'样品.xsd'),xsd.replace('"O"','"N"'))
 const keys=['project/样品.xsd','builtin/HOH.xsd','project/样品.xsd','personal/样品.xsd','project/缺失.xsd','project/../样品.xsd']
 const initial=rpc('init',{space}),batch=rpc('init',{space,keys})
 assert.equal(initial.queueSnapshot,true)
 assert.deepEqual(initial.items,[])
 assert.deepEqual(batch,{...initial,items:rpc('inspect',{keys,space})})
 assert.deepEqual(batch.items.map(i=>i.key),[...new Set(keys)])
 assert.deepEqual(batch.items.slice(0,3).map(i=>i.atoms),[1,3,1])
 assert.notEqual(batch.items[0].hash,batch.items[2].hash)
 assert.ok(batch.items[3].error&&batch.items[4].error)
 assert.deepEqual(batch.prefs.recent,[file])
 assert.ok(batch.definitions&&batch.keys.includes(keys[0])&&batch.keys.includes(keys[3]))
 const other=rpc('init',{keys:[keys[0]]})
 assert.ok(!other.keys.includes(keys[0])&&other.items[0].error)
 fs.renameSync(projectLibrary,join(root,'offline'))
 const offline=rpc('init',{space,keys})
 assert.ok(offline.libraryIssue&&offline.items[0].error)
 assert.deepEqual(offline.items[1],batch.items[1])
 assert.throws(()=>rpc('init',{keys:'builtin/HOH.xsd'}))
 assert.equal(fs.readFileSync(cfg,'utf8'),prefs)
})

test('queueSnapshot reports the same outputs and limits as the read APIs and cannot dispatch actions',t=>{
 const {root,data,rpc}=setup(t)
 const compute=join(data,'compute'),jobDir=join(root,'packed'),outputDocument=join(jobDir,'packed.xsd')
 const empty=rpc('queueSnapshot')
 assert.deepEqual(empty.jobs,[])
 assert.equal(empty.info.waiting,0)
 assert.equal(fs.existsSync(compute),false)
 fs.mkdirSync(jobDir)
 fs.writeFileSync(outputDocument,xsd)
 const done='a'.repeat(16),pending='b'.repeat(16),blocked='c'.repeat(16)
 function record(id,status,extra={}){
   const dir=join(compute,id)
   fs.mkdirSync(dir,{recursive:true})
   fs.writeFileSync(join(dir,'status.json'),JSON.stringify({id,status,submittedAt:'2026-01-01T00:00:00Z',...extra}))
 }
 record(done,'completed',{kind:'pack',jobDir,outputDocument})
 record(pending,'queued',{cores:1})
 record(blocked,'unknown')
 fs.writeFileSync(join(compute,'queue.json'),JSON.stringify({maxCores:1,order:[pending]}))
 const jobs=rpc('jobs'),info=rpc('queue',{action:'info'})
 const snapshot=rpc('queueSnapshot',{action:'cancel',id:pending})
 assert.deepEqual(snapshot.jobs,jobs)
 assert.equal(snapshot.jobs.find(j=>j.id===done).modelDocument,outputDocument)
 assert.equal(snapshot.jobs.find(j=>j.id===pending).queuePosition,1)
 assert.deepEqual(snapshot.info,{...info,freeMemory:snapshot.info.freeMemory})
 assert.equal(typeof snapshot.info.freeMemory,'string')
 assert.equal(snapshot.info.maxCores,1)
 assert.equal(snapshot.info.waiting,1)
 assert.equal(snapshot.info.blocked,blocked)
 assert.equal(fs.existsSync(join(compute,'scheduler.sqlite')),false)
 assert.deepEqual(rpc('jobs'),jobs)
 record(pending,'cancelled')
 const changed=rpc('queueSnapshot')
 assert.equal(changed.info.waiting,0)
 assert.equal(changed.jobs.find(j=>j.id===pending).status,'cancelled')
})

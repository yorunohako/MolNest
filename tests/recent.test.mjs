// Run each request as a cold start under a private profile. No user files or MS.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import {execFileSync} from 'node:child_process'
const runtime=path.resolve(import.meta.dirname,'../runtime/server.mjs')
test('init and recent only show accessible project files in recent order; reads do not erase unavailable entries',t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'mn-recent-'))
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}))
 const cfg=path.join(root,'MolNest','preferences.json')
 const library=path.join(root,'Library')
 fs.mkdirSync(path.dirname(cfg))
 fs.mkdirSync(library)
 const f=name=>path.join(root,name)
 const first=f('样例.molp'),next=f('另一个.MOLP'),disk=f('removable')
 fs.mkdirSync(disk)
 const portable=path.join(disk,'测试.molp')
 for(const p of [first,next,portable,f('not-a-project.txt')])fs.writeFileSync(p,'{}')
 fs.mkdirSync(f('directory.molp'))
 const snapshot=JSON.stringify({library,installRoot:'',recent:[first,f('directory.molp'),next,portable,f('not-a-project.txt'),null]})
 fs.writeFileSync(cfg,snapshot)
 function rpc(method){
  const out=JSON.parse(execFileSync(process.execPath,[runtime],{
   env:{...process.env,LOCALAPPDATA:root},windowsHide:true,
   input:JSON.stringify({method,params:{}}),encoding:'utf8',timeout:12000
  }))
  assert.equal(out.ok,true,out.error)
  return method==='init'?out.data.prefs.recent:out.data
 }
 assert.deepEqual(rpc('init'),[first,next,portable])
 fs.unlinkSync(first)
 fs.renameSync(next,f('renamed.molp'))
 assert.deepEqual(rpc('init'),[portable])
 fs.renameSync(disk,f('offline'))
 assert.deepEqual(rpc('recent'),[])
 assert.deepEqual(rpc('init'),[])
 fs.renameSync(f('offline'),disk)
 assert.deepEqual(rpc('recent'),[portable])
 assert.equal(fs.readFileSync(cfg,'utf8'),snapshot)
 assert.equal(fs.readFileSync(f('renamed.molp'),'utf8'),'{}')
})
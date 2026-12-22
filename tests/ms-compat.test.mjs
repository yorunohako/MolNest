import {test} from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {execFileSync} from 'node:child_process'
import {msCompatibility} from '../runtime/msCompatibility.mjs'

function fixture(t){
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'molnest-ms-compat-'))
  t.after(()=>{
    if(path.dirname(root)===path.resolve(os.tmpdir())&&path.basename(root).startsWith('molnest-ms-compat-'))
      fs.rmSync(root,{recursive:true,force:true,maxRetries:3})
  })
  return root
}
const unknown={version:'',level:'unknown',source:'unknown'}

test('version resource overrides the directory, and a failed read falls back to its name',t=>{
  const dir=path.join(fixture(t),"用户's MS",'Materials Studio 23.1')
  fs.mkdirSync(dir,{recursive:true})
  let inspected
  assert.deepEqual(msCompatibility(dir,exe=>{inspected=exe;return '20.1'}),
    {version:'20.1',level:'other',source:'MatStudio.exe'})
  assert.equal(inspected,path.join(dir,'bin','MatStudio.exe'))
  assert.deepEqual(msCompatibility(dir,()=>{throw Error('metadata unavailable')}),
    {version:'23.1',level:'reference',source:'directory'})
  assert.deepEqual(msCompatibility(dir,()=>'23.10'),{version:'23.10',level:'other',source:'MatStudio.exe'})
})

test('only a versioned MS installation directory is a version hint',t=>{
  const root=fixture(t)
  for(const [name,version] of [['Materials Studio 2020','2020'],['Materials Studio 20.1','20.1'],
    ['MS2020','2020'],['BIOVIA Materials Studio 23.1','23.1'],['Materials Studio 2023','2023'],
    ['Materials Studio 23.10','23.10'],['Materials Studio',''],['custom 23.1',''],['Materials Studio 23.1-copy','']]){
    const dir=path.join(root,'Materials Studio 23.1',name)
    fs.mkdirSync(dir,{recursive:true})
    assert.deepEqual(msCompatibility(dir+path.sep),version?
      {version,level:version==='23.1'?'reference':'other',source:'directory'}:unknown,name)
  }
  assert.deepEqual(msCompatibility(''),unknown)
  assert.deepEqual(msCompatibility(path.join(root,'missing','Materials Studio 23.1')),unknown)
})

function rpc(root,installRoot,method){
  const out=execFileSync(process.execPath,[path.resolve(import.meta.dirname,'../runtime/server.mjs')],{
    env:{...process.env,LOCALAPPDATA:root,MS_INSTALL_ROOT:installRoot},
    input:JSON.stringify({method}),encoding:'utf8',windowsHide:true,timeout:25000
  })
  const response=JSON.parse(out)
  assert.equal(response.ok,true,response.error)
  return response.data
}

test('offline environment and MCP status expose the same version without starting MS',t=>{
  const root=fixture(t)
  const installRoot=path.join(root,'Materials Studio 2020')
  const bin=path.join(installRoot,'etc/Scripting/bin')
  fs.mkdirSync(bin,{recursive:true})
  const marker=path.join(root,'runner-started')
  fs.writeFileSync(path.join(bin,'RunMatScript.bat'),'@echo unexpected >"'+marker+'"\r\nexit /b 1\r\n')
  const env=rpc(root,installRoot,'environment')
  assert.equal(env.available,true)
  assert.deepEqual(env.compatibility,{version:'2020',level:'other',source:'directory'})
  const connected=rpc(root,installRoot,'connect')
  assert.equal(connected.available,true,connected.error)
  assert.equal(connected.mcp,true)
  assert.equal(connected.installRoot,installRoot)
  assert.deepEqual(connected.compatibility,env.compatibility)
  assert.equal(fs.existsSync(marker),false)
})

test('a runner on a custom path does not imply a known version, even if connect fails',t=>{
  const root=fixture(t)
  const installRoot=path.join(root,'custom')
  const bin=path.join(installRoot,'etc/Scripting/bin')
  fs.mkdirSync(bin,{recursive:true})
  const missing=rpc(root,installRoot,'environment')
  assert.equal(missing.available,false)
  assert.match(missing.error,/RunMatScript/)
  assert.deepEqual(missing.compatibility,unknown)
  fs.writeFileSync(path.join(bin,'RunMatScript.bat'),'')
  const env=rpc(root,installRoot,'environment')
  assert.equal(env.available,true)
  assert.deepEqual(env.compatibility,unknown)
  fs.writeFileSync(path.join(root,'MolNest','connection'),'blocked')
  const failed=rpc(root,installRoot,'connect')
  assert.equal(failed.available,false)
  assert.equal(failed.mcp,false)
  assert.ok(failed.error)
  assert.deepEqual(failed.compatibility,unknown)
})

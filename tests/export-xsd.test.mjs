import {test} from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {tmpdir} from 'node:os'
import {join,dirname,basename} from 'node:path'
import {spawnSync} from 'node:child_process'

function fixture(t){
 const root=fs.mkdtempSync(join(tmpdir(),'MN Export-'))
 t.after(()=>{
   if(dirname(root)===tmpdir()&&basename(root).startsWith('MN Export-'))
     fs.rmSync(root,{recursive:true,force:true,maxRetries:3})
 })
 function rpc(method,params){
   const proc=spawnSync(process.execPath,[join(import.meta.dirname,'../runtime/server.mjs')],{
     env:{...process.env,LOCALAPPDATA:root},input:JSON.stringify({method,params}),encoding:'utf8',
     windowsHide:true,timeout:15000,
   })
   assert.equal(proc.status,0,String(proc.error||proc.stderr))
   const reply=JSON.parse(proc.stdout)
   if(!reply.ok)throw Error(reply.error)
   return reply.data
 }
 const original=join(import.meta.dirname,'../runtime/builtin/HOH.xsd')
 const {key,hash}=rpc('import',{name:'中文组分',inputPath:original})
 const source=join(root,'MolNest','Library','中文组分.xsd')
 return {root,rpc,source,params:{dir:root,key,hash,name:'Sample_1-A'}}
}

test('exportXsd preserves all bytes into an existing ASCII path and never replaces a destination',t=>{
 const {rpc,params,source,root}=fixture(t)
 const bytes=fs.readFileSync(source)
 const result=rpc('exportXsd',params)
 assert.deepEqual(result,{file:join(fs.realpathSync.native(root),'Sample_1-A.xsd')})
 assert.deepEqual(fs.readFileSync(result.file),bytes)
 fs.writeFileSync(result.file,'untouched')
 assert.throws(()=>rpc('exportXsd',params),/已存在/)
 assert.equal(fs.readFileSync(result.file,'utf8'),'untouched')
 assert.deepEqual(fs.readFileSync(source),bytes)
 const [builtin]=rpc('inspect',{keys:['builtin/HOH.xsd']})
 const copy=rpc('exportXsd',{...params,...builtin,name:'Water'})
 assert.deepEqual(fs.readFileSync(copy.file),bytes)
})

test('exportXsd rejects stale library content, invalid names, nonlocal and non-ASCII real paths',t=>{
 const {rpc,params,source,root}=fixture(t)
 const chinese=join(root,'中文目录'),alias=join(root,'Alias')
 fs.mkdirSync(chinese)
 fs.symlinkSync(chinese,alias,'junction')
 const exportWith=patch=>rpc('exportXsd',{...params,...patch})
 for(const dir of [chinese,alias,'relative',String.raw`\\server\share`,join(root,'missing')])
   assert.throws(()=>exportWith({dir}),/路径|文件夹/)
 for(const name of ['中文','A B','A.xsd','../B','C:bad','CON','NUL',''])
   assert.throws(()=>exportWith({name}),/文件名/)
 fs.appendFileSync(source,'\n')
 assert.throws(()=>exportWith({}),/内容已变化/)
 assert.deepEqual(fs.readdirSync(chinese),[])
 assert.equal(fs.existsSync(join(root,params.name+'.xsd')),false)
})


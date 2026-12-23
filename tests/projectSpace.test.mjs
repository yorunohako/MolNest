import {test} from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import {expandProject,compactProject,getProjectSpace,projectKeys,resolveProjectKey,createProjectLibrary,importProjectXsd} from '../runtime/projectSpace.mjs'

const xsd='<XSD><Atom3d Components="O" FormalCharge="0"/></XSD>'
const {join,dirname}=path
function setup(t){
 const dir=fs.mkdtempSync(join(os.tmpdir(),'molnest-project-'))
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}))
 const root=join(dir,'Study'), file=join(root,'Projects','sample.molp')
 const library=join(root,'Library'),external=join(dir,'External')
 fs.mkdirSync(dirname(file),{recursive:true})
 fs.mkdirSync(external)
 fs.writeFileSync(file,'{}')
 const src=join(external,'水.xsd')
 fs.writeFileSync(src,xsd)
 return {dir,root,file,library,external,src}
}

test('portable projects preserve references, identity and keys after a whole-folder copy',t=>{
 const {dir,root,file,library,src}=setup(t)
 const projectId='00000000-0000-4000-8000-000000000003'
 const model=home=>{
  const library=join(home,'Library')
  const dir=join(home,'Raw','a'),path=join(dir,'traj.xtd'),file=join(library,'水.xsd')
  const key='project/水.xsd'
  return {projectId,goal:'./notes',projectRoot:home,projectLibrary:library,outputRoot:join(home,'Results'),
   restraints:{source:file,hash:'hash'},components:[{key}],input:{key:'personal/a.xsd'},
   workflow:{steps:[{source:{path,trajectoryStamp:[{size:1}]},guests:[{inputDocument:key},{inputDocument:file}]},
   {source:{key:'result/0123456789abcdef/traj.xtd'}},{source:{step:'item1'}},{source:null}]},
   official:{inputDocument:src,components:[{inputDocument:file}]},
   research:{wet:{source:src,water:file},trajectory:{source:path,selection:'../Library'}},
   trajectoryPlan:{items:[{path,groupA:'Water'}]},segments:{segments:[{path}]},
   archive:{roots:[join(home,'Raw'),dirname(src)],records:[{dir,files:[{path,hash:'same'}]}]}}
 }
 const m=model(root)
 assert.equal(createProjectLibrary(m,file).library,library)
 importProjectXsd(m,file,src)
 const disk=compactProject(m,file)
 assert.equal(disk.projectRoot,'..')
 assert.equal(disk.projectLibrary,'../Library')
 assert.equal(disk.workflow.steps[0].source.path,'../Raw/a/traj.xtd')
 assert.equal(disk.official.inputDocument,src)
 assert.equal(disk.archive.roots[1],dirname(src))
 assert.equal(disk.archive.records[0].files[0].path,'../Raw/a/traj.xtd')
 assert.deepEqual(m,model(root))
 fs.writeFileSync(file,JSON.stringify(disk))
 const copy=join(dir,'Copy'),copyFile=join(copy,'Projects','sample.molp')
 fs.cpSync(root,copy,{recursive:true})
 const loaded=expandProject(JSON.parse(fs.readFileSync(copyFile)),copyFile)
 assert.deepEqual(loaded,model(copy))
 assert.equal(resolveProjectKey(loaded,copyFile,'project/水.xsd'),join(copy,'Library','水.xsd'))
 assert.deepEqual(compactProject(loaded,copyFile),disk)
})

test('legacy defaults create nothing, and a path beginning with project/ stays distinct from a key',t=>{
 const {file,src}=setup(t)
 const local=join(dirname(file),'project','foo.xsd')
 const old={research:{trajectory:{source:src}},workflow:{steps:[{guests:[
  {inputDocument:'personal/key.xsd'},{inputDocument:'builtin/key.xsd'},{inputDocument:local}
 ]}]}}
 assert.deepEqual(expandProject(old,file),old)
 const disk=compactProject(old,file)
 assert.equal(disk.workflow.steps[0].guests[2].inputDocument,'./project/foo.xsd')
 assert.deepEqual(expandProject(disk,file),old)
 assert.deepEqual(getProjectSpace(old,file),{root:dirname(file),library:'',keys:[],readOnly:false})
 assert.equal(fs.existsSync(join(dirname(file),'Library')),false)
 assert.throws(()=>importProjectXsd(old,file,src),/启用/)
 assert.equal(createProjectLibrary(old,file).library,join(dirname(file),'Library'))
})

test('project imports validate XSD, reuse only explicit folders and never overwrite an existing file',t=>{
 const {root,file,library,src,external}=setup(t)
 const m={projectRoot:root,projectLibrary:library}
 assert.throws(()=>projectKeys(m,file),/找不到/)
 assert.equal(fs.existsSync(library),false)
 assert.deepEqual(createProjectLibrary(m,file),{root,library,keys:[],readOnly:false})
 fs.mkdirSync(join(library,'set'))
 fs.writeFileSync(join(library,'set','a.XSD'),xsd)
 fs.writeFileSync(join(library,'set','info.txt'),'metadata')
 const key=importProjectXsd(m,file,src,'sample')
 assert.equal(key,'project/sample.xsd')
 assert.deepEqual(createProjectLibrary(m,file).keys,[key,'project/set/a.XSD'])
 assert.equal(resolveProjectKey(m,file,'project/set/a.XSD'),join(library,'set','a.XSD'))
 fs.writeFileSync(src,xsd.replace('"O"','"N"'))
 assert.throws(()=>importProjectXsd(m,file,src,'sample'),/同名/)
 assert.equal(fs.readFileSync(resolveProjectKey(m,file,key),'utf8'),xsd)
 const bad=join(external,'invalid.xsd')
 fs.writeFileSync(bad,'not an XSD')
 assert.throws(()=>importProjectXsd(m,file,bad),/XSD/)
 assert.throws(()=>importProjectXsd(m,file,file),/XSD/)
 for(const name of ['..','../x','x/y','a\\b','NUL.xsd','stream:alt','C:x','dot.','foo ']){
  assert.throws(()=>importProjectXsd(m,file,src,name))
 }
 assert.deepEqual(projectKeys(m,file),[key,'project/set/a.XSD'])
})

test('save as outside original root keeps original absolute inputs readable but library read only',t=>{
 const {root,file,library,src,external}=setup(t)
 const m={projectRoot:root,projectLibrary:library,restraints:{source:join(library,'水.xsd')}}
 createProjectLibrary(m,file)
 const key=importProjectXsd(m,file,src)
 const to=join(external,'copy.molp')
 assert.throws(()=>compactProject(m,to),/根目录/)
 const disk=compactProject(m,to,{fork:true})
 assert.equal(disk.projectRoot,'.')
 assert.equal(disk.projectLibrary,library)
 assert.equal(disk.restraints.source,m.restraints.source)
 const fork=expandProject(disk,to)
 assert.equal(getProjectSpace(fork,to).readOnly,true)
 assert.equal(resolveProjectKey(fork,to,key),m.restraints.source)
 assert.throws(()=>importProjectXsd(fork,to,src,'new'),/只读/)
 assert.deepEqual(projectKeys(m,file),[key])
})

test('reject out-of-root relative paths, invalid roots, aliases and traversal keys',t=>{
 const {root,file,library,src,external}=setup(t)
 const m={projectRoot:root,projectLibrary:library}
 createProjectLibrary(m,file)
 assert.throws(()=>expandProject({...m,projectRoot:external},file),/根目录/)
 assert.throws(()=>expandProject({...m,projectRoot:path.parse(file).root},file),/磁盘/)
 for(const invalid of [
  {projectLibrary:'../../External'},{restraints:{source:'../../External/水.xsd'}},
  {archive:{roots:['../../External']}},{archive:{records:[{files:[{path:'../../External/x.xsd'}]}]}},
  {segments:{segments:[{path:'../../External/x.xtd'}]}},{workflow:{steps:[{source:{path:'../../x.xsd'}}]}},
  {workflow:{steps:[{guests:[{inputDocument:'../../x.xsd'}]}]}},{research:{wet:{water:'../../water.xsd'}}},
  {outputRoot:'../..'},{outputRoot:'.. /.../x'},{outputRoot:'C:relative'},{outputRoot:'./file.xsd:stream'}
 ])assert.throws(()=>expandProject({...m,...invalid},file))
 if(process.platform==='win32'){
  for(const path of ['\\\\server\\share\\a','\\\\?\\C:\\here','\\rooted','//server/path']){
   assert.throws(()=>expandProject({...m,projectLibrary:path},file))
  }
  const drive=file[0].toUpperCase()==='Q'?'R':'Q'
  assert.throws(()=>expandProject({...m,projectRoot:drive+':\\other'},file))
 }
 for(const key of ['project/../a.xsd','project/a\\b.xsd','project//a.xsd','project/c:x.xsd','personal/a.xsd','project/a.xtd']){
  assert.throws(()=>resolveProjectKey(m,file,key),/无效/)
 }
 assert.throws(()=>resolveProjectKey(m,file,'project/unavailable.xsd'),/缺失/)
 assert.equal(fs.readFileSync(src,'utf8'),xsd)
})

test('directory junctions are not followed when importing, enumerating or decoding references',t=>{
 const {root,file,library,src,external}=setup(t)
 const m={projectRoot:root,projectLibrary:library}
 fs.symlinkSync(external,library,'junction')
 assert.throws(()=>createProjectLibrary(m,file),/链接|联接/)
 assert.throws(()=>importProjectXsd(m,file,src,'bad'),/链接|联接/)
 assert.throws(()=>expandProject({projectRoot:'..',outputRoot:'../Library/child'},file),/链接|联接/)
 const dir=join(root,'Safe')
 fs.mkdirSync(dir)
 fs.symlinkSync(external,join(dir,'alias'),'junction')
 const safe={...m,projectLibrary:dir}
 assert.deepEqual(projectKeys(safe,file),[])
 assert.throws(()=>resolveProjectKey(safe,file,'project/alias/水.xsd'),/链接|联接/)
 assert.throws(()=>importProjectXsd(safe,file,join(library,'水.xsd')),/链接|联接/)
 assert.deepEqual(fs.readdirSync(external),['水.xsd'])
})

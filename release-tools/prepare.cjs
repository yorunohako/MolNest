const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const {join}=path, from=path.resolve(process.argv[2],'runtime'),dist=path.resolve(process.argv[3])
assert(fs.existsSync(join(dist,'MolNest.exe')))
assert(!fs.existsSync(join(dist,'src-tauri')))
assert(!fs.existsSync(join(dist,'runtime')))
const version=JSON.parse(fs.readFileSync(join(from,'../src-tauri/tauri.conf.json'),'utf8')).version
const privateMarkers=[process.env.USERPROFILE,path.dirname(from),require('node:os').hostname()].filter(x=>x&&x.length>=5)
const needles=[...new Set(privateMarkers.flatMap(x=>[x,x.replaceAll('\\','/'),x.replaceAll('\\','\\\\')]))].flatMap(x=>[Buffer.from(x),Buffer.from(x,'utf16le')])
function screen(file) {
 const b=fs.readFileSync(file)
 assert(!needles.some(s=>b.includes(s)),'文件含本机目录或设备名称，已停止打包 '+path.relative(dist,file))
}
screen(join(dist,'MolNest.exe'))
const top=new Set(('capacity.mjs calcium.mjs contacts.mjs recipeGroups.mjs externalArchive.mjs projectSpace.mjs segments.mjs segmentWorker.mjs trjReader.mjs xtdTopology.mjs chem.mjs chem.py compute.mjs flowEngine.mjs flowRequest.mjs forceSummary.mjs history.mjs liveProgress.mjs peek.mjs msCompatibility.mjs msHelpCheck.mjs Node-LICENSE node.exe official.mjs outputs.mjs preflight.mjs queue.mjs research.mjs server.mjs verification.mjs workdir.mjs').split(' '))
const mcp=new Set(('adsorption.js castepConvergence.js config.js forcecheck.js guiScripts.js index.js materialsScript.js observations.js official.js official.json packing.js packingOptions.js remoteCastep.js restraints.js state.js trajectory.js trajectoryGroups.js wetting.js').split(' '))
const files=new Set([...top,...Array.from(mcp,x=>'MS-MCP/src/'+x),'MS-MCP/LICENSE','builtin/CAL.xsd','builtin/SOD.xsd','builtin/HOH.xsd'])
function add(dir,filter){
 for(const item of fs.readdirSync(join(from,dir),{withFileTypes:true})){
  const f=dir+'/'+item.name
  assert(!item.isSymbolicLink(),f)
  if(!filter(f,item))continue
  if(item.isDirectory())add(f,filter)
  else if(item.isFile())files.add(f)
 }
}
add('MS-MCP/node_modules',(f,item)=>{
 if(/\/(?:\.bin|\.github|examples?|fixtures|tests?|__tests__|benchmarks?|docs?|coverage)(?:\/|$)/i.test(f))return false
 if(item.name.startsWith('.'))return false
 return item.isDirectory()||/\.(?:c?js|mjs|json)$/i.test(f)||/^(?:licen[cs]e|copying|notice|copyright|authors?|readme)/i.test(item.name)
})
add('chem-python',(f,item)=>{
 // This pinned runtime omits rendering, Avalon, EHT and FreeSASA bindings.
 // Keep their unused native libraries out of the portable distribution too.
 if(/^chem-python\/packages\/rdkit\.libs\/(?:RDKitMolDraw2D|brotlicommon|brotlidec|bz2|cairo|fontconfig|freetype|libexpat|libpng16|pixman|z|RDKitAvalon_clib|RDKitAvalonLib|RDKitEHTLib|RDKitDetermineBonds|RDKitFreeSASA_clib|RDKitFreeSASALib)-[^/]+\.dll$/i.test(f))return false
 if(/\/(?:__pycache__|tests?|_examples|\.pytest_cache)\b/.test(f))return false
 if(/\/(?:DELVEWHEEL|REQUESTED|INSTALLER|entry_points\.txt|py\.typed|conftest\.py)$|\.(?:lib|pyx|pxd|pyi|pyc|pdb)$/i.test(f))return false
 return true
})
for(const f of files){
 const src=join(from,f),out=join(dist,'runtime',f)
 assert(fs.lstatSync(src).isFile(),src)
 assert(!/\.(molp|stp|msproj|xtd|trj|log|sqlite|pfx|key|pem|db|lnk|env)$/i.test(f)&&(!/\.xsd$/i.test(f)||/^builtin\/(HOH|SOD|CAL)\.xsd$/.test(f)),f)
 fs.mkdirSync(path.dirname(out),{recursive:true})
 fs.copyFileSync(src,out,fs.constants.COPYFILE_EXCL)
 screen(out)
}
const manifest=JSON.parse(fs.readFileSync(join(from,'MS-MCP/package.json'),'utf8'))
delete manifest.scripts;delete manifest.devDependencies
fs.writeFileSync(join(dist,'runtime/MS-MCP/package.json'),JSON.stringify(manifest,null,2)+'\n')
fs.writeFileSync(join(dist,'runtime/MS-MCP/NOTICE.md'),fs.readFileSync(join(from,'MS-MCP/NOTICE.md'),'utf8').split('## Video tutorials')[0].trimEnd()+'\n')
const notice=f=>fs.readFileSync(join(__dirname,f),'utf8').replace(/^MolNest \d+\.\d+\.\d+/,'MolNest '+version)
fs.writeFileSync(join(dist,'runtime','Rust-NOTICES.txt'),notice('rust-notices.txt'))
fs.writeFileSync(join(dist,'使用说明.txt'),'\uFEFF'+notice('quickstart.txt').replace(/\r?\n/g,'\r\n'))
for(const f of ['runtime/MS-MCP/NOTICE.md','runtime/MS-MCP/package.json','runtime/Rust-NOTICES.txt','使用说明.txt'])screen(join(dist,f))
for(const name of ['THIRD-PARTY.md','native-notices.txt']){
 const out=join(dist,'runtime',name)
 fs.copyFileSync(join(__dirname,name),out,fs.constants.COPYFILE_EXCL)
 screen(out)
}
console.log('Staged',files.size+7,'files')


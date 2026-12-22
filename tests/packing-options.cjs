// Run from the MolNest root with runtime\node.exe tests\packing-options.cjs.
// All work and the stub RunMatScript live in an isolated temporary directory.
const assert=require('node:assert/strict')
const fs=require('node:fs'),os=require('node:os'),path=require('node:path')
const repo=path.resolve(__dirname,'../runtime/MS-MCP')
const req=require('node:module').createRequire(path.join(repo,'package.json'))
const {Client}=req('@modelcontextprotocol/sdk/client/index.js')
const {StdioClientTransport}=req('@modelcontextprotocol/sdk/client/stdio.js')
const preset={OptimizeGeometry:'No',CheckCloseContacts:'Yes',CloseContactvdWScale:0.55,CheckEnergies:'No'}
const root=fs.mkdtempSync(path.join(os.tmpdir(),'MN-packing-options-'))
const model=path.join(root,'water.xsd')

async function checkPreflight(){
 const {recipeStamp,inspectModel,preflight}=await import('../runtime/preflight.mjs')
 const old={components:[{hash:'sha',count:5}],quality:'Coarse',forcefield:'COMPASSIII',boxMode:'density',density:1}
 const oldDigest=require('crypto').createHash('sha256').update(JSON.stringify([[['sha',5]],'density',1,'COMPASSIII','Coarse'])).digest('hex')
 assert.equal(recipeStamp(old),oldDigest)
 assert.equal(recipeStamp({...old,packOptions:{}}),oldDigest)
 const advanced=recipeStamp({...old,packOptions:preset})
 assert.notEqual(advanced,oldDigest)
 assert.equal(advanced,recipeStamp({...old,packOptions:Object.fromEntries(Object.entries(preset).reverse())}))
 assert.notEqual(advanced,recipeStamp({...old,packOptions:{...preset,CheckEnergies:'Yes'}}))
 const m={...old,module:'Forcite',packOptions:preset,components:[{hash:inspectModel(model).hash,count:5}]}
 const check=(kind,module='Forcite')=>preflight(m,{kind,module},[{inputDocument:model,count:5}],{unsaved:true})
 const r=await check('pack')
 assert(r.lines.some(s=>s.includes('0.55')))
 assert(r.warnings.some(s=>s.includes('能量')))
 assert(!('hasRestraints' in inspectModel(model)))
 assert.equal((await check('compute')).verifyHarmonics,false)
 // Put a real opening tag across the streaming reader's 512 KB boundary.
 const text=fs.readFileSync(model,'utf8')
 fs.writeFileSync(model,text.replace('</XSD>',' '.repeat(512*1024-6-text.indexOf('</XSD>'))+'<HarmonicRestraint ID="12"/></XSD>'))
 assert.equal(inspectModel(model).hasRestraints,true)
 const withRestraint=await check('compute')
 assert.equal(withRestraint.verifyHarmonics,true)
 assert(withRestraint.warnings.some(s=>s.includes('HarmonicRestraint')))
 assert.equal((await check('official')).verifyHarmonics,false)
 assert.equal((await check('compute','CASTEP')).verifyHarmonics,false)
 fs.writeFileSync(model,text)
}

async function checkMcp(){
 const bin=path.join(root,'etc/Scripting/bin')
 fs.mkdirSync(bin,{recursive:true})
 fs.writeFileSync(path.join(bin,'RunMatScript.bat'),[
  '@echo off','if not "%1 %2 %3 %4"=="-project -np 2 pack" exit /b 3',
  'mkdir "pack_Files\\Documents"',
  'echo AVector="10,0,0" BVector="0,10,0" CVector="0,0,10">"pack_Files\\Documents\\packed.xsd"',
  '>pack.pl.out echo PACKED_ATOMS=15','exit /b 0',''].join('\r\n'))
 const client=new Client({name:'packing-options-test',version:'1'})
 try{
  const env={...process.env,MS_INSTALL_ROOT:root,MS_MCP_WORK_ROOT:root,MS_MCP_PROJECT_ROOT:path.join(root,'ms'),
   MS_MCP_DASHBOARD_AUTOSTART:'0',MS_MCP_DASHBOARD_AUTO_OPEN:'0'}
  await client.connect(new StdioClientTransport({command:process.execPath,args:[path.join(repo,'src/index.js')],cwd:repo,env}))
  const tool=(await client.listTools()).tools.find(t=>t.name==='ms_amorphous_cell')
  const schema=tool.inputSchema.properties.packOptions
  assert.deepEqual(Object.keys(schema.properties).sort(),Object.keys(preset).sort())
  const run=(opts)=>client.callTool({name:tool.name,arguments:{components:[{inputDocument:'water.xsd',count:5}],cores:2,...opts}})
  const invalid=[null,{CheckEnergies:false},{OptimizeGeometry:'yes'},{CloseContactvdWScale:0.55},
   {...preset,CheckCloseContacts:'No'},{...preset,CloseContactvdWScale:0.009},{...preset,CloseContactvdWScale:1.001},
   {...preset,CloseContactvdWScale:'0.55'},{Quality:'Coarse'}]
  for(const packOptions of invalid){
   const response=await run({targetDensity:1,packOptions})
   assert.equal(response.isError,true,JSON.stringify(packOptions))
  }
  for(const options of [{targetDensity:1},{targetDensity:1,packOptions:{}},
    {targetDensity:1,packOptions:{CheckEnergies:'Yes'}},
    ...[0.01,1].map(x=>({targetDensity:1,packOptions:{CheckCloseContacts:'Yes',CloseContactvdWScale:x}})),
    {boxLengths:[10,10,10],packOptions:preset,background:true}]){
   const response=await run(options)
   assert(!response.isError,response.content[0].text)
   let result=JSON.parse(response.content[0].text)
   for(let n=0;n<100&&['submitted','running'].includes(result.status);n++){
    await new Promise(done=>setTimeout(done,100))
    const status=await client.callTool({name:'ms_amorphous_cell_status',arguments:{jobId:result.jobId}})
    result=JSON.parse(status.content[0].text)
   }
   assert.equal(result.ok,true,JSON.stringify(result))
   if(options.background)assert.equal(result.status,'completed')
   assert.deepEqual(result.lengths,[10,10,10])
   assert.equal(result.atomCount,15)
   assert.equal(result.cores,2)
   const source=fs.readFileSync(path.join(result.jobDir,'pack.pl'),'utf8')
   for(const key of Object.keys(preset)){
    const v=options.packOptions?.[key]
    if(v===undefined)assert(!source.includes(key),key)
    else assert(source.includes(key+' => '+JSON.stringify(v)),key)
   }
   if(options.boxLengths)assert(source.includes('LengthA => 10, LengthB => 10'))
   else assert(source.includes('TargetDensity => 1)'))
  }
 }finally{await client.close()}
}

;(async()=>{
 fs.writeFileSync(model,'<XSD><Atom3d Components="O"/><Atom3d Components="H"/><Atom3d Components="H"/></XSD>')
 await checkPreflight()
 await checkMcp()
 console.log('PASS packing options, project fingerprints, restraint checks and simulated RunMatScript',root)
})().catch(e=>{console.error(e,root);process.exitCode=1})

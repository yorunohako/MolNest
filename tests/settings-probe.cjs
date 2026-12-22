const fs=require('fs'),path=require('path'),assert=require('node:assert/strict')
const installRoot=process.env.MS_INSTALL_ROOT
assert(installRoot&&path.isAbsolute(installRoot),'Set MS_INSTALL_ROOT to the absolute installation directory before running this probe')
const root=fs.mkdtempSync(path.join(require('os').tmpdir(),'MN-settings-')),file=path.join(root,'测试.molp')

// Use an explicitly selected installation for the native settings probe.
fs.mkdirSync(path.join(root,'原始输出'))
fs.copyFileSync('runtime/builtin/HOH.xsd',path.join(root,'原始输出','input.xsd'))
fs.copyFileSync('runtime/builtin/HOH.xsd',path.join(root,'guest.xsd'))
async function standalone(repo){
 const req=require('module').createRequire(path.join(repo,'package.json'))
 const {Client}=req('@modelcontextprotocol/sdk/client/index.js')
 const {StdioClientTransport}=req('@modelcontextprotocol/sdk/client/stdio.js')
 const client=new Client({name:'interface-test',version:'1'})
 try{
  await client.connect(new StdioClientTransport({command:process.execPath,args:[path.join(repo,'src/index.js')],cwd:repo,
   env:{...process.env,MS_INSTALL_ROOT:installRoot,MS_MCP_WORK_ROOT:root,MS_MCP_PROJECT_ROOT:path.join(root,'ms'),MS_MCP_DASHBOARD_AUTOSTART:'0',MS_MCP_DASHBOARD_AUTO_OPEN:'0'}}))
  const call=async(name,args)=>JSON.parse((await client.callTool({name,arguments:args})).content[0].text)

  let dir
  console.log(root)
  const lines=['use utf8;','use strict;','use MaterialsScript qw(:all);']
  for(const [module,task,settings] of [['Forcite','Dynamics',{Temperature:311}],['Analysis','RadialDistributionFunction',{RDFBinWidth:0.05}],['Sorption','FixedLoading',{Temperature:298}]]){
    const preview=await call('ms_official_run',{module,task,settings,inputDocument:'原始输出/input.xsd',components:module==='Sorption'?[{inputDocument:'guest.xsd',loading:4}]:[]})
    assert(preview.ok,preview.error)
    dir ||= preview.jobDir
    for(const [src,name] of preview.copies)fs.copyFileSync(src,path.join(dir,name))
    if(module==='Forcite')lines.push(preview.script.match(/my \$doc = Documents->Import.*;/)[0],'print "IMPORT_OK\\n";')
    if(module==='Sorption')lines.push(...preview.script.split('\n').filter(l=>/^my \$task|^my \$component0|^\$task->(AddComponent|Loading)/.test(l)))
    const options=preview.script.match(/Settings\(.*\)\);/)[0]
    lines.push('Modules->'+(module==='Analysis'?'Forcite':module)+'->ChangeSettings('+options,'print "'+module+'_SETTINGS_OK\\n";')
  }
  const script=lines.join('\n')+'\n'
  assert(!/->Run|->Analysis|->Submit/.test(script))
  const {runMatScript,writeScript}=await import('../runtime/MS-MCP/src/materialsScript.js')
  const config={installRoot,workRoot:root,binDir:path.join(installRoot,'bin'),runMatScript:path.join(installRoot,'etc/Scripting/bin/RunMatScript.bat')}
  const r=await runMatScript(config,writeScript(dir,'probe',script),[],{project:true,cores:1,timeoutMs:60000})
  const log=fs.readFileSync(path.join(dir,'probe.pl.out'),'utf8')
  console.log(log.slice(-800));assert(r.ok&&log.includes('Sorption_SETTINGS_OK'))
 }finally{await client.close()}
}
standalone(path.resolve('runtime/MS-MCP')).catch(e=>{console.error(e);process.exitCode=1})

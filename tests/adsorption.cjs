const path=require('path'),fs=require('fs'),assert=require('node:assert/strict')
async function test(repo){
 const req=require('module').createRequire(path.join(repo,'package.json'))
 const {Client}=req('@modelcontextprotocol/sdk/client/index.js')
 const {StdioClientTransport}=req('@modelcontextprotocol/sdk/client/stdio.js')
 const root=fs.mkdtempSync(path.join(require('os').tmpdir(),'MN-cores-'))
 const bin=path.join(root,'etc/Scripting/bin')
 fs.mkdirSync(bin,{recursive:true})
 fs.copyFileSync('runtime/builtin/HOH.xsd',path.join(root,'water.xsd'))
 fs.copyFileSync(process.env.TEST_HOST,path.join(root,'host.xsd'))
 fs.writeFileSync(path.join(bin,'RunMatScript.bat'),[
  '@echo off','if not "%2"=="-np" exit /b 3','if not "%3"=="3" exit /b 4',
  'mkdir "adsorb_Files\\Documents"',
  'findstr /C:"NumberCycles => 9" adsorb.pl >nul && exit /b 0',
  'findstr /C:"AdsorptionIsotherm" adsorb.pl >nul && (echo fixture>adsorb_Files\\Documents\\loading.std) || (echo fixture>adsorb_Files\\Documents\\lowest.xsd)',
  '>adsorb.pl.out echo ADSORPTION_SAVED=1','exit /b 0',''].join('\r\n'))
 const client=new Client({name:'cores-test',version:'1'})
 try{
  await client.connect(new StdioClientTransport({command:process.execPath,args:[path.join(repo,'src/index.js')],cwd:repo,
   env:{...process.env,MS_INSTALL_ROOT:root,MS_MCP_WORK_ROOT:root,MS_MCP_PROJECT_ROOT:path.join(root,'ms'),MS_MCP_DASHBOARD_AUTOSTART:'0',MS_MCP_DASHBOARD_AUTO_OPEN:'0'}}))
  const call=async(name,args)=>{const r=await client.callTool({name,arguments:args});assert(!r.isError,r.content[0].text);return JSON.parse(r.content[0].text)}
  const opts={substrate:'host.xsd',forcefield:'Universal',cores:3}
  const loc={...opts,components:[{inputDocument:'water.xsd',count:2}]}
  const iso={...opts,adsorbate:'water.xsd',temperatureK:298,startKPa:0.1,endKPa:100,intervals:3}
  const A='ms_adsorption_locator',B='ms_sorption_isotherm',S='ms_adsorption_status'
  for(const [name,args] of [[A,{...loc,components:[{inputDocument:'host.xsd',count:1}]}],[A,{...loc,cores:0}],[B,{...iso,endKPa:0.01}],[B,{...iso,substrate:'water.xsd'}],[S,{jobId:'../bad'}]]){
    assert((await client.callTool({name,arguments:args})).isError)
  }
  for(const [name,args] of [[A,loc],[B,iso],[A,{...loc,cycles:9}]]){
    const pre=await call(name,args)
    assert.equal(pre.status,'prepared')
    assert.equal((await call(S,{jobId:pre.jobId})).status,'prepared')
    assert(!fs.existsSync(path.join(pre.jobDir,'worker.pid')))
    const pl=fs.readFileSync(pre.script,'utf8')
    assert(pl.includes(name===A?'Loading($g0) = 2':'NumFugacitySteps => 3'))
    assert(pl.includes(name===A?'LowestEnergyStructure':'FugacityStart($g0) = 0.1'))
    let r=await call(name,{...args,execute:true})
    for(let i=0;i<80&&['submitted','running'].includes(r.status);i++){
      await new Promise(done=>setTimeout(done,125))
      r=await call(S,{jobId:r.jobId})
    }
    assert.equal(r.status,args.cycles?'failed':'completed',JSON.stringify(r))
    if(!args.cycles)assert(fs.existsSync(r.outputDocument))
  }
  console.log('PASS',repo,root)
 }finally{await client.close()}
}
;(async()=>{for(const dir of process.argv.slice(2))await test(path.resolve(dir))})().catch(e=>{console.error(e);process.exitCode=1})

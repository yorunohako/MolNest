const path=require('path'),fs=require('fs'),assert=require('node:assert/strict')
async function test(repo){
 const req=require('module').createRequire(path.join(repo,'package.json'))
 const {Client}=req('@modelcontextprotocol/sdk/client/index.js')
 const {StdioClientTransport}=req('@modelcontextprotocol/sdk/client/stdio.js')
 const root=fs.mkdtempSync(path.join(require('os').tmpdir(),'MN-cores-'))
 const bin=path.join(root,'etc/Scripting/bin')
 fs.mkdirSync(bin,{recursive:true})
 fs.writeFileSync(path.join(root,'water.xsd'),'fixture')
 fs.writeFileSync(path.join(bin,'RunMatScript.bat'),[
  '@echo off','if not "%2"=="-np" exit /b 3','>cores.txt echo %3',
  'mkdir "pack_Files\\Documents"',
  'echo AVector="10,0,0" BVector="0,10,0" CVector="0,0,10">"pack_Files\\Documents\\packed.xsd"',
  '>pack.pl.out echo PACKED_ATOMS=15','exit /b 0',''].join('\r\n'))
 const client=new Client({name:'cores-test',version:'1'})
 try{
  await client.connect(new StdioClientTransport({command:process.execPath,args:[path.join(repo,'src/index.js')],cwd:repo,
   env:{...process.env,MS_INSTALL_ROOT:root,MS_MCP_WORK_ROOT:root,MS_MCP_PROJECT_ROOT:path.join(root,'ms'),MS_MCP_DASHBOARD_AUTOSTART:'0',MS_MCP_DASHBOARD_AUTO_OPEN:'0'}}))
  const call=(opts)=>client.callTool({name:'ms_amorphous_cell',arguments:{components:[{inputDocument:'water.xsd',count:5}],targetDensity:0.5,...opts}})
  for(const cores of [0,-1,1.5,257])assert.equal((await call({cores})).isError,true)
  for(const opts of [{},{cores:6},{cores:4,background:true}]){
   let r=JSON.parse((await call(opts)).content[0].text)
   const n=opts.cores??1
   assert.equal(r.cores,n)
   for(let i=0;i<100&&['submitted','running'].includes(r.status);i++){
    await new Promise(done=>setTimeout(done,150))
    r=JSON.parse((await client.callTool({name:'ms_amorphous_cell_status',arguments:{jobId:r.jobId}})).content[0].text)
   }
   assert.equal(r.ok,true,JSON.stringify(r))
   if(opts.background)assert.equal(r.status,'completed')
   assert.equal(+fs.readFileSync(path.join(r.jobDir,'cores.txt'),'utf8'),n)
  }
  console.log('PASS',repo)
 }finally{await client.close()}
}
;(async()=>{for(const dir of process.argv.slice(2))await test(path.resolve(dir))})().catch(e=>{console.error(e);process.exitCode=1})

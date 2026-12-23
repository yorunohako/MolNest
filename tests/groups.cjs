// Run from the project root with runtime\node.exe tests\groups.cjs.
// Set MOLNEST_TEST_PERL to any standalone Perl if needed. No MS API is loaded.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const {spawnSync}=require('node:child_process')
const {test}=require('node:test')
const {researchArgs,trajectoryBatchArgs,checkResearch,groupSummary}=require('../runtime/research.mjs')
const {groupCode}=require('../runtime/MS-MCP/src/trajectoryGroups.js')
const recipe=(changes={})=>JSON.stringify({key:"personal/solvent'Q.xsd",hash:'1'.repeat(64),formula:'H2O',element:'O',count:2,signature:'a'.repeat(64),...changes})
const recipeA={groupA:'Recipe',selectionA:recipe()}
const recipeB={groupB:'Recipe',selectionB:recipe({key:'personal/acid.xsd',formula:'C2HO3',element:'',count:1})}
const perl=process.env.MOLNEST_TEST_PERL||'perl'

function fixture(t){
 const dir=fs.mkdtempDisposableSync(path.join(require('node:os').tmpdir(),'MN-groups-'))
 t.after(()=>dir.remove())
 const root=dir.path,bin=path.join(root,'etc/Scripting/bin')
 const env={...process.env,MS_INSTALL_ROOT:root,LOCALAPPDATA:root,MS_MCP_WORK_ROOT:root,MS_MCP_PROJECT_ROOT:path.join(root,'ms'),MS_MCP_DASHBOARD_AUTOSTART:'0',MS_MCP_DASHBOARD_AUTO_OPEN:'0'}
 fs.mkdirSync(bin,{recursive:true})
 for(const base of ['test','variable','bad-atom-count','missing-count','duplicate-count']){
  for(const ext of ['xtd','trj'])fs.writeFileSync(path.join(root,base+'.'+ext),'fixture')
 }
 fs.writeFileSync(path.join(bin,'RunMatScript.bat'),[
  '@echo off','if not "%1 %2 %4"=="-project -np trajectory" exit /b 3',
  'if not exist input.trj exit /b 4','mkdir trajectory_Files\\Documents',
  '"'+process.execPath+'" "' + __filename + '" --stub','exit /b %errorlevel%',''
 ].join('\r\n'))
 return {root,env}
}

function mockLauncher(){
 const template=fs.readFileSync('trajectory.pl','utf8')
 const body=template.replace('use MaterialsScript qw(:all);',()=>stub)
 assert(!body.includes('use MaterialsScript'))
 const {inputDocument}=JSON.parse(fs.readFileSync('trajectory.json','utf8'))
 const variable=inputDocument==='variable.xtd'?'1':'0'
 const r=spawnSync(perl,['-f','-'],{input:body,env:{SystemRoot:process.env.SystemRoot,PATH:process.env.PATH,LANG:'C',LC_ALL:'C',MOCK_VARIABLE:variable},windowsHide:true,encoding:'utf8'})
 if(r.error)throw r.error
 let output=r.stdout
 if(inputDocument==='bad-atom-count.xtd')output=output.replace(/MOLNEST_GROUP_A=\d+/,'MOLNEST_GROUP_A=1')
 if(inputDocument==='missing-count.xtd')output=output.replace(/MOLNEST_MOLECULES_A=\d+/,'')
 if(inputDocument==='duplicate-count.xtd')output+='MOLNEST_MOLECULES_A=1\n'
 fs.writeFileSync('trajectory.pl.out',output)
 if(r.stderr)console.error(r.stderr)
 process.exitCode=r.status??1
}

function checkInputs(){
 const query=o=>researchArgs('trajectory',{analysis:'RDF',...o}).parameters
 assert.equal(query({selectionA:'A',selectionB:'B'}).selectionA,'A')
 assert.equal(query({analysis:'MSD',groupA:'WaterO',groupB:'Range',selectionB:'1-15'}).groupB,undefined)
 for(const args of [
  {groupA:'Set',groupB:'WaterO'},
  {groupA:'Range',selectionA:'0,16-10',groupB:'WaterO'},
  {groupA:'Range',selectionA:'35-2',groupB:'WaterO'},
  {groupA:'Element',selectionA:'ca',groupB:'WaterO'},
  {groupA:'Formula',selectionA:'C+1',groupB:'WaterO'},
  {groupA:'WaterO',selectionA:'legacy'},
  {analysis:'HydrogenBonds',groupA:'Water',groupB:'All'},
  {analysis:'HydrogenBonds',minAngle:181}
 ])assert.throws(()=>query(args))
}

function checkRecipes(t){
 const {root}=fixture(t)
 const source=path.join(root,'test.xtd')
 const query=selectionA=>researchArgs('trajectory',{analysis:'MSD',source,groupA:'Recipe',selectionA})
 const args=query(recipe())
 assert.deepEqual(args.parameters,{analysis:'MSD',...recipeA})
 const batch=trajectoryBatchArgs({research:{trajectory:{source}},trajectoryPlan:{items:[{analysis:'RDF',...recipeA,...recipeB}]}})
 checkResearch({...batch,resultsDir:root})
 assert.equal(batch.tasks[0].parameters.selectionB,recipeB.selectionB)
 for(const bad of ['','{}','null','bad',...[
   {key:''},{key:'bad\nname'},{hash:'ab'},{signature:'bad'},{count:0},{count:1.5},{count:'2'},{element:'Ca'},
   {formula:'OH2'},{formula:"H2O' ; die"},{element:"O' ; die"},{formula:'H2O',extra:1}
 ].map(recipe)])assert.throws(()=>query(bad))
 const generated=groupCode(args.parameters).prepare
 assert.doesNotMatch(generated,/personal|solvent|1{64}|a{64}/)
 const pair=other=>researchArgs('trajectory',{analysis:'RDF',...recipeA,groupB:'Recipe',selectionB:recipe(other)})
 assert.doesNotThrow(()=>pair({element:''}))
 for(const bad of [{key:'personal/isomer.xsd'},{hash:'6'.repeat(64)},{count:1},{signature:'b'.repeat(64)}]){
  assert.throws(()=>pair(bad))
 }
 const summary=groupSummary(batch.tasks[0].parameters,{groupCounts:{A:2,B:6},recipeCounts:{A:2,B:1}})
 assert.match(summary,/solvent'Q.*H2O.*O.*2 个分子.*2 个原子.*acid.*C2HO3.*1 个分子.*6 个原子/)
 assert.doesNotMatch(summary,/signature|personal|1{64}|a{64}/)
 assert.throws(()=>checkResearch({...args,parameters:{...args.parameters,selectionA:'{}'},resultsDir:root}))
}

async function checkRecipeSource(t){
 const {compute,runJob}=await import('../runtime/compute.mjs')
 const {trajectoryStamp}=require('../runtime/outputs.mjs')
 const {root}=fixture(t)
 const source=path.join(root,'test.xtd')
 const before=trajectoryStamp(source)
 const args={...researchArgs('trajectory',{analysis:'MSD',source,...recipeA}),cores:1,logMode:'merged',
  resultsDir:root,name:'mock',recipeTrajectory:before}
 fs.appendFileSync(path.join(root,'test.trj'),'changed')
 const install=process.env.MS_INSTALL_ROOT
 process.env.MS_INSTALL_ROOT=root
 try{
  assert.equal((await compute('environment',{},root)).installRoot,root)
  // A deliberately wrong XTD digest also guarantees no dispatch if this check regresses.
  await assert.rejects(compute('submit',{...args,fingerprints:{[source]:'9'.repeat(64)}},root),/轨迹.*变化/)
 } finally{
  if(install===undefined)delete process.env.MS_INSTALL_ROOT
  else process.env.MS_INSTALL_ROOT=install
 }
 // Single saved selections must recheck the staged XTD/TRJ after queueing.
 fs.writeFileSync(path.join(root,'status.json'),JSON.stringify({workDir:root,jobDir:root}))
 fs.writeFileSync(path.join(root,'request.json'),JSON.stringify({...args,trajectorySnapshots:{'test.xtd':before}}))
 let called=false
 await runJob(root,async()=>({call:async()=>{called=true;throw Error('unexpected dispatch')},close(){}}))
 assert.match(JSON.parse(fs.readFileSync(path.join(root,'status.json'),'utf8')).error,/暂存轨迹已变化/)
 assert.equal(called,false)
}

async function checkMCP(t){
 const {root,env}=fixture(t)
 const repo=path.resolve('runtime/MS-MCP')
 const req=require('node:module').createRequire(path.join(repo,'package.json'))
 const {Client}=req('@modelcontextprotocol/sdk/client/index.js')
 const {StdioClientTransport}=req('@modelcontextprotocol/sdk/client/stdio.js')
 const client=new Client({name:'group-test',version:'1'})
 t.after(()=>client.close())
 await client.connect(new StdioClientTransport({command:process.execPath,args:[path.join(repo,'src/index.js')],cwd:repo,env}))
 async function run(analysis,a,expectedError){
  const r=await client.callTool({name:'ms_trajectory_analysis',arguments:{inputDocument:'test.xtd',analysis,...a}})
  assert(!r.isError,r.content[0].text)
  const d=JSON.parse(r.content[0].text)
  if(expectedError){assert.equal(d.ok,false);assert.match(d.error,expectedError);return}
  assert(d.ok,JSON.stringify(d))
  // Check the selected atoms actually passed to the mock Forcite call, independently of the script's own counts.
  if(analysis!=='HydrogenBonds'&&d.coordinationMethod!=='framewise'){
   const log=fs.readFileSync(path.join(d.jobDir,'trajectory.pl.out'),'utf8')
   const calls=[...log.matchAll(/^MOCK_SELECTION (MSDSetA|RDFSetA|RDFSetB)=(\d+)$/gm)]
   const selected=Object.fromEntries(calls.map(([,key,n])=>[key,Number(n)]))
   const prefix=['RDF','Coordination'].includes(analysis)?'RDFSet':'MSDSet'
   const expected=Object.fromEntries(Object.entries(d.groupCounts||{}).map(([side,n])=>[prefix+side,n]))
   assert.deepEqual(selected,expected,analysis+' selections passed to Forcite')
  }
  const rows=fs.readFileSync(d.outputDocument,'utf8').trim().split(/\r?\n/)
  return {...d,rows}
 }
 const count=async(task,a,groups)=>{const r=await run(task,a);assert.deepEqual(r.groupCounts,groups);return r}
 for(const analysis of ['HydrogenBonds','RDF','Coordination','MSD','Diffusion']){
  const pair=!['MSD','Diffusion'].includes(analysis)
  const r=await count(analysis,pair?{...recipeA,...recipeB}:recipeA,pair?{A:2,B:6}:{A:2})
  assert.deepEqual(r.recipeCounts,pair?{A:2,B:1}:{A:2})
  if(analysis==='HydrogenBonds')assert.equal(r.rows[0],'1,3,2,1,0,4')
  else{
   const log=fs.readFileSync(path.join(r.jobDir,'trajectory.pl.out'),'utf8')
   assert.match(log,/MOCK_ATOMS (MSD|RDF)SetA=1,4$/m)
   if(pair)assert.match(log,/MOCK_ATOMS RDFSetB=7,8,9,10,14,15$/m)
  }
 }
 await count('RDF',{...recipeA,groupB:'Set',selectionB:'Acid'},{A:2,B:6})
 await count('MSD',{...recipeA,selectionA:recipe({formula:'Ca',element:'Ca',count:1})},{A:1})
 await run('MSD',{...recipeA,selectionA:recipe({count:1})},/Group A.*2.*1|分组 A.*2.*1/)
 await run('RDF',{...recipeA,...recipeB,selectionB:recipe({key:'personal/ion.xsd',formula:'Na',element:'',count:1})},/Group B.*0.*1|分组 B.*0.*1/)
 for(const source of ['bad-atom-count','missing-count','duplicate-count']){
  await run('MSD',{...recipeA,inputDocument:source+'.xtd'},/核实.*分组 A/)
 }
 await run('HydrogenBonds',{...recipeA,...recipeB,selectionA:recipe({element:'H'})},/heavy atoms|重原子/)
 await count('RDF',{groupA:'Element',selectionA:'Ca',groupB:'CarboxylO'},{A:1,B:2})
 const ab=await count('Coordination',{groupA:'Range',selectionA:'1, 2-3, 3-4',groupB:'WaterO',binWidth:0.1},{A:4,B:2})
 // Mock gAB=3, NB=2, V=1000. Reading gAA instead gives one third this number.
 assert.ok(Math.abs(Number(ab.rows[0].split(',')[1])-4*Math.PI*2*3*.1**3/3000)<1e-15)
 assert.equal(ab.coordinationMethod,'rdf')
 // Two periodic neighbors across the x boundary stay 1/8 of a cell apart.
 // The cell contracts from 12 to 8 A. Distances 1.5 and 1.0 hit upper bin edges exactly.
 const variable={inputDocument:'variable.xtd',binWidth:0.5,cutoff:1.5}
 const overlapPair=await count('Coordination',{...variable,groupA:'Range',selectionA:'1',groupB:'Range',selectionB:'1-2'},{A:1,B:2})
 assert.equal(overlapPair.coordinationMethod,'framewise')
 assert.equal(overlapPair.frameCount,2)
 assert.deepEqual(overlapPair.rows,['0.5,0','1,0.5','1.5,1'])
 const same=await count('Coordination',{...variable,selectionA:"W'ater",selectionB:"W'ater"},{A:2,B:2})
 assert.deepEqual(same.rows,overlapPair.rows)
 const partial=await count('Coordination',{...variable,cutoff:1.25},undefined)
 assert.equal(partial.coordinationMethod,'framewise')
 assert.equal(partial.frameCount,2)
 assert.deepEqual(partial.rows,['0.5,0','1,0.5','1.25,0.5'])
 await run('Coordination',{...variable,cutoff:4.25},/half cell height at frame 2|第 2 帧/)
 await run('Coordination',{selectionA:'NoPair',selectionB:'Acid'},/unique A-B RDF/)
 await count('Coordination',{selectionA:'Acid',selectionB:'Acid'},{A:6,B:6})
 await count('MSD',{selectionA:"W'ater"},{A:2})
 await count('MSD',{groupA:'Oxygen'},{A:2})
 await count('MSD',{groupA:'Fragment',selectionA:'7,9'},{A:6})
 await count('MSD',{groupA:'Formula',selectionA:'OH2'},{A:6})
 const diffusion=await count('Diffusion',{groupA:'WaterO'},{A:2})
 assert.equal(diffusion.diffusion,'0.345')
 assert.equal(diffusion.msdMaxFrameLength,100)
 const hb=await count('HydrogenBonds',{groupA:'Water',groupB:'NonWater'},{A:6,B:9})
 assert.equal(hb.rows.length,7)
 assert.equal(hb.rows[0],'1,3,2,1,0,4')
 assert.equal(hb.rows[6],'7,3,2,1,0,4')
 const overlap=await run('HydrogenBonds',{selectionA:"W'ater",groupB:'WaterO'})
 assert.equal(overlap.rows[0],'1,1,0,0,1,4')
 assert.equal((await run('HydrogenBonds',{})).rows[0],'1,5')
 // Existing MolNest_A and molnest_b contain a single Ca. Neither may replace the generated groups.
 await count('RDF',{groupA:'WaterO',groupB:'Water'},{A:2,B:6})
 const formula=await count('HydrogenBonds',{groupA:'Water',groupB:'Formula',selectionB:'C2HO3',cutoff:2.8,minAngle:135},{A:6,B:6})
 assert.equal(formula.rows[0],'1,3,2,1,0,4')
 for(const analysis of ['HydrogenBonds','RDF','Coordination','MSD','Diffusion']){
  const pair=!['MSD','Diffusion'].includes(analysis)
  const all=await count(analysis,pair?{groupA:'All',groupB:'All'}:{groupA:'All'},undefined)
  assert(all.rows.length>0)
  const named={groupA:'Set',selectionA:"W'ater",...(pair?{groupB:'Set',selectionB:'Acid'}:{})}
  const result=await count(analysis,named,pair?{A:2,B:6}:{A:2})
  if(analysis==='HydrogenBonds')assert.equal(result.rows[0],'1,3,2,1,0,4')
  const key=pair?'selectionB':'selectionA'
  await run(analysis,{...named,[key]:'missing'},/existing set/i)
  await run(analysis,{...named,[key]:'Empty'},/matched no atoms/i)
 }
 await run('MSD',{selectionA:'missing'},/existing set/)
 await run('MSD',{groupA:'Element',selectionA:'Na'},/matched no atoms/)
 await run('MSD',{groupA:'Range',selectionA:'16'},/atom count/)
 assert.equal(fs.readFileSync(path.join(root,'test.xtd'),'utf8'),'fixture')
}

async function checkGUI(t){
 const {chromium}=require('playwright')
 const {root,env}=fixture(t),file=path.join(root,'group.molp')
 // Mirror the Perl fixture for the real project-side XTD and library checks.
 const atoms='O H H O H H O C O C O O Ca O H'.split(' ').map((s,i)=>
  '<Atom3d ID="'+(i+1)+'" UserID="'+(i+1)+'" Components="'+s+'" XYZ=".1,.2,.3"/>')
 const bonds=['1,2','1,3','4,5','4,6','7,8','8,9','8,10','11,12','10,14','14,15'].map(pair=>'<Bond Connects="'+pair+'"/>')
 fs.writeFileSync(path.join(root,'test.xtd'),'<XSD>'+atoms.join('')+bonds.join('')+
  '<SpaceGroup GroupName="P1" AVector="10,0,0" BVector="0,10,0" CVector="0,0,10"/><Trajectory Type="trj" End="7"/></XSD>')
 function rpc(method,params={}){
   const r=spawnSync(process.execPath,['runtime/server.mjs'],{input:JSON.stringify({method,params}),env,windowsHide:true,encoding:'utf8'})
   const answer=JSON.parse(r.stdout)
   if(!answer.ok)throw Error(answer.error)
   return answer.data
 }
 const b=await chromium.launch({...(process.env.EDGE_PATH?{executablePath:process.env.EDGE_PATH}:{channel:'msedge'}),headless:true})
 try{
  const page=await b.newPage({viewport:{width:940,height:620},offline:true})
  page.setDefaultTimeout(6000)
  const errors=[];page.on('pageerror',e=>errors.push(e.message))
  await page.exposeFunction('bridge',(cmd,{method,params}={})=>{
   if(cmd==='save_file')return file
   if(cmd==='pick_file')return path.join(root,'test.xtd')
   assert.equal(cmd,'rpc')
   if(method==='submit')assert.equal(rpc('environment').installRoot,root)
   return rpc(method,params)
  })
  await page.addInitScript(()=>window.__TAURI__={core:{invoke:window.bridge}})
  await page.goto(require('node:url').pathToFileURL(path.resolve('ui/index.html')).href)
  const wait=()=>page.waitForFunction(()=>!busy)
  const op=async cmd=>{await page.locator('[data-op="'+cmd+'"]').first().click();await wait()}
  await wait()
  await op('goto:8');await op('analysisFile:source')
  await op('analysis:HydrogenBonds')
  const field=k=>page.locator('[data-key="research.trajectory.'+k+'"]')
  await field('groupA').selectOption('Element')
  await field('selectionA').fill('Ca')
  await field('groupA').selectOption({label:'更多结构筛选…'})
  assert.equal(await field('selectionA').inputValue(),'Ca')
  await field('groupA').selectOption('WaterO')
  assert.equal(await field('selectionA').count(),0)
  await field('groupA').selectOption('Water')
  await field('groupB').selectOption('Fragment')
  await field('selectionB').fill('7')
  await field('minAngle').fill('120')
  assert(await page.evaluate(()=>[...document.querySelectorAll('.work,.prop,.tabs button,footer,.analysisFields')].every(e=>e.scrollWidth<=e.clientWidth+2)))
  await page.click('[data-op="runAnalysis"]')
  await page.waitForSelector('dialog[open]')
  assert.match(await page.locator('dialog').textContent(),/组分.*7/)
  await page.click('#yes');await wait()
  let j
  for(let n=0;n<24;n++){j=rpc('jobs')[0];if(j?.finishedAt)break;await page.waitForTimeout(200)}
  assert.equal(j?.status,'completed',JSON.stringify(j))
  assert.match(fs.readFileSync(j.outputDocument,'utf8'),/^1,3,2,1,0,4/)
  const opts=JSON.parse(fs.readFileSync(path.join(j.nativeDir,'trajectory.json'),'utf8'))
  assert.equal(opts.groupA,'Water');assert.equal(opts.groupB,'Fragment');assert.equal(opts.minAngle,120)
  assert.equal(rpc('open',{file}).project.research.trajectory.selectionB,'7')
  const key='builtin/HOH.xsd'
  const [{hash}]=rpc('inspect',{keys:[key]})
  await page.evaluate(ref=>{m.components=[ref];changed()},{key,hash,count:2})
  await op('goto:8')
  const preview=rpc('recipeGroups',{project:await page.evaluate(()=>m),file})
  assert.equal(preview.choices[0]?.error,undefined,preview.warning)
  assert.equal(preview.choices[0]?.matched,2,preview.warning)
  await field('groupA').selectOption('Recipe')
  const picker=page.locator('[data-recipe-side="A"]')
  await picker.locator('[data-recipe-key]').selectOption(key)
  await picker.locator('[data-recipe-element]').selectOption('O')
  await page.waitForFunction(()=>document.querySelector('[data-recipe-side="A"] [role="status"]')?.textContent.includes('2 个分子 · 2 个原子'))
  await page.click('[data-op="runAnalysis"]')
  await page.waitForSelector('dialog[open]')
  const review=await page.locator('dialog').textContent()
  assert.match(review,/水.*H2O.*仅 O/)
  assert.doesNotMatch(review,/signature|builtin\//)
  await page.click('#yes');await wait()
  let next
  for(let n=0;n<24;n++){
   next=rpc('jobs').find(row=>row.id!==j.id)
   if(next?.finishedAt)break
   await page.waitForTimeout(200)
  }
  assert.equal(next?.status,'completed',JSON.stringify(next))
  const staged=JSON.parse(fs.readFileSync(path.join(next.workDir,'request.json'),'utf8'))
  assert.equal(staged.snapshots['source.xtd'],require('node:crypto').createHash('sha256').update(fs.readFileSync(path.join(root,'test.xtd'))).digest('hex'))
  assert.deepEqual(staged.trajectorySnapshots['source.xtd'],require('../runtime/outputs.mjs').trajectoryStamp(path.join(next.workDir,'source.xtd')))
  assert.match(next.summary,/HOH.*H2O.*仅 O.*2 个分子.*2 个原子/)
  assert.doesNotMatch(next.summary,/signature|builtin\//)
  const saved=rpc('open',{file}).project.research.trajectory
  assert.equal(saved.groupA,'Recipe')
  assert.equal(JSON.parse(saved.selectionA).element,'O')
  assert.equal(JSON.parse(fs.readFileSync(path.join(next.nativeDir,'trajectory.json'),'utf8')).selectionA,saved.selectionA)
  assert.deepEqual(errors,[])
 } finally {await b.close()}
}

const stub=String.raw`# Test-only MD trajectory. No MaterialsScript module, calculations or license.
sub Settings { +{@_} }
sub col { bless [@_], "Collection" }
sub Collection::Count { scalar @{$_[0]} }
my @atom=map { bless {Name=>"old",Element=>$_},"Atom" } qw(O H H O H H O C O C O O Ca O H);
my @sets;
my @rows;
for my $ix (0..$#atom){ $atom[$ix]{attached}=col(); }
for my $pair ([0,1],[0,2],[3,4],[3,5],[6,7],[7,8],[7,9],[10,11],[9,13],[13,14]){
  my ($a,$b)=@atom[@$pair];
  push @{$a->{attached}},$b;
  push @{$b->{attached}},$a;
}
for my $ids ([0,1,2],[3,4,5],[6,7,8,9,13,14],[10,11],[12]){
  my $part=bless {atoms=>col(@atom[@$ids])},"Group";
  $_->{part}=$part for @atom[@$ids];
}
sub Atom::Name :lvalue { $_[0]{Name} }
sub Atom::ElementSymbol { $_[0]{Element} }
sub Atom::AttachedAtoms { $_[0]{attached} }
my $doc_mock;
sub Atom::FragmentUnitCell { die "expected first frame" unless $doc_mock->{frame}==1; $_[0]{part} }
sub Group::Atoms { $_[0]{atoms} }
sub Group::Items { $_[0] }
sub Group::Name { $_[0]{name} }
sub Documents::Import { $doc_mock=bless {frame=>7},"Doc" }
# As in MS 23.1, the periodic document is infinite. Only its finite population can enumerate sets.
sub Doc::Sets { die 'Cannot operate upon infinite SymmetrySystem (function/property "Sets")' }
my $variable_cell=$ENV{MOCK_VARIABLE};
sub Doc::UnitCell { bless {atoms=>($variable_cell?col(@atom[0,3]):col(@atom)),sets=>col(@sets)},"Group" }
sub Group::Sets { $_[0]{sets} }
sub Doc::AsymmetricUnit { $_[0]->UnitCell }
sub Doc::Trajectory { $_[0] }
sub Doc::CurrentFrame :lvalue { $_[0]{frame} }
sub Doc::NumFrames { $variable_cell ? 2 : 7 }
sub Doc::SymmetrySystem { $_[0] }
sub Doc::Lattice3D { $_[0] }
sub Doc::LengthX { $_[0]{frame} == 1 ? 12 : 8 }
sub Doc::Volume { $variable_cell ? $_[0]->LengthX*12*12 : 1000 }
sub Doc::VectorA { bless [$_[0]->LengthX,0,0],"Vec" }
sub Doc::VectorB { bless [0,12,0],"Vec" }
sub Doc::VectorC { bless [0,0,12],"Vec" }
sub Vec::X { $_[0][0] }
sub Vec::Y { $_[0][1] }
sub Vec::Z { $_[0][2] }
sub Atom::FractionalXYZ { bless [($_[0]==$atom[0]?1:15)/16,0,0],"Vec" }
sub Doc::CreateSet {
 my ($self,$name,$atoms)=@_;
 die "duplicate set name" if grep { lc($_->Name) eq lc($name) } @sets;
 my $new=bless {atoms=>col(@$atoms),name=>$name},"Group";
 push @sets,$new;
 return $new;
}
Doc->CreateSet("MolNest_A",[$atom[12]]);
Doc->CreateSet("molnest_b",[$atom[12]]);
Doc->CreateSet("NoPair",[$atom[12]]);
Doc->CreateSet("W'ater",[@atom[0,3]]);
Doc->CreateSet("Acid",[@atom[6,7,8,9,13,14]]);
push @sets,bless {name=>"Empty",atoms=>col()},"Group";
sub Doc::CalculateHBonds {
 my $pairs=col();
 for my $triple ([1,2,7],[1,2,7],[1,3,7],[14,15,4],[1,2,4]){
   push @$pairs,bless [map { $atom[$_-1] } @$triple],"HB";
 }
 return $pairs;
}
sub HB::Donor {$_[0][0]}
sub HB::Hydrogen {$_[0][1]}
sub HB::Acceptor {$_[0][2]}
sub Documents::New { bless {},"Table" }
sub Table::ColumnHeading :lvalue { $_[0]{names}[$_[1]] }
sub Table::Cell :lvalue {
 my ($t,$i,$k)=@_;
 my $data=$t->{sheets}?$t->{sheets}[$t->{index}]:$t;
 $data->{rows}[$i][$k]
}
sub Table::Sheets { @_>1 ? $_[0]{sheets}[$_[1]] : $_[0]{sheets} }
sub Table::Title { $_[0]{title} }
sub Table::ActiveSheetIndex :lvalue { $_[0]{index} }
sub Table::RowCount { scalar @{$_[0]{rows}} }
sub Table::Save {
 open my $fh,">","trajectory_Files/Documents/result.std" or die $!;
 print $fh join(",",@$_),"\n" for @{$_[0]{rows}};
 close $fh;
}
sub Table::SaveAs { $_[0]->Save }
sub Modules::Forcite { die "Variable-volume coordination must not use Forcite" if $variable_cell; bless {},"Mod" }
sub Mod::Analysis { $_[0] }
sub Mod::MeanSquareDisplacement {
 my ($self,$doc,$cfg)=@_;
 for my $key (qw(MSDSetA RDFSetA RDFSetB)){
   next unless defined $cfg->{$key};
   my ($selected)=grep { $_->Name eq $cfg->{$key} } @sets;
   die "set not found" unless defined $selected;
   print "MOCK_SELECTION $key=", $selected->Items->Atoms->Count, "\n";
   my %ids=map { $atom[$_]=>$_+1 } 0..$#atom;
   print "MOCK_ATOMS $key=", join(",",map { $ids{$_} } @{$selected->Items->Atoms}), "\n";
 }
 return $self;
}
sub Mod::RadialDistributionFunction {
 my ($self,$doc,$cfg)=@_;
 $self->{cfg}=$cfg;
 return &Mod::MeanSquareDisplacement;
}
sub Mod::RDFChartAsStudyTable {
 my ($a,$b)=@{$_[0]{cfg}}{qw(RDFSetA RDFSetB)};
 my $t=bless {rows=>[[0.05,1]],index=>0},"Table";
 if(defined $a && $a ne $b){
   my @names=($a,$b);
   push @names,"$a - $b" unless $a eq "NoPair";
   $t->{sheets}=col(map {bless {title=>"Total ($names[$_])",rows=>[[0.05,$_+1]]},"Table"} 0..$#names);
 }
 return $t;
}
sub Mod::MSDChartAsStudyTable { $_[0]->RDFChartAsStudyTable }
sub Mod::MSDDiffusionCoefficient { 0.345 }
END { die "atom label not restored" if !$? && grep { $_->Name ne "old" } @atom; }
`
if(process.argv[2]==='--stub')mockLauncher()
else{
 test('trajectory group validation',checkInputs)
 test('recipe selection, batch validation and summary',checkRecipes)
 test('recipe source changes before staging and before execution',checkRecipeSource)
 test('MCP, generated Perl and readback against mock trajectory',checkMCP)
 test('GUI selection and saved project through mock launcher',checkGUI)
}

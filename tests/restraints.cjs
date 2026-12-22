// Run with runtime\node.exe --test --test-concurrency=1 tests\restraints.cjs.
// All launches resolve to the test stub below. A native MS installation is not used.
const {test}=require('node:test')
const assert=require('node:assert/strict')
const path=require('node:path')
const fs=require('node:fs')
const os=require('node:os')
const req=require('node:module').createRequire(path.resolve(__dirname,'../runtime/MS-MCP/package.json'))
const {McpServer}=req('@modelcontextprotocol/sdk/server/mcp.js')
const {Client}=req('@modelcontextprotocol/sdk/client/index.js')
const {InMemoryTransport}=req('@modelcontextprotocol/sdk/inMemory.js')
const api=import('../runtime/MS-MCP/src/restraints.js')

const first={a:1,b:2,distance:2.45,force:200}
const second={a:1,b:3,distance:2.55,force:250}
const other={a:2,b:3,distance:3,force:100}
const atoms=[
  '<Atom3d ID="27" Name="Ca1" Components="Ca" UserID="12"/>',
  '<Atom3d ID="83" Name="O&amp;A" Components="O" ForcefieldType="o1-d" XYZ="0.235,0,0"/>',
  '<Atom3d ID="84" Name="O2" Components="O" ForcefieldType="o1-d" XYZ="0.01,0.255,0"/>'
].join('')
function xsd(pairs,periodic=false){
  const v=['','27','83','84']
  const body=pairs.map(({a,b,distance,force},i)=>{
    const d=100+3*i,r=d+1
    const h='<HarmonicRestraint ID="'+r+'" RestrictsObjects="'+d+'" RestrictsProperties="Distance">'+
      '<Properties HarmonicMinimum="'+distance+'" HarmonicForceConstant="'+force+'"/></HarmonicRestraint>'
    const t='<RestrictableMonitorTriggerSet ID="'+(d+2)+'" Objects="'+v[a]+','+v[b]+'" Properties="XYZ,XYZ"/>'
    return '<DistanceStretcher ID="'+d+'" RestrictedBy="'+r+'" RestrictedProperties="Distance">'+
      (periodic?t+'</DistanceStretcher>'+h:h+t+'</DistanceStretcher>')
  }).join('')
  return '<?xml version="1.0"?><!DOCTYPE XSD []><XSD><AtomisticTreeRoot>'+
    '<Property DefinedOn="HarmonicRestraint" Name="HarmonicForceConstant"/>'+
    (periodic?'<SymmetrySystem><SpaceGroup AVector="10,0,0" BVector="0,10,0" CVector="0,0,10"/>':'')+
    atoms+body+(periodic?'</SymmetrySystem>':'')+'</AtomisticTreeRoot></XSD>'
}

function workspace(t){
  const dir=fs.mkdtempDisposableSync(path.join(__dirname,'.mn-restraints-'))
  t.after(()=>dir.remove())
  const root=dir.path
  function put(name,data){
    const f=path.join(root,name)
    fs.writeFileSync(f,data)
    return f
  }
  return {root,put}
}

test('read ordinary XSD and both native harmonic layouts, search with stable one-based indices',async t=>{
  const {inspectRestraints:read}=await api
  const {put}=workspace(t)
  const water=read(path.resolve(__dirname,'../runtime/builtin/HOH.xsd'),[1])
  assert.equal(water.atomCount,3)
  assert.equal(water.atoms[0].element,'O')
  assert.deepEqual(water.pairs,[])
  for(const periodic of [true,false]){
    const f=put('molecule.xsd',xsd([first,second],periodic))
    const view=read(f,[3,1],'ca')
    assert.deepEqual(view.pairs,[first,second])
    assert.deepEqual(view.matches,[{index:1,element:'Ca',name:'Ca1',type:''}])
    assert.deepEqual(view.atoms.map(a=>a.index),[3,1,2])
    assert.equal(read(f,[],'O&A').matches[0].index,2)
    assert.equal(read(f,[],'o1-d').matchCount,2)
    assert.equal(read(f,[],'Ca1').matches[0].index,1)
    assert.equal(read(f,[],'Na').matchCount,0)
    assert.equal(read(f).matches,undefined)
  }
  const bulk=put('bulk.xsd',xsd([]).replace(atoms,Array.from({length:125},(_,i)=>
    '<Atom3d ID="'+(i+10)+'" Components="C" Name="C'+i+'"/>').join('')))
  const result=read(bulk,[],'c')
  assert.equal(result.matchCount,125)
  assert.equal(result.matches.length,100)
  assert.equal(result.matches[99].index,100)
})

test('reject ambiguous or invalid pairs and malformed references',async t=>{
  const {validateRestraints:check,inspectRestraints:read}=await api
  const {put}=workspace(t)
  const f=put('input.xsd',xsd([first]))
  assert.deepEqual(check(f,[second,other]).pairs,[first])
  for(const list of [[],[first],[{...first,a:2,b:1}],[second,second],[second,{...second,a:3,b:1}]]){
    assert.throws(()=>check(f,list))
  }
  for(const patch of [{a:1.2},{b:0},{b:4},{a:3},{a:'1'},{distance:0},{force:NaN},{distance:Infinity},{force:-2},{force:'2.5'},{extra:5}]){
    assert.throws(()=>check(f,[{...second,...patch}]))
  }
  for(const [a,b] of [['RestrictsObjects="100"','RestrictsObjects="111"'],['27,83','27,777'],
    ['RestrictedBy','BadLink'],['ID="84"','ID="83"'],['HarmonicMinimum="2.45"','HarmonicMinimum="0"'],
    ['<!DOCTYPE XSD []>','<!DOCTYPE XSD [<!ENTITY ext "unsupported">]>'],['</XSD>','']]){
    assert.throws(()=>read(put('broken.xsd',xsd([first]).replace(a,b))))
  }
})

test('compare endpoint identities, links and parameters, permitting physical motion only after placement',async t=>{
  const {verifyRestraints:verify}=await api
  const {put}=workspace(t)
  const f=put('before.xsd',xsd([first],true))
  const g=put('after.xsd',xsd([second,first],true))
  assert.equal(verify(f,g,[second]).pairs.length,2)
  const moved=put('moved.xsd',xsd([first,second],true).replace('0.235','0.237'))
  assert.equal(verify(g,moved).pairs.length,2)
  assert.throws(()=>verify(f,moved,[second]))
  assert.throws(()=>verify(g,f))
  for(const [a,b] of [['force',''],['"2.45"','"2.44"'],['"250"','"90"'],['27,84','83,84'],
    ['Name="O2"','Name="O4"'],['Components="Ca"','Components="Mg"'],['UserID="12"','UserID="2"']]){
    const altered=a==='force'?xsd([other,second]):xsd([first,second],true).replace(a,b)
    assert.throws(()=>verify(g,put('bad.xsd',altered)))
  }
})

test('in-memory MCP runs a local stub only, accepts checked output and rejects stale, unsafe or missing results',{skip:process.platform!=='win32'},async t=>{
  const {registerRestraints}=await api
  const {root,put}=workspace(t)
  os.setPriority(0,os.constants.priority.PRIORITY_LOW)
  const runMatScript=put('RunMatScript.bat',[
    '@echo off','if not "%1 %2 %3 %4"=="-project -np 2 restraints" exit /b 3',
    'if not exist input.xsd exit /b 4','if not exist restraints.pl exit /b 5',
    'mkdir restraints_Files\\Documents','copy "%~dp0result.xsd" "restraints_Files\\Documents\\input.xsd" >nul',
    'if not exist "%~dp0skip" >restraints.pl.out echo RESTRAINTS_SAVED=1','exit /b 0',''
  ].join('\r\n'))
  const server=new McpServer({name:'local-restraint-test',version:'1'})
  registerRestraints(server,{
    workRoot:root,projectRoot:path.join(root,'work'),projectSessionPinned:true,
    sessionFile:path.join(root,'session.json'),queueDir:path.join(root,'queue'),
    installRoot:root,binDir:root,runMatScript,maxOutputBytes:1000
  },v=>({content:[{type:'text',text:JSON.stringify(v)}]}))
  const client=new Client({name:'local',version:'1'})
  const [a,b]=InMemoryTransport.createLinkedPair()
  await server.connect(a)
  await client.connect(b)
  try{
    const inputDocument=put('before.xsd',xsd([first],true))
    const ask=async extra=>{
      const reply=await client.callTool({name:'ms_structure_restraints',
        arguments:{inputDocument,analysis:'Restraints',pairs:[second,other],cores:2,...extra}})
      assert(!reply.isError,reply.content[0].text)
      return JSON.parse(reply.content[0].text)
    }
    put('result.xsd',xsd([first,second,other],true))
    const valid=await ask({})
    assert(valid.ok,valid.error)
    assert.equal(valid.addedCount,2)
    assert.notEqual(valid.outputDocument,inputDocument)
    assert.deepEqual(valid.pairs,[first,second,other])
    const script=fs.readFileSync(path.join(valid.jobDir,'restraints.pl'),'utf8')
    assert(script.includes('[$atoms->[$i-1],$atoms->[$j-1]]'))
    assert(script.includes('CreateRestraint("Harmonic"'))
    assert(script.includes("[2,'O',2.349")||script.includes("[2,'O',2.35,0,0]"))
    assert(script.includes('[1,3,2.55,250]'))
    assert.equal((await ask({inputDocument:'../outside.xsd'})).ok,false)
    assert.equal((await ask({pairs:[first]})).ok,false)
    put('result.xsd',xsd([second,other],true))
    assert.equal((await ask({})).ok,false)
    put('result.xsd',xsd([first,second,other],true))
    put('skip','no completion marker')
    assert.equal((await ask({})).ok,false)
    assert.equal(fs.readFileSync(inputDocument,'utf8'),xsd([first],true))
  }finally{
    await client.close()
    await server.close()
  }
})

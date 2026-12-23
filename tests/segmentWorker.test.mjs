import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {pathToFileURL} from 'node:url'
import {setTimeout as sleep} from 'node:timers/promises'
import {execFileSync} from 'node:child_process'

// Exercise real detached workers, disk records and locking with a tiny deterministic engine.
const analyzer=String.raw`
import fs from 'node:fs'
import path from 'node:path'
import {setTimeout as delay} from 'node:timers/promises'
export async function analyzeSegments(plan,{outDir,onProgress}){
  const name=path.basename(plan.segments[0].path)
  if(name==='lost.xtd')process.exit(3)
  if(name==='error.xtd')throw Error('合成轨迹首帧无效')
  onProgress({segment:1,segments:1,frame:1,frames:1,timePs:0,duplicates:0})
  if(name==='slow.xtd')await delay(450)
  onProgress({segment:1,segments:1,frame:2,frames:2,timePs:1,duplicates:0})
  const summary={frames:2,durationPs:1,duplicates:0}
  const write=(n,data)=>fs.writeFileSync(path.join(outDir,n),data,{flag:'wx'})
  write('summary.json',JSON.stringify(summary))
  if(name!=='partial.xtd')write('frame-index.csv','frame\n1\n2\n')
  if(plan.bridges.length)write('calcium-bridges.csv','sample\n1\n')
  return {summary}
}
`
const {join}=path
async function fixture(t,name='ok'){
  const root=fs.mkdtempSync(join(os.tmpdir(),'mn-segment-test-'))
  const data=join(root,'state'),file=join(root,'分段.molp'),xtd=join(root,name+'.xtd'),trj=join(root,name+'.trj')
  t.after(()=>{
    assert.equal(path.dirname(root),path.resolve(os.tmpdir()))
    assert.match(path.basename(root),/^mn-segment-test-/)
    fs.rmSync(root,{recursive:true,force:true,maxRetries:5,retryDelay:100})
  })
  fs.mkdirSync(data)
  const project={projectId:'synthetic',segments:{segments:[{path:xtd}],bridges:[],cutoff:''}}
  fs.writeFileSync(file,JSON.stringify(project))
  fs.writeFileSync(xtd,'<test/>')
  fs.writeFileSync(trj,'frames')
  const worker=join(root,'segmentWorker.mjs')
  fs.copyFileSync(new URL('../runtime/segmentWorker.mjs',import.meta.url),worker)
  fs.writeFileSync(join(root,'queue.mjs'),'export {exclusive} from '+JSON.stringify(new URL('../runtime/queue.mjs',import.meta.url).href))
  fs.writeFileSync(join(root,'segments.mjs'),analyzer)
  const url=pathToFileURL(worker).href
  const {startSegments,segmentStatus}=await import(url)
  const args=[project,file,data]
  const start=()=>startSegments(...args)
  const query=(id,p=project)=>segmentStatus(id,data,p,file)
  async function poll(id,stop=s=>s.state!=='running'){
    for(let i=0;i<200;i++){
      const s=await segmentStatus(id,data)
      if(stop(s))return s
      await sleep(30)
    }
    assert.fail('分段分析超时')
  }
  return {root,data,file,project,args,url,xtd,trj,start,query,poll}
}

test('client can exit after launch, progress survives and duplicate starts are blocked',async t=>{
  const {args,url,root,query,poll,start,project}=await fixture(t,'slow')
  const script='import {startSegments} from '+JSON.stringify(url)+';console.log(JSON.stringify(await startSegments(...'+JSON.stringify(args)+')))'
  const {id}=JSON.parse(execFileSync(process.execPath,['--input-type=module','-e',script],{encoding:'utf8',windowsHide:true}))
  assert.match(id,/^[a-f0-9]{16}$/)
  const first=await poll(id,s=>s.progress||s.state!=='running')
  assert.equal(first.state,'running',first.error)
  assert.equal(first.progress.frame,1)
  await assert.rejects(start(),/重复提交/)
  const done=await poll(id)
  assert.equal(done.state,'completed',done.error)
  assert.equal(done.progress.frame,2)
  assert.equal(done.summary.frames,2)
  assert.equal(done.outDir,join(root,'分段_Results','Segments',id))
  assert.deepEqual(await query(id,{...project,name:'改名'}),done)
  assert.match((await query(id,{...project,projectId:'different'})).error,/其他项目/)
  const changed=structuredClone(project)
  changed.segments.segments[0].offsetPs=1
  assert.match((await query(id,changed)).error,/设置已变化/)
  fs.appendFileSync(done.files.index,'unexpected')
  assert.equal((await query(id)).state,'failed')
})

test('new run uses unique output directory and source changes invalidate the saved result',async t=>{
  const {project,root,file,trj,poll,start,query}=await fixture(t)
  project.outputRoot=join(root,'输出')
  fs.mkdirSync(project.outputRoot)
  project.segments.bridges.push({ca:1,left:[2,3],right:[4,5]})
  project.segments.cutoff=2.5
  fs.writeFileSync(file,JSON.stringify(project))
  const first=await poll((await start()).id)
  assert.equal(first.state,'completed',first.error)
  assert.equal(first.outDir,join(project.outputRoot,'分段_Results','Segments',first.id))
  assert.ok(fs.existsSync(first.files.details))
  const next=await poll((await start()).id)
  assert.equal(next.state,'completed',next.error)
  assert.notEqual(first.id,next.id)
  assert.deepEqual(await query(first.id),first)
  fs.appendFileSync(trj,'extra')
  assert.match((await query(next.id)).error,/原始轨迹已变化/)
})

for(const [name,why] of [['lost',/已中断/],['error',/合成轨迹/],['partial',/frame-index/]]){
  test('never report completion for '+name,async t=>{
    const {start,poll}=await fixture(t,name)
    const s=await poll((await start()).id)
    assert.equal(s.state,'failed')
    assert.match(s.error,why)
    assert.equal(s.summary,undefined)
  })
}

test('reject unsafe ids, invalid times, duplicate or missing inputs before dispatch',async t=>{
  const {query,project,start,trj,data}=await fixture(t)
  await assert.rejects(query('../state'),/无效/)
  const list=project.segments.segments
  list[0].stepPs=0
  await assert.rejects(start(),/帧间隔/)
  delete list[0].stepPs
  list.push({...list[0]})
  await assert.rejects(start(),/重复/)
  list.pop()
  fs.unlinkSync(trj)
  await assert.rejects(start(),/缺失/)
  assert.deepEqual(fs.readdirSync(data),[])
})

test('refuse links redirecting state, output or inputs',async t=>{
  const {start,root,data,project,xtd}=await fixture(t)
  const other=join(root,'other')
  fs.mkdirSync(other)
  const link=join(data,'segment-jobs')
  fs.symlinkSync(other,link,'junction')
  await assert.rejects(start(),/重定向/)
  fs.unlinkSync(link)
  const results=join(root,'分段_Results')
  fs.symlinkSync(other,results,'junction')
  await assert.rejects(start(),/重定向/)
  fs.unlinkSync(results)
  const alias=join(root,'alias')
  fs.symlinkSync(root,alias,'junction')
  project.segments.segments[0].path=join(alias,path.basename(xtd))
  await assert.rejects(start(),/链接/)
  fs.unlinkSync(alias)
  assert.deepEqual(fs.readdirSync(other),[])
})

test('concurrent clients cannot run the same project twice, and changed input stops completion',async t=>{
  const {start,trj,poll}=await fixture(t,'slow')
  const attempts=await Promise.allSettled([start(),start()])
  assert.deepEqual(attempts.map(x=>x.status).sort(),['fulfilled','rejected'])
  assert.match(attempts.find(x=>x.reason).reason.message,/重复提交/)
  const {id}=attempts.find(x=>x.value).value
  const running=await poll(id,s=>s.progress||s.state!=='running')
  assert.equal(running.state,'running',running.error)
  fs.appendFileSync(trj,'changed')
  const final=await poll(id)
  assert.equal(final.state,'failed')
  assert.match(final.error,/轨迹已变化/)
  assert.equal(final.summary,undefined)
})

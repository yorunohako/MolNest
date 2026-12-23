;(()=>{
 // Keep one snapshot per mounted step. A queue redraw can replace a card while
 // a read is pending. Never associate that response with the next step or job.
 const states=new Map()
 const finite=Number.isFinite
 const value=n=>String(+n.toPrecision(8))
 function axis(a,b){
  return a!==b&&value(a)===value(b)?[String(a),String(b)]:[value(a),value(b)]
 }
 function fraction(n,a,b){
  if(a===b)return .5
  if(!finite(b-a))return (n/2-a/2)/(b/2-a/2)
  return (n-a)/(b-a)
 }
 function trace(series){
  if(!Array.isArray(series?.points)||!series.key||!series.xLabel||!series.source)return
  // The reader supplies the most recent run, possibly sampled. Missing
  // observations break the stroke. A restarted x axis begins a new run.
  const points=[]
  let previous,breakLine=true
  for(const p of series.points){
   if(!Array.isArray(p)||!finite(p[0])||!finite(p[1])){breakLine=true;continue}
   const [x,y]=p
   if(x<=previous){points.length=0;breakLine=true}
   points.push({x,y,breakLine})
   previous=x
   breakLine=false
  }
  if(!points.length)return
  const {label,unit,xLabel,threshold,source}=series
  const title=label||'原生曲线',xTitle=xLabel
  const a=points[0].x,{x:b,y:last}=points.at(-1)
  let hi=last,lo=last
  for(const {y} of points){hi=Math.max(hi,y);lo=Math.min(lo,y)}
  if(finite(threshold)){hi=Math.max(hi,threshold);lo=Math.min(lo,threshold)}
  const [bottom,top]=axis(lo,hi),[start,end]=axis(a,b)
  const xPos=x=>(6+388*fraction(x,a,b)).toFixed(2)
  const yPos=y=>(96-88*fraction(y,lo,hi)).toFixed(2)
  const line=points.map(({x,y,breakLine})=>(breakLine?'M':'L')+xPos(x)+' '+yPos(y)+(breakLine?'h0':'')).join('')
  const target=finite(threshold)?'<path class="mnLiveLimit" vector-effect="non-scaling-stroke" d="M6 '+yPos(threshold)+'H394"/>':''
  const marker='M'+xPos(b)+' '+yPos(last)+'h0'
  const desc=[title,xTitle+' '+start+(a!==b?' 至 '+end:''),'最新值 '+last,unit,finite(threshold)?'阈值 '+threshold:''].filter(Boolean).join(' · ')
  const html='<figure><figcaption><b>'+esc(title)+'</b><span>最新值 <strong>'+esc(last)+'</strong> '+esc(unit)+'</span>'+
    (target?'<span class="mnLiveThreshold">阈值 '+esc(threshold)+'</span>':'')+'</figcaption>'+
    '<div class="mnLivePlot"><div class="mnLiveY">'+(hi===lo?'<span>'+top+'</span>':'<span>'+top+'</span><span>'+bottom+'</span>')+'</div>'+
    '<svg role="img" aria-label="'+esc(desc)+'" viewBox="0 0 400 104" preserveAspectRatio="none">'+
    '<path class="mnLiveGrid" vector-effect="non-scaling-stroke" d="M6 8H394M6 52H394M6 96H394"/>'+target+
    '<path class="mnLiveStroke" vector-effect="non-scaling-stroke" d="'+line+'"/>'+
    '<path class="mnLiveTip" vector-effect="non-scaling-stroke" d="'+marker+'"/></svg>'+
    '<div class="mnLiveX">'+(a!==b?'<span>'+start+'</span><span>'+esc(xTitle)+'</span><span>'+end+'</span>':
      '<span>'+esc(xTitle)+' '+start+' · 仅 1 个数据点</span>')+'</div></div>'+
    (source?'<small>'+esc(source)+'</small>':'')+'</figure>'
  return {key:String(series.key),title,source,html}
 }
 function selectSeries(state,item){
  if(item)state.selected={key:item.key,title:item.title}
 }
 function body(state,running){
  const {data,series,selected,error}=state
  const current=series.find(s=>s.key===selected?.key)
  const missing=selected&&!current
  const choices=missing?[selected,...series]:series
  const time=data?.updatedAt?Date.parse(data.updatedAt):NaN
  const meta=[!running?'上次读取':error&&current?'上次读取 · 刷新失败':'',
   finite(time)?'原生输出 '+new Date(time).toLocaleString():'',
   Number.isSafeInteger(data?.iteration)&&data.iteration>=0?'当前迭代 '+data.iteration+'（Status.txt）':'',
   typeof data?.converged==='boolean'?(data.converged?'已收敛':'未收敛')+'（.pl.out）':'',
   data?.truncated?'部分数据':''].filter(Boolean)
  const tabs=state.showTabs?'<div class="mnLiveTabs" role="group" aria-label="选择曲线">'+
   choices.map(s=>{
    const duplicate=choices.some(other=>other!==s&&other.title===s.title)
    const suffix=duplicate?' · '+(s.source||(running?'等待数据':'暂无数据')):''
    return '<button type="button" data-op="liveSeries:'+esc(s.key)+'" aria-pressed="'+(s.key===selected.key)+'">'+esc(s.title+suffix)+'</button>'
   }).join('')+'</div>':''
  const waiting=missing?'<div class="mnLiveMissing" role="status">'+(running?'等待':'上次读取未包含')+'「'+esc(selected.title)+'」的原生数据。</div>':''
  const note=error&&running?error:data?.note||(!selected?'等待 MS 写入可读数据':'')
  return '<div class="mnLiveHead"><b>'+state.title+'</b><span>'+esc(meta.join(' · '))+'</span></div>'+
    tabs+(current?.html||waiting)+(note?'<p>'+esc(note)+'</p>':'')
 }
 function render(job){
  if(typeof liveProgressSupported==='undefined'||!liveProgressSupported||!sharedQueueRead)return ''
  if(!['compute','official','workflow'].includes(job.kind)||!job.id)return ''
  const s=job.steps?.[job.step-1]
  if(!s||s.step!==job.step)return ''
  const module=s.module||job.module,task=s.task
  const geometry=task==='GeometryOptimization'
  if(!(geometry&&['Forcite','DMol3'].includes(module)||module==='CASTEP'||module==='Forcite'&&task==='Dynamics'))return ''
  const running=job.status==='running'
  const step=job.step,key=JSON.stringify([job.id,step,s.startedAt||job.startedAt])
  let state=states.get(key)
  if(!running&&(!state?.selected||!['completed','failed','stopped','cancelled'].includes(job.status)))return ''
  if(!state){
   state={key,id:job.id,step,series:[],title:geometry?'几何优化 · 收敛曲线':'原生曲线'}
   states.set(key,state)
  }
  state.html=body(state,running)
  return '<mn-live-chart data-trace="'+esc(key)+'"'+(running?' data-running':'')+'>'+state.html+'</mn-live-chart>'
 }
 function mounted(key){
  return [...document.querySelectorAll('mn-live-chart')].find(el=>el.dataset.trace===key)
 }
 function paint(el,state){
  const focus=el.contains(document.activeElement)&&document.activeElement.dataset.op
  const html=body(state,el.hasAttribute('data-running'))
  if(html===state.html)return
  el.innerHTML=html
  state.html=html
  if(focus){
   const button=[...el.querySelectorAll('button')].find(b=>b.dataset.op===focus)
   ;(button||el.querySelector('[aria-pressed=true]'))?.focus({preventScroll:true})
  }
 }
 async function read(el){
  const state=states.get(el.dataset.trace)
  if(!state||state.pending||!el.isConnected||!el.hasAttribute('data-running')||document.hidden)return
  state.pending=true
  try{
   const d=await rpc('liveProgress',{id:state.id})
   if(d?.id!==state.id||d.step!==state.step)throw Error('step changed')
   state.series=d.series.map(trace).filter(Boolean)
   // Pin the first displayed series too. A partial write or a new file may
   // change ordering. Only a deliberate choice may change the selected key.
   if(!state.selected)selectSeries(state,state.series[0])
   state.showTabs ||= state.series.length>1||state.series.some(s=>s.key!==state.selected.key)
   state.data=d
   state.error=''
  }catch{
   state.error='暂时无法读取原生曲线，稍后自动重试。'
  }finally{state.pending=false}
  const target=mounted(state.key)
  if(states.get(state.key)!==state||!target?.hasAttribute('data-running')||document.hidden||dialog.open||readingJob())return
  paint(target,state)
 }
 class LiveChart extends HTMLElement{
  connectedCallback(){
   const state=states.get(this.dataset.trace)
   if(state&&!state.data&&!state.error)queueMicrotask(()=>read(this))
   this.onclick=e=>{
    const button=e.target.closest('button[data-op^="liveSeries:"]')
    if(!button||!state)return
    e.stopPropagation()
    const key=button.dataset.op.slice('liveSeries:'.length)
    selectSeries(state,state.series.find(s=>s.key===key))
    paint(this,state)
   }
  }
  disconnectedCallback(){
   const key=this.dataset.trace
   queueMicrotask(()=>{if(!mounted(key))states.delete(key)})
  }
 }
 customElements.define('mn-live-chart',LiveChart)
 // Use the existing queue timer even when only the raw file has changed.
 function refresh(){queueMicrotask(()=>document.querySelectorAll('mn-live-chart[data-running]').forEach(read))}
 window.MNLiveChart={render,refresh}
})()

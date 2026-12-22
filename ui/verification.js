// Native HTML disclosure keeps the report accessible with a keyboard.
function verificationPlot(q){
 const pts=q.points.filter(p=>p.length===2&&p.every(Number.isFinite))
 if(pts.length<2)return ''
 const xs=pts.map(p=>p[0]),ys=pts.map(p=>p[1])
 const lo=Math.min(...ys),hi=Math.max(...ys),a=Math.min(...xs),b=Math.max(...xs)
 const xy=pts.map(([x,y])=>[a===b?148:6+(x-a)/(b-a)*284,hi===lo?42:76-(y-lo)/(hi-lo)*68])
 const axis=x=>esc(Number(x.toPrecision(6)))
 const desc=esc(q.title+' · '+q.yLabel+' / '+q.xLabel)
 return '<figure class="mnPlot"><figcaption>'+esc(q.title)+'</figcaption><small>'+esc(q.yLabel)+'</small>'+
  '<div class="mnPlotArea"><div><span>'+axis(hi)+'</span><span>'+axis(lo)+'</span></div>'+
  '<svg role="img" aria-label="'+desc+'" viewBox="0 0 296 84" preserveAspectRatio="none">'+
  '<path d="M5 8H291M5 42H291M5 76H291" stroke="currentColor" opacity=".12" fill="none"/>'+
  '<polyline points="'+xy.map(([x,y])=>x.toFixed(2)+','+y.toFixed(2)).join(' ')+'" fill="none" stroke="currentColor" vector-effect="non-scaling-stroke" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg></div>'+
  '<div class="mnVAxis"><span>'+axis(a)+'</span><span>'+esc(q.xLabel)+'</span><span>'+axis(b)+'</span></div>'+
  '<small>'+esc(q.source)+' · '+esc(q.n)+' 点'+(q.n>pts.length?'，显示 '+pts.length+' 点':'')+'</small></figure>'
}
function verificationView(job){
 if(!Array.isArray(job?.verification))return ''
 return job.verification.map(r=>'<details class="mnVerify"><summary>结果核验 · '+esc(r.name)+'<span>'+esc(r.summary)+'</span></summary>'+
   (r.rows.length?'<table><thead><tr><th>指标</th><th>请求</th><th>读回</th></tr></thead><tbody>'+
    r.rows.map(([label,want,got,unit])=>'<tr><td>'+esc(label)+(unit?' <small>'+esc(unit)+'</small>':'')+'</td><td>'+esc(want)+'</td><td class="'+(got==='未确认'?'mnVUnknown':'')+'">'+esc(got)+'</td></tr>').join('')+'</tbody></table>':'')+
   r.notes.map(n=>'<p>'+esc(n)+'</p>').join('')+
   (r.plots.length?'<div class="mnVPlots">'+r.plots.map(verificationPlot).join('')+'</div>':'')+
   (r.file?'<p>结果目录 · '+esc(r.file)+'</p>':'')+'</details>').join('')
}

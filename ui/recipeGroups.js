function recipeSelection(text){
 try{
  const x=JSON.parse(text)
  if(typeof x?.key==='string'&&typeof x.formula==='string'&&typeof x.element==='string'&&Number.isInteger(x.count))return x
 }catch{}
}
function recipeLabel(text,short=false){
 const x=recipeSelection(text)
 if(!x)return text?'配方选择无效':'待选组分'
 const label=key=>labels[key]?.split(' · ')[0]||nameOf(key)
 const name=label(x.key)
 if(short){
  const same=m.components.some(({key})=>key!==x.key&&label(key)===name)
  return name+(same?' · '+x.formula:'')+(x.element?' · '+x.element:'')
 }
 return name+' · '+x.formula+' · '+(x.element?'仅 '+x.element+' 原子':'整个组分')+(/^[A-Z][a-z]?$/.test(x.formula)?' · '+x.count+' 个原子':' · '+x.count+' 个分子')
}

// Only local edits pass this lookup to the next editor or its combo dialog.
// A full draw (including reselecting the same XTD) starts a new check.
const recipeUI=(()=>{
 const fallback='也可改用原子编号或已有 MS 集合。'
 const formulaLabel=formula=>formula.replace(/[0-9]/g,n=>'₀₁₂₃₄₅₆₇₈₉'[n])
 const pending='正在核对配方和轨迹…'
 function field(side,text=''){
  return '<div class="taRecipe" data-recipe-side="'+side+'" data-recipe-value="'+esc(text)+'">'+
   '<div role="status">'+esc(pending)+'</div></div>'
 }
 function option(value,label,selected,disabled=false){
  return '<option value="'+esc(value)+'"'+(selected?' selected':'')+(disabled?' disabled':'')+'>'+esc(label)+'</option>'
 }
 function issueOf(data,text){
  if(!data)return pending
  if(!data.choices.length)return data.warning
  if(!text)return '请选择配方组分'
  const x=recipeSelection(text),c=x&&data.choices.find(row=>row.key===x.key)
  if(c?.error)return c.name+' · '+c.error
  if(!c||data.signature!==x.signature||c.hash!==x.hash||c.count!==x.count||c.formula!==x.formula||
     x.element&&!c.elements.includes(x.element))return '配方或轨迹已变化，请重新选择组分。'
  return ''
 }
 function render(host,data){
  const {recipeSide:side,recipeValue:text}=host.dataset
  const error=issueOf(data,text)
  host.dataset.recipeIssue=error
  const x=!error&&recipeSelection(text)
  const choice=x&&data.choices.find(c=>c.key===x.key)
  const element=x?.element||''
  const keyField=data.choices.length?'<select class="val" aria-label="配方组分 '+side+'" data-recipe-key>'+
   option('','选择组分',!choice)+data.choices.map(c=>option(c.key,(labels[c.key]||c.name+(c.formula?' · '+formulaLabel(c.formula):''))+
    (c.error?'（不可用）':''),choice?.key===c.key,!!c.error)).join('')+'</select>':''
  const atomField=choice?'<select class="val" aria-label="选取范围 '+side+'" data-recipe-element>'+
   option('','整个组分',!element)+choice.elements.map(e=>option(e,'仅 '+e+' 原子',element===e)).join('')+'</select>':''
  const count=choice?(/^[A-Z][a-z]?$/.test(choice.formula)?'':choice.matched+' 个分子 · ')+(element?choice.elementCounts[element]:choice.atoms)+' 个原子':''
  const stale=error&&text?'原选择 · '+recipeLabel(text)+'。'+error:''
  const note=count||stale||(!data.choices.length?'请改用其他分组方式。':'')
  const mode=host.parentElement.querySelector('select')
  const focus=host.contains(document.activeElement)?(document.activeElement.hasAttribute('data-recipe-key')?'key':'element'):null
  const component=keyField&&host.closest('.taEditor')?'<div class="field"><span aria-hidden="true">配方组分 '+side+'</span>'+keyField+'</div>':keyField
  host.innerHTML=component+atomField+'<div role="status">'+esc(note)+'</div>'
  if(mode.disabled||mode.selectedOptions[0]?.disabled)for(const el of host.querySelectorAll('select'))el.disabled=true
  if(focus)host.querySelector('[data-recipe-'+focus+']')?.focus({preventScroll:true})
 }
 function read(group){
  const {recipeSide,recipeValue,recipeIssue}=group.querySelector('[data-recipe-side]').dataset
  if(recipeIssue!=='')throw Error('分组 '+recipeSide+' · '+(recipeIssue||pending))
  return recipeValue
 }
 function lookup(){
  const owner=m,archive=m.archive
  const context=()=>JSON.stringify([file,revision,m.projectId,m.projectRoot,m.projectLibrary,prefs.library,
   m.research.trajectory?.source,m.components,m.components.map(({key})=>[info[key]?.hash,info[key]?.error])])
  const original=context()
  const current=()=>page===8&&m===owner&&m.archive===archive&&original===context()
  const views=new Set()
  const state={views,current,load,expired:()=>state.data&&state.until>0&&performance.now()>=state.until}
  function notify(){
   for(const view of views){
    if(view.live())view.update()
    else views.delete(view)
   }
  }
  async function load(){
   if(state.pending||!current())return
   state.pending=true
   if(state.data){
    state.data=undefined
    notify()
   }
   let data
   try{
    data=await rpc('recipeGroups',{project:m,file})
   }catch(e){data={choices:[],warning:(e.message||String(e))+'。'+fallback}}
   state.pending=false
   if(!current())return
   state.data=data
   // A short editing window, never extended by a cache hit. Failed reads
   // can be retried immediately and aren't inherited by the next edit.
   state.until=data.choices.some(c=>!c.error)?performance.now()+60000:0
   notify()
  }
  return state
 }
 function attach(root,onChange,previous){
  const state=previous?.current()?previous:lookup()
  const modal=root.closest('dialog')
  const live=()=>root.isConnected&&(!modal||modal.open)
  const current=()=>live()&&state.current()
  let started=false,displayed
  const view={live,used:()=>live()&&started,update(){
   if(!started)return
   refresh()
   onChange()
  }}
  for(const other of state.views)if(!other.live())state.views.delete(other)
  state.views.add(view)
  modal?.addEventListener('close',()=>state.views.delete(view),{once:true})
  function refresh(needed=false){
   const fields=root.querySelectorAll('[data-recipe-side]')
   if((needed||fields.length)&&(!started||state.expired())){
    started=true
    if(!state.data||!state.until||state.expired())state.load()
   }
   const result=state.data
   for(const el of fields){
    if(result===displayed&&el.dataset.recipeIssue!==undefined)continue
    if(result){
     el.removeAttribute('aria-busy')
     render(el,result)
    }else if(displayed){
     delete el.dataset.recipeIssue
     el.setAttribute('aria-busy','true')
     for(const select of el.querySelectorAll('select'))select.disabled=true
     el.querySelector('[role=status]').textContent=pending
    }
   }
   displayed=result
   const note=root.querySelector('.taRecipeNote')
   const warning=fields.length&&result?.warning||''
   if(note&&note.dataset.warning!==warning){
    note.dataset.warning=warning
    note.textContent=warning
    if(warning)note.insertAdjacentHTML('beforeend','<button type="button" data-recipe-retry>重新核对</button>')
   }
  }
  root.addEventListener('click',e=>{
   if(e.target.closest('[data-recipe-retry]')&&current())state.load()
  })
  root.addEventListener('input',e=>{
   const host=e.target.closest('[data-recipe-side]')
   const result=state.data
   if(!host||!current()||!result)return
   const key=host.querySelector('[data-recipe-key]').value
   const c=result.choices.find(row=>row.key===key)
   const element=e.target.hasAttribute('data-recipe-element')?e.target.value:''
   const text=c&&!c.error?JSON.stringify({key,hash:c.hash,formula:c.formula,element,count:c.count,signature:result.signature}):''
   host.dataset.recipeValue=text
   render(host,result)
   onChange(host.dataset.recipeSide,text)
   if(state.expired())state.load()
  })
  function issue(item){
   for(const s of ['A','B']){
    if(item['group'+s]!=='Recipe')continue
    const reason=issueOf(state.data,item['selection'+s])
    if(reason)return '分组 '+s+' · '+reason
   }
   return ''
  }
  function recheck(){
   if(!state.data||!current())return
   if([...state.views].some(v=>v.used()))state.load()
   else state.data=undefined
  }
  return {refresh,issue,state,recheck}
 }
 return {attach,field,read}
})()

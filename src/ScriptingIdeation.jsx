import { useState } from 'react'
import { ExternalLink, Image, Search, Sparkles } from 'lucide-react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { api } from './model.js'
import { DEFAULT_IDEATION_DATE_RANGE, IDEATION_DATE_RANGES } from './ideation-options.js'
import { Field } from './WatchComponents.jsx'

const guideUrl = 'https://app.notion.com/p/ccb726ebeb6f824ea8b881f6a0cd03e3'
const number = new Intl.NumberFormat(undefined)
const dateFormat = new Intl.DateTimeFormat(undefined,{dateStyle:'medium'})
const metric = value => value == null ? 'Unavailable' : number.format(value)
const post = (path,body) => api('/scripting/ideation/'+path,{method:'POST',body:JSON.stringify(body)})

function evaluationLabel(evaluation) {
 if (evaluation?.passes==null) return '5× check unavailable'
 const rounded = evaluation.multiple.toFixed(1)
 if (!evaluation.passes && rounded==='5.0') return 'Just below 5×'
 return rounded+'× · '+(evaluation.passes?'Passes':'Below 5×')
}

export default function ScriptingIdeation({onUseReference}) {
 const [query,setQuery] = useState('')
 const [sort,setSort] = useState('most-liked')
 const [postedWithin,setPostedWithin] = useState(DEFAULT_IDEATION_DATE_RANGE)
 const [results,setResults] = useState(null)
 const [selectedId,setSelectedId] = useState(null)
 const [passesOnly,setPassesOnly] = useState(false)
 const [angle,setAngle] = useState('')
 const [transcript,setTranscript] = useState('')
 const [observations,setObservations] = useState('')
 const [consent,setConsent] = useState(false)
 const [breakdown,setBreakdown] = useState(null)
 const [busy,setBusy] = useState('')
 const [error,setError] = useState('')
 const passing = results?.filter(item=>item.evaluation?.passes===true)
 const visibleResults = passesOnly ? passing : results
 const selected = results?.find(item=>item.id===selectedId)
 const evaluation = selected?.evaluation

 async function run(action,work) {
  setBusy(action)
  setError('')
  try { await work() }
  catch (problem) { setError(problem.message) }
  finally { setBusy('') }
 }

 async function search(event) {
  event.preventDefault()
  setResults(null)
  setSelectedId(null)
  setBreakdown(null)
  await run('search',async()=>{
   setResults(await post('search',{query,sort,postedWithin}))
  })
 }

 function select(reference) {
  setSelectedId(reference.id)
  setBreakdown(null)
  setTranscript('')
  setObservations('')
  setError('')
 }

 return <div className="space-y-4">
  <div className="flex flex-wrap items-center justify-between gap-2">
   <h1 className="font-display text-3xl font-semibold">Ideation</h1>
   <a className="btn btn-ghost btn-sm" href={guideUrl} target="_blank" rel="noreferrer">Method guide <ExternalLink size={14}/></a>
  </div>
  {error&&<div className="alert alert-error text-sm" role="alert">{error}</div>}
  <div className="grid items-start gap-4 xl:grid-cols-2">
   <section className="card min-w-0 border border-base-300 bg-base-100">
    <div className="card-body gap-4 p-4">
    <h3 className="card-title text-base">1. Find references</h3>
     <form className="space-y-3" onSubmit={search}>
      <Field label="Topic or niche" value={query} onChange={setQuery}
       disabled={Boolean(busy)} maxLength={200} placeholder="e.g. quitting my 9 to 5 to build a business"/>
      <div className="flex flex-wrap items-end gap-4 text-sm">
       <label className="space-y-1">
        <span className="block font-medium">Sort by</span>
        <select className="select select-bordered select-sm" value={sort} disabled={Boolean(busy)} onChange={event=>setSort(event.target.value)}>
         <option value="most-liked">Most liked</option><option value="relevance">Relevance</option><option value="date-posted">Newest</option>
        </select>
       </label>
       <label className="space-y-1">
        <span className="block font-medium">Posted within</span>
        <select className="select select-bordered select-sm" value={postedWithin} disabled={Boolean(busy)}
         onChange={event=>setPostedWithin(event.target.value)}>
         {IDEATION_DATE_RANGES.map(range=><option key={range.value} value={range.value}>{range.label}</option>)}
        </select>
       </label>
      </div>
      <label className="flex w-fit items-center gap-2 text-sm">
       <input type="checkbox" className="checkbox checkbox-sm" checked={passesOnly}
        onChange={event=>setPassesOnly(event.target.checked)}/>
       <span>Passes 5× only</span>
      </label>
      <button type="submit" className="btn btn-primary btn-sm" disabled={Boolean(busy)||!query.trim()}>
       <Search size={15}/>{busy==='search'?'Searching and checking 5×…':'Search TikTok'}
      </button>
     </form>
     {results?.length===0&&<p className="text-sm text-base-content/70">No TikTok posts matched this search.</p>}
     {results?.length>0&&<p className="text-sm text-base-content/70" role="status">
      {passing.length} of {results.length} pass the 5× rule.
     </p>}
     {passesOnly&&results?.length>0&&passing.length===0&&
      <p className="text-sm text-base-content/70">Turn off the filter to see all results.</p>}
     {visibleResults?.length>0&&<ul className="space-y-2">
      {visibleResults.map(item=><li key={item.id} className="flex items-start gap-3 rounded-box border border-base-300 p-3">
       <a href={item.url} target="_blank" rel="noreferrer" aria-label={'Open TikTok video by @'+item.handle}
        className="relative grid aspect-[3/4] w-18 shrink-0 place-items-center overflow-hidden rounded-lg bg-base-200 sm:w-22">
        <Image size={17} className="text-base-content/55" aria-hidden="true"/>
        {(item.thumbnail||item.thumbnailUrl)&&<img src={item.thumbnail||item.thumbnailUrl} alt=""
         loading="lazy" referrerPolicy="no-referrer" className="absolute inset-0 size-full object-cover"
         onError={event=>{event.currentTarget.style.display='none'}}/>}
       </a>
       <div className="min-w-0 flex-1">
       <div className="flex flex-wrap items-center justify-between gap-2">
        <a className="link link-primary inline-flex items-center gap-1 text-sm font-semibold" href={item.url} target="_blank" rel="noreferrer">
         @{item.handle} <ExternalLink size={13}/>
        </a>
        <button className={'btn btn-xs '+(selected?.url===item.url?'btn-primary':'btn-outline')} type="button"
         disabled={Boolean(busy)} onClick={()=>select(item)} aria-pressed={selected?.url===item.url}>Select</button>
       </div>
       <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-base-content/70">
        <time dateTime={item.date}>Posted {dateFormat.format(new Date(item.date))}</time>
        <span className={'badge badge-sm '+(item.evaluation?.passes?'badge-success':'badge-outline')}>
         {evaluationLabel(item.evaluation)}
        </span>
       </div>
       {item.caption&&<p className="mt-2 line-clamp-2 text-sm">{item.caption}</p>}
       <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-base-content/70">
        <span>{metric(item.views)} views</span><span>{metric(item.likes)} likes</span>
        {item.comments!==null&&<span>{metric(item.comments)} comments</span>}
        {item.shares!==null&&<span>{metric(item.shares)} shares</span>}
       </div>
       </div>
      </li>)}
     </ul>}
    </div>
   </section>
   <div className="min-w-0 space-y-4">
    <section className="card border border-base-300 bg-base-100">
     <div className="card-body gap-3 p-4">
      <h3 className="card-title text-base">2. Evaluate the reference</h3>
      {selected?<>
       <p className="text-sm">Selected <strong>@{selected.handle}</strong></p>
       {evaluation&&<div className="rounded-box bg-base-200 p-3 text-sm space-y-1">
        <p className="font-semibold">{evaluationLabel(evaluation)}</p>
        <p>{metric(evaluation.views)} views · {metric(evaluation.followers)} current followers</p>
       </div>}
       {evaluation?.passes==null&&selected.views!=null&&
        <button className="btn btn-outline btn-sm self-start" disabled={Boolean(busy)} type="button"
         onClick={()=>run('evaluate',async()=>{
          const evaluation = await post('evaluate',{url:selected.url,views:selected.views})
          setResults(items=>items.map(item=>item.id===selected.id?{...item,evaluation}:item))
         })}>
         {busy==='evaluate'?'Checking followers…':'Retry 5× check'}
        </button>}
       <p className="text-xs text-base-content/70">Look at engagement and ask whether you can film this format and tell a real story through it.</p>
      </>:<p className="text-sm text-base-content/70">Select a reference to see its views and the creator’s current follower count.</p>}
     </div>
    </section>
    <section className="card border border-base-300 bg-base-100">
     <div className="card-body gap-3 p-4">
      <h3 className="card-title text-base">3. Deconstruct and rebuild</h3>
      {selected?<>
       <Field label="Your story angle" rows={3} value={angle} onChange={setAngle} maxLength={3000}
        disabled={Boolean(busy)} placeholder="What happened to you, and what do you want your audience to take away?"/>
       <Field label="Transcript (optional)" rows={3} value={transcript} onChange={setTranscript} maxLength={14000}
        disabled={Boolean(busy)} help={selected.platform==='tiktok'?'Monid checks for published TikTok captions if this is blank.':'Paste the spoken words if you have them.'}/>
       <Field label="Visual observations (optional)" rows={3} value={observations} onChange={setObservations} maxLength={8000}
        disabled={Boolean(busy)} placeholder="Add any on-screen hooks, cuts, format, or B-roll you observed."/>
       <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" className="checkbox checkbox-sm" checked={consent} disabled={Boolean(busy)}
         onChange={event=>setConsent(event.target.checked)}/>
        <span>Allow Gemini to use the reference evidence and your angle to create a breakdown.</span>
       </label>
       <button type="button" className="btn btn-primary btn-sm self-start" disabled={Boolean(busy)||!consent||!angle.trim()}
        onClick={()=>run('breakdown',async()=>{
         setBreakdown(null)
         setBreakdown(await post('breakdown',{...selected,angle,transcript,observations,consent}))
        })}>
        <Sparkles size={15}/>{busy==='breakdown'?'Building the breakdown…':'Deconstruct and rebuild'}
       </button>
       {breakdown&&<div className="space-y-3 border-t border-base-300 pt-3">
        <p className="text-xs text-base-content/70">{breakdown.reference.notes}</p>
        <div className="studio-markdown text-sm" aria-live="polite">
         <ReactMarkdown skipHtml disallowedElements={['img']} remarkPlugins={[remarkGfm]}>{breakdown.analysis.text}</ReactMarkdown>
        </div>
        {onUseReference&&<button type="button" className="btn btn-outline btn-sm" onClick={()=>onUseReference(breakdown)}>Use in Scripting Studio</button>}
       </div>}
      </>:<p className="text-sm text-base-content/70">Select a reference to map its hook, story arc, format, and structure onto your own story.</p>}
     </div>
    </section>
   </div>
  </div>
 </div>
}

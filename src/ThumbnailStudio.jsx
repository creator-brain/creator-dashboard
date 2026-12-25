import { useEffect, useState } from 'react'
import { AlertCircle, Image, Sparkles, Upload } from 'lucide-react'
import { api } from './model.js'
import ThumbnailGridPreview from './ThumbnailGridPreview.jsx'
import { DEFAULT_THUMBNAIL_COUNT, THUMBNAIL_COUNTS, THUMBNAIL_FACE_RULES, THUMBNAIL_INSTRUCTION_LIMIT } from './thumbnail-options.js'
import { Field, ReferenceVideo, ThumbnailPicks, useWatchProgress, WatchActivity } from './WatchComponents.jsx'
import { withThumbnailFrames } from './thumbnail-frames.js'

const post = (path, body) => api('/scripting/'+path,{method:'POST',body:JSON.stringify(body)})

export default function ThumbnailStudio({hosted=false,sessionHistory=[],setSessionHistory,onIntegrations,instagramAccessRevision}) {
 const [dragging,setDragging] = useState(false)
 const [source,setSource] = useState('file')
 const [videoFile,setVideoFile] = useState(null)
 const [url,setUrl] = useState('')
 const [account,setAccount] = useState(null)
 const [hostedReady,setHostedReady] = useState(null)
 const [instructions,setInstructions] = useState('')
 const [context,setContext] = useState('')
 const [stage,setStage] = useState('')
 const [thumbnailCount,setThumbnailCount] = useState(DEFAULT_THUMBNAIL_COUNT)
 const [consent,setConsent] = useState(false)
 const [jobLoading,setJobLoading] = useState(false)
 const [connecting,setConnecting] = useState(false)
 const [history,setHistory] = useState([])
 const [result,setResult] = useState(null)
 const [cover,setCover] = useState(null)
 const [notice,setNotice] = useState('')
 const [error,setError] = useState('')
 const {progress,running:watchRunning,reset} = useWatchProgress(!hosted,!hosted&&jobLoading)
 const running = jobLoading || watchRunning
 const ready = hosted ? hostedReady===true : account?.connected
 const recent = hosted ? sessionHistory : history
 const pickerDisabled = running || connecting
 const hasSource = source==='file' ? Boolean(videoFile?.size) : Boolean(url.trim())
 const otherWatch = running && progress?.job?.mode && progress.job.mode!=='thumbnails'
 useEffect(()=>{
  const controller = new AbortController()
  const options = {signal:controller.signal}
  if (hosted) {
   api('/scripting/thumbnails/status',options).then(status=>{
    if (!controller.signal.aborted) setHostedReady(status.configured)
   }).catch(problem=>{if (!controller.signal.aborted) setError(problem.message)})
   return ()=>controller.abort()
  }
  api('/scripting/chatgpt/status',options).then(status=>{
   if (controller.signal.aborted) return
   setAccount(status)
   if (status.signInResult) setNotice(status.signInResult)
  }).catch(problem=>{if (!controller.signal.aborted) setError(problem.message)})
  api('/scripting/thumbnails/history',options).then(items=>{
   if (!controller.signal.aborted) setHistory(items)
  }).catch(problem=>{if (!controller.signal.aborted) setError(problem.message)})
  return ()=>controller.abort()
 },[hosted])

 function chooseVideo(files) {
  const file = files?.[0]
  if (!file || pickerDisabled) return
  setResult(null)
  if (files.length!==1 || !/\.(mp4|mov|m4v|webm|mkv)$/i.test(file.name) || !file.size || file.size>1024**3) {
   setVideoFile(null)
   setError('Choose one MP4, MOV, M4V, WebM, or MKV video up to 1 GB.')
   return
  }
  setVideoFile(file)
  setError('')
 }

 async function connect() {
  setConnecting(true)
  setError('')
  try {
   const authorization = await post('chatgpt/connect',{returnTo:'thumbnails'})
   window.location.assign(authorization.url)
  } catch (problem) {
   setError(problem.message)
   setConnecting(false)
  }
 }

 async function run(event) {
  event.preventDefault()
  if (!hasSource || !consent || !ready || running) return
  setJobLoading(true)
  setError('')
  setNotice('')
  reset()
  const preferences = instructions.trim()
  try {
   if (hosted) {
    setStage('Opening video on this device…')
    const {analysis,frames} = await withThumbnailFrames(videoFile,async evidence=>{
     setStage('Waiting for the OpenAI API to rank frames…')
     const response = await post('thumbnails/rank',{frames:evidence,consent,count:thumbnailCount,instructions:preferences,context})
     setStage('Preparing JPG downloads…')
     return response
    },(current,total)=>setStage('Sampling frames on this device · '+current+' of '+total))
    const selectedFrames = []
    for (const {frame} of analysis.thumbnails) selectedFrames[frame-1] = frames[frame-1]
    const item = {
     id:crypto.randomUUID(),title:videoFile.name,picks:analysis.thumbnails,frames:selectedFrames,
     requestedCount:analysis.requestedCount,reviewedFrames:analysis.reviewedFrames,
    }
    showResult(item)
    setSessionHistory(items=>[item,...items.slice(0,5)])
    return
   }
   const response = source==='file'
    ? await api('/scripting/thumbnails/local-video?'+new URLSearchParams({name:videoFile.name,count:thumbnailCount,instructions:preferences}),{
      method:'POST',body:videoFile,headers:{'Content-Type':'application/octet-stream','X-Studio-Consent':'true'},
     })
    : await post('watch',{url:url.trim(),mode:'thumbnails',consent,count:thumbnailCount,instructions:preferences})
   if (response.reference.url) setUrl(response.reference.url)
   const {thumbnails:picks,requestedCount,reviewedFrames} = response.analysis
   showResult({reference:response.reference,picks,frames:response.frames,requestedCount,reviewedFrames})
   setHistory(await api('/scripting/thumbnails/history'))
  } catch (problem) {
   setError(problem.message)
  } finally {
   setJobLoading(false)
   setStage('')
  }
 }

 function showResult(item) {
  setResult(item)
  const top = item.picks[0]
  const still = top && item.frames?.[top.frame-1]
  if (still) setCover({image:still.image,label:'Thumbnail at '+top.timestamp})
 }

 return <div className="space-y-5">
  <div className="border-l-4 border-secondary pl-4">
   <h1 className="font-display text-3xl font-semibold">Thumbnails</h1>
   <p className="mt-1 text-sm text-base-content/70">Find video frames that make a strong cover.</p>
  </div>
  {notice&&<div role="status" className="alert alert-info text-sm">{notice}</div>}
  {error&&<div role="alert" className="alert alert-error text-sm"><AlertCircle size={16}/>{error}</div>}
  <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)] xl:grid-cols-[minmax(0,19rem)_minmax(0,1fr)_minmax(0,19rem)] 2xl:grid-cols-[minmax(0,21rem)_minmax(0,1fr)_minmax(0,22rem)]">
   <div className="space-y-4">
    <form onSubmit={run} className="card border border-base-300 bg-base-100">
     <div className="card-body space-y-2 p-4">
      {!hosted&&<div className="join" role="group" aria-label="Video source">
       {[['file','Local video'],['link','Video link']].map(([value,label])=><button key={value} type="button"
        className={`btn btn-sm join-item ${source===value?'btn-primary':'btn-outline'}`} aria-pressed={source===value}
        disabled={running||connecting} onClick={()=>{if(value!==source){setSource(value);setVideoFile(null);setResult(null);setDragging(false)}}}>{label}</button>)}
      </div>}
      {source==='file'?<label
       className={`flex min-h-32 flex-col items-center justify-center gap-2 rounded-box border-2 border-dashed p-4 text-center text-sm focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-primary
        ${pickerDisabled?'opacity-60':'cursor-pointer hover:border-primary'} ${dragging?'border-primary bg-primary/10':'border-base-300 bg-base-200/40'}`}
       onDragOver={event=>{
        event.preventDefault()
        const canDrop = !pickerDisabled && event.dataTransfer.types.includes('Files')
        event.dataTransfer.dropEffect = canDrop ? 'copy' : 'none'
        setDragging(canDrop)
       }}
       onDragLeave={event=>{
        if (!event.relatedTarget || !event.currentTarget.contains(event.relatedTarget)) setDragging(false)
       }}
       onDrop={event=>{
        event.preventDefault()
        setDragging(false)
        chooseVideo(event.dataTransfer.files)
       }}>
       <input type="file" className="sr-only" aria-label="Choose video file"
        accept=".mp4,.mov,.m4v,.webm,.mkv" disabled={pickerDisabled}
        aria-describedby="thumbnail-file-help" onChange={event=>{
         chooseVideo(event.currentTarget.files)
         event.currentTarget.value = ''
        }}/>
       <Upload size={20} aria-hidden="true" className="pointer-events-none text-base-content/65"/>
       <span className="pointer-events-none font-medium">{dragging?'Drop video here':'Drag a video here or browse files'}</span>
       <span id="thumbnail-file-help" className="pointer-events-none text-xs text-base-content/65">{hosted?
        'Up to 1 GB in a format your browser can play. The original stays on your device.':
        'MP4, MOV, M4V, WebM, or MKV · up to 1 GB. The original video stays on this Mac.'}</span>
       {videoFile&&<span className="pointer-events-none max-w-full break-all text-xs font-medium" role="status">{videoFile.name}</span>}
      </label>:<>
       <Field label="Public Reel or YouTube URL" value={url} onChange={value=>{setUrl(value);setResult(null)}} disabled={running||connecting}
        placeholder="https://www.instagram.com/reel/…"/>
       <ReferenceVideo value={result?.reference?.url===url ? result.reference : {url}} frame={result?.reference?.url===url ? result.frames?.[0] : null}/>
      </>}
      {!hosted&&<div className="flex flex-wrap items-center gap-2 text-sm">
       {account?.connected&&<span>{account.email?'ChatGPT connected as '+account.email:'ChatGPT connected'}</span>}
       <button type="button" className="btn btn-outline btn-xs" disabled={!account||running||connecting}
        onClick={connect}>{account?.connected?'Reconnect':'Continue with ChatGPT'}</button>
      </div>}
      {hosted&&hostedReady===false&&<p role="status" className="text-sm text-base-content/75">
       AI suggestions become available once the OpenAI API key is configured. You can still preview your own cover in the grid.
      </p>}
      <label className="flex items-center justify-between gap-3 text-sm">
       <span>Number of suggestions</span>
       <select className="select select-bordered select-sm w-20" value={thumbnailCount} disabled={pickerDisabled}
        onChange={event=>setThumbnailCount(Number(event.target.value))}>
        {THUMBNAIL_COUNTS.map(count=><option key={count} value={count}>{count}</option>)}
       </select>
      </label>
      <fieldset className="space-y-3 rounded-box border border-base-300 bg-base-200/40 p-3">
       <legend className="px-1 text-sm font-semibold">{hosted?'Instructions for OpenAI':'Instructions for ChatGPT'}</legend>
       <ul className="list-disc space-y-1 pl-4 text-sm leading-relaxed">
        {THUMBNAIL_FACE_RULES.map(rule=><li key={rule}>{rule}</li>)}
       </ul>
       <Field label="Additional instructions (optional)" rows={3} maxLength={THUMBNAIL_INSTRUCTION_LIMIT}
        value={instructions} onChange={setInstructions} disabled={pickerDisabled}
        placeholder="For example, favor frames where the product label is readable."/>
       {hosted&&<Field label="Video topic or transcript excerpt (optional)" rows={3} maxLength={1000}
        value={context} onChange={setContext} disabled={pickerDisabled} placeholder="Add context the frames alone may miss."/>}
      </fieldset>
      <label className="flex items-start gap-2 text-sm">
       <input type="checkbox" className="checkbox checkbox-sm" checked={consent} disabled={!ready||running}
        onChange={event=>setConsent(event.target.checked)}/>
       <span>{hosted?'Allow the OpenAI API to rank sampled frames using the context and instructions above.':
        'Allow Watch to send sampled frames and the transcript to OpenAI using your ChatGPT plan.'}</span>
      </label>
      <button className="btn btn-primary btn-sm self-start" disabled={running||connecting||!hasSource||!consent||!ready}>
       <Sparkles size={15}/> {jobLoading?'Finding thumbnails…':'Suggest thumbnails'}
      </button>
      {hosted ? stage&&<p role="status" className="text-sm">{stage}</p> : otherWatch?<p className="text-xs text-base-content/65">Scripting Studio is running Watch. You can start when it finishes.</p>:
       <WatchActivity progress={progress?.job?.mode==='thumbnails'?progress:null} starting={jobLoading}/>}
     </div>
    </form>
    {recent.length>0&&<div className="card border border-base-300 bg-base-100">
     <div className="card-body p-4">
      <h2 className="card-title text-base">{hosted?'Suggestions in this session':'Recent suggestions'}</h2>
      {recent.slice(0,8).map(item=><button key={item.id} type="button"
       className="btn btn-ghost btn-sm justify-start overflow-hidden" disabled={running}
       onClick={()=>{
        setVideoFile(null)
        if (item.reference?.url) {setSource('link');setUrl(item.reference.url)}
        else {setSource('file');setUrl('')}
        showResult(item)
        setError('')
       }}>
       <span className="truncate">{item.title}</span>
       <span className="ml-auto shrink-0 text-xs opacity-70">{item.picks.length} picks</span>
      </button>)}
     </div>
    </div>}
   </div>
   <div className="card border border-base-300 bg-base-100">
    <div className="card-body p-4">
     {result?<>
      {result.requestedCount && result.picks.length<result.requestedCount&&<p role="status" className="rounded-box bg-base-200 p-3 text-sm">
       {result.picks.length} of {result.requestedCount} suggestions from {result.reviewedFrames} reviewed frames. Only frames that passed the thumbnail checks are shown.
      </p>}
      <ThumbnailPicks picks={result.picks} frames={result.frames||[]} selectedImage={cover?.image} onPreview={setCover}/>
     </>:
      <div className="grid min-h-52 place-content-center justify-items-center gap-2 text-center text-sm text-base-content/65">
       <Image size={25} aria-hidden="true"/>
       <p>Suggested frames and JPG downloads will appear here.</p>
      </div>}
    </div>
   </div>
   <ThumbnailGridPreview cover={cover} onPreview={setCover} onIntegrations={onIntegrations} accessRevision={instagramAccessRevision}/>
  </div>
 </div>
}

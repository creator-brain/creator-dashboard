import { useEffect, useId, useState } from 'react'
import { Download, Film, ExternalLink } from 'lucide-react'
import { api } from './model.js'
import { referenceSource } from './scripting-reference.js'

function Field({label,value,onChange,placeholder='',rows=0,disabled=false,help,maxLength}) {
 const id = useId()
 const helpId = help ? id + '-help' : undefined
 const inputProps = {id, disabled, value:value||'', onChange:event=>onChange(event.target.value), placeholder, maxLength, 'aria-describedby':helpId}
 return <div className="space-y-1.5">
  <label className="block text-sm font-medium" htmlFor={id}>{label}</label>
  {rows
   ? <textarea {...inputProps} className="textarea textarea-bordered w-full resize-y text-sm font-normal" rows={rows}/>
   : <input {...inputProps} className="input input-bordered w-full text-sm font-normal"/>}
  {help&&<p id={helpId} className="text-xs text-base-content/65">{help}</p>}
 </div>
}
const WATCH_STAGES = {
 start: 'Starting Watch',
 setup: 'Checking the local Watch installation',
 'receiving-file': 'Reading local video file',
 captions: 'Checking for captions',
 download: 'Downloading video',
 'video-only': 'Downloading video-only stream',
 frames: 'Extracting timestamped frames',
 'cover-frames': 'Sampling additional frames for covers',
 ocr: 'Reading on-screen text locally',
 'local-video': 'Downloading video and extracting frames',
 'chatgpt-connect': 'Checking ChatGPT connection',
 chatgpt: 'Sending frames and transcript to ChatGPT',
 'chatgpt-accepted': 'Waiting for ChatGPT to start the analysis',
 'chatgpt-writing': 'ChatGPT is writing the reference analysis',
 transcribe: 'Transcribing speech locally',
 finalize: 'Preparing results',
 complete: 'Watch finished',
 failed: 'Watch ended with an error',
}
function watchTime(milliseconds) {
 const seconds = Math.max(0, Math.floor(milliseconds / 1000))
 return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0')
}
function WatchActivity({progress, starting, onHistory}) {
 const job = progress?.job
 if (!job && !starting) return null
 const stages = job?.stages || []
 const latest = stages.at(-1)
 const elapsed = (job?.status === 'running' ? progress.observedAt : latest?.at) - stages[0]?.at
 return <div className="rounded-box border border-base-300 bg-base-200/40 p-3 text-sm">
  <div className="flex items-center justify-between gap-2">
   <span role="status" className="font-medium">{job?.mode==='thumbnails' && latest?.stage==='chatgpt-writing'
    ? 'ChatGPT is choosing thumbnail frames' : WATCH_STAGES[latest?.stage] || WATCH_STAGES.start}</span>
   {Number.isFinite(elapsed)&&<span className="tabular-nums text-xs text-base-content/65">{watchTime(elapsed)} elapsed</span>}
  </div>
  {job?.status==='failed'&&job.error&&<p className="mt-2 text-error">{job.error}</p>}
  {stages.length>0&&<details className="mt-2">
   <summary className="cursor-pointer text-xs font-medium">Watch activity log</summary>
   <ol className="mt-1 space-y-1 text-xs text-base-content/75">
    {stages.map(({stage,at},index)=><li key={index}>
     <span className="mr-2 tabular-nums">{watchTime(at-stages[0].at)}</span>{WATCH_STAGES[stage]}
    </li>)}
   </ol>
  </details>}
  {job?.hasAnalysis&&onHistory&&<button type="button" className="btn btn-link btn-xs mt-1 px-0" onClick={onHistory}>View saved analysis in History</button>}
 </div>
}
function ReferenceVideo({value, frame}) {
 const source = referenceSource(value)
 if (!source) return null
 const url = new URL(source.url)
 const provider = url.hostname.endsWith('instagram.com') ? 'Instagram' :
  url.hostname.endsWith('tiktok.com') ? 'TikTok' : 'YouTube'
 const videoId = provider!=='YouTube' ? null : url.searchParams.get('v') || url.pathname.split('/').filter(Boolean).at(-1)
 const image = frame?.image || source.thumbnail || (videoId ? 'https://i.ytimg.com/vi/'+videoId+'/hqdefault.jpg' : null)
 return <a href={source.url} target="_blank" rel="noopener noreferrer"
  className="flex items-center gap-3 rounded-box border border-base-300 bg-base-200/40 p-2 hover:bg-base-200">
  <div className="grid h-16 w-20 shrink-0 place-items-center overflow-hidden rounded-lg bg-base-300 text-base-content/60">
   <Film size={20} aria-hidden="true" className="col-start-1 row-start-1"/>
   {image&&<img key={image} src={image} alt="" loading="lazy" referrerPolicy="no-referrer"
    className="col-start-1 row-start-1 h-full w-full object-cover"
    onError={event=>{event.currentTarget.hidden=true}}/>}
  </div>
  <div className="min-w-0 flex-1">
   <div className="truncate text-sm font-medium">{source.title || 'Reference video'}</div>
   <div className="mt-1 text-xs text-base-content/70">Watch on {provider}</div>
  </div>
  <ExternalLink size={15} className="shrink-0" aria-hidden="true"/>
 </a>
}
function ThumbnailPicks({picks, frames, selectedImage, onPreview}) {
 const headingId = useId()
 if (!Array.isArray(picks)) return null
 return <section aria-labelledby={headingId} className="space-y-2 border-t border-base-300 pt-3">
  <h3 id={headingId} className="text-sm font-semibold">Suggested thumbnails</h3>
  {picks.length===0?<p className="text-xs text-base-content/65">ChatGPT returned no usable thumbnail picks for these frames.</p>:
   <div className="grid items-start gap-4 [grid-template-columns:repeat(auto-fill,minmax(min(100%,16rem),1fr))]">
    {picks.map(({frame,timestamp,reason}, index)=>{
     const still = frames[frame-1]
     return <article key={frame} className="min-w-0 rounded-box border border-base-300">
      <div className="flex items-center justify-between gap-2 px-3 py-2">
       <span className="text-sm font-semibold">{index===0?'Top pick':'Alternative '+index}</span>
       <span className="rounded-md bg-base-200 px-2 py-0.5 text-xs tabular-nums text-base-content/75">{timestamp}</span>
      </div>
      {still&&<img src={still.image} alt={'Thumbnail candidate from '+timestamp}
       className="block h-auto max-h-96 w-full bg-base-200 object-contain"/>}
      <div className="space-y-2 px-3 pt-3 pb-3">
       <p className="text-sm leading-relaxed wrap-anywhere">{reason}</p>
       {still&&<div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <button type="button" className={`btn btn-xs ${selectedImage===still.image?'btn-primary':'btn-outline'}`}
         aria-pressed={selectedImage===still.image} onClick={()=>onPreview({image:still.image,label:'Thumbnail at '+timestamp})}>
         {selectedImage===still.image?'In grid preview':'Preview in grid'}
        </button>
        <a className="btn btn-link btn-xs px-0" href={still.image} download={'thumbnail-'+timestamp.replace(/[^0-9]+/g,'-')+'.jpg'}>
         <Download size={13}/> Download JPG
        </a>
       </div>}
      </div>
     </article>
    })}
    {picks.some(pick=>!frames[pick.frame-1])&&<p className="text-xs text-base-content/65 col-span-full">This older result has no saved stills. Run Suggest thumbnails again to see the images.</p>}
   </div>}
 </section>
}
export function useWatchProgress(active, starting) {
 const [progress, setProgress] = useState(null)
 const running = starting || progress?.job?.status==='running'
 useEffect(()=>{
  if (!active && !running) return
  const controller = new AbortController()
  let timer
  async function check() {
   try {
    const result = await api('/scripting/watch/progress',{signal:controller.signal})
    if (!controller.signal.aborted) setProgress(result)
   } catch { /* The Watch request reports processing failures separately. */ }
   if (running && !controller.signal.aborted) timer=setTimeout(check,1000)
  }
  check()
  return ()=>{controller.abort();clearTimeout(timer)}
 },[active,running])
 return { progress, running, reset:()=>setProgress(null) }
}

export { Field, WatchActivity, ReferenceVideo, ThumbnailPicks }

import { useEffect, useRef, useState } from 'react'
import { Image, Instagram, Upload } from 'lucide-react'
import { api } from './model.js'

const GRID_SIZE = 9
const RECENT_POSTS = GRID_SIZE - 1
const MAX_IMAGE_SIZE = 20 * 1024 * 1024
const imageTypes = ['image/jpeg','image/png','image/webp','image/avif']

export default function ThumbnailGridPreview({cover,onPreview,onIntegrations,accessRevision}) {
 const [feed,setFeed] = useState({loading:true})
 const [fileError,setFileError] = useState('')
 const customUrl = useRef(null)
 useEffect(()=>{
  const controller = new AbortController()
  api('/meta/scorecard?limit='+RECENT_POSTS,{signal:controller.signal}).then(({scorecard})=>{
   if (!controller.signal.aborted) setFeed({scorecard})
  }).catch(problem=>{
   if (!controller.signal.aborted) setFeed({error:problem.message})
  })
  return ()=>controller.abort()
 },[accessRevision])
 useEffect(()=>{
  if (customUrl.current && cover?.image!==customUrl.current) {
   URL.revokeObjectURL(customUrl.current)
   customUrl.current = null
  }
 },[cover])
 useEffect(()=>()=>{if (customUrl.current) URL.revokeObjectURL(customUrl.current)},[])

 function selectFile(event) {
  const file = event.currentTarget.files?.[0]
  event.currentTarget.value = ''
  if (!file) return
  setFileError('')
  if (!imageTypes.includes(file.type) || !file.size || file.size>MAX_IMAGE_SIZE) {
   setFileError('Choose a JPG, PNG, WebP, or AVIF image up to 20 MB.')
   return
  }
  if (customUrl.current) URL.revokeObjectURL(customUrl.current)
  customUrl.current = URL.createObjectURL(file)
  onPreview({image:customUrl.current,label:file.name})
 }

 const {scorecard,loading,error} = feed
 const posts = scorecard?.posts?.slice(0,RECENT_POSTS) || []
 const emptyCells = RECENT_POSTS - posts.length

 return <aside className="card min-w-0 self-start border border-base-300 bg-base-100" aria-label="Instagram grid preview">
  <div className="card-body gap-3 p-4">
   <div className="flex items-center gap-2">
    <Instagram size={18} aria-hidden="true"/>
    <div className="min-w-0">
     <h2 className="card-title text-base">Instagram grid preview</h2>
     {scorecard?.username&&<p className="truncate text-xs text-base-content/65">@{scorecard.username}</p>}
    </div>
   </div>
   <p className="text-xs text-base-content/70">Preview your cover as the next post, using a centered 3:4 crop.</p>
   <div className="grid grid-cols-3 gap-px overflow-hidden rounded-lg border border-base-300 bg-base-300">
    <div className="relative grid aspect-[3/4] min-w-0 place-items-center bg-base-200" aria-live="polite">
     {cover?<img key={cover.image} src={cover.image} alt={cover.label}
      className="absolute inset-0 size-full object-cover" onError={()=>setFileError('This cover image couldn’t be displayed.')}/>:
      <Image size={20} aria-hidden="true" className="text-base-content/50"/>}
     <span className="absolute inset-x-1 top-1 truncate rounded bg-base-100/90 px-1 py-0.5 text-center text-[10px] font-semibold">
      {cover?'New cover':'Next post'}
     </span>
    </div>
    {posts.map((post,index)=><a key={post.id} href={post.url} target="_blank" rel="noopener noreferrer"
     className="block aspect-[3/4] min-w-0 bg-base-200" aria-label={'Open recent Instagram post '+(index+1)}>
     {post.image&&<img src={post.image} alt="" loading="lazy" referrerPolicy="no-referrer"
      className="size-full object-cover" onError={event=>{event.currentTarget.hidden=true}}/>}
    </a>)}
    {Array.from({length:emptyCells},(_,index)=><div key={index} className="aspect-[3/4] bg-base-200" aria-hidden="true"/>)}
   </div>
   {loading&&<p className="text-xs text-base-content/70" role="status">Loading recent Instagram posts…</p>}
   {!loading&&!scorecard&&<div className="space-y-1">
    <p className="text-xs text-base-content/70">{error||'Unlock Instagram in Integrations to see your recent posts.'}</p>
    <button type="button" className="btn btn-link btn-xs px-0" onClick={onIntegrations}>Open Integrations</button>
   </div>}
   {scorecard&&posts.length===0&&<p className="text-xs text-base-content/70">No recent posts available.</p>}
   <label className="btn btn-outline btn-sm self-start focus-within:outline-2 focus-within:outline-offset-2">
    <Upload size={14} aria-hidden="true"/> Use my own thumbnail
    <input type="file" className="sr-only" aria-label="Use my own thumbnail"
     accept="image/jpeg,image/png,image/webp,image/avif" onChange={selectFile}/>
   </label>
   {fileError&&<p role="alert" className="text-xs text-error">{fileError}</p>}
  </div>
 </aside>
}

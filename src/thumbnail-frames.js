import { MAX_THUMBNAIL_FRAMES } from './thumbnail-options.js'

function waitForMedia(video,event,change) {
 return new Promise((resolve,reject)=>{
  function clear() {
   clearTimeout(timeout)
   video.removeEventListener(event,ready)
   video.removeEventListener('error',failed)
  }
  function ready() { clear(); resolve() }
  function failed() {
   clear()
   reject(new Error('This browser could not decode the video. Try an H.264 MP4 or WebM file.'))
  }
  const timeout = setTimeout(failed,12_000)
  video.addEventListener(event,ready,{once:true})
  video.addEventListener('error',failed,{once:true})
  try { change() } catch { failed() }
 })
}

function drawFrame(video,canvas,maxSide,quality) {
 const scale = Math.min(1,maxSide/Math.max(video.videoWidth,video.videoHeight))
 canvas.width = Math.max(1,Math.round(video.videoWidth*scale))
 canvas.height = Math.max(1,Math.round(video.videoHeight*scale))
 const context = canvas.getContext('2d')
 if (!context) throw Error('This browser could not capture still images.')
 context.drawImage(video,0,0,canvas.width,canvas.height)
 return canvas.toDataURL('image/jpeg',quality)
}

function timestamp(time) {
 const tenths = Math.floor(time*10)
 return String(Math.floor(tenths/600)).padStart(2,'0')+':'+
  String(Math.floor(tenths/10)%60).padStart(2,'0')+'.'+tenths%10
}

export async function withThumbnailFrames(file,review,onProgress) {
 const url = URL.createObjectURL(file)
 const video = document.createElement('video')
 const canvas = document.createElement('canvas')
 video.preload = 'auto'
 video.muted = true
 video.playsInline = true
 try {
  await waitForMedia(video,'loadeddata',()=>{video.src=url})
  const {duration} = video
  if (!Number.isFinite(duration) || duration<=0 || !video.videoWidth) throw Error('Choose a video with a readable duration and picture.')
  const count = Math.min(MAX_THUMBNAIL_FRAMES,Math.max(1,Math.ceil(duration*4)))
  const frames = []
  const times = []
  const seek = async time=>{
   if (Math.abs(video.currentTime-time)>0.002) await waitForMedia(video,'seeked',()=>{video.currentTime=time})
  }
  for (let index=0;index<count;index++) {
   const time = (index+0.5)*duration/count
   await seek(time)
   const image = drawFrame(video,canvas,720,0.68)
   frames.push({
    image:image.length<=150_000 ? image : drawFrame(video,canvas,480,0.6),
    timestamp:timestamp(time),
   })
   times.push(time)
   onProgress(index+1,count)
  }
  const analysis = await review(frames)
  for (const {frame} of analysis.thumbnails) {
   try {
    await seek(times[frame-1])
    frames[frame-1].image = drawFrame(video,canvas,1920,0.9)
   } catch { /* The sampled JPG stays available if a full-size seek fails. */ }
  }
  return {analysis,frames}
 } finally {
  video.removeAttribute('src')
  video.load()
  URL.revokeObjectURL(url)
 }
}

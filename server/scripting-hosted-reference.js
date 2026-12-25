import { safeUrl } from '../src/scripting-reference.js'
import { monidApi } from './scripting-ideation.js'

const text = (value, max) => typeof value === 'string' ? value.trim().slice(0,max) : ''

export async function getHostedReference(raw,lookup=monidApi) {
  const url = safeUrl(raw)
  const host = new URL(url).hostname
  if (host.endsWith('instagram.com')) {
    return {url,title:'Instagram reference',transcript:'',
      notes:'Paste a transcript or add visual observations from the Reel.'}
  }

  const platform = host.endsWith('tiktok.com') ? 'tiktok' : 'youtube'
  const base = '/free/'+platform
  const [details,captions] = await Promise.allSettled([
    lookup(base+'/video',{video:url}),
    lookup(base+'/transcript',{video:url}),
  ])
  if (details.status==='rejected' && captions.status==='rejected') throw captions.reason
  const video = details.status==='fulfilled' ? details.value?.video ?? details.value : null
  const evidence = captions.status==='fulfilled' ? captions.value : null
  const transcript = text(evidence?.text ?? evidence?.transcript?.text,50000)
  return {
    url,
    title:text(video?.title,200) || (platform==='tiktok'?'TikTok reference':'YouTube reference'),
    description:text(video?.text ?? video?.description,6000),
    transcript,
    notes:transcript ? 'Captions imported through Monid. Review them before analysis.' :
      'Monid returned no captions. Paste a transcript or add visual observations.',
  }
}

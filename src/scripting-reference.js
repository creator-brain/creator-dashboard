export function safeUrl(raw) {
  const u = new URL(raw); const host=u.hostname.toLowerCase();
  if(u.protocol!=='https:' || u.username || u.password || !['youtube.com','www.youtube.com','m.youtube.com','youtu.be','instagram.com','www.instagram.com','tiktok.com','www.tiktok.com'].includes(host)) throw Error('Use a public YouTube, Instagram, or TikTok video URL.');
  if(host.endsWith('tiktok.com')) { if(!/^\/@[A-Za-z0-9_.]{1,40}\/(video|photo)\/\d{15,25}\/?$/.test(u.pathname)) throw Error('Use a specific TikTok post URL.');u.search=''; }
  else if(host.includes('instagram.com')) { if(!/^\/(reel|reels|p)\/[A-Za-z0-9_-]+\/?$/.test(u.pathname)) throw Error('Use a specific post or Reel URL.');u.search=''; }
  else if(host==='youtu.be'){if(!/^\/[A-Za-z0-9_-]{11}\/?$/.test(u.pathname)) throw Error('Use a specific YouTube video URL.');u.search='';}
  else if(u.pathname==='/watch'){const v=u.searchParams.get('v');if(!v || !/^[A-Za-z0-9_-]{11}$/.test(v))throw Error('Use a specific YouTube video URL.');u.search='?v='+v;}
  else if(/^\/(shorts|live)\/[A-Za-z0-9_-]{11}\/?$/.test(u.pathname)){u.search='';} else throw Error('Use a specific YouTube video URL.');
  u.hash=''; return u.toString();
}

export function referenceSource(value) {
  let url
  try { url = safeUrl(value?.url?.trim()) }
  catch { return null }
  const source = { url, title: String(value.title || '').slice(0, 200) }
  try {
    const image = new URL(value.thumbnail)
    const host = image.hostname
    const allowed = host === 'i.ytimg.com' || host === 'img.youtube.com' ||
      host.endsWith('.cdninstagram.com') || host.endsWith('.fbcdn.net')
    if (allowed && image.protocol === 'https:' && !image.username && !image.password) {
      source.thumbnail = image.href
    }
  } catch { /* Some providers have no public poster. */ }
  return source
}

import { execFile } from 'node:child_process'
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { promisify } from 'node:util'

const run = promisify(execFile)

export function safeTikTokThumbnail(value) {
  if (typeof value !== 'string' || value.length > 4096) return ''
  try {
    const url = new URL(value)
    return url.protocol === 'https:' && !url.port && !url.username && !url.password &&
      /(^|\.)tiktokcdn(?:-[a-z0-9]+)?\.com$/.test(url.hostname) ? url.href : ''
  } catch {
    return ''
  }
}

export async function prepareThumbnail(video, temp) {
  try {
    const url = new URL(video.thumbnailUrl)
    if (!safeTikTokThumbnail(video.thumbnailUrl) || !/\.heic(?:$|[~/])/i.test(url.pathname)) return video

    const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(5000) })
    if (!response.ok || !response.body || response.headers.get('content-type')?.split(';')[0] !== 'image/heic') return video
    const reader = response.body.getReader()
    const chunks = []
    let size = 0
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > 1_000_000) { await reader.cancel(); return video }
      chunks.push(value)
    }
    const input = join(temp, video.id + '.heic')
    const output = join(temp, video.id + '.jpg')
    await writeFile(input, Buffer.concat(chunks))
    await run('/usr/bin/sips', ['-Z', '240', '-s', 'format', 'jpeg', input, '--out', output], { timeout: 3000 })
    const jpeg = await readFile(output)
    if (jpeg.length <= 120_000) video.thumbnail = 'data:image/jpeg;base64,' + jpeg.toString('base64')
  } catch { /* Leave the original URL available if conversion fails. */ }
  return video
}

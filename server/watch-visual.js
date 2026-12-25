import { execFile } from 'node:child_process'
import { mkdir, readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'

const run = promisify(execFile)
const recognizer = fileURLToPath(new URL('./watch-onscreen-text.swift', import.meta.url))
const SAMPLE_LIMIT = 240
const TEXT_LIMIT = 11_500

export async function downloadVisualReference(url, dir, options) {
  let title = 'Video reference'
  try {
    const { stdout } = await run('yt-dlp', [
      '--ignore-config', '--no-playlist', '--no-progress', '--no-warnings',
      '-f', 'bestvideo[acodec=none][height<=1080]', '--max-filesize', '100M',
      '--print', 'after_move:%(title)j', '-o', join(dir, 'visual.%(ext)s'), '--', url,
    ], options())
    const name = JSON.parse(stdout.trim())
    if (typeof name === 'string' && name.trim()) title = name.trim().slice(0, 200)
  } catch (error) {
    if (error.killed) throw Error('Downloading the video-only stream timed out.')
    if (error.code === 'ENOENT') throw Error('Watch needs yt-dlp to download the video-only stream.')
    throw Error('Could not download a separate video-only stream. Check that the video is public and offers a video-only format.')
  }
  const file = (await readdir(dir)).find(name => /^visual\.(mp4|webm|mkv|mov)$/i.test(name))
  if (!file) throw Error('No video-only file was retrieved. Check that the stream is available and under 100 MB.')
  const path = join(dir, file)
  const { stdout } = await run('ffprobe', [
    '-v', 'error', '-show_entries', 'stream=codec_type:format=duration', '-of', 'json', path,
  ], options())
  const probe = JSON.parse(stdout)
  const duration = Number(probe.format?.duration)
  if (probe.streams?.some(stream=>stream.codec_type === 'audio') ||
      !probe.streams?.some(stream=>stream.codec_type === 'video') ||
      !Number.isFinite(duration) || duration <= 0) {
    throw Error('Watch could not verify a usable video-only stream.')
  }
  return { path, title, duration }
}

function timestamp(seconds) {
  const tenths = Math.round(seconds * 10)
  const minutes = Math.floor(tenths / 600)
  const withinMinute = ((tenths % 600) / 10).toFixed(1).padStart(4, '0')
  return `${String(minutes).padStart(2, '0')}:${withinMinute}`
}

export async function recognizeOnscreenText(video, dir, options) {
  if (process.platform !== 'darwin') throw Error('On-screen text recognition requires macOS.')
  const framesDir = join(dir, 'ocr-frames')
  await mkdir(framesDir)
  const fps = Math.min(3, SAMPLE_LIMIT / video.duration)
  try {
    await run('ffmpeg', [
      '-nostdin', '-v', 'error', '-i', video.path, '-vf', `fps=${fps.toFixed(9)},scale=480:-2`,
      '-frames:v', String(SAMPLE_LIMIT), '-q:v', '4', '-start_number', '0', join(framesDir, '%04d.jpg'),
    ], options())
    const { stdout } = await run('swift', [
      '-module-cache-path', join(dir, 'swift-cache'), recognizer, framesDir,
    ], options())
    const lines = []
    let previous = ''
    let length = 0
    for (const line of stdout.trim().split('\n')) {
      if (!line) continue
      const hit = JSON.parse(line)
      const text = hit.text.trim().replace(/\s+/g, ' ').slice(0, 180)
      const comparable = text.toLowerCase().replace(/[\p{P}\s]+/gu, '')
      if (!comparable || comparable === previous) continue
      previous = comparable
      const row = `[${timestamp(hit.frame / fps)}] ${text}`
      length += row.length + 1
      lines.push(row)
    }
    if (length <= TEXT_LIMIT) return lines.join('\n')
    const longest = Math.max(...lines.map(line => line.length + 1))
    const count = Math.floor(TEXT_LIMIT / longest)
    return Array.from({ length: count }, (_, index) =>
      lines[Math.round(index * (lines.length - 1) / (count - 1))]).join('\n')
  } catch (error) {
    if (error.killed) throw Error('On-screen text recognition timed out.')
    throw Error('On-screen text recognition failed. It needs FFmpeg and Swift with Apple Vision on this Mac.')
  }
}

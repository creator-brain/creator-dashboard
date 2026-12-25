import { execFile } from 'node:child_process'
import { constants } from 'node:fs'
import { access, mkdtemp, readFile, realpath, rm, stat } from 'node:fs/promises'
import { homedir, tmpdir } from 'node:os'
import { delimiter, dirname, join, relative, resolve } from 'node:path'
import { createInterface } from 'node:readline'
import { promisify } from 'node:util'
import { downloadVisualReference, recognizeOnscreenText } from './watch-visual.js'
import { safeUrl } from './scripting-engine.js'
import { MAX_THUMBNAIL_FRAMES } from '../src/thumbnail-options.js'

const run = promisify(execFile)
const MAX_FRAMES = 12
const LOCAL_TIMEOUT = 240_000
async function readable(path, mode) {
  return access(path, mode).then(()=>true,()=>false)
}

async function watchScript() {
  const setting = process.env.SCRIPTING_WATCH_SCRIPT?.trim()
  const home = homedir()
  const roots = [
    join(process.env.CODEX_HOME || join(home,'.codex'),'skills'),
    join(home,'.agents','skills'),
    join(home,'.claude','skills'),
  ]
  const candidates = setting ? [resolve(setting)] : roots.map(root=>join(root,'watch','scripts','watch.py'))
  for (const script of candidates) {
    if (await readable(script,constants.R_OK)) return script
  }
  throw Error(setting ? 'SCRIPTING_WATCH_SCRIPT does not point to a readable Watch script on this computer.' :
    'The Watch skill is missing on this computer. Install Watch or set SCRIPTING_WATCH_SCRIPT to its watch.py file.')
}

async function checkWatchTools(tools, path) {
  const missing = []
  const extensions = process.platform==='win32' ? (process.env.PATHEXT || '.EXE;.CMD;.BAT').split(';') : []
  for (const tool of tools) {
    const candidates = resolve(tool)===tool ? [tool] :
      path.split(delimiter).filter(Boolean).flatMap(dir=>['',...extensions].map(ext=>join(dir,tool+ext)))
    if (!(await Promise.all(candidates.map(bin=>readable(bin,constants.X_OK)))).some(Boolean)) missing.push(tool)
  }
  if (missing.length) throw Error('Watch cannot find '+missing.join(', ')+' on this computer. Install the missing tools and restart Scripting Studio.')
}

async function localSpeechTools() {
  const bin = process.env.SCRIPTING_WHISPER_BIN || '/opt/homebrew/bin/whisper-cli'
  const model = process.env.SCRIPTING_WHISPER_MODEL ||
    join(homedir(), '.cache', 'hyperframes', 'whisper', 'models', 'ggml-small.bin')
  try {
    await Promise.all([access(bin, constants.X_OK), access(model, constants.R_OK)])
    return { bin, model }
  } catch {
    return null
  }
}

async function watchMediaPath(report, dir, localFile) {
  if (localFile) return localFile
  const reported = report.match(/^- \*\*Local media:\*\* \x60([^\x60\r\n]+)\x60$/m)?.[1]
  const media = reported && await realpath(reported).catch(() => null)
  return media && /^watch-[\w-]+\//.test(relative(dir, media)) ? media : null
}

async function frameImage(path) {
  if ((await stat(path)).size > 512 * 1024) return null
  return 'data:image/jpeg;base64,' + (await readFile(path)).toString('base64')
}

async function sampleThumbnailFrames(media, dir, script, options) {
  if (!media) return []
  const out = join(dir, 'cover-frames')
  const {stdout} = await run(process.env.SCRIPTING_WATCH_PYTHON || 'python3', [
    join(dirname(script),'frames.py'), media, out, '--fps','2','--max-frames',String(MAX_THUMBNAIL_FRAMES),'--no-dedup',
  ], options())
  const frames = []
  for (const {path,timestamp_seconds: seconds} of JSON.parse(stdout).frames.slice(0, MAX_THUMBNAIL_FRAMES)) {
    if (dirname(path)!==out || !/^frame_\d+\.jpg$/.test(path.split('/').at(-1)) || !Number.isFinite(seconds) || seconds<0) continue
    const image = await frameImage(path)
    if (!image) continue
    const tenths = Math.floor(seconds*10)
    const minutes = String(Math.floor(tenths/600)).padStart(2,'0')
    const remainder = String(Math.floor(tenths/10)%60).padStart(2,'0')
    frames.push({timestamp:minutes+':'+remainder+(tenths%10 ? '.'+tenths%10 : ''),image})
  }
  return frames
}

async function transcribeLocally(media, dir, speech, env, remaining, onStage) {
  if (!media) return { notes: 'Watch could not retrieve a local audio track for transcription.' }
  onStage('transcribe')
  const audio = join(dir, 'speech.wav')
  const output = join(dir, 'transcript')
  const options = () => ({ cwd: dir, env, timeout: remaining(), maxBuffer: 1024 * 1024 })
  try {
    await run('ffmpeg', ['-nostdin', '-v', 'error', '-i', media, '-map', '0:a:0',
      '-ac', '1', '-ar', '16000', '-c:a', 'pcm_s16le', audio], options())
    await run(speech.bin, ['-m', speech.model, '-f', audio, '-l', 'auto', '-otxt', '-of', output, '-np'], options())
    const transcript = (await readFile(output + '.txt', 'utf8')).trim().slice(0, 50000)
    return transcript
      ? { transcript, notes: 'Speech transcribed on this Mac with whisper.cpp.' }
      : { notes: 'Local transcription did not detect speech.' }
  } catch (error) {
    if (error.killed) return { notes: 'Local speech transcription timed out.' }
    if (String(error.stderr).includes('matches no streams')) return { notes: 'This video has no audio track to transcribe.' }
    return { notes: 'Local speech transcription failed. Captions can be pasted into the Transcript box.' }
  }
}

async function localEvidence(report, dir, url, speech, env, remaining, onStage, media, sampled) {
  const transcriptSection = report.split(/^## Transcript\s*$/m).at(-1)
  let transcript = (transcriptSection.match(/^\x60{3}\s*\n([\s\S]*?)\n\x60{3}\s*$/m)?.[1] || '').slice(0, 50000)
  const frames = []
  for (const [, path, timestamp] of report.matchAll(/^- \x60([^\x60\n]+\.jpg)\x60 \(t=([\d:.]+), reason=.*\)$/gm)) {
    const frameDir = dirname(path)
    const workDir = dirname(frameDir)
    if (dirname(workDir) !== dir || !/^watch-[\w-]+$/.test(workDir.split('/').at(-1)) ||
        frameDir !== join(workDir, 'frames') || resolve(path) !== path) continue
    const image = await frameImage(path)
    if (image) frames.push({ timestamp, image })
    if (frames.length === MAX_FRAMES) break
  }
  let notes = transcript ? 'Transcript provided by Watch.' : 'Watch returned no transcript. Check that a local speech model is configured.'
  if (!transcript && speech) {
    const result = await transcribeLocally(media, dir, speech, env, remaining, onStage)
    transcript = result.transcript || ''
    notes = result.notes
  }
  if (!frames.length && !sampled.length && !transcript) throw Error('Watch found no frames or transcript. ' + notes)
  return {
    reference: {
      url, title: report.match(/^- \*\*Title:\*\* ([^\n]+)/m)?.[1].trim().slice(0, 200) || 'Video reference',
      transcript,
      notes,
    },
    frames: sampled.length && sampled.length >= frames.length ? sampled : frames,
  }
}

function watchFailure(error, localFile) {
  if (error.code === 'ENOENT') return Error('Watch could not start. Check that Python 3.10+ and the Watch skill are accessible.')
  if (error.killed) return Error('Watch timed out. Try again or choose the other Watch mode.')
  const report = [error.stdout,error.stderr].map(value=>String(value||'').slice(-16_000)).join('\n')
  if (/unrecognized arguments|no module named|syntaxerror|python 3\.10/i.test(report)) {
    return Error('Watch could not start with this version of Python or the installed skill. Use Python 3.10+ and update the Watch skill.')
  }
  if (/\b429\b|too many requests|rate limit/i.test(report)) {
    return Error('The video source rate-limited Watch. Retry later.')
  }
  if (/\b403\b|forbidden|login required|log in|sign in|private video|video (?:is )?(?:unavailable|not available)|unavailable video|\b404\b/i.test(report)) {
    return Error('The video source denied access or could not find this post. Check the link on this computer and update yt-dlp.')
  }
  if (/certificate|connection refused|connection reset|network is unreachable|unable to download|download failed|unable to extract/i.test(report)) {
    return Error('Watch could not download the video. Check this computer’s connection and update yt-dlp.')
  }
  if (localFile) return Error('Watch could not read this file. Choose a playable MP4, MOV, M4V, WebM, or MKV video.')
  return Error('Watch could not process the video on this computer. Check that the post plays here and try the other local Watch mode.')
}

export function watchReference(raw, mode, onStage) {
  return extractWatchEvidence(safeUrl(raw), mode, onStage)
}

export async function watchLocalFile(path, title, onStage) {
  const file = await realpath(path)
  const result = await extractWatchEvidence('', 'thumbnails', onStage, file)
  result.reference.title = title
  return result
}

async function extractWatchEvidence(url, mode, onStage = () => {}, localFile) {
  const deadline = Date.now() + LOCAL_TIMEOUT
  const remaining = () => Math.max(1, deadline - Date.now())
  const dir = await mkdtemp(join(await realpath(tmpdir()), 'scripting-watch-'))
  try {
    onStage('setup')
    const script = await watchScript()
    const interpreter = process.env.SCRIPTING_WATCH_PYTHON || 'python3'
    const env = {
      HOME: homedir(),
      PATH: [process.env.PATH,join(homedir(),'.local','bin'),'/opt/homebrew/bin','/usr/local/bin','/usr/bin','/bin'].filter(Boolean).join(delimiter),
      PYTHONDONTWRITEBYTECODE: '1',
    }
    await checkWatchTools([interpreter,'ffmpeg','ffprobe',...(!localFile?['yt-dlp']:[])],env.PATH)
    const visualOptions = () => ({ cwd: dir, env, timeout: remaining(), maxBuffer: 2 * 1024 * 1024 })
    let video
    if (mode === 'visual') {
      onStage('video-only')
      video = await downloadVisualReference(url, dir, visualOptions)
      onStage('frames')
    }
    if (localFile) onStage('frames')
    const args = [script, localFile || video?.path || url, '--engine', 'local', '--out-dir', dir,
      '--detail', 'balanced', '--max-frames', String(MAX_FRAMES)]
    const speech = mode !== 'visual' ? await localSpeechTools() : null
    args.push(...(speech || video ? ['--no-whisper'] : ['--whisper', 'whisperx']))
    const childRun = run(interpreter, args, {
      cwd: dir, env, timeout: remaining(), maxBuffer: 2 * 1024 * 1024,
    })
    const lines = createInterface({ input: childRun.child.stderr, crlfDelay: Infinity })
    lines.on('line', line => {
      if (line.startsWith('[watch] checking metadata/captions')) onStage('captions')
      if (line.startsWith('[watch] downloading media')) onStage('local-video')
    })
    const { stdout } = await childRun.catch(error => { throw watchFailure(error,localFile) })
    const media = mode==='thumbnails' || speech ? await watchMediaPath(stdout, dir, localFile) : null
    let sampled = []
    if (mode==='thumbnails' && media) {
      onStage('cover-frames')
      sampled = await sampleThumbnailFrames(media, dir, script, visualOptions).catch(() => [])
    }
    const result = await localEvidence(stdout, dir, url, speech, env, remaining, onStage, media, sampled)
    if (video) {
      result.reference.title = video.title
      result.reference.notes = 'Video-only watch. Times are approximate and recognized text may need corrections.'
      onStage('ocr')
      try {
        const observations = await recognizeOnscreenText(video, dir, visualOptions)
        if (observations) {
          result.reference.observations = observations
          result.analysis = { mode: 'Watch · On-screen text', text: '## Timestamped on-screen text\n\n' + observations }
        } else {
          result.warning = 'Watch extracted frames. It couldn’t read any on-screen text.'
        }
      } catch (error) {
        result.warning = error.message
      }
    }
    onStage('finalize')
    return result
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}

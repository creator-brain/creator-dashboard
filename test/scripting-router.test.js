import { test } from 'node:test'
import assert from 'node:assert/strict'
import express from 'express'
import { access, mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHash, generateKeyPairSync, sign } from 'node:crypto'
import { createScriptingRouter } from '../server/scripting.js'
import { createStudioChatGPT } from '../server/scripting-chatgpt.js'
import { createNotionProfileStore } from '../server/scripting-profiles.js'

test('studio router: local workflow and cloud/cross-site guardrails',async()=>{
  const dataDir=await mkdtemp(join(tmpdir(),'studio-test-'))
  const app=express();app.use('/studio',express.json(),createScriptingRouter({dataDir,disabled:false,referenceLookup:async url=>({url,title:'mock public reference',transcript:'I tested one thing. It helped. Here is what I learned.'})}));app.use('/disabled',createScriptingRouter({disabled:true}))
  const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));const base=`http://127.0.0.1:${server.address().port}`
  const post=async(path,body,origin='http://127.0.0.1:5173')=>{const r=await fetch(base+'/studio/'+path,{method:'POST',headers:{'content-type':'application/json',origin},body:JSON.stringify(body)});return [r.status,await r.json()]}
  try{assert.equal((await fetch(base+'/disabled/state')).status,503);assert.equal((await post('profile',{name:'Blocked'},'https://example.com'))[0],403);const [ps,p]=await post('profile',{name:'Sample creator',identity:'An example',northStar:'Useful tutorials'});assert.equal(ps,200);const [rs,r]=await post('reference',{url:'https://example.com/mock'});assert.equal(rs,200);const [as,a]=await post('analyze',{reference:r,ai:false});assert.equal(as,200);assert.equal((await post('analyze',{reference:r,ai:true,consent:false}))[0],400);const [ds,d]=await post('draft',{profileId:p.id,brief:'Example brief',analysis:a});assert.equal(ds,200);assert.equal(d.beats.length,6);const state=await(await fetch(base+'/studio/state')).json();assert.equal(state.profiles.length,1);assert.equal(state.history.length,2)}finally{await new Promise(r=>server.close(r));await rm(dataDir,{recursive:true,force:true})}
})


test('Local Watch processes one video at a time and stores analysis without retaining frames', async () => {
  const dataDir = await mkdtemp(join(tmpdir(), 'studio-watch-test-'))
  const calls = []
  const reel = 'https://www.instagram.com/reel/example/'
  let announceExtraction, releaseExtraction
  const reachedExtraction = new Promise(resolve => { announceExtraction = resolve })
  const continueExtraction = new Promise(resolve => { releaseExtraction = resolve })
  const app = express()
  app.use('/studio', express.json(), createScriptingRouter({
    dataDir, disabled: false,
    inspectVideo: async (url, mode, onStage) => {
      calls.push({ url, mode })
      const reference = { url, title: 'Fixture Reel' }
      if (mode === 'visual') {
        onStage('frames')
        announceExtraction()
        await continueExtraction
        onStage('ocr')
        return { reference: { ...reference, observations: '[00:00.0] Start here' },
          analysis: { mode: 'Watch · On-screen text', text: '[00:00.0] Start here' } }
      }
      return { reference: { ...reference, transcript: '[00:00] Have you tried this?' }, frames: [{ timestamp: '00:00', image: 'data:image/jpeg;base64,fixture' }] }
    },
  }))
  const server = app.listen(0, '127.0.0.1')
  await new Promise(resolve => server.once('listening', resolve))
  const base = `http://127.0.0.1:${server.address().port}/studio`
  const post = (path, body) => fetch(base + path, {
    method: 'POST', headers: { 'content-type': 'application/json', origin: 'http://127.0.0.1:5173' },
    body: JSON.stringify(body),
  })
  try {
    assert.equal((await post('/watch', { url: reel, mode: 'gemini', consent: true })).status, 400)
    assert.equal((await post('/watch', { url: reel, mode: 'gemini-standard', consent: true })).status, 400)
    assert.equal(calls.length, 0)
    const local = await (await post('/watch', { url: reel, mode: 'local' })).json()
    assert.equal(local.frames.length, 1)
    assert.equal(local.analysis.hook, 'Have you tried this?')
    assert.equal(local.analysis.wordCount, 4)
    const visual = await (await post('/analyze', { reference: { observations: '0:01 Opens on the finished result.' } })).json()
    assert.equal(visual.hookType, 'Spoken hook unavailable')
    assert.match(visual.observations, /finished result/)
    assert.match(visual.text, /Available evidence[\s\S]+finished result/)
    const request = post('/watch', { url: reel, mode: 'visual', brief: 'Private text' })
    await reachedExtraction
    const progress = await fetch(base + '/watch/progress').then(response => response.json())
    assert.equal(progress.job.status, 'running')
    assert.deepEqual(progress.job.stages.map(entry => entry.stage), ['start', 'frames'])
    assert.doesNotMatch(JSON.stringify(progress), /instagram|Private text/)
    assert.equal((await post('/watch', { url: reel, mode: 'local' })).status, 409)
    releaseExtraction()
    const onscreen = await (await request).json()
    assert.equal(onscreen.analysis.mode, 'Watch · On-screen text')
    const complete = await fetch(base + '/watch/progress').then(response => response.json())
    assert.deepEqual(complete.job.stages.map(entry => entry.stage), ['start', 'frames', 'ocr', 'complete'])
    assert.equal(complete.job.hasAnalysis, true)
    assert.deepEqual(calls, [{ url: reel, mode: 'local' }, { url: reel, mode: 'visual' }])
    const state = await (await fetch(base + '/state')).json()
    assert.equal(state.history.length, 3)
    assert.doesNotMatch(JSON.stringify(state), /data:image/)
    const visualHistory = await fetch(base + '/state').then(response => response.json())
    assert.equal(visualHistory.history[0].output.text, '[00:00.0] Start here')
    const profile = await (await post('/profile', { name: 'Creator' })).json()
    assert.equal((await post('/draft', { profileId: profile.id, brief: 'A real story', analysis: onscreen.analysis })).status, 200)
  } finally {
    releaseExtraction()
    await new Promise(resolve => server.close(resolve))
    await rm(dataDir, { recursive: true, force: true })
  }
})


test('Notion profile storage lists both pages, updates the selected row and supplies the latest values for drafts', async () => {
  const dataDir = await mkdtemp(join(tmpdir(), 'studio-notion-test-'))
  const sourceId = 'b2b6d0ea-bafb-4795-a402-7a01d10fa38e'
  const pageId = 'de2128e2-ff6c-4207-916c-46b1c5e0e220'
  const notionPage = (id, properties) => ({ object: 'page', id, properties })
  const requests = []
  const title = value => ({ title: [{ plain_text: value }] })
  const pages = [notionPage(pageId, { Name: title('Created in Notion') })]
  const profiles = createNotionProfileStore(sourceId, async (path, options) => {
    const { method } = options
    const body = JSON.parse(options.body)
    requests.push({ path, method, body })
    if (path.endsWith('/query')) {
      const offset = body.start_cursor === 'next' ? 1 : 0
      return { results: pages.slice(offset, offset ? undefined : 1), has_more: !offset && pages.length > 1, next_cursor: 'next' }
    }
    if (method === 'PATCH') {
      const index = pages.findIndex(page => path === '/pages/' + page.id)
      assert.ok(index >= 0)
      return pages[index] = notionPage(pages[index].id, { ...pages[index].properties, ...body.properties })
    }
    assert.deepEqual(body.parent, { type: 'data_source_id', data_source_id: sourceId.replace(/-/g, '') })
    const page = notionPage('new-notion-page', body.properties)
    pages.push(page)
    return page
  })
  const app = express()
  app.use('/studio', express.json(), createScriptingRouter({
    dataDir, disabled: false, profileStore: profiles,
    draftAI: async (profile, brief, analysis, style, consent) => {
      assert.equal(profile.worksheet, undefined)
      assert.equal(brief, 'A true story')
      assert.deepEqual(analysis, { hookType: 'Story' })
      assert.equal(style, 'Short and conversational')
      assert.equal(consent, true)
      return { mode: 'test', text: profile.identity }
    },
  }))
  const server = app.listen(0, '127.0.0.1')
  await new Promise(resolve => server.once('listening', resolve))
  const base = `http://127.0.0.1:${server.address().port}/studio`
  const post = async (path, body) => {
    const reply = await fetch(base + path, {
      method: 'POST', headers: { 'content-type': 'application/json', origin: 'http://127.0.0.1:5173' },
      body: JSON.stringify(body),
    })
    assert.equal(reply.status, 200)
    return reply.json()
  }
  try {
    const longIdentity = 'a'.repeat(1999) + '🌟' + 'b'.repeat(2500)
    const worksheet = {
      'where-you-come-from': 'A detail from childhood.',
      'what-shaped-you': 'A turning point.\nWhat I learned.',
    }
    const saved = await post('/profile', {
      id: 'studio-id', name: 'Studio creator', identity: longIdentity,
      worksheet: { ...worksheet, ignored: 'Discard unknown questions.' },
    })
    assert.deepEqual(saved.worksheet, worksheet)
    assert.equal(saved.identity, longIdentity)
    assert.equal(saved.storage, 'notion')
    assert.equal(saved.id, 'studio-id')
    const create = requests.find(request => request.path === '/pages')
    assert.equal(create.body.properties['Brand Identity'].rich_text[0].text.content.length, 1999)
    const listing = await (await fetch(base + '/state')).json()
    assert.equal(listing.profileStorage, 'notion')
    assert.deepEqual(listing.profiles.map(profile => profile.name), ['Created in Notion', 'Studio creator'])
    assert.deepEqual(listing.profiles[1].worksheet, worksheet)
    const summaryOnly = await post('/profile', { id: 'studio-id', name: 'Studio creator', identity: 'Updated summary' })
    assert.deepEqual(summaryOnly.worksheet, worksheet)
    const updated = await post('/profile', { id: pageId, name: 'Created in Notion', identity: 'New identity' })
    assert.equal(updated.id, pageId)
    assert.equal(pages.length, 2)
    assert.ok(requests.some(request => request.method === 'PATCH' && request.path === '/pages/' + pageId))
    const output = await post('/draft', {
      profileId: 'studio-id', brief: 'A true story', analysis: { hookType: 'Story' },
      style: 'Short and conversational', ai: true, consent: true,
      reference: {
        url: 'https://www.instagram.com/reel/example/?tracking=remove',
        title: 'Reference reel', thumbnail: 'https://untrusted.example/frame.jpg',
      },
    })
    assert.equal(output.text, 'Updated summary')
    const draftHistory = (await (await fetch(base + '/state')).json()).history[0]
    assert.deepEqual(draftHistory.reference, {
      url: 'https://www.instagram.com/reel/example/', title: 'Reference reel',
    })
    const cleared = await post('/profile', { id: 'studio-id', name: 'Studio creator', worksheet: {} })
    assert.deepEqual(cleared.worksheet, {})
  } finally {
    await new Promise(resolve => server.close(resolve))
    await rm(dataDir, { recursive: true, force: true })
  }
})

test('ChatGPT plan connects locally for Watch, thumbnails, and text-only script drafting', async t => {
  const dataDir = await mkdtemp(join(tmpdir(), 'studio-chatgpt-test-'))
  t.after(() => rm(dataDir, { recursive: true, force: true }))
  const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
  const jwk = { ...publicKey.export({ format: 'jwk' }), kid: 'test-key', use: 'sig' }
  const clientId = 'oaiapp_studio_test'
  const reel = 'https://www.instagram.com/reel/example/'
  const image = 'data:image/jpeg;base64,/9j/2Q=='
  const transcript = 'Here is the opening hook.'
  const frames = Array.from({length:24}, (_,i)=>({timestamp:'0:'+String(i+2).padStart(2,'0'),image}))
  const expectedPicks = [1,5,6,7,8,24].map(frame=>({
    frame,timestamp:frames[frame-1].timestamp,reason:'Frame '+frame+' shows the subject clearly.',
  }))
  const upload = Buffer.from('test video bytes')
  let authorization, inference, uploadedPath
  const calls = []
  const fetcher = async (url, options) => {
    calls.push(url)
    if (url.endsWith('/token')) {
      assert.equal(options.body.get('client_id'), clientId)
      assert.equal(options.body.get('redirect_uri'), authorization.get('redirect_uri'))
      assert.equal(createHash('sha256').update(options.body.get('code_verifier')).digest('base64url'),
        authorization.get('code_challenge'))
      const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url')
      const unsigned = encode({ alg: 'RS256', kid: jwk.kid }) + '.' + encode({
        iss: 'https://auth.openai.com', aud: clientId, sub: 'test-user', nonce: authorization.get('nonce'),
        exp: Date.now() / 1000 + 3600, iat: Date.now() / 1000,
        email: 'studio@example.com', email_verified: true,
      })
      return Response.json({
        id_token: unsigned + '.' + sign('RSA-SHA256', Buffer.from(unsigned), privateKey).toString('base64url'),
        access_token: 'test-subscription-token', refresh_token: 'test-refresh-token', token_type: 'Bearer',
        expires_in: 3600, scope: 'openid offline_access resource.invoke chatgpt.tokens.use.direct',
      })
    }
    if (url.endsWith('/jwks.json')) return Response.json({ keys: [jwk] })
    assert.equal(options.headers.Authorization, 'Bearer test-subscription-token')
    if (url.endsWith('/models')) return Response.json({
      models: [
        { slug: 'gpt-6.3-astra', visibility: 'list', display_name: 'GPT-6.3 Astra' },
        { slug: 'gpt-6.2-sol', visibility: 'list', display_name: 'GPT-6.2 Sol' },
      ],
    })
    assert.equal(url, 'https://api.openai.com/v1/responses')
    inference = JSON.parse(options.body)
    const delta = inference.instructions.includes('script editor') ? 'Try opening with the result.' :
      inference.instructions.includes('timestamped script') ? '## Script\n### 0–3s\n**Spoken** My test script.' :
      !inference.instructions.includes('thumbnail-picks') ? 'Opening hook at 0:02.' : '```thumbnail-picks\n' + JSON.stringify([
      { frame: 99, faceCheck:'no_presenter_face', reason: 'Missing frame' },
      { frame: 2, faceCheck:'eyes_closed', reason:'The product is prominent.' },
      { frame: 3, faceCheck:'face_covered', reason:'Shows how to apply the product.' },
      { frame: 4, reason:'The eye state is unclear.' },
      ...expectedPicks.map(pick=>({...pick,faceCheck:pick.frame===1?'eyes_open_face_clear':'no_presenter_face'})),
      { frame: 1, faceCheck:'eyes_open_face_clear', reason: 'Duplicate frame' },
    ]) + '\n```'
    return new Response('data: ' + JSON.stringify({ type: 'response.output_text.delta', delta }) + '\r\n\r\n' +
      'data: {"type":"response.completed"}\r\n\r\n', { headers: { 'Content-Type': 'text/event-stream' } })
  }
  const app = express()
  app.use('/api/scripting', express.json(), createScriptingRouter({
    disabled: false, dataDir, profileStore: null, chatGPT: createStudioChatGPT(dataDir, fetcher),
    inspectFile: async (path, title, stage) => {
      uploadedPath = path
      assert.deepEqual(await readFile(path), upload)
      assert.equal(title, 'My cut.MOV')
      stage('frames')
      return { reference: { title, transcript }, frames }
    },
    inspectVideo: async (url, mode, stage) => {
      assert.equal(url, reel)
      assert.ok(['local','thumbnails'].includes(mode))
      stage('captions')
      stage('local-video')
      stage('transcribe')
      stage('finalize')
      return { reference: { url, transcript }, frames }
    },
  }))
  const server = app.listen(0, '127.0.0.1')
  await new Promise(resolve => server.once('listening', resolve))
  t.after(() => new Promise(resolve => server.close(resolve)))
  const base = 'http://127.0.0.1:' + server.address().port
  const post = (path, body = {}) => fetch(base + '/api/scripting/' + path, {
    method: 'POST', headers: { origin: 'http://127.0.0.1:5173', 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
  assert.equal((await post('watch', { url: reel, mode: 'chatgpt' })).status, 400)
  assert.equal((await post('watch', { url: reel, mode: 'chatgpt', consent: true })).status, 401)
  assert.equal(calls.length, 0)
  const connect = await post('chatgpt/connect',{returnTo:'thumbnails'})
  assert.equal(connect.status, 200)
  const cookie = connect.headers.get('set-cookie').split(';')[0]
  authorization = new URL((await connect.json()).url).searchParams
  assert.equal(authorization.get('client_id'), 'dynamic_agent_client')
  assert.ok(authorization.get('scope').includes('chatgpt.tokens.use.direct'))
  const callback = base + '/api/scripting/chatgpt/callback?code=example&client_id=' + clientId
  assert.equal((await fetch(callback + '&state=invalid', { headers: { cookie } })).status, 400)
  const callbackWithState = callback + '&state=' + authorization.get('state')
  assert.equal((await fetch(callbackWithState)).status, 400)
  assert.equal(calls.length, 0)
  const connected = await fetch(callbackWithState, { redirect: 'manual', headers: { cookie } })
  assert.equal(connected.status, 303)
  assert.equal(connected.headers.get('location'), '/#thumbnails')
  assert.equal((await fetch(callbackWithState, { headers: { cookie } })).status, 400)
  const status = await (await fetch(base + '/api/scripting/chatgpt/status')).json()
  assert.equal(status.connected, true)
  assert.equal(status.email, 'studio@example.com')
  assert.equal(JSON.stringify(status).includes('token'), false)
  const draftConnect = await post('chatgpt/connect',{returnTo:'draft'})
  const draftCookie = draftConnect.headers.get('set-cookie').split(';')[0]
  const draftSignIn = await draftConnect.json()
  authorization = new URL(draftSignIn.url).searchParams
  const draftCallback = await fetch(callback + '&state=' + draftSignIn.draftAttempt,{
    redirect:'manual',headers:{cookie:draftCookie},
  })
  assert.equal(draftCallback.status,303)
  assert.equal(draftCallback.headers.get('location'),'/api/scripting/chatgpt/draft-connected')
  const draftStatus = await (await fetch(base+'/api/scripting/chatgpt/status?draftAttempt='+draftSignIn.draftAttempt)).json()
  assert.equal(draftStatus.signInResult,'ChatGPT connected.')
  const run = await post('watch', { url: reel, mode: 'chatgpt', consent: true })
  assert.equal(run.status, 200)
  const result = await run.json()
  assert.equal(result.analysis.text, 'Opening hook at 0:02.')
  assert.equal(result.analysis.thumbnails, undefined)
  assert.equal(inference.input[0].content.filter(part=>part.type==='input_image').length,12)
  assert.equal((await post('watch', {url: reel, mode: 'thumbnails'})).status, 400)
  assert.equal((await post('watch', {url: reel, mode: 'thumbnails', consent:true, count:7})).status, 400)
  const thumbnailRun = await post('watch', {
    url: reel, mode: 'thumbnails', consent: true, instructions:'Favor frames where the label is readable.',
  })
  assert.equal(thumbnailRun.status, 200)
  const thumbnailResult = await thumbnailRun.json()
  const picks = expectedPicks.slice(0,5)
  assert.match(inference.instructions, /Select up to 5 distinct/)
  assert.match(inference.instructions, /both eyes must be clearly open/)
  assert.deepEqual(thumbnailResult.analysis.thumbnails, picks)
  assert.equal(thumbnailResult.analysis.reviewedFrames, 24)
  assert.equal(thumbnailResult.frames[picks[0].frame-1].image, image)
  assert.doesNotMatch(inference.instructions, /storytelling structure/)
  const thumbnailsHistory = await (await fetch(base + '/api/scripting/thumbnails/history')).json()
  assert.deepEqual(thumbnailsHistory[0].picks, picks)
  assert.equal(thumbnailsHistory[0].requestedCount,5)
  assert.equal(thumbnailsHistory[0].reviewedFrames,24)
  assert.equal(thumbnailsHistory[0].reference.url, reel)
  assert.equal(JSON.stringify(thumbnailsHistory).includes(image), false)
  const still = await fetch(new URL(thumbnailsHistory[0].frames[0].image, base))
  assert.equal(still.status, 200)
  assert.match(still.headers.get('content-type'), /^image\/jpeg/)
  assert.deepEqual(Buffer.from(await still.arrayBuffer()), Buffer.from('/9j/2Q==','base64'))
  assert.equal((await fetch(new URL(thumbnailsHistory[0].frames[0].image.replace('/1.jpg','/24.jpg'),base))).status, 404)
  assert.equal(inference.store, false)
  assert.equal(inference.stream, true)
  assert.equal(inference.model, 'gpt-6.2-sol')
  assert.deepEqual(inference.reasoning, { effort: 'low' })
  assert.deepEqual(inference.input[0].content, [
    { type: 'input_text', text: 'Thumbnail preferences: Favor frames where the label is readable.' },
    { type: 'input_text', text: 'Speech transcript (without timestamps):\n' + transcript },
    ...frames.flatMap(({timestamp},i)=>[
      {type:'input_text',text:'Frame '+(i+1)+' at '+timestamp},
      {type:'input_image',image_url:image,detail:'low'},
    ]),
  ])
  const state = await (await fetch(base + '/api/scripting/state')).json()
  assert.equal(state.history[0].output.mode, 'Watch + ChatGPT')
  assert.ok(state.history.every(item => item.type !== 'thumbnails'))
  assert.equal(JSON.stringify(state).includes(image), false)
  const { job } = await (await fetch(base + '/api/scripting/watch/progress')).json()
  assert.deepEqual(job.stages.map(item => item.stage), [
    'start', 'chatgpt-connect', 'captions', 'local-video', 'transcribe', 'chatgpt', 'chatgpt-accepted', 'chatgpt-writing', 'finalize', 'complete',
  ])
  const local = (name, consent = true, count = 6) => fetch(base + '/api/scripting/thumbnails/local-video?' + new URLSearchParams({name,count,instructions:'Prefer a clean background.'}), {
    method: 'POST', headers: {
      origin: 'http://127.0.0.1:5173', 'content-type': 'application/octet-stream',
      'x-studio-consent': String(consent),
    },
    body: upload,
  })
  assert.equal((await local('My cut.MOV', false)).status, 400)
  assert.equal((await local('My cut.txt')).status, 415)
  assert.equal((await local('My cut.MOV', true, 0)).status, 400)
  assert.equal(uploadedPath, undefined)
  const localRun = await local('My cut.MOV')
  assert.equal(localRun.status, 200)
  assert.deepEqual((await localRun.json()).analysis.thumbnails, expectedPicks)
  assert.match(inference.instructions, /Select up to 6 distinct/)
  assert.equal(inference.input[0].content[0].text,'Thumbnail preferences: Prefer a clean background.')
  await assert.rejects(access(uploadedPath), {code:'ENOENT'})
  assert.doesNotMatch(JSON.stringify(inference), /test video bytes|My cut|studio-local-video/)
  const localHistory = await (await fetch(base + '/api/scripting/thumbnails/history')).json()
  assert.equal(localHistory[0].title, 'My cut.MOV')
  assert.equal(localHistory[0].reference, null)
  assert.deepEqual(localHistory[0].picks, expectedPicks)
  assert.equal((await fetch(new URL(localHistory[0].frames[23].image,base))).status, 200)
  const profile = await (await post('profile',{name:'Draft creator',identity:'Curious voice',northStar:'Practical takeaways'})).json()
  const draftRequest = {
    ai:true,provider:'chatgpt',profileId:profile.id,brief:'My original repair story',
    analysis:result.analysis,reference:result.reference,style:'Lead with the result',
  }
  const callsBeforeConsent = calls.length
  assert.equal((await post('draft',draftRequest)).status,400)
  assert.equal(calls.length,callsBeforeConsent)
  const draftResponse = await post('draft',{...draftRequest,consent:true})
  assert.equal(draftResponse.status,200)
  const script = await draftResponse.json()
  assert.equal(script.mode,'ChatGPT plan')
  assert.match(script.text,/My test script/)
  assert.equal(inference.model,'gpt-6.2-sol')
  assert.equal(inference.store,false)
  assert.equal(inference.stream,true)
  assert.equal(inference.input[0].content.length,1)
  assert.equal(inference.input[0].content[0].type,'input_text')
  const draftInputs = inference.input[0].content[0].text
  assert.match(draftInputs,/Curious voice/)
  assert.match(draftInputs,/Practical takeaways/)
  assert.match(draftInputs,/My original repair story/)
  assert.match(draftInputs,/Opening hook/)
  assert.match(draftInputs,/Lead with the result/)
  assert.doesNotMatch(draftInputs,/instagram\.com|data:image|Here is the opening hook/)
  const draftHistory = (await (await fetch(base+'/api/scripting/state')).json()).history[0]
  assert.deepEqual(draftHistory.output,script)
  const feedback = {script:script.text,question:'How can I improve the hook?'}
  const callsBeforeFeedbackConsent = calls.length
  assert.equal((await post('draft/feedback',feedback)).status,400)
  assert.equal(calls.length,callsBeforeFeedbackConsent)
  const firstFeedback = await post('draft/feedback',{...feedback,consent:true})
  assert.equal(firstFeedback.status,200)
  const reply = (await firstFeedback.json()).text
  assert.equal(reply,'Try opening with the result.')
  const question = 'Can you give me an example?'
  const conversation = [{question:feedback.question,reply}]
  const followUp = await post('draft/feedback',{
    consent:true,script:script.text,question,conversation,profileId:profile.id,reference:result.reference,
  })
  assert.equal(followUp.status,200)
  assert.equal(inference.input[0].content.length,1)
  assert.deepEqual(JSON.parse(inference.input[0].content[0].text),{script:script.text,conversation,question})
  assert.equal((await (await fetch(base+'/api/scripting/state')).json()).history[0].id,draftHistory.id)
  assert.equal((await post('chatgpt/disconnect')).status, 200)
  assert.equal((await post('draft/feedback',{...feedback,consent:true})).status,401)
  assert.equal((await post('draft',{...draftRequest,consent:true})).status,401)
  assert.equal((await post('watch', { url: reel, mode: 'chatgpt', consent: true })).status, 401)
})

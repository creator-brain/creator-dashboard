import assert from 'node:assert/strict'
import { once } from 'node:events'
import { test } from 'node:test'
import express from 'express'
import { createScriptingRouter } from '../server/scripting.js'
import { getHostedReference } from '../server/scripting-hosted-reference.js'
import { rankHostedThumbnails, validateThumbnailRequest } from '../server/scripting-hosted-thumbnails.js'

test('hosted references use Monid captions and keep supplied URLs',async()=>{
 const url = 'https://www.tiktok.com/@creator/video/7000000000000000001'
 const reference = await getHostedReference(url,async(endpoint,input)=>{
  assert.deepEqual(input,{video:url})
  if (endpoint==='/free/tiktok/video') return {text:'Post description'}
  assert.equal(endpoint,'/free/tiktok/transcript')
  return {text:'Spoken words'}
 })
 assert.equal(reference.url,url)
 assert.equal(reference.transcript,'Spoken words')
 assert.equal(reference.description,'Post description')
 const reel = await getHostedReference('https://www.instagram.com/reel/abc/',()=>{
  assert.fail('Instagram should retain the reference link for manual evidence')
 })
 assert.equal(reel.transcript,'')
})

test('hosted studio loads Notion profiles, drafts without disk writes and rejects cross-origin requests',async t=>{
 const profile = {id:'test-profile',name:'Creator',identity:'Clear and warm',storage:'notion'}
 const app = express()
 app.use(express.json(),createScriptingRouter({
  hosted:true,dataDir:'/dev/null/unused',profileStore:{list:async()=>[profile]},
  draftAI:async (selected,brief)=>({text:selected.identity+' '+brief}),
 }))
 const server = app.listen(0,'127.0.0.1')
 t.after(()=>new Promise(resolve=>server.close(resolve)))
 await once(server,'listening')
 const host = '127.0.0.1:'+server.address().port
 assert.deepEqual((await (await fetch('http://'+host+'/state')).json()).profiles,[profile])
 assert.equal((await fetch('http://'+host+'/chatgpt/status')).status,404)
 const draft = origin=>fetch('http://'+host+'/draft',{
  method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},
  body:JSON.stringify({profileId:profile.id,brief:'My angle',analysis:{text:'Reference'},ai:true,consent:true}),
 })
 assert.equal((await draft('https://example.invalid')).status,403)
 assert.deepEqual(await (await draft('https://'+host)).json(),{text:'Clear and warm My angle'})
 assert.deepEqual((await (await fetch('http://'+host+'/state')).json()).history,[])
})

test('thumbnail ranking sends sampled JPEGs, applies face instructions and filters invalid selections',async t=>{
 const original = process.env.OPENAI_API_KEY
 process.env.OPENAI_API_KEY = 'test-api-key'
 t.after(()=>{
  if (original===undefined) delete process.env.OPENAI_API_KEY
  else process.env.OPENAI_API_KEY = original
 })
 const frames = Array.from({length:3},(_,index)=>({timestamp:'00:0'+index+'.0',image:'data:image/jpeg;base64,/9j/AA=='}))
 assert.throws(()=>validateThumbnailRequest({consent:false,frames}),/Allow/)
 const input = validateThumbnailRequest({consent:true,count:2,frames,instructions:'Show the product.'})
 const result = await rankHostedThumbnails(input,async(url,options)=>{
  assert.equal(url,'https://api.openai.com/v1/responses')
  assert.equal(options.headers.Authorization,'Bearer test-api-key')
  const body = JSON.parse(options.body)
  const [prompt,...evidence] = body.input[0].content
  assert.match(prompt.text,/both eyes must be clearly open/)
  assert.match(prompt.text,/Show the product/)
  assert.equal(evidence.filter(item=>item.type==='input_image').length,3)
  assert.equal(body.store,false)
  return Response.json({output:[{content:[{type:'output_text',text:JSON.stringify({picks:[
   {frame:2,reason:'Eyes closed',faceCheck:'reject'},
   {frame:3,reason:'Strong product shot',faceCheck:'no_presenter_face'},
   {frame:3,reason:'Duplicate',faceCheck:'no_presenter_face'},
   {frame:9,reason:'Outside set',faceCheck:'no_presenter_face'},
  ]})}]}]})
 })
 assert.deepEqual(result,{thumbnails:[{frame:3,timestamp:'00:02.0',reason:'Strong product shot'}],requestedCount:2,reviewedFrames:3})
})

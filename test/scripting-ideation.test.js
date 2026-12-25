import assert from 'node:assert/strict'
import { once } from 'node:events'
import { test } from 'node:test'
import express from 'express'
import { createIdeationRouter, monidApi } from '../server/scripting-ideation.js'

test('TikTok search evaluates the ten results and keeps videos whose check is unavailable', async t => {
  const postedAt = new Date().toISOString()
  const video = (index, handle, views) => ({
    url: 'https://www.tiktok.com/@'+handle+'/video/'+String(7000000000000000000n+BigInt(index)),
    postedAt, views,
  })
  const videos = [
    video(1,'creator',500), video(2,'Creator',499), video(3,'unavailable',8000),
    video(4,'missing_views',undefined), video(5,'zero_followers',100),
    ...Array.from({length:5},(_,index)=>video(index+6,'creator',1000)),
    video(11,'beyond_limit',500),
  ]
  const profiles = []
  const lookup = async (route, body) => {
    if (route==='/free/tiktok/search') {
      assert.equal(body.limit,10)
      return {videos}
    }
    assert.equal(route,'/free/tiktok/profile')
    profiles.push(body.handle)
    if (body.handle==='unavailable') throw Error('Profile lookup failed')
    return {followers:body.handle==='zero_followers'?0:100}
  }

  const app = express()
  app.use(express.json(),createIdeationRouter({lookup}))
  const server = app.listen(0,'127.0.0.1')
  t.after(()=>new Promise(resolve=>server.close(resolve)))
  await once(server,'listening')
  const response = await fetch('http://127.0.0.1:'+server.address().port+'/search',{
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({query:'skincare'}),
  })
  assert.equal(response.status,200)
  const results = await response.json()
  assert.equal(results.length,10)
  assert.equal(results[0].date,postedAt)
  assert.deepEqual(results[0].evaluation,{views:500,followers:100,multiple:5,passes:true})
  assert.deepEqual(results[1].evaluation,{views:499,followers:100,multiple:4.99,passes:false})
  assert.deepEqual(results.slice(2,5).map(item=>item.evaluation.passes),[null,null,null])
  assert.equal(results.filter(item=>item.evaluation.passes===true).length,6)
  assert.deepEqual(profiles.sort(),['creator','unavailable','zero_followers'])
})

test('Monid HTTP transport submits a run and polls it using the server key', async t => {
  const original = process.env.MONID_API_KEY
  process.env.MONID_API_KEY = 'test-monid-key'
  t.after(()=>{
    if (original===undefined) delete process.env.MONID_API_KEY
    else process.env.MONID_API_KEY = original
  })
  const calls = []
  const fetcher = async (url,options)=>{
    calls.push({url,options})
    if (calls.length===1) return Response.json({runId:'abc123',status:'RUNNING'},{status:202})
    return Response.json({status:'COMPLETED',providerResponse:{httpStatus:200},output:{followers:100}})
  }
  assert.deepEqual(await monidApi('/free/tiktok/profile',{handle:'creator'},{fetcher}),{followers:100})
  assert.equal(calls[0].url,'https://api.monid.ai/v1/run')
  assert.equal(calls[0].options.headers.Authorization,'Bearer test-monid-key')
  assert.deepEqual(JSON.parse(calls[0].options.body),{
    provider:'sft',endpoint:'/free/tiktok/profile',input:{handle:'creator'},
  })
  assert.equal(calls[1].url,'https://api.monid.ai/v1/runs/abc123')
})

test('hosted Ideation only invokes Monid from a same-origin HTTPS POST', async t => {
  let lookups = 0
  const app = express()
  app.use(express.json(),createIdeationRouter({hosted:true,lookup:async()=>{
    lookups++
    return {videos:[]}
  }}))
  const server = app.listen(0,'127.0.0.1')
  t.after(()=>new Promise(resolve=>server.close(resolve)))
  await once(server,'listening')
  const host = '127.0.0.1:'+server.address().port
  const post = origin=>fetch('http://'+host+'/search',{
    method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({query:'skincare'}),
  })
  assert.equal((await post('https://another.example')).status,403)
  assert.equal((await post('http://'+host)).status,403)
  assert.equal(lookups,0)
  const accepted = await post('https://'+host)
  assert.equal(accepted.headers.get('cache-control'),'no-store')
  assert.deepEqual(await accepted.json(),[])
  assert.equal(lookups,1)
})

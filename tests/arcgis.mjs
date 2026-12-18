import test from 'node:test'
import assert from 'node:assert/strict'
import { service,defaultProvider } from '../frontend/src/services/arcgis.js'

test('ArcGIS default and missing key',async()=>{
  assert.equal(defaultProvider,'arcgis')
  await assert.rejects(service('').find('text'),/missing/)
})
for (const code of [401,403,498,499,429,503]) test('safe error '+code,async()=>{
  const api=service('fixture',async()=>Response.json({error:{code,message:'fixture'}},{status:code===498?200:code}))
  await assert.rejects(api.suggest('test'),e=>!e.message.includes('fixture') &&
    e.message.includes(code===429?'limit':code===503?'unavailable':'denied'))
})
test('temporary searches and authenticated requests',async()=>{
  const replies=[{suggestions:[{text:'ABC'}]},{candidates:[{address:'ABC',location:{x:20,y:10}}]},
    {address:{LongLabel:'Near'}},{result:{point:{z:0}}}]
  const api=service('fixture',async(url,options)=>{
    assert(!url.includes('fixture'))
    assert.equal(options.headers.Authorization,'Bearer fixture')
    assert.equal(options.cache,'no-store')
    if(/Candidates|reverseGeocode/.test(url))assert(url.includes('forStorage=false'))
    return Response.json(replies.shift())
  })
  assert.equal((await api.suggest('text'))[0].text,'ABC')
  const p=await api.find('text')
  assert.deepEqual(p.original,[10,20])
  assert.equal(await api.reverse(p),'Near')
  assert.equal(await api.elevation(p),0)
  assert.equal(replies.length,0)
})
test('local request budget',async()=>{
  const api=service('test',async()=>Response.json({suggestions:[]}))
  for(let i=0;i<30;i++)await api.suggest('text')
  await assert.rejects(api.suggest('text'),/limit/)
})

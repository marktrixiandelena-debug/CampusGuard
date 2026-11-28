import assert from 'node:assert/strict'
import { test } from 'node:test'
import { request as httpRequest } from 'node:http'
import { once } from 'node:events'
import { createRelay, selectLanHost } from './relay.mjs'

export const dummy = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jP1sAAAAASUVORK5CYII=','base64')
async function relay(t, options){
  const server=createRelay(options).listen(0,'127.0.0.1')
  await once(server,'listening')
  t.after(()=>{server.close();server.closeAllConnections()})
  const origin='http://127.0.0.1:'+server.address().port
  const request=(path,init={})=>fetch(origin+path,{...init,headers:{Origin:origin,...init.headers}})
  const start=async()=>{
    const response=await request('/session',{method:'POST'})
    assert.equal(response.status,201)
    const session=await response.json()
    assert.match(session.qr,/^data:image\/png;base64,/)
    assert.equal(new URL(session.url).origin,origin)
    return session
  }
  const upload=(session,body=dummy,type='image/png')=>request('/upload',{method:'POST',headers:{Authorization:'Bearer '+new URL(session.url).hash.slice(1),'Content-Type':type},body})
  return {request,start,upload}
}
test('single upload, desktop delivery and acknowledgment',async t=>{
  const {request,start,upload}=await relay(t)
  const session=await start()
  const path='/session/'+session.id
  assert.equal((await request(path)).status,204)
  const results=await Promise.all([upload(session),upload(session)])
  assert.deepEqual(results.map(result=>result.status).sort(),[201,409])
  const response=await request(path)
  assert.equal(response.headers.get('content-type'),'image/png')
  assert.equal(response.headers.get('cache-control'),'no-store')
  assert.deepEqual(Buffer.from(await response.arrayBuffer()),dummy)
  assert.equal((await request(path,{method:'DELETE'})).status,204)
  assert.equal((await request(path)).status,410)
  assert.equal((await upload(session)).status,410)
})
test('invalid/oversized photos can be retried, cancel revokes link',async t=>{
  const {request,start,upload}=await relay(t)
  const session=await start()
  assert.equal((await upload(session,Buffer.from('invalid'))).status,415)
  assert.equal((await upload(session,dummy,'image/svg+xml')).status,415)
  const uploadUrl=new URL('/upload',session.url)
  const oversized=httpRequest(uploadUrl,{method:'POST',headers:{
    Origin:uploadUrl.origin,Authorization:'Bearer '+new URL(session.url).hash.slice(1),
    'Content-Type':'image/png','Content-Length':5_000_001,
  }})
  oversized.flushHeaders()
  const [rejected]=await once(oversized,'response')
  assert.equal(rejected.statusCode,413)
  rejected.resume()
  oversized.destroy()
  assert.equal((await upload(session)).status,201)
  assert.equal((await request('/session/'+session.id,{method:'DELETE'})).status,204)
  assert.equal((await upload(session)).status,410)
})
test('expiry and origin checks',async t=>{
  const {request,start,upload}=await relay(t,{ttlMs:60})
  assert.equal((await request('/session',{method:'POST',headers:{Origin:'http://example.invalid'}})).status,403)
  const session=await start()
  await new Promise(resolve=>setTimeout(resolve,80))
  assert.equal((await upload(session)).status,410)
  assert.equal((await request('/session/'+session.id)).status,410)
})

test('LAN selection prefers Wi-Fi and validates overrides',()=>{
  const interfaces={
    VPN:[{family:'IPv4',address:'10.0.0.5',internal:false}],
    Ethernet:[{family:'IPv4',address:'192.168.0.4',internal:false}],
    'Wi-Fi':[{family:'IPv4',address:'192.168.2.4',internal:false}],
  }
  assert.equal(selectLanHost(interfaces),'192.168.2.4')
  assert.equal(selectLanHost(interfaces,'192.168.0.4'),'192.168.0.4')
  assert.equal(selectLanHost(interfaces,'127.0.0.1'),'127.0.0.1')
  assert.equal(selectLanHost({}),'127.0.0.1')
  assert.throws(()=>selectLanHost(interfaces,'192.168.2.5'))
})

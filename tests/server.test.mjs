import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { once } from 'node:events'
import WebSocket from 'ws'
import { serve } from '../server/app.mjs'
import { TokenVerifier } from 'livekit-server-sdk'

const media = {url:'wss://rtc.example.org',key:'api',secret:randomBytes(32).toString('hex')}
const password='teste-longo-12345'
async function start(t, options={}) {
  const s=await serve({port:0,file:':memory:',dist:'dist',media,...options})
  t.after(()=>s.close())
  const call=async (path,data,cookie='',origin=s.origin) => {
    const r=await fetch(s.origin+'/api/'+path, {
      method:data===undefined?'GET':'POST',headers:{cookie,origin,'content-type':'application/json'},
      body:JSON.stringify(data)
    })
    const body=await r.json()
    return {body,status:r.status,cookie:r.headers.get('set-cookie')?.split(';')[0],headers:r.headers}
  }
  const owner=await call('register',{username:'teste',password})
  assert.equal(owner.status,200)
  return {s, call, owner, admin:(path,data)=>call(path,data,owner.cookie)}
}
test('Servidor sem HTTPS não aceita publicar o cadastro em todas as interfaces',async()=>{
  await assert.rejects(serve({host:'0.0.0.0',port:0,file:':memory:'}), /PUBLIC_ORIGIN/)
  await assert.rejects(serve({origin:'https://teste.example',port:0,file:':memory:'}), /BOOTSTRAP_CODE/)
})
test('Conta e sessão protegidas, origem conferida e logout efetivo',async t=>{
  const {s,owner,call,admin}=await start(t)
  assert.match(owner.headers.get('set-cookie'),/HttpOnly; SameSite=Strict/)
  assert.equal((await call('messages?channel=1')).status,401)
  assert.equal((await call('photo/1')).status,401)
  assert.equal((await call('call',{channel:4})).status,401)
  assert.equal((await call('message',{channel:1,text:'fora'},owner.cookie,'https://example.net')).status,403)
  assert.equal((await call('register',{username:'outro',password})).status,403)
  assert.equal((await call('login',{username:'teste',password:'outro-teste-987'})).status,401)
  const {body}=await admin('state')
  assert.equal(body.members.length,1)
  assert.ok(!('hash' in body.members[0]) && !('salt' in body.members[0]))
  const ws=new WebSocket(s.origin.replace('http','ws')+'/events',{headers:{Cookie:owner.cookie,Origin:s.origin}})
  const [event]=await once(ws,'message')
  assert.equal(JSON.parse(event.toString()).type,'sync')
  const closed=once(ws,'close')
  await admin('logout',{})
  assert.equal((await closed)[0],4001)
  assert.equal((await admin('messages?channel=1')).status,401)
  assert.equal((await call('login',{username:'teste',password})).status,200)
})
test('Convite de uso único, permissões e perfil',async t=>{
  const {call,admin}=await start(t)
  const invite=(await admin('invite',{})).body.code
  const attempt=username=>call('register',{username,password,invite})
  const attempts=await Promise.all([attempt('amiga1'),attempt('amiga2')])
  assert.deepEqual(attempts.map(a=>a.status).sort(),[200,403])
  const guest=(path,data)=>call(path,data,attempts.find(r=>r.status===200).cookie)
  assert.equal((await guest('invite',{})).status,403)
  assert.equal((await guest('channel',{name:'teste',kind:'text'})).status,403)
  assert.equal((await guest('profile',{name:'Amiga',avatar:'data:image/jpeg;base64,abc'})).status,400)
  await guest('profile',{name:'Amiga',avatar:7,bio:'Jogando'})
  assert.equal((await admin('state')).body.members[1].avatar,7)
  const {id}= (await admin('message',{channel:1,text:'primeira'})).body
  assert.equal((await guest('edit',{id,text:'troca'})).status,403)
  assert.equal((await guest('delete',{id})).status,403)
  assert.equal((await guest('message',{channel:2,text:'fora',reply:id})).status,400)
  await guest('react',{id,emoji:'🔥'})
  assert.equal((await guest('messages?channel=1')).body[0].reacts.length,1)
  await admin('delete',{id})
  assert.deepEqual((await guest('messages?channel=1')).body,[])
})
test('Canal de voz recebe concessão curta e limitada à sala solicitada',async t=>{
  const {admin}=await start(t)
  assert.equal((await admin('call',{channel:1})).status,400)
  assert.equal((await admin('message',{channel:4,text:'teste'})).status,400)
  const {body}=await admin('call',{channel:5})
  const claims=await new TokenVerifier(media.key,media.secret).verify(body.token)
  assert.equal(claims.video.room,'brasa-5')
  assert.equal(claims.video.roomJoin,true)
  assert.ok(!claims.video.roomAdmin)
  assert.equal(claims.sub,'1')
  assert.ok(claims.exp - Math.floor(Date.now()/1000)<=180)
})

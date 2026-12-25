import jpeg from 'jpeg-js'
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

test('Galeria privada, publicação pelo administrador e remoção sincronizada',async t=>{
  const {call,admin,s}=await start(t)
  const invite=(await admin('invite',{})).body.code
  const {cookie}=await call('register',{username:'convidado',password,invite})
  const guest=(path,data)=>call(path,data,cookie)
  const image='data:image/jpeg;base64,'+jpeg.encode({width:256,height:256,data:Buffer.alloc(256*256*4,140)}).data.toString('base64')
  const item={category:'meme',label:'Sextou',image}
  assert.equal((await guest('gallery',item)).status,403)
  assert.equal((await admin('gallery',{...item,image:0})).status,400)
  assert.equal((await admin('gallery',{...item,category:'other'})).status,400)
  const {avatar}= (await admin('gallery',item)).body
  assert.equal(avatar,9)
  assert.equal((await call('state')).body.gallery,undefined)
  assert.equal((await call('gallery/9')).status,401)
  assert.deepEqual((await guest('state')).body.gallery,[{avatar,category:'meme',label:'Sextou'}])
  const res=await fetch(s.origin+'/api/gallery/9',{headers:{cookie}})
  assert.equal(res.headers.get('content-type'),'image/jpeg')
  assert.equal(jpeg.decode(Buffer.from(await res.arrayBuffer())).width,256)
  assert.equal((await guest('profile',{name:'Lucas',avatar})).body.avatar,avatar)
  assert.equal((await guest('gallery/remove',{avatar})).status,403)
  assert.equal((await admin('gallery/remove',{avatar})).status,200)
  assert.equal((await guest('gallery/9')).status,404)
  assert.equal((await guest('profile',{name:'Lucas',avatar})).status,404)
  assert.equal((await guest('state')).body.members[1].avatar,0)
  assert.ok((await admin('gallery',item)).body.avatar>avatar)
})

test('Figurinhas preservam mensagens após liberar espaço e respeitam propriedade',async t=>{
  const {s,admin,call}=await start(t)
  const {PNG}=await import('pngjs')
  const picture=new PNG({width:192,height:192})
  picture.data.fill(180)
  const image='data:image/png;base64,'+PNG.sync.write(picture).toString('base64')
  const invite=(await admin('invite',{})).body.code
  const {cookie}=await call('register',{username:'amiga',password,invite})
  const guest=(path,data)=>call(path,data,cookie)
  const saved=await admin('stickers/save',{slot:0,image})
  assert.equal(saved.status,200)
  const id=saved.body.id
  assert.equal((await admin('stickers/save',{slot:0,image})).status,409)
  assert.equal((await guest('stickers/remove',{id})).status,404)
  assert.equal((await guest('message',{channel:1,sticker:id})).status,404)
  const sent=await admin('message',{channel:1,sticker:id})
  assert.equal(sent.status,200)
  assert.equal(sent.body.sticker,id)
  assert.equal((await guest('messages?channel=1')).body[0].sticker,id)
  assert.equal((await admin('edit',{id:sent.body.id,text:'alteração'})).status,400)
  assert.equal((await admin('stickers/remove',{id})).status,200)
  assert.deepEqual((await admin('stickers')).body,[])
  assert.equal((await fetch(s.origin+'/api/stickers/'+id,{headers:{cookie}})).status,200)
  assert.equal((await admin('stickers/save',{slot:0,image})).status,200)
  assert.equal((await admin('delete',{id:sent.body.id})).status,200)
  assert.equal((await fetch(s.origin+'/api/stickers/'+id,{headers:{cookie}})).status,404)
})

test('Exclusão de canais respeita permissões, histórico e mantém um canal de texto',async t=>{
  const {admin,call}=await start(t)
  const invite=(await admin('invite',{})).body.code
  const {cookie}=await call('register',{username:'visita',password,invite})
  const guest=(path,data)=>call(path,data,cookie)
  const channel=(await admin('channel',{kind:'text',name:'temporario'})).body.id
  await admin('message',{channel,text:'Conteúdo a apagar'})
  assert.equal((await guest('channel/remove',{id:channel})).status,403)
  assert.equal((await admin('channel/remove',{id:channel})).status,200)
  assert.deepEqual((await admin('messages?channel='+channel)).body,[])
  const next=(await admin('channel',{kind:'voice',name:'Sala nova'})).body.id
  assert.ok(next>channel)
  assert.equal((await admin('channel/remove',{id:next})).status,200)
  for (const id of [1,2]) assert.equal((await admin('channel/remove',{id})).status,200)
  assert.equal((await admin('channel/remove',{id:3})).status,409)
})

test('Enquetes, perfil e imagens são sincronizados e validados',async t=>{
  const {s,admin,call}=await start(t)
  const invite=(await admin('invite',{})).body.code
  const {cookie}=await call('register',{username:'visitante',password,invite})
  const guest=(path,data)=>call(path,data,cookie)
  assert.equal((await admin('profile',{name:'Teste',bio:'Jogando',color:'verde'})).body.color,'verde')
  assert.equal((await admin('profile',{name:'Teste',bio:'Jogando',color:'invalida'})).status,400)
  const created=await admin('poll/create',{channel:1,title:'Qual jogo?',options:['A','B']})
  assert.equal(created.status,200)
  assert.equal(created.body.poll.length,2)
  const id=created.body.id, [first,second]=created.body.poll
  assert.equal((await guest('poll/vote',{id,option:first.id})).status,200)
  const vote=await guest('poll/vote',{id,option:second.id})
  assert.deepEqual(vote.body.poll.map(option=>option.voters.length),[0,1])
  assert.equal((await guest('poll/vote',{id,option:999999})).status,404)
  const gif='data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAAAAAAALAAAAAABAAEAAAIBRAA7'
  const sent=await admin('image/send',{channel:1,image:gif})
  assert.equal(sent.status,200)
  assert.equal(sent.body.image,true)
  const media=await fetch(s.origin+'/api/images/'+sent.body.id,{headers:{cookie}})
  assert.equal(media.status,200)
  assert.equal(media.headers.get('content-type'),'image/gif')
  assert.equal((await fetch(s.origin+'/api/images/'+sent.body.id)).status,401)
  assert.equal((await admin('image/send',{channel:1,image:'data:image/gif;base64,YmFk'})).status,400)
  assert.equal((await admin('delete',{id:sent.body.id})).status,200)
  assert.equal((await fetch(s.origin+'/api/images/'+sent.body.id,{headers:{cookie}})).status,404)
})

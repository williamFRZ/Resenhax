import jpeg from 'jpeg-js'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { once } from 'node:events'
import WebSocket from 'ws'
import { serve } from '../server/app.mjs'
import { TokenVerifier } from 'livekit-server-sdk'
import {mkdir,mkdtemp,readdir} from 'node:fs/promises'
import {resolve,join} from 'node:path'
import {openDatabase} from '../server/db.mjs'
import {storeSound} from '../server/soundboard.mjs'
import sharp from 'sharp'

const media = {url:'wss://rtc.example.org',key:'api',secret:randomBytes(32).toString('hex')}
const ownerDevice='a'.repeat(64)
const guestDevice=()=>randomBytes(32).toString('hex')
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
  const owner=await call('enter',{name:'teste',device:ownerDevice})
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
  assert.equal((await call('register',{})).status,410)
  assert.equal((await call('login',{})).status,410)
  assert.equal((await call('enter',{name:'outro',device:'inválido'})).status,400)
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
  assert.equal((await call('enter',{name:'teste',device:ownerDevice})).status,200)
})
test('Convite reutilizável, permissões e perfil',async t=>{
  const {call,admin}=await start(t)
  const invite=(await admin('invite',{})).body.code
  const attempt=name=>call('enter',{name,device:guestDevice(),invite})
  const attempts=await Promise.all([attempt('amiga1'),attempt('amiga2')])
  assert.deepEqual(attempts.map(a=>a.status).sort(),[200,200])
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
  const {cookie}=await call('enter',{name:'convidado',device:guestDevice(),invite})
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
  const {cookie}=await call('enter',{name:'amiga',device:guestDevice(),invite})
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
  const {cookie}=await call('enter',{name:'visita',device:guestDevice(),invite})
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

test('Enquetes e imagens são sincronizados e validados',async t=>{
  const {s,admin,call}=await start(t)
  const invite=(await admin('invite',{})).body.code
  const {cookie}=await call('enter',{name:'visitante',device:guestDevice(),invite})
  const guest=(path,data)=>call(path,data,cookie)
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

test('Arquivos do chat exigem sessão e somem quando a mensagem é excluída',async t=>{
  const {s,admin,owner}=await start(t)
  const payload={channel:1,name:'Guia da resenha.txt',data:Buffer.from('Arquivo de teste').toString('base64')}
  assert.equal((await admin('attachment/send',{...payload,name:'instalar.exe'})).status,400)
  assert.equal((await admin('attachment/send',{...payload,name:'../guia.pdf'})).status,400)
  const {status,body}=await admin('attachment/send',payload)
  assert.equal(status,200)
  assert.deepEqual(body.attachment,{name:payload.name,size:16})
  const url=s.origin+'/api/attachments/'+body.id
  assert.equal((await fetch(url)).status,401)
  const response=await fetch(url,{headers:{cookie:owner.cookie}})
  assert.match(response.headers.get('content-disposition'),/^attachment;/)
  assert.equal(response.headers.get('content-type'),'application/octet-stream')
  assert.equal(await response.text(),'Arquivo de teste')
  assert.equal((await admin('messages?channel=1&q=guia')).body[0].attachment.name,payload.name)
  assert.equal((await admin('delete',{id:body.id})).status,200)
  assert.equal((await fetch(url,{headers:{cookie:owner.cookie}})).status,404)
})

test('Canal de música guarda links como mensagens comuns enquanto o DJ está desativado',async t=>{
  const {admin}=await start(t)
  const channel=(await admin('state')).body.channels.find(c=>c.music)
  assert.ok(channel)
  const link='https://youtu.be/abcdefghijk'
  assert.equal((await admin('message',{channel:channel.id,text:link})).status,200)
  assert.equal((await admin('message',{channel:channel.id,text:'/dj fila'})).status,200)
  const history=(await admin('messages?channel='+channel.id)).body
  assert.deepEqual(history.map(message=>message.text),[link,'/dj fila'])
  for(const route of ['music','call-dj?room=4','call-dj/audio?room=4&id=audio'])
    assert.equal((await admin(route)).status,404)
  assert.equal((await admin('channel/remove',{id:channel.id})).status,409)
})

test('Entrada com apelido, convite reutilizável e dispositivo persistente',async t=>{
  const s=await serve({port:0,file:':memory:',dist:'dist'})
  t.after(()=>s.close())
  async function post(path,data,cookie='') {
    const response=await fetch(s.origin+'/api/'+path,{method:'POST',headers:{origin:s.origin,cookie,'content-type':'application/json'},body:JSON.stringify(data)})
    return {status:response.status,body:await response.json(),cookie:response.headers.get('set-cookie')?.split(';')[0]}
  }
  const device='a'.repeat(64)
  const host=await post('enter',{name:'Dono',device})
  assert.equal(host.status,200)
  const invite=await post('invite',{},host.cookie)
  const code=invite.body.code
  for(const key of ['b','c']){
    const guest=await post('enter',{name:'Visitante',device:key.repeat(64),invite:code})
    assert.equal(guest.status,200)
  }
  const reenter=await post('enter',{name:'Dono de volta',device})
  assert.equal(reenter.body.id,host.body.id)
  const state=await(await fetch(s.origin+'/api/state',{headers:{cookie:reenter.cookie}})).json()
  assert.equal(state.members.length,3)
})

test('Migração desativa credenciais antigas, guarda backup e preserva autores',async()=>{
  await mkdir(resolve('test-results'),{recursive:true})
  const folder=await mkdtemp(resolve('test-results','guest-migration-'))
  const file=join(folder,'legacy.sqlite')
  let db=openDatabase(file)
  db.run("INSERT INTO users(username,name,salt,hash,owner) VALUES('antigo','Autor anterior','salt',X'616263',1)")
  db.run("INSERT INTO sessions VALUES('sessao-antiga',1,?)",Date.now()+86400000)
  db.run("INSERT INTO messages(channel,author,text,sent) VALUES(1,1,'Histórico anterior',?)",Date.now())
  db.run("DELETE FROM app_migrations WHERE name='guest-entry'")
  db.close()
  db=openDatabase(file)
  try{
    assert.equal(db.get('SELECT length(hash) AS size FROM users WHERE id=1').size,0)
    assert.equal(db.get('SELECT count(*) AS size FROM sessions').size,0)
    assert.equal(db.history(1,Number.MAX_SAFE_INTEGER,'')[0].author,1)
  }finally{db.close()}
  assert.equal((await readdir(folder)).filter(name=>name.includes('.before-guest-')).length,1)
  db=openDatabase(file);db.close()
  assert.equal((await readdir(folder)).filter(name=>name.includes('.before-guest-')).length,1)
})

test('Conversas diretas, mídia, digitação e fixadas só chegam aos participantes autorizados',async t=>{
  const {s,call,admin,owner}=await start(t)
  const invite=(await admin('invite',{})).body.code
  const alice=await call('enter',{name:'Alice',device:guestDevice(),invite})
  const bob=await call('enter',{name:'Bob',device:guestDevice(),invite})
  const a=(path,data)=>call(path,data,alice.cookie)
  const b=(path,data)=>call(path,data,bob.cookie)
  const action=(peer,action)=>({peer:peer.body.id,action})
  const events=[]
  const third=new WebSocket(s.origin.replace('http','ws')+'/events',{headers:{Cookie:owner.cookie,Origin:s.origin}})
  const participant=new WebSocket(s.origin.replace('http','ws')+'/events',{headers:{Cookie:bob.cookie,Origin:s.origin}})
  t.after(()=>{third.terminate();participant.terminate()})
  third.on('message',message=>events.push(JSON.parse(message)))
  const received=[]
  participant.on('message',message=>received.push(JSON.parse(message)))
  await Promise.all([once(third,'open'),once(participant,'open')])
  assert.equal((await a('social',action(bob,'direct'))).status,403)
  assert.equal((await a('social',action(bob,'request'))).status,200)
  assert.equal((await a('social',action(bob,'accept'))).status,404)
  assert.deepEqual((await b('social')).body.friends,[{id:alice.body.id,status:'incoming'}])
  assert.equal((await b('social',action(alice,'accept'))).status,200)
  const {body:{channel}}=await a('social',action(bob,'direct'))
  assert.ok(Number.isInteger(channel))
  assert.equal((await b('social',action(alice,'direct'))).body.channel,channel)
  assert.equal((await b('state')).body.channels.find(c=>c.id===channel).peer,alice.body.id)
  assert.equal((await admin('state')).body.channels.some(c=>c.id===channel),false)
  const txt=(await a('message',{channel,text:'mensagem privada'})).body
  assert.equal((await b('pins',{id:txt.id,pinned:true})).status,200)
  assert.equal((await a('pins?channel='+channel)).body[0].id,txt.id)
  const file=(await a('attachment/send',{channel,name:'privado.txt',data:Buffer.from('texto').toString('base64')})).body
  const thread=async client=>(await client('state')).body.channels.find(item=>item.id===channel)
  assert.equal((await thread(b)).unread,file.id)
  assert.equal((await thread(a)).unread,null)
  assert.equal((await admin('direct/read',{channel,message:file.id})).status,404)
  assert.equal((await b('direct/read',{channel,message:txt.id})).status,200)
  assert.equal((await thread(b)).unread,file.id)
  assert.equal((await b('direct/read',{channel,message:file.id})).status,200)
  assert.equal((await thread(b)).unread,null)
  assert.equal((await admin('direct/pin',{channel,pinned:true})).status,404)
  assert.equal((await b('direct/pin',{channel,pinned:true})).status,200)
  assert.equal((await thread(b)).pinned,1)
  assert.equal((await thread(a)).pinned,0)
  assert.equal((await b('direct/pin',{channel,pinned:false})).status,200)
  assert.equal((await thread(b)).pinned,0)
  const privateFile=cookie=>fetch(s.origin+'/api/attachments/'+file.id,{headers:{cookie}})
  assert.equal(await (await privateFile(bob.cookie)).text(),'texto')
  assert.equal((await privateFile(owner.cookie)).status,404)
  assert.deepEqual((await admin('messages?channel='+channel)).body,[])
  assert.deepEqual((await admin('pins?channel='+channel)).body,[])
  assert.equal((await admin('delete',{id:txt.id})).status,404)
  assert.equal((await admin('react',{id:txt.id,emoji:'👍'})).status,404)
  assert.equal((await admin('channel/remove',{id:channel})).status,404)
  const exportFor=cookie=>fetch(s.origin+'/api/archive',{headers:{cookie}})
  const personal=await exportFor(alice.cookie)
  assert.equal(personal.status,200)
  const rows=(await personal.text()).trim().split('\n').map(JSON.parse)
  assert.ok(rows.some(row=>row.text==='mensagem privada'))
  assert.ok(rows.some(row=>row.asset?.name==='privado.txt' && row.asset.data===Buffer.from('texto').toString('base64')))
  assert.ok(!(await (await exportFor(owner.cookie)).text()).includes('mensagem privada'))
  participant.send(JSON.stringify({type:'typing',channel}))
  const observed=new Promise(resolve=>third.on('message',raw=>{
    if(JSON.parse(raw).message?.text==='marcador público')resolve()
  }))
  await b('message',{channel:1,text:'marcador público'})
  await observed
  assert.equal(received.some(event=>event.message?.id===txt.id),true)
  assert.equal(events.some(e=>e.message?.channel===channel || e.channel===channel || e.channels?.some(c=>c.id===channel)),false)
  assert.equal(events.some(e=>e.type==='social'),false)
  assert.equal((await b('social',action(alice,'block'))).status,200)
  assert.equal((await a('message',{channel,text:'bloqueada'})).status,403)
  assert.equal((await a('pins',{id:txt.id,pinned:false})).status,403)
  assert.equal((await a('social',action(bob,'request'))).status,403)
  assert.equal((await b('social',action(alice,'unblock'))).status,200)
  assert.equal((await a('message',{channel,text:'requer nova amizade'})).status,403)
  assert.equal((await a('messages?channel='+channel)).body[0].text,'mensagem privada')
  assert.equal((await b('channel',{id:1,name:'sem permissão'})).status,403)
  assert.equal((await admin('channel',{id:1,name:'Sala Geral'})).status,200)
  assert.equal((await a('state')).body.channels.find(c=>c.id===1).name,'sala-geral')
  assert.equal((await b('messages?channel=1')).body.length,1)
})

test('A mesa de sons entrega efeitos aos participantes da sala',async t=>{
  const {s,call,admin,owner}=await start(t)
  const invite=(await admin('invite',{})).body.code
  const guest=await call('enter',{name:'Convidado',device:guestDevice(),invite})
  const speaker=new WebSocket(s.origin.replace('http','ws')+'/events',{headers:{Cookie:owner.cookie,Origin:s.origin}})
  t.after(()=>speaker.terminate())
  await once(speaker,'open')
  const ready=new Promise(resolve=>speaker.on('message',raw=>{
    const event=JSON.parse(raw)
    if(event.type==='presence' && event.online.some(peer=>peer.id===owner.body.id && peer.voice===4))resolve()
  }))
  speaker.send(JSON.stringify({type:'voice',channel:4}))
  await ready
  const sound=Buffer.alloc(52)
  sound.write('RIFF');sound.write('WAVE',8)
  const effect=(await admin('soundboard/add',{name:'Bordão',data:sound.toString('base64')})).body
  assert.ok(effect.id)
  assert.equal((await call('soundboard/rename',{id:effect.id,name:'Outro nome'},guest.cookie)).status,404)
  assert.equal((await admin('soundboard/rename',{id:effect.id,name:'  '})).status,400)
  assert.equal((await admin('soundboard/rename',{id:effect.id,name:' Bordão atualizado '})).status,200)
  assert.equal((await call('soundboard',undefined,guest.cookie)).body[0].name,'Bordão atualizado')
  const emoji={kind:'emoji',value:'🎉'}
  assert.equal((await call('soundboard/rename',{id:effect.id,name:'Bordão',cover:emoji},guest.cookie)).status,404)
  assert.equal((await admin('soundboard/rename',{id:effect.id,name:'Bordão atualizado',cover:emoji})).body.emoji,emoji.value)
  assert.equal((await admin('soundboard/rename',{id:effect.id,name:'Inválido',cover:{kind:'emoji',value:'abc'}})).status,400)
  const pixels=sharp({create:{width:192,height:192,channels:4,background:'#12a1dd'}})
  const sticker=(await admin('stickers/save',{slot:0,image:'data:image/png;base64,'+
    (await pixels.clone().png().toBuffer()).toString('base64')})).body
  assert.equal((await admin('soundboard/rename',{id:effect.id,name:'Bordão atualizado',cover:{kind:'sticker',value:sticker.id}})).status,200)
  assert.equal((await admin('stickers/remove',{id:sticker.id})).status,200)
  const coverUrl=s.origin+'/api/soundboard/cover/'+effect.id
  const cover=await fetch(coverUrl,{headers:{cookie:guest.cookie}})
  assert.equal(cover.headers.get('Content-Type'),'image/webp')
  assert.equal((await sharp(Buffer.from(await cover.arrayBuffer())).metadata()).width,160)
  const uploaded=await pixels.clone().resize(24).webp().toBuffer()
  assert.equal((await admin('soundboard/rename',{id:effect.id,name:'Bordão atualizado',
    cover:{kind:'image',value:'data:image/webp;base64,'+uploaded.toString('base64')}})).body.coverVersion,3)
  const renamed=(await admin('soundboard/rename',{id:effect.id,name:'Bordão atualizado'})).body
  assert.equal(renamed.coverVersion,3)
  assert.equal((await admin('soundboard/rename',{id:effect.id,name:'Bordão atualizado',cover:{kind:'default'}})).body.coverVersion,null)
  assert.equal((await fetch(coverUrl,{headers:{cookie:guest.cookie}})).status,404)
  assert.equal((await call('soundboard/play',{id:effect.id},guest.cookie)).status,403)
  const heard=new Promise(resolve=>speaker.on('message',raw=>{
    const event=JSON.parse(raw)
    if(event.type==='soundboard')resolve(event)
  }))
  assert.equal((await admin('soundboard/play',{id:effect.id})).status,200)
  assert.deepEqual(await heard,{type:'soundboard',room:4,id:effect.id,name:'Bordão atualizado',by:owner.body.id,byName:'teste'})
})

test('A mesa aceita 60 sons e rejeita o 61º',()=>{
  const db=openDatabase(':memory:')
  try{
    const {lastInsertRowid:user}=db.run("INSERT INTO users(username,name,salt,hash,owner) VALUES('teste','Teste','',X'',1)")
    const sound=Buffer.alloc(52)
    sound.write('RIFF');sound.write('WAVE',8)
    const data=sound.toString('base64')
    for(let index=1;index<=60;index++)assert.ok(storeSound(db,user,{name:'Efeito '+index,data}))
    assert.throws(()=>storeSound(db,user,{name:'Efeito excedente',data}),{status:409})
  }finally{db.close()}
})

test('ERAs, cargos delegados e nome persistem sem conceder acesso de proprietário',async t=>{
  const directory=await mkdtemp(join(resolve('test-results'),'community-'))
  const file=join(directory,'community.sqlite')
  const {s,admin,call,owner}=await start(t,{file,title:'Turma do Resenhax'})
  const initial=(await admin('state')).body
  assert.equal(initial.title,'Waifu Eaters')
  const channel=initial.channels.find(row=>row.eras).id
  const invite=(await admin('invite',{})).body.code
  const {body,cookie}=await call('enter',{name:'Vera',device:guestDevice(),invite})
  const guest=(path,data)=>call(path,data,cookie)
  assert.equal((await guest('state')).body.members.find(member=>member.id===body.id).role,'ltn')
  assert.equal((await guest('server-log')).status,403)
  assert.equal((await guest('server-log/screen-error',{event:'start',reason:'NotReadableError'})).status,200)
  assert.equal((await guest('server-log/screen-error',{event:'start',reason:'texto livre'})).status,400)
  assert.equal((await admin('server-log')).body[0].reason,'NotReadableError')
  const imageData=jpeg.encode({data:Buffer.alloc(16*16*4,180),width:16,height:16},85).data
  const image='data:image/jpeg;base64,'+imageData.toString('base64')

  assert.equal((await guest('image/send',{channel,image})).status,403)
  assert.equal((await guest('message',{channel,text:'Post de convidado'})).status,403)
  assert.equal((await guest('roles/assign',{role:'chad',member:body.id})).status,403)
  assert.equal((await admin('roles/assign',{role:'chad',member:owner.body.id})).status,403)
  assert.equal((await admin('roles/configure',{role:'chad',name:'Elite',permissions:['owner']})).status,400)
  const permissions=['createChannels','renameServer','moderateMessages','viewServerLog']
  assert.equal((await admin('roles/configure',{role:'chad',name:'Elite',permissions,color:'red'})).status,400)
  assert.equal((await admin('roles/configure',{role:'chad',name:'Elite',permissions,color:'#B65FC9'})).body.color,'#b65fc9')
  assert.equal((await admin('roles/configure',{role:'chad',name:'Elite',permissions})).body.color,'#b65fc9')
  assert.equal((await admin('roles/assign',{role:'chad',member:body.id})).status,200)
  assert.equal((await guest('server-log')).body[0].member,'Vera')
  assert.equal((await guest('community/name',{name:'Resenha de teste'})).status,200)
  const created=await guest('channel',{kind:'text',name:'canal novo'})
  assert.equal(created.status,200)
  assert.equal((await guest('channel/remove',{id:created.body.id})).status,403)
  assert.equal((await guest('invite',{})).status,403)
  assert.equal((await guest('roles/configure',{role:'chad',name:'Elite',permissions:['invites']})).status,403)

  const socket=new WebSocket(s.origin.replace('http','ws')+'/events',{headers:{Cookie:cookie,Origin:s.origin}})
  t.after(()=>socket.terminate())
  await once(socket,'message')
  const covering=once(socket,'message')
  const first=await admin('image/send',{channel,image})
  assert.equal(first.status,200)
  assert.equal(JSON.parse((await covering)[0]).type,'message')
  assert.equal((await guest('state')).body.cover,first.body.id)
  assert.equal((await guest('image/send',{channel,image})).status,403)
  assert.equal((await guest('delete',{id:first.body.id})).status,403)
  assert.equal((await guest('react',{id:first.body.id,emoji:'🔥'})).status,403)
  const second=await admin('image/send',{channel,image})
  assert.equal(second.status,200)
  assert.equal((await guest('state')).body.cover,second.body.id)
  const history=(await guest('messages?channel='+channel)).body
  assert.deepEqual(history.map(message=>message.id),[first.body.id,second.body.id])
  const cover=await fetch(s.origin+'/api/images/'+second.body.id,{headers:{cookie}})
  assert.equal(cover.status,200)
  assert.equal(cover.headers.get('content-type'),'image/webp')
  assert.equal((await admin('delete',{id:second.body.id})).status,200)
  assert.equal((await guest('state')).body.cover,first.body.id)
  assert.equal((await guest('roles/create',{name:'Torneio'})).status,403)
  assert.equal((await admin('roles/create',{role:'chad',name:'eLiTe'})).status,409)
  const custom=await admin('roles/create',{name:'Torneio'})
  assert.equal(custom.status,200)
  assert.deepEqual(custom.body.permissions,[])
  assert.equal((await admin('roles/configure',{role:custom.body.id,name:'Torneio',permissions:['renameServer']})).status,200)
  assert.equal((await admin('roles/assign',{role:custom.body.id,member:body.id})).status,200)
  let state=(await guest('state')).body
  assert.equal(state.members.find(member=>member.id===body.id).role,custom.body.id)
  assert.equal(state.roles.find(role=>role.id===custom.body.id).name,'Torneio')
  assert.equal((await guest('roles/remove',{role:custom.body.id})).status,403)
  assert.equal((await admin('roles/remove',{role:custom.body.id})).status,200)
  state=(await guest('state')).body
  assert.equal(state.members.find(member=>member.id===body.id).role,'')
  assert.equal(state.roles.some(role=>role.id===custom.body.id),false)
  assert.equal((await guest('community/name',{name:'Tentativa'})).status,403)
  assert.equal((await admin('roles/assign',{role:'ltn',member:body.id})).status,200)
  assert.equal((await admin('roles/assign',{role:'',member:body.id})).status,200)
  assert.equal((await admin('roles/remove',{role:'htn'})).status,200)

  const persisted=openDatabase(file)
  try{
    assert.equal(persisted.currentCover(),first.body.id)
    assert.equal(persisted.erasChannel,channel)
    assert.equal(persisted.member(body.id).role,'')
    assert.equal(persisted.get("SELECT value FROM settings WHERE key='community-title'").value,'Resenha de teste')
    const roles=JSON.parse(persisted.get("SELECT value FROM settings WHERE key='server-roles'").value)
    assert.deepEqual(roles.find(role=>role.id==='chad').permissions,permissions)
    assert.equal(roles.find(role=>role.id==='chad').color,'#b65fc9')
    assert.equal(roles.some(role=>role.id==='htn' || role.id===custom.body.id),false)
  }finally{persisted.close()}
})

test('Remover membro revoga sessões e exige convite para voltar, preservando mensagens',async t=>{
  const {s,call,admin,owner}=await start(t,{media:null})
  const device=guestDevice()
  const guest=await call('enter',{name:'Pessoa de teste',device})
  const member=guest.body.id
  await call('message',{channel:1,text:'Mensagem preservada'},guest.cookie)
  assert.equal((await call('members/remove',{member:owner.body.id},guest.cookie)).status,403)
  assert.equal((await admin('members/remove',{member:owner.body.id})).status,403)
  const socket=new WebSocket(s.origin.replace('http','ws')+'/events',{headers:{Cookie:guest.cookie,Origin:s.origin}})
  t.after(()=>socket.terminate())
  await once(socket,'message')
  const closed=once(socket,'close')
  assert.equal((await admin('members/remove',{member})).body.member.removed,1)
  assert.equal((await closed)[0],4001)
  assert.equal((await call('messages?channel=1',undefined,guest.cookie)).status,401)
  assert.equal((await call('enter',{device,resume:true})).status,403)
  assert.equal((await call('enter',{name:'Pessoa de teste',device})).status,403)
  const messages=await admin('messages?channel=1')
  assert.equal(messages.body[0].text,'Mensagem preservada')
  assert.equal(messages.body[0].author,member)
  const invite=(await admin('invite',{})).body.code
  const returned=await call('enter',{name:'Pessoa de teste',device,invite})
  assert.equal(returned.status,200)
  assert.notEqual(returned.body.id,member)
  assert.equal((await call('messages?channel=1',undefined,returned.cookie)).status,200)
})

test('Eventos persistem e o dia de aniversário é compartilhado sem divulgar a data cadastrada',async t=>{
  const {s,owner,admin,call}=await start(t)
  const first=await admin('birthdays')
  assert.equal(first.body.required,true)
  assert.deepEqual(first.body.members,[])
  assert.equal((await admin('birthdays',{month:4,day:31})).status,400)
  const [year,month,day]=first.body.day.split('-').map(Number)
  const birthday=await admin('birthdays',{month,day})
  assert.equal(birthday.body.required,false)
  assert.deepEqual(birthday.body.members,[owner.body.id])
  assert.equal('month_day' in (await admin('state')).body.members[0],false)
  assert.deepEqual((await call('birthdays',undefined,owner.cookie)).body,birthday.body)
  const base={title:'Estreia da ERA',startDay:first.body.day,startsAt:'20:30',description:'Tragam o controle',cost:'25,50'}
  assert.equal((await call('events/create',base)).status,401)
  assert.equal((await admin('events/create',{...base,startsAt:'24:00'})).status,400)
  assert.equal((await admin('events/create',{...base,endDay:'2000-01-01'})).status,400)
  assert.equal((await admin('events/create',{...base,cost:'-10'})).status,400)
  const endDay=new Date(Date.UTC(year,month-1,day+1)).toISOString().slice(0,10)
  const image='data:image/jpeg;base64,'+jpeg.encode({width:12,height:12,data:Buffer.alloc(12*12*4,160)}).data.toString('base64')
  const created=await admin('events/create',{...base,endDay,image})
  assert.equal(created.status,201)
  assert.equal(created.body.costCents,2550)
  assert.equal(created.body.endDay,endDay)
  assert.equal(created.body.hasImage,1)
  assert.deepEqual((await admin('events')).body.upcoming,[created.body])
  const event=created.body.id
  const invite=(await admin('invite',{})).body.code
  const attendee=await call('enter',{name:'Vera',device:guestDevice(),invite})
  const attendeeVote=choice=>call('events/vote',{event,choice},attendee.cookie)
  assert.equal((await call('events/vote',{event,choice:'going'})).status,401)
  assert.equal((await attendeeVote('talvez')).status,400)
  assert.equal((await admin('events/vote',{event:999999,choice:'going'})).status,404)
  assert.equal((await admin('events/vote',{event,choice:'going'})).status,200)
  assert.ok((await attendeeVote('not-going')).body.some(vote=>vote.name==='Vera' && vote.choice==='not-going'))
  assert.equal((await attendeeVote('going')).status,200)
  const votes=(await admin('events')).body.upcoming[0].votes
  assert.equal(votes.length,2)
  assert.ok(votes.every(vote=>vote.choice==='going'))
  const photo=await fetch(s.origin+'/api/events/photo/'+created.body.id,{headers:{cookie:owner.cookie}})
  assert.equal(photo.status,200)
  assert.equal(photo.headers.get('content-type'),'image/webp')
  const single=await admin('events/create',{...base,cost:''})
  assert.equal(single.body.endDay,base.startDay)
  assert.equal(single.body.costCents,null)
})

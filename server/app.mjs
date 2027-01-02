import { Readable } from 'node:stream'
import { maxSoundBytes,storeSound,listSounds,editSound } from './soundboard.mjs'
import { archiveRecords } from './archive.mjs'
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { join, extname } from 'node:path'
import { PNG } from 'pngjs'
import sharp from 'sharp'
import { AccessToken, RoomServiceClient } from 'livekit-server-sdk'
import { openDatabase, ensure, field, picture, random, serverName } from './db.mjs'
import { accounts } from './accounts.mjs'
import { hostVpn } from './radmin.mjs'
import { realtime } from './realtime.mjs'
import { maxAttachmentBytes, maxVoiceBytes, validAttachmentName } from './attachments.mjs'
import { validEmoji } from './emoji.mjs'
import { socialRoutes } from './social.mjs'
import { occasions, maxEventImage } from './occasions.mjs'
import { roleTiers, permissions, canManage, ownerRole, screenErrorReasons } from './roles.mjs'

const types = { '.js':'text/javascript', '.css':'text/css', '.html':'text/html',
  '.woff2':'font/woff2', '.svg':'image/svg+xml', '.png':'image/png', '.jpg':'image/jpeg', '.webp':'image/webp', '.wav':'audio/wav', '.wasm':'application/wasm' }
const number = value => Number.isSafeInteger(Number(value)) && Number(value)>0 ? Number(value) : 0

async function payload(req, maxBytes=220000) {
  ensure(req.headers['content-type']?.split(';')[0] === 'application/json', 'Envie JSON.', 415)
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    ensure(size <= maxBytes, 'O arquivo é grande demais.', 413)
    chunks.push(chunk)
  }
  let parsed
  try { parsed = JSON.parse(Buffer.concat(chunks).toString()) } catch { /* rejected below */ }
  ensure(parsed && typeof parsed === 'object' && !Array.isArray(parsed), 'Dados inválidos.')
  return parsed
}

export async function serve({ port=4390, host='127.0.0.1', file, dist, origin, bootstrap='',
  title='Waifu Eaters', media, radmin } = {}) {
  const local = !origin
  ensure(local ? host === '127.0.0.1' : /^https:\/\//.test(origin) && new URL(origin).origin === origin &&
    bootstrap.length >= 20, 'Use PUBLIC_ORIGIN em HTTPS sem barra final e BOOTSTRAP_CODE de pelo menos 20 caracteres.')
  if (media) {
    ensure((local ? /^(wss:\/\/|ws:\/\/127\.0\.0\.1:)/ : /^wss:\/\//).test(media.url)
      && media.key && media.secret?.length >= 32, 'Confira as três opções LIVEKIT no servidor.')
    media.url = new URL(media.url).origin
  }
  const db = openDatabase(file)
  db.run("INSERT OR IGNORE INTO settings(key,value) VALUES('archive-id',?)",random(12))
  const archiveId=db.get("SELECT value FROM settings WHERE key='archive-id'").value
  let archiveRevision=random(8)
  const setting=key=>db.get('SELECT value FROM settings WHERE key=?',key)?.value
  const saveSetting=(key,value)=>db.run(`INSERT INTO settings(key,value) VALUES(?,?)
    ON CONFLICT(key) DO UPDATE SET value=excluded.value`,key,value)
  title=setting('community-title') || (title==='Turma do Resenhax'?'Waifu Eaters':title)
  const savedRoles=JSON.parse(setting('server-roles') || '{}')
  let roles=Array.isArray(savedRoles)?savedRoles:roleTiers.map(tier=>({...tier,permissions:[],...savedRoles[tier.id]}))
  const saveRoles=next=>saveSetting('server-roles',JSON.stringify(next))
  const community=()=>({title,roles,cover:db.currentCover()})
  function renameCommunity(value) {
    const next=serverName(value)
    if(next===title)return title
    saveSetting('community-title',next)
    title=next
    archiveRevision=random(8)
    hub.broadcast({type:'community',...community()})
    return title
  }
  const celebration = occasions(db)
  const auth = accounts(db, { local, bootstrap })
  let vpn, changing=false, closing=false
  const guestAuth = local && radmin ? accounts(db,{local:false,bootstrap:''}) : null
  const admissions=new Map()
  function cleanAdmissions() {
    const now=Date.now()
    for(const [key,request] of admissions)if(request.expires<=now)admissions.delete(key)
  }
  function admit(key,name) {
    cleanAdmissions()
    const current=admissions.get(key)
    if(current?.status==='allowed'){admissions.delete(key);return true}
    ensure(current?.status!=='denied','O anfitrião recusou a entrada deste dispositivo.',403)
    if(!current) {
      ensure(admissions.size<30,'Há muitos pedidos de entrada. Tente novamente em instantes.',429)
      admissions.set(key,{id:random(12),name,status:'pending',expires:Date.now()+5*60000})
    }
    return false
  }
  const requestOrigin = req => req.socket.encrypted ? vpn?.origin : origin
  const validOrigin = req => !!requestOrigin(req) && req.headers.origin === requestOrigin(req) &&
    req.headers.host === new URL(requestOrigin(req)).host
  const session = req => (req.socket.encrypted ? guestAuth : auth)?.session(req)
  const rates = new Map()
  function rate(key, max, ms=60000, message='Muitas tentativas. Tente novamente em um minuto.') {
    const now = Date.now()
    if (rates.size > 3000) for (const [k,v] of rates) if (v.until < now) rates.delete(k)
    if (!rates.has(key) || rates.get(key).until <= now) rates.set(key, { count:0, until:now+ms })
    ensure(++rates.get(key).count <= max, message, 429)
  }
  async function enableVpn(owner,active=()=>true) {
    ensure(local && radmin && db.member(owner)?.owner,'Somente o administrador neste PC pode hospedar.',403)
    ensure(!changing && !closing,'Aguarde a mudança de servidor.',409)
    if(vpn)return
    changing=true
    try {
      const ownerName=()=>db.member(owner)?.name
      const host=await hostVpn(radmin,http,()=>[title,ownerName()])
      if(closing || !active()){host.stop();return}
      vpn={...host,ownerName}
    } catch(e) {
      ensure(false,e.message.startsWith('Ligue o Radmin')?e.message:
        'Não foi possível hospedar. Confira o Radmin e as portas 4391, 4392 e 7882.',503)
    } finally{changing=false}
  }
  const http = createServer(async (req,res) => {
    const json = (data, status=200) => {
      res.writeHead(status, { 'Content-Type':'application/json; charset=utf-8' })
      res.end(JSON.stringify(data))
    }
    const guest = !!req.socket.encrypted
    const site = requestOrigin(req)
    if (!site) return res.destroy()
    const account = guest ? guestAuth : auth
    const call = vpn?.media || media
    const mediaUrl = guest ? vpn.signal : call?.url
    const mediaConnect = mediaUrl ? ' ' + mediaUrl + ' ' + mediaUrl.replace(/^ws/,'http') : ''
    res.setHeader('Content-Security-Policy', "default-src 'self'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-src 'none'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; media-src 'self' blob:; connect-src 'self' " + site.replace(/^http/,'ws') + mediaConnect)
    res.setHeader('X-Content-Type-Options','nosniff')
    res.setHeader('Referrer-Policy','no-referrer')
    res.setHeader('Cross-Origin-Resource-Policy','same-origin')
    res.setHeader('Cache-Control','no-store')
    try {
      ensure(req.headers.host === new URL(site).host, 'Servidor incorreto.', 403)
      const url = new URL(req.url, site)
      const path = url.pathname
      const post = req.method === 'POST'
      ensure(req.method === 'GET' || post, 'Método inválido.', 405)
      if (!path.startsWith('/api/')) {
        const asset = path === '/' ? 'index.html' : path.slice(1)
        const mime = types[extname(asset)]
        ensure(!post && mime && /^(?:(?:assets|avatars)\/)?[\w.-]+$/.test(asset), 'Não encontrado.', 404)
        const bytes = await readFile(join(dist,asset)).catch(() => null)
        ensure(bytes, 'Não encontrado.', 404)
        res.setHeader('Content-Type', mime)
        if (asset !== 'index.html') res.setHeader('Cache-Control','public,max-age=3600')
        return res.end(bytes)
      }
      if (post) ensure(validOrigin(req), 'Origem inválida.', 403)
      const s = session(req)
      if(!post && path==='/api/vpn-lobby' && guest) {
        rate('lobby:'+req.socket.remoteAddress,45)
        const device=req.headers.authorization?.match(/^Resenhax ([a-zA-Z0-9_-]{32,100})$/)?.[1]
        const known=!!(s || device && account.knownDevice(device))
        return json({known,title,hostName:vpn.ownerName(),names:known?hub.onlineMembers().slice(0,50).map(peer=>db.member(peer.id)?.name).filter(Boolean):[]})
      }
      if (!post && path === '/api/state') return json({ ...account.info(), title, media:!!call,
        vpn:!!vpn, vpnAdmission:guest && !!vpn, canHost:!!(local && radmin && !guest && s && db.member(s.user).owner),
        ...(local && !guest && vpn && s && db.member(s.user).owner ? {address:vpn.address} : {}),
        ...(s ? { me:s.user, members:db.members(), channels:db.channels(s.user), gallery:db.gallery(), birthdays:celebration.birthdays(s.user), ...community() } : {}) })
      if(post && path==='/api/enter') {
        rate('entry:'+req.socket.remoteAddress,40)
        const body=await payload(req)
        if(!local && typeof body.invite==='string' && /^\d{5}$/.test(body.invite))
          rate('short-invite-entry',10,10*60_000,'Muitas tentativas de convite. Tente novamente em alguns minutos.')
        const user=await account.enter(body,res,s,local && !guest,guest && vpn ? admit : undefined)
        if(!user)return json({pending:true},202)
        if(s)hub.revoke(s.hash)
        archiveRevision=random(8)
        hub.broadcast({type:'member',user})
        return json({id:user.id})
      }
      if (path === '/api/login' || path === '/api/register') return json({error:'Use a entrada por apelido.'},410)
      ensure(s, 'Entre de novo para continuar.', 401)
      const user = db.member(s.user)
      const permit=permission=>canManage(db.member(user.id),roles,permission)
      if(!post && path==='/api/server-log'){
        ensure(permit('viewServerLog'),'Você não tem permissão para ver o log.',403)
        return json(db.all('SELECT id,at,member,event,reason FROM server_log ORDER BY id DESC LIMIT 100'))
      }
      if(!post && path==='/api/birthdays')return json(celebration.birthdays(user.id))
      if(!post && path==='/api/events')return json(celebration.events())
      if(!post && path.startsWith('/api/events/photo/')){
        const image=celebration.eventPhoto(number(path.slice('/api/events/photo/'.length)))
        ensure(image,'Foto do evento não encontrada.',404)
        res.setHeader('Content-Type','image/webp')
        return res.end(image)
      }
      if(post && path==='/api/events/create'){
        rate('event-create:'+user.id,12)
        const input=await payload(req,Math.ceil(maxEventImage/3)*4+10000)
        const event=await celebration.createEvent(user.id,input,()=>!!session(req))
        hub.broadcast({type:'events'})
        return json(event,201)
      }
      if(post && path==='/api/events/vote'){
        rate('event-vote:'+user.id,30)
        const input=await payload(req,1024)
        ensure(session(req),'Entre de novo para continuar.',401)
        const votes=celebration.voteEvent(user.id,input)
        hub.broadcast({type:'events'})
        return json(votes)
      }
      if(!post && path==='/api/soundboard')return json(listSounds(db))
      if(!post && path.startsWith('/api/soundboard/cover/')){
        const cover=db.get('SELECT image FROM soundboard_covers WHERE sound=?',number(path.split('/').at(-1)))?.image
        ensure(cover,'Capa não encontrada.',404)
        res.setHeader('Content-Type','image/webp')
        res.setHeader('Content-Length',cover.length)
        return res.end(cover)
      }
      if(!post && path.startsWith('/api/soundboard/audio/')){
        const item=db.get('SELECT mime,bytes FROM soundboard WHERE id=?',number(path.split('/').at(-1)))
        ensure(item,'Som não encontrado.',404)
        res.setHeader('Content-Type',item.mime)
        res.setHeader('Content-Length',item.bytes.length)
        return res.end(item.bytes)
      }
      if(!post && path==='/api/archive'){
        const tag='"'+archiveRevision+'-'+user.id+'"'
        if(req.headers['if-none-match']===tag){res.writeHead(304);return res.end()}
        rate('archive:'+user.id,10)
        res.setHeader('ETag',tag)
        res.setHeader('X-Resenhax-Archive',archiveId+'-'+user.id)
        res.setHeader('Content-Type','application/x-ndjson; charset=utf-8')
        const rows=Readable.from((function*(){
          for(const row of archiveRecords(db,user.id,title))yield JSON.stringify(row)+'\n'
        })())
        rows.on('error',()=>res.destroy())
        res.on('close',()=>rows.destroy())
        return rows.pipe(res)
      }
      if(path==='/api/social') {
        const social=socialRoutes(db)
        if(!post)return json(social.list(user.id))
        rate('social:'+user.id,35)
        const {peer,action}=await payload(req)
        archiveRevision=random(8)
        const channel=social.update(user.id,number(peer),action)
        hub.broadcast({type:'social'},[user.id,number(peer)])
        hub.broadcast({type:'channels'},[user.id,number(peer)])
        return json({channel, ...social.list(user.id)})
      }
      if(path==='/api/vpn-requests') {
        ensure(local && !guest && vpn && user.owner,'Somente o anfitrião pode revisar pedidos.',403)
        cleanAdmissions()
        if(post) {
          const {id,allow}=await payload(req)
          const request=[...admissions.values()].find(item=>item.id===id && item.status==='pending')
          ensure(request,'Pedido indisponível.',404)
          ensure(typeof allow==='boolean','Escolha aprovar ou recusar.')
          request.status=allow?'allowed':'denied'
          request.expires=Date.now()+5*60000
        }
        return json([...admissions.values()].filter(item=>item.status==='pending').map(({id,name})=>({id,name})))
      }
      if (!post && path === '/api/stickers') {
        return json(db.all('SELECT id,slot FROM stickers WHERE owner=? AND slot IS NOT NULL ORDER BY slot',user.id))
      }
      if (!post && path.startsWith('/api/attachments/')) {
        const item=db.get('SELECT name,size,bytes FROM message_attachments WHERE message=?',number(path.slice('/api/attachments/'.length)))
        ensure(item && db.visibleMessage(user.id,number(path.split('/').at(-1))),'Arquivo não encontrado.',404)
        const encoded=encodeURIComponent(item.name).replace(/'/g,'%27')
        res.setHeader('Content-Type','application/octet-stream')
        res.setHeader('Content-Length',item.size)
        res.setHeader('Content-Disposition',"attachment; filename*=UTF-8''"+encoded)
        return res.end(item.bytes)
      }
      if(!post && path.startsWith('/api/voice-notes/')) {
        const id=number(path.slice('/api/voice-notes/'.length))
        ensure(db.visibleMessage(user.id,id),'Áudio não encontrado.',404)
        const item=db.get('SELECT bytes FROM message_voice_notes WHERE message=?',id)
        ensure(item,'Áudio não encontrado.',404)
        res.setHeader('Content-Type','audio/webm')
        res.setHeader('Content-Length',item.bytes.length)
        return res.end(item.bytes)
      }
      if (!post && path.startsWith('/api/images/')) {
        const image=db.get('SELECT mime,image FROM message_images WHERE message=?',number(path.slice('/api/images/'.length)))
        ensure(image && db.visibleMessage(user.id,number(path.split('/').at(-1))),'Imagem não encontrada.',404)
        res.setHeader('Content-Type',image.mime)
        return res.end(image.image)
      }
      if (!post && path.startsWith('/api/stickers/')) {
        const sticker=db.visibleSticker(user.id,number(path.slice('/api/stickers/'.length)))
        ensure(sticker,'Figurinha não encontrada.',404)
        res.setHeader('Content-Type','image/png')
        return res.end(sticker.image)
      }
      if (!post && path.startsWith('/api/gallery/')) {
        const code = number(path.slice('/api/gallery/'.length))
        const photo = db.get('SELECT image FROM gallery WHERE id=?',code-8)
        ensure(photo, 'Avatar não encontrado.',404)
        res.setHeader('Content-Type','image/jpeg')
        return res.end(photo.image)
      }
      if (!post && path.startsWith('/api/photo/')) {
        const photo = db.get('SELECT image FROM users WHERE id=?', number(path.split('/').at(-1)))
        ensure(photo?.image, 'Foto não encontrada.', 404)
        res.setHeader('Content-Type','image/jpeg')
        return res.end(photo.image)
      }
      if (!post && (path === '/api/messages' || path === '/api/pins')) {
        const p = url.searchParams
        const channel=number(p.get('channel'))
        if(!db.visibleChannel(user.id,channel))return json([])
        if(path==='/api/pins')return json(db.pinned(channel))
        const q = field(p.get('q'), 0, 100, 'A busca')
        return json(db.history(channel, number(p.get('before')) || Number.MAX_SAFE_INTEGER, q))
      }
      ensure(post, 'Não encontrado.', 404)
      rate('post:' + user.id, 150)
      if(/^\/api\/(message|channel|profile|edit|delete|react|image|attachment|poll|pins|stickers|voice-notes|soundboard)(\/|$)/.test(path))
        res.once('finish',()=>{if(res.statusCode<400)archiveRevision=random(8)})
      const body = await payload(req,path==='/api/soundboard/add' ? Math.ceil(maxSoundBytes/3)*4+2048 : path==='/api/attachment/send' ? Math.ceil(maxAttachmentBytes/3)*4+2048 : path==='/api/image/send' ? 5600000 : path==='/api/voice-notes/send' ? Math.ceil(maxVoiceBytes/3)*4+2048 : 220000)
      if(post && path==='/api/server-log/screen-error'){
        rate('screen-error:'+user.id,10)
        ensure(['start','switch'].includes(body.event),'Evento inválido.')
        ensure(screenErrorReasons.includes(body.reason),'Motivo inválido.')
        db.run('INSERT INTO server_log(at,member,event,reason) VALUES (?,?,?,?)',Date.now(),user.name,body.event,body.reason)
        db.run('DELETE FROM server_log WHERE id <= (SELECT MAX(id)-500 FROM server_log)')
        return json({ok:true})
      }
      ensure(session(req), 'Entre de novo para continuar.', 401)
      if(path==='/api/direct/read'){
        const channel=number(body.channel)
        const message=number(body.message)
        ensure(db.visibleChannel(user.id,channel)?.kind==='direct','Conversa não encontrada.',404)
        const latest=db.get('SELECT MAX(id) AS id FROM messages WHERE channel=? AND id<=?',channel,message).id
        if(latest && db.run(`INSERT INTO direct_reads(channel,member,last_read) VALUES(?,?,?)
          ON CONFLICT(channel,member) DO UPDATE SET last_read=excluded.last_read WHERE excluded.last_read>direct_reads.last_read`,
          channel,user.id,latest).changes)hub.broadcast({type:'direct-read',channel,message:latest},[user.id])
        return json({message:latest})
      }
      if(path==='/api/direct/pin'){
        const channel=number(body.channel)
        ensure(db.visibleChannel(user.id,channel)?.kind==='direct','Conversa não encontrada.',404)
        ensure(typeof body.pinned==='boolean','Escolha se a conversa deve ficar fixada.')
        db.run(`INSERT INTO direct_reads(channel,member,last_read,pinned) VALUES(?,?,0,?)
          ON CONFLICT(channel,member) DO UPDATE SET pinned=excluded.pinned`,channel,user.id,Number(body.pinned))
        hub.broadcast({type:'channels'},[user.id])
        return json({pinned:body.pinned})
      }
      if(path==='/api/soundboard/add'){
        rate('soundboard-add:'+user.id,8)
        const id=storeSound(db,user.id,body)
        return json({id})
      }
      if(path==='/api/soundboard/remove'){
        ensure(db.run('DELETE FROM soundboard WHERE id=? AND (owner=? OR ?=1)',number(body.id),user.id,Number(permit('soundboard'))).changes,
          'Som indisponível para excluir.',404)
        return json({})
      }
      if(path==='/api/soundboard/rename'){
        if(body.cover!==undefined)rate('soundboard-cover:'+user.id,20)
        return json(await editSound(db,user.id,permit('soundboard'),number(body.id),body))
      }
      if(path==='/api/soundboard/play'){
        rate('soundboard-play:'+user.id,5,5000)
        const peer=hub.onlineMembers().find(item=>item.id===user.id)
        const id=number(body.id)
        ensure(peer?.voice,'Entre numa sala de voz para tocar um som.',403)
        const sound=db.get('SELECT name FROM soundboard WHERE id=?',id)
        ensure(sound,'Som não encontrado.',404)
        hub.broadcastVoice(peer.voice,{type:'soundboard',room:peer.voice,id,name:sound.name,by:user.id,byName:user.name})
        return json({})
      }
      if (path === '/api/stickers/save') {
        const slot=body.slot
        ensure(Number.isInteger(slot) && slot>=0 && slot<24,'Espaço inválido.')
        ensure(typeof body.image==='string' && /^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(body.image),'Selecione uma imagem válida.')
        const bytes=Buffer.from(body.image.slice(22),'base64')
        ensure(bytes.length<=150000 && bytes.length>=33 && bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])) &&
          bytes.readUInt32BE(16)===192 && bytes.readUInt32BE(20)===192,'Imagem inválida ou muito grande.')
        let image
        try {
          const decoded=PNG.sync.read(bytes,{checkCRC:true})
          ensure(decoded.width===192 && decoded.height===192,'Imagem inválida.')
          image=PNG.sync.write(decoded)
        } catch { ensure(false,'Não foi possível abrir a imagem.') }
        const id=db.tx(()=>{
          ensure(!db.get('SELECT id FROM stickers WHERE owner=? AND slot=?',user.id,slot),'Este espaço já foi ocupado.',409)
          return db.run('INSERT INTO stickers(owner,slot,image) VALUES(?,?,?)',user.id,slot,image).lastInsertRowid
        })
        return json({id:Number(id),slot})
      }
      if (path === '/api/stickers/copy') {
        const source=db.visibleSticker(user.id,number(body.id))
        ensure(source,'Figurinha não encontrada.',404)
        const item=db.tx(()=>{
          const used=new Set(db.all('SELECT slot FROM stickers WHERE owner=? AND slot IS NOT NULL',user.id).map(row=>row.slot))
          const slot=Array.from({length:24},(_,i)=>i).find(i=>!used.has(i))
          ensure(slot!==undefined,'Seus 24 espaços estão ocupados.',409)
          const id=db.run('INSERT INTO stickers(owner,slot,image) VALUES(?,?,?)',user.id,slot,source.image).lastInsertRowid
          return {id:Number(id),slot}
        })
        return json(item)
      }
      if (path === '/api/stickers/remove') {
        const id=number(body.id)
        db.tx(()=>{
          ensure(db.run('UPDATE stickers SET slot=NULL WHERE id=? AND owner=? AND slot IS NOT NULL',id,user.id).changes,'Figurinha não encontrada.',404)
          db.run('DELETE FROM stickers WHERE id=? AND NOT EXISTS(SELECT 1 FROM message_stickers WHERE sticker=?)',id,id)
        })
        return json({})
      }
      if (path === '/api/logout') {
        account.logout(res,s)
        if (!guest && user.owner && vpn) { vpn.stop(); vpn=null; admissions.clear() }
        hub.revoke(s.hash)
        return json({})
      }
      if (path === '/api/radmin') {
        ensure(local && radmin && !guest && user.owner, 'Somente o administrador neste PC pode hospedar.',403)
        ensure(!changing && !closing, 'Aguarde a mudança de servidor.',409)
        ensure(typeof body.enabled === 'boolean','Escolha se quer hospedar.')
        if(body.enabled)await enableVpn(user.id,()=>!!session(req))
        else if(vpn){vpn.stop();vpn=null;admissions.clear()}
        return json({enabled:!!vpn})
      }
      if(path==='/api/birthdays'){
        const birthdays=celebration.saveBirthday(user.id,body)
        hub.broadcast({type:'birthdays'})
        return json(birthdays)
      }
      if(path==='/api/members/remove'){
        ensure(user.owner,'Só o proprietário pode remover membros.',403)
        const target=db.member(number(body.member))
        ensure(target && !target.removed,'Membro não encontrado.',404)
        ensure(!target.owner && target.username!=='resenhax-music-bot','Este membro não pode ser removido.',403)
        db.tx(()=>{
          db.run("UPDATE users SET removed=1,role='' WHERE id=?",target.id)
          db.run('DELETE FROM sessions WHERE user=?',target.id)
        })
        const removed=db.member(target.id)
        archiveRevision=random(8)
        hub.revokeMember(target.id)
        hub.broadcast({type:'member',user:removed})
        hub.broadcast({type:'birthdays'})
        let voicePending=false
        if(call){
          try{
            const rooms=new RoomServiceClient(call.url.replace(/^ws/,'http'),call.key,call.secret,{requestTimeout:3})
            const active=await rooms.listRooms()
            await Promise.all(active.filter(room=>room.name.startsWith('brasa-')).map(room=>
              rooms.removeParticipant(room.name,String(target.id)).catch(error=>{
                if(error.status!==404 && error.code!=='not_found')throw error
              })))
          }catch{voicePending=true}
        }
        return json({member:removed,voicePending})
      }
      if(path==='/api/community/name'){
        ensure(permit('renameServer'),'Você não pode mudar o nome do servidor.',403)
        return json({title:renameCommunity(body.name)})
      }
      if(['/api/roles/create','/api/roles/configure','/api/roles/assign','/api/roles/remove'].includes(path)){
        ensure(user.owner,'Só o proprietário pode administrar cargos.',403)
        const role=roles.find(candidate=>candidate.id===body.role)
        if(path==='/api/roles/assign'){
          ensure(body.role==='' || role,'Cargo inválido.')
          const member=db.member(number(body.member))
          ensure(member && !member.removed && !member.owner && member.username!=='resenhax-music-bot','Este membro não pode receber um cargo.',403)
          db.run('UPDATE users SET role=? WHERE id=?',body.role,member.id)
          const updated=db.member(member.id)
          hub.broadcast({type:'member',user:updated})
          return json(updated)
        }
        const creating=path==='/api/roles/create'
        ensure(creating || role,'Cargo inválido.')
        if(path==='/api/roles/remove'){
          const remaining=roles.filter(candidate=>candidate!==role)
          db.tx(()=>{
            db.run("UPDATE users SET role='' WHERE role=?",role.id)
            saveRoles(remaining)
          })
          roles=remaining
          hub.broadcast({type:'community',...community(),members:db.members()})
          return json({})
        }
        if(creating)ensure(roles.length<30,'O servidor já tem 30 cargos.',409)
        const name=field(body.name,2,32,'O cargo')
        const compareName=value=>value.toLocaleLowerCase('pt-BR')
        ensure(compareName(name)!==compareName(ownerRole) && !roles.some(candidate=>(creating || candidate!==role) && compareName(candidate.name)===compareName(name)),
          'Já existe um cargo com esse nome.',409)
        const selected=creating?[]:body.permissions
        ensure(Array.isArray(selected) && selected.length<=Object.keys(permissions).length &&
          selected.every(permission=>typeof permission==='string' && Object.hasOwn(permissions,permission)),
          'Permissões inválidas.')
        const color=body.color ?? role?.color ?? ''
        ensure(typeof color==='string' && (color==='' || /^#[0-9a-f]{6}$/i.test(color)),'Cor inválida.')
        const updated={id:creating?'role-'+random(8):role.id,name,permissions:[...new Set(selected)],
          ...(color?{color:color.toLowerCase()}:{})}
        const next=creating?[...roles,updated]:roles.map(candidate=>candidate===role?updated:candidate)
        saveRoles(next)
        roles=next
        hub.broadcast({type:'community',...community()})
        return json(updated)
      }
      if (path === '/api/channel/remove') {
        ensure(permit('deleteChannels'),'Você não pode excluir canais.',403)
        const id=number(body.id)
        const channel=db.get('SELECT id,kind FROM channels WHERE id=?',id)
        ensure(channel && channel.kind!=='direct','Canal não encontrado.',404)
        ensure(id!==db.musicChannel && id!==db.erasChannel,'Este canal é fixo.',409)
        db.tx(()=>{
          if(channel.kind==='text') {
            ensure(db.get("SELECT count(*) AS total FROM channels WHERE kind='text' AND id NOT IN (?,?)",db.musicChannel,db.erasChannel).total>1,
              'Mantenha pelo menos um canal de texto.',409)
            db.run('DELETE FROM messages WHERE channel=?',id)
            db.run('DELETE FROM stickers WHERE slot IS NULL AND NOT EXISTS(SELECT 1 FROM message_stickers WHERE sticker=stickers.id)')
          }
          db.run('DELETE FROM channels WHERE id=?',id)
        })
        hub.removeVoice(id)
        hub.broadcast({type:'channels'})
        return json({})
      }
      if (path === '/api/invite' || path === '/api/channel') {
        ensure(permit(path==='/api/invite'?'invites':body.id===undefined?'createChannels':'renameChannels'), 'Você não tem permissão para esta ação.', 403)
        if (path === '/api/invite') {
          const invite = auth.invite()
          return json({ ...invite, ...(vpn ? {address:vpn.address} : {}) })
        }
        const editing=body.id===undefined?null:db.visibleChannel(user.id,number(body.id))
        if(body.id!==undefined)ensure(editing && editing.kind!=='direct' && editing.id!==db.musicChannel && editing.id!==db.erasChannel,'Canal não encontrado.',404)
        const kind=editing?.kind ?? body.kind
        ensure(['text','voice'].includes(kind), 'Escolha o tipo de canal.')
        let label = field(body.name,2,26,'O canal').replace(/\s+/g,' ')
        if (kind === 'text') label = label.toLowerCase().replaceAll(' ','-')
        ensure(!db.get('SELECT id FROM channels WHERE kind=? AND name=? COLLATE NOCASE AND id<>?',kind,label,editing?.id ?? 0),
          'Já existe um canal com esse nome.', 409)
        const id = db.tx(()=>{
          if(editing){db.run('UPDATE channels SET name=? WHERE id=?',label,editing.id);return editing.id}
          const next=db.get('UPDATE channel_sequence SET last=last+1 WHERE id=1 RETURNING last').last
          db.run('INSERT INTO channels(id,kind,name) VALUES(?,?,?)',next,kind,label)
          return next
        })
        hub.broadcast({type:'channels'})
        return json({ id })
      }
      if (path === '/api/gallery' || path === '/api/gallery/remove') {
        ensure(permit('gallery'),'Você não pode editar a galeria.',403)
        rate('gallery:'+user.id,30)
        if (path === '/api/gallery') {
          const label = field(body.label,1,32,'O título')
          ensure(['group','meme'].includes(body.category),'Escolha Galera ou Memes.')
          ensure(db.get('SELECT count(*) AS n FROM gallery').n < 200,'A galeria já tem 200 avatares.')
          const [,image] = picture(body.image)
          ensure(image,'Envie uma foto para a galeria.')
          const avatar = 8 + db.run('INSERT INTO gallery(category,label,image) VALUES(?,?,?)',
            body.category,label,image).lastInsertRowid
          hub.broadcast({type:'gallery', gallery:db.gallery()})
          return json({avatar})
        }
        const code = number(body.avatar)
        ensure(code>8,'Selecione um avatar do grupo.')
        const affected = db.tx(()=>{
          ensure(db.run('DELETE FROM gallery WHERE id=?',code-8).changes,'Avatar não encontrado.',404)
          return db.all('UPDATE users SET avatar=0,version=version+1 WHERE avatar=? RETURNING id',code)
        })
        for (const {id} of affected) hub.broadcast({type:'member',user:db.member(id)})
        hub.broadcast({type:'gallery', gallery:db.gallery()})
        return json({})
      }
      if (path === '/api/attachment/send') {
        rate('attachment:'+user.id,15)
        const channel=number(body.channel)
        db.textChannel(user.id,channel)
        const name=typeof body.name==='string'?body.name.trim().toWellFormed().normalize('NFC'):''
        ensure(validAttachmentName(name),'Escolha um documento ou arquivo compactado compatível.')
        ensure(typeof body.data==='string' && /^[A-Za-z0-9+/]+={0,2}$/.test(body.data) && body.data.length%4===0,'Arquivo inválido.')
        const bytes=Buffer.from(body.data,'base64')
        ensure(bytes.length && bytes.length<=maxAttachmentBytes,'O arquivo deve ter até 10 MB.')
        const id=db.tx(()=>{
          const id=db.run('INSERT INTO messages(channel,author,text,sent) VALUES(?,?,?,?)',channel,user.id,name,Date.now()).lastInsertRowid
          db.run('INSERT INTO message_attachments(message,name,size,bytes) VALUES(?,?,?,?)',id,name,bytes.length,bytes)
          return id
        })
        const message=db.message(id)
        hub.broadcast({type:'message',message,fresh:true})
        return json(message)
      }
      if(path==='/api/voice-notes/send') {
        rate('voice-note:'+user.id,12)
        const channel=db.textChannel(user.id,number(body.channel))
        ensure(typeof body.data==='string' && /^(?:[A-Za-z0-9+/]+)={0,2}$/.test(body.data) && body.data.length%4===0,'Áudio inválido.')
        const bytes=Buffer.from(body.data,'base64')
        ensure(bytes.length<=maxVoiceBytes && bytes.length>64 && bytes.readUInt32BE(0)===0x1a45dfa3 &&
          bytes.subarray(0,128).includes('webm') && bytes.subarray(0,4096).includes('A_OPUS'),'Envie uma gravação WebM Opus válida.')
        const id=db.tx(()=>{
          const row=db.run('INSERT INTO messages(channel,author,text,sent) VALUES(?,?,?,?)',channel.id,user.id,'Mensagem de voz',Date.now())
          db.run('INSERT INTO message_voice_notes VALUES(?,?)',row.lastInsertRowid,bytes)
          return row.lastInsertRowid
        })
        const message=db.message(id)
        hub.broadcast({type:'message',message,fresh:true})
        return json(message)
      }
      if (path === '/api/image/send') {
        const channel=db.textChannel(user.id,number(body.channel))
        ensure(typeof body.image==='string' && /^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/]+={0,2}$/.test(body.image),'Imagem inválida.')
        const bytes=Buffer.from(body.image.slice(body.image.indexOf(',')+1),'base64')
        ensure(bytes.length<=4*1024*1024,'A imagem deve ter no máximo 4 MB.')
        let decoded,mime
        try {
          const source=sharp(bytes,{animated:true,limitInputPixels:32000000,failOn:'error'})
          const metadata=await source.metadata()
          ensure(['png','jpeg','webp','gif'].includes(metadata.format) && (metadata.pages || 1)<=100,'Formato não suportado.')
          if(metadata.format==='gif') {decoded=await source.resize({width:1200,withoutEnlargement:true}).gif().toBuffer();mime='image/gif'}
          else {decoded=await source.rotate().resize({width:1600,height:1600,fit:'inside',withoutEnlargement:true}).webp({quality:85}).toBuffer();mime='image/webp'}
          ensure(decoded.length<=4*1024*1024,'A imagem processada é muito grande.')
        } catch(e) {if(e.status)throw e;ensure(false,'Não foi possível ler a imagem.')}
        const id=db.tx(()=>{
          db.textChannel(user.id,channel.id)
          const id=db.run('INSERT INTO messages(author,channel,text,sent) VALUES(?,?,?,?)',
            user.id,channel.id,channel.id===db.erasChannel?'Capa da ERA':'Imagem',Date.now()).lastInsertRowid
          db.run('INSERT INTO message_images(message,mime,image) VALUES(?,?,?)',id,mime,decoded)
          return id
        })
        const message=db.message(id)
        hub.broadcast({type:'message',message,fresh:true})
        if(channel.id===db.erasChannel)hub.broadcast({type:'community',...community()})
        return json(message)
      }
      if (path === '/api/poll/create') {
        const channel=db.textChannel(user.id,number(body.channel))
        const title=field(body.title,1,200,'A pergunta')
        ensure(Array.isArray(body.options) && body.options.length>=2 && body.options.length<=6,'Informe de 2 a 6 opções.')
        const labels=body.options.map(label=>field(label,1,80,'A opção'))
        ensure(new Set(labels.map(label=>label.toLowerCase())).size===labels.length,'As opções devem ser diferentes.')
        const id=db.tx(()=>{
          const id=db.run('INSERT INTO messages(author,channel,text,sent) VALUES(?,?,?,?)',user.id,channel.id,title,Date.now()).lastInsertRowid
          db.run('INSERT INTO polls(message) VALUES(?)',id)
          for(const label of labels)db.run('INSERT INTO poll_options(poll,label) VALUES(?,?)',id,label)
          return id
        })
        const message=db.message(id)
        hub.broadcast({type:'message',message,fresh:true})
        return json(message)
      }
      if (path === '/api/poll/vote') {
        const id=number(body.id), option=number(body.option)
        const msg=db.visibleMessage(user.id,id)
        ensure(msg,'Mensagem não encontrada.',404)
        db.textChannel(user.id,msg.channel)
        ensure(db.get('SELECT id FROM poll_options WHERE id=? AND poll=?',option,id),'Opção não encontrada.',404)
        db.run('INSERT INTO poll_votes(poll,user,option) VALUES(?,?,?) ON CONFLICT(poll,user) DO UPDATE SET option=excluded.option',id,user.id,option)
        const message=db.message(id)
        hub.broadcast({type:'message',message})
        return json(message)
      }
      if (path === '/api/profile') {
        rate('profile:' + user.id, 15)
        const updated = auth.update(user,body)
        hub.broadcast({ type:'member', user:updated })
        return json(updated)
      }
      if (path === '/api/call' || path === '/api/message') {
        const channelId=number(body.channel)
        const channel=path==='/api/call'?db.visibleChannel(user.id,channelId):db.textChannel(user.id,channelId)
        if(path==='/api/call')ensure(channel?.kind==='voice','Canal inválido.')
        if (channel.kind === 'voice') {
          ensure(call, 'Configure o LiveKit para ativar as chamadas.', 503)
          const token = new AccessToken(call.key, call.secret, { identity:String(user.id), name:user.name, ttl:180 })
          token.addGrant({ roomJoin:true, room:'brasa-' + channel.id, canPublish:true, canSubscribe:true, canPublishData:false })
          return json({ url:mediaUrl, token:await token.toJwt() })
        }
        const sticker=body.sticker === undefined ? null : number(body.sticker)
        if (body.sticker !== undefined) ensure(sticker && db.get('SELECT id FROM stickers WHERE id=? AND owner=? AND slot IS NOT NULL',sticker,user.id),'Figurinha não encontrada.',404)
        const text = sticker ? 'Figurinha' : field(body.text,1,2000,'A mensagem')
        const reply = number(body.reply) || null
        if (reply) ensure(db.get('SELECT id FROM messages WHERE id=? AND channel=?',reply,channel.id),'Resposta inválida.')
        const id = db.tx(()=>{
          const messageId=db.run('INSERT INTO messages(author,channel,text,sent,reply) VALUES(?,?,?,?,?)',
            user.id,channel.id,text,Date.now(),reply).lastInsertRowid
          if(sticker) db.run('INSERT INTO message_stickers(message,sticker) VALUES(?,?)',messageId,sticker)
          return messageId
        })
        const message = db.message(id)
        hub.broadcast({ type:'message', message, fresh:true })
        return json(message)
      }
      if (['/api/edit','/api/delete','/api/react','/api/pins'].includes(path)) {
        const id = number(body.id)
        const msg=db.visibleMessage(user.id,id)
        ensure(msg,'Mensagem não encontrada.',404)
        const channel=path==='/api/delete'?db.visibleChannel(user.id,msg.channel):db.textChannel(user.id,msg.channel)
        if(path==='/api/pins') {
          ensure(channel.kind==='direct' || permit('pinMessages'),'Só o anfitrião pode fixar mensagens neste canal.',403)
          ensure(typeof body.pinned==='boolean','Informe se a mensagem deve ser fixada.')
          if(body.pinned) {
            ensure(db.get('SELECT COUNT(*) AS total FROM message_pins p JOIN messages m ON m.id=p.message WHERE m.channel=? AND p.message<>?',msg.channel,id).total<50,'O canal já tem 50 mensagens fixadas.',409)
            db.run('INSERT OR IGNORE INTO message_pins VALUES(?,?)',id,Date.now())
          } else db.run('DELETE FROM message_pins WHERE message=?',id)
        } else if (path === '/api/react') {
          const emoji = body.emoji
          ensure(validEmoji(emoji), 'Reação inválida.')
          const del = db.run('DELETE FROM reactions WHERE message=? AND user=? AND emoji=?',id,user.id,emoji)
          if (!del.changes) db.run('INSERT INTO reactions VALUES(?,?,?)',id,user.id,emoji)
        } else {
          if(channel.id===db.erasChannel)ensure(user.owner,'Só o proprietário pode editar as ERAs.',403)
          ensure(msg.author === user.id || (permit('moderateMessages') && channel.kind!=='direct' && path === '/api/delete'), 'Sem permissão.', 403)
          if (path === '/api/delete') {
            db.tx(()=>{
              const sticker=db.get('SELECT sticker FROM message_stickers WHERE message=?',id)?.sticker
              db.run('DELETE FROM messages WHERE id=?',id)
              if(sticker) db.run('DELETE FROM stickers WHERE id=? AND slot IS NULL AND NOT EXISTS(SELECT 1 FROM message_stickers WHERE sticker=?)',sticker,sticker)
            })
            hub.broadcast({ type:'remove', id, channel:msg.channel })
            if(channel.kind==='direct'){
              const participants=db.get('SELECT first,second FROM direct_threads WHERE channel=?',msg.channel)
              if(participants)hub.broadcast({type:'channels'},[participants.first,participants.second])
            }
            if(msg.channel===db.erasChannel)hub.broadcast({type:'community',...community()})
            return json({})
          }
          ensure(!db.get('SELECT message FROM message_stickers WHERE message=?',id) && !db.get('SELECT message FROM polls WHERE message=?',id) && !db.get('SELECT message FROM message_images WHERE message=?',id) && !db.get('SELECT message FROM message_attachments WHERE message=?',id) && !db.get('SELECT message FROM message_voice_notes WHERE message=?',id),'Esta mensagem não pode ser editada.')
          db.run('UPDATE messages SET text=?,edited=1 WHERE id=?',field(body.text,1,2000,'A mensagem'),id)
        }
        const message = db.message(id)
        hub.broadcast({ type:'message', message })
        return json(message)
      }
      json({ error:'Não encontrado.' },404)
    } catch (err) {
      if (!err.status) console.error(err.message)
      json({ error:err.status ? err.message : 'O servidor não conseguiu concluir a ação.' }, err.status || 500)
    }
  })
  const hub = realtime(http, db, validOrigin, session, community)
  try {
    await new Promise((resolve,reject) => http.once('error',reject).listen(port,host,resolve))
    origin ||= 'http://127.0.0.1:' + http.address().port
  } catch (err) { hub.stop(); db.close(); throw err }
  return { origin, backup(target){db.backup(target)}, async autoHost(device) {
    const owner=auth.knownDevice(device)
    if(!owner || !db.member(owner)?.owner)return false
    await enableVpn(owner)
    return !!vpn
  }, rename(value) {
    ensure(local && !closing,'O nome só pode ser alterado no computador anfitrião.',403)
    return renameCommunity(value)
  }, async close() {
    closing=true
    vpn?.stop()
    hub.stop()
    await new Promise(resolve => { http.close(resolve); http.closeAllConnections() })
    db.close()
  } }
}

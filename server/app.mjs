import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { join, extname } from 'node:path'
import { AccessToken } from 'livekit-server-sdk'
import { openDatabase, ensure, field } from './db.mjs'
import { accounts } from './accounts.mjs'
import { realtime } from './realtime.mjs'

const types = { '.js':'text/javascript', '.css':'text/css', '.html':'text/html',
  '.woff2':'font/woff2', '.svg':'image/svg+xml', '.png':'image/png' }
const number = value => Number.isSafeInteger(Number(value)) && Number(value)>0 ? Number(value) : 0

async function payload(req) {
  ensure(req.headers['content-type']?.split(';')[0] === 'application/json', 'Envie JSON.', 415)
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    ensure(size <= 220000, 'O arquivo é grande demais.', 413)
    chunks.push(chunk)
  }
  let parsed
  try { parsed = JSON.parse(Buffer.concat(chunks).toString()) } catch { /* rejected below */ }
  ensure(parsed && typeof parsed === 'object' && !Array.isArray(parsed), 'Dados inválidos.')
  return parsed
}

export async function serve({ port=4390, host='127.0.0.1', file, dist, origin, bootstrap='',
  title='Clube da Brasa', media } = {}) {
  const local = !origin
  ensure(local ? host === '127.0.0.1' : /^https:\/\//.test(origin) && new URL(origin).origin === origin &&
    bootstrap.length >= 20, 'Use PUBLIC_ORIGIN em HTTPS sem barra final e BOOTSTRAP_CODE de pelo menos 20 caracteres.')
  if (media) {
    ensure((local ? /^(wss:\/\/|ws:\/\/127\.0\.0\.1:)/ : /^wss:\/\//).test(media.url)
      && media.key && media.secret?.length >= 32, 'Confira as três opções LIVEKIT no servidor.')
    media.url = new URL(media.url).origin
  }
  const db = openDatabase(file)
  const auth = accounts(db, { local, bootstrap, title })
  const validOrigin = req => req.headers.origin === origin && req.headers.host === new URL(origin).host
  const rates = new Map()
  function rate(key, max, ms=60000) {
    const now = Date.now()
    if (rates.size > 3000) for (const [k,v] of rates) if (v.until < now) rates.delete(k)
    if (!rates.has(key) || rates.get(key).until <= now) rates.set(key, { count:0, until:now+ms })
    ensure(++rates.get(key).count <= max, 'Muitas tentativas. Tente novamente em um minuto.', 429)
  }
  const http = createServer(async (req,res) => {
    const json = (data, status=200) => {
      res.writeHead(status, { 'Content-Type':'application/json; charset=utf-8' })
      res.end(JSON.stringify(data))
    }
    const mediaConnect = media ? ' ' + media.url + ' ' + media.url.replace(/^ws/,'http') : ''
    res.setHeader('Content-Security-Policy', "default-src 'self'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'; form-action 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; media-src 'self' blob:; connect-src 'self' " + origin.replace(/^http/,'ws') + mediaConnect)
    res.setHeader('X-Content-Type-Options','nosniff')
    res.setHeader('Referrer-Policy','no-referrer')
    res.setHeader('Cross-Origin-Resource-Policy','same-origin')
    res.setHeader('Cache-Control','no-store')
    try {
      ensure(req.headers.host === new URL(origin).host, 'Servidor incorreto.', 403)
      const url = new URL(req.url, origin)
      const path = url.pathname
      const post = req.method === 'POST'
      ensure(req.method === 'GET' || post, 'Método inválido.', 405)
      if (!path.startsWith('/api/')) {
        const asset = path === '/' ? 'index.html' : path.slice(1)
        const mime = types[extname(asset)]
        ensure(!post && mime && /^(assets\/)?[\w.-]+$/.test(asset), 'Não encontrado.', 404)
        const bytes = await readFile(join(dist,asset)).catch(() => null)
        ensure(bytes, 'Não encontrado.', 404)
        res.setHeader('Content-Type', mime)
        if (asset !== 'index.html') res.setHeader('Cache-Control','public,max-age=3600')
        return res.end(bytes)
      }
      if (post) ensure(validOrigin(req), 'Origem inválida.', 403)
      const s = auth.session(req)
      if (!post && path === '/api/state') return json({ ...auth.info(), media:!!media,
        ...(s ? { me:s.user, members:db.members(), channels:db.channels() } : {}) })
      if (post && (path === '/api/login' || path === '/api/register')) {
        const ip = local ? req.socket.remoteAddress : req.headers['x-real-ip'] || req.socket.remoteAddress
        rate('auth:' + ip, 20)
        rate('auth-all', 120)
        const user = await auth.authenticate(path, await payload(req), res, s)
        if (s) hub.revoke(s.hash)
        hub.broadcast({ type:'member', user })
        return json({ id:user.id })
      }
      ensure(s, 'Entre de novo para continuar.', 401)
      const user = db.member(s.user)
      if (!post && path.startsWith('/api/photo/')) {
        const photo = db.get('SELECT image FROM users WHERE id=?', number(path.split('/').at(-1)))
        ensure(photo?.image, 'Foto não encontrada.', 404)
        res.setHeader('Content-Type','image/jpeg')
        return res.end(photo.image)
      }
      if (!post && path === '/api/messages') {
        const p = url.searchParams
        const q = field(p.get('q'), 0, 100, 'A busca')
        return json(db.history(number(p.get('channel')), number(p.get('before')) || Number.MAX_SAFE_INTEGER, q))
      }
      ensure(post, 'Não encontrado.', 404)
      rate('post:' + user.id, 150)
      const body = await payload(req)
      if (path === '/api/logout') {
        auth.logout(res,s)
        hub.revoke(s.hash)
        return json({})
      }
      if (path === '/api/invite' || path === '/api/channel') {
        ensure(user.owner, 'Só a pessoa que criou o servidor pode fazer isso.', 403)
        if (path === '/api/invite') return json(auth.invite())
        const kind = body.kind
        ensure(['text','voice'].includes(kind), 'Escolha o tipo de canal.')
        let label = field(body.name,2,26,'O canal').replace(/\s+/g,' ')
        if (kind === 'text') label = label.toLowerCase().replaceAll(' ','-')
        ensure(!db.get('SELECT id FROM channels WHERE kind=? AND name=? COLLATE NOCASE', kind,label),
          'Já existe um canal com esse nome.', 409)
        const id = db.run('INSERT INTO channels(kind,name) VALUES(?,?)',kind,label).lastInsertRowid
        hub.broadcast({ type:'channels', channels:db.channels() })
        return json({ id })
      }
      if (path === '/api/profile') {
        rate('profile:' + user.id, 15)
        const updated = auth.update(user,body)
        hub.broadcast({ type:'member', user:updated })
        return json(updated)
      }
      if (path === '/api/call' || path === '/api/message') {
        const channel = db.get('SELECT * FROM channels WHERE id=?',number(body.channel))
        ensure(channel && channel.kind === (path === '/api/call'?'voice':'text'), 'Canal inválido.')
        if (channel.kind === 'voice') {
          ensure(media, 'Configure o LiveKit para ativar as chamadas.', 503)
          const token = new AccessToken(media.key, media.secret, { identity:String(user.id), name:user.name, ttl:180 })
          token.addGrant({ roomJoin:true, room:'brasa-' + channel.id, canPublish:true, canSubscribe:true, canPublishData:false })
          return json({ url:media.url, token:await token.toJwt() })
        }
        const text = field(body.text,1,2000,'A mensagem')
        const reply = number(body.reply) || null
        if (reply) ensure(db.get('SELECT id FROM messages WHERE id=? AND channel=?',reply,channel.id),'Resposta inválida.')
        const id = db.run('INSERT INTO messages(author,channel,text,sent,reply) VALUES(?,?,?,?,?)',
          user.id,channel.id,text,Date.now(),reply).lastInsertRowid
        const message = db.message(id)
        hub.broadcast({ type:'message', message, fresh:true })
        return json(message)
      }
      if (['/api/edit','/api/delete','/api/react'].includes(path)) {
        const id = number(body.id)
        const msg = db.get('SELECT * FROM messages WHERE id=?',id)
        ensure(msg, 'Mensagem não encontrada.', 404)
        if (path === '/api/react') {
          const emoji = body.emoji
          ensure(['🔥','😂','❤️','👍','🎮','👀','🐐','💀'].includes(emoji), 'Reação inválida.')
          const del = db.run('DELETE FROM reactions WHERE message=? AND user=? AND emoji=?',id,user.id,emoji)
          if (!del.changes) db.run('INSERT INTO reactions VALUES(?,?,?)',id,user.id,emoji)
        } else {
          ensure(msg.author === user.id || (user.owner && path === '/api/delete'), 'Sem permissão.', 403)
          if (path === '/api/delete') {
            db.run('DELETE FROM messages WHERE id=?',id)
            hub.broadcast({ type:'remove', id, channel:msg.channel })
            return json({})
          }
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
  const hub = realtime(http, db, validOrigin, auth.session)
  try {
    await new Promise((resolve,reject) => http.once('error',reject).listen(port,host,resolve))
    origin ||= 'http://127.0.0.1:' + http.address().port
  } catch (err) { hub.stop(); db.close(); throw err }
  return { origin, async close() {
    hub.stop()
    await new Promise(resolve => { http.close(resolve); http.closeAllConnections() })
    db.close()
  } }
}

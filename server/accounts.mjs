import { random, digest, ensure, field, name, passwordHash, same, picture } from './db.mjs'

const DAY = 86400000

export function accounts(db, { local, bootstrap, title }) {
  const cookieName = local ? 'brasa' : '__Host-brasa'
  const first = () => !db.get('SELECT id FROM users LIMIT 1')
  const info = () => ({ first:first(), local, title })
  function session(request) {
    const item = (request.headers.cookie || '').split(';').map(c => c.trim())
      .find(c => c.startsWith(cookieName + '='))
    return item && db.get('SELECT * FROM sessions WHERE hash=? AND expires>?',
      digest(item.slice(cookieName.length + 1)), Date.now())
  }
  function cookie(response, token, seconds) {
    response.setHeader('Set-Cookie', cookieName + '=' + token +
      '; HttpOnly; SameSite=Strict; Path=/; Max-Age=' + seconds + (local ? '' : '; Secure'))
  }
  async function authenticate(action, body, res, old) {
    const username = field(body.username, 3, 24, 'O usuário').toLowerCase()
    ensure(/^[a-z0-9._-]+$/.test(username), 'Use letras sem acento, números, ponto, hífen ou sublinhado no usuário.')
    const pass = body.password
    ensure(typeof pass === 'string' && pass.length >= 10 && pass.length <= 128, 'A senha precisa ter de 10 a 128 caracteres.')
    let id
    if (action === '/api/register') {
      const display = name(body.name || username)
      const [avatar, image] = picture(body.avatar ?? 0)
      const code = typeof body.invite === 'string' ? body.invite.trim() : ''
      const salt = random(16)
      const hash = await passwordHash(pass, salt)
      id = db.tx(() => {
        const owner = first()
        if (owner) {
          ensure(local || same(Buffer.from(digest(code)), Buffer.from(digest(bootstrap))), 'Código de configuração inválido.', 403)
        } else {
          const used = db.run('DELETE FROM invites WHERE hash=? AND expires>?', digest(code), Date.now())
          ensure(used.changes === 1, 'Convite inválido, expirado ou já usado.', 403)
        }
        ensure(!db.get('SELECT id FROM users WHERE username=?', username), 'Esse usuário já existe. Escolha outro.', 409)
        return db.run('INSERT INTO users(username,name,salt,hash,owner,avatar,image) VALUES(?,?,?,?,?,?,?)',
          username, display, salt, hash, Number(owner), avatar, image).lastInsertRowid
      })
    } else {
      const user = db.get('SELECT * FROM users WHERE username=?', username)
      const check = await passwordHash(pass, user?.salt || random(16))
      ensure(same(check, user?.hash), 'Usuário ou senha incorretos.', 401)
      id = user.id
    }
    const token = random()
    if (old) db.run('DELETE FROM sessions WHERE hash=?', old.hash)
    db.run('INSERT INTO sessions VALUES(?,?,?)', digest(token), id, Date.now() + 7 * DAY)
    cookie(res, token, 604800)
    return db.member(id)
  }
  function update(user, body) {
    if (body.color !== undefined) ensure(['azul','verde','roxo','rosa','laranja'].includes(body.color),'Escolha uma cor válida.')
    const avatarOnly = body.avatar !== undefined && body.name === undefined && body.bio === undefined
    const display = avatarOnly ? null : name(body.name)
    const bio = avatarOnly ? null : field(body.bio, 0, 80, 'O status')
    if (body.avatar !== undefined) {
      const shared = Number.isSafeInteger(body.avatar) && body.avatar > 8
      if (shared) ensure(db.get('SELECT id FROM gallery WHERE id=?',body.avatar-8),
        'Este avatar saiu da galeria. Escolha outro.',404)
      const [avatar, image] = shared ? [body.avatar,null] : picture(body.avatar)
      db.run('UPDATE users SET name=COALESCE(?,name),bio=COALESCE(?,bio),avatar=?,image=?,version=version+1 WHERE id=?',
        display, bio, avatar, image, user.id)
    } else {
      db.run('UPDATE users SET name=?,bio=? WHERE id=?', display, bio, user.id)
    }
    if (body.color !== undefined) {
      db.run('UPDATE users SET color=? WHERE id=?',body.color,user.id)
    }
    return db.member(user.id)
  }
  function invite() {
    const code = random(18)
    const expires = Date.now() + DAY
    db.run('INSERT INTO invites VALUES(?,?)', digest(code), expires)
    return { code, expires }
  }
  function logout(res, s) {
    db.run('DELETE FROM sessions WHERE hash=?', s.hash)
    cookie(res, '', 0)
  }
  return { info, session, authenticate, update, invite, logout }
}

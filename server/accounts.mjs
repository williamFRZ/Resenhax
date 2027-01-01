import { randomInt } from 'node:crypto'
import { random, digest, ensure, field, name, same, picture } from './db.mjs'

const DAY = 86400000

export function accounts(db, { local, bootstrap }) {
  const cookieName = local ? 'brasa' : '__Host-brasa'
  const first = () => !db.get('SELECT key FROM guest_devices LIMIT 1')
  const info = () => ({ first:first(), local })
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
  function deviceHash(device) {
    ensure(typeof device==='string' && /^[a-zA-Z0-9_-]{32,100}$/.test(device),'Identidade do dispositivo inválida.')
    return digest(device)
  }
  function knownDevice(device) {
    return db.get('SELECT g.user FROM guest_devices g JOIN users u ON u.id=g.user WHERE g.key=? AND u.removed=0',deviceHash(device))?.user
  }
  async function enter(body,res,old,host,admission) {
    const key=deviceHash(body.device)
    const device=db.get('SELECT g.user,u.removed FROM guest_devices g JOIN users u ON u.id=g.user WHERE g.key=?',key)
    let id=device?.removed?undefined:device?.user
    if(body.resume===true)ensure(id && (!local || admission || host && db.member(id)?.owner),'Entre com seu apelido neste servidor.',403)
    const display=body.resume===true?db.member(id).name:name(body.name)
    if(!id) {
      const code=typeof body.invite==='string'?body.invite:''
      const setup=!db.get('SELECT key FROM guest_devices LIMIT 1') && !!bootstrap && same(Buffer.from(digest(code)),Buffer.from(digest(bootstrap)))
      const invited=code && db.get('SELECT hash FROM invites WHERE hash=? AND expires>?',digest(code),Date.now())
      if(device?.removed)ensure(invited,'Use um novo convite do grupo.',403)
      if(!host && !setup && !invited && admission && !code) {
        if(!admission(key,display))return null
      }else ensure(host || setup || invited,'Use o convite do grupo.',403)
      id=db.tx(()=>{
        if(!local && invited)ensure(db.run('DELETE FROM invites WHERE hash=? AND expires>?',invited.hash,Date.now()).changes,'Este convite já foi usado ou expirou.',403)
        const owner=host ? !db.get('SELECT user FROM guest_devices g JOIN users u ON u.id=g.user WHERE u.owner=1') : setup
        if(owner) db.run('UPDATE users SET owner=0')
        const id=db.run("INSERT INTO users(username,name,salt,hash,owner) VALUES(?,?,?,X'',?)",'guest-'+random(12),display,'',Number(owner)).lastInsertRowid
        if(device?.removed)db.run('UPDATE guest_devices SET user=? WHERE key=?',id,key)
        else db.run('INSERT INTO guest_devices(key,user) VALUES(?,?)',key,id)
        return id
      })
    } else db.run('UPDATE users SET name=? WHERE id=?',display,id)
    const token=random()
    if(old) db.run('DELETE FROM sessions WHERE hash=?',old.hash)
    db.run('INSERT INTO sessions VALUES(?,?,?)',digest(token),id,Date.now()+365*DAY)
    cookie(res,token,365*86400)
    return db.member(id)
  }
  function update(user, body) {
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
    return db.member(user.id)
  }
  function invite() {
    const now=Date.now()
    const expires=now+(local?30*DAY:60*60_000)
    for(let attempt=0;attempt<32;attempt++){
      const code=local?random(18):String(randomInt(100_000)).padStart(5,'0')
      const result=db.run(`INSERT INTO invites VALUES(?,?)
        ON CONFLICT(hash) DO UPDATE SET expires=excluded.expires WHERE invites.expires<=?`,digest(code),expires,now)
      if(result.changes)return {code,expires}
    }
    ensure(false,'Não foi possível gerar o convite. Tente novamente.',503)
  }
  function logout(res, s) {
    db.run('DELETE FROM sessions WHERE hash=?', s.hash)
    cookie(res, '', 0)
  }
  return { info, session, enter, update, invite, logout, knownDevice }
}

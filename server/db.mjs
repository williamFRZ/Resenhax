import { DatabaseSync } from 'node:sqlite'
import { randomBytes, createHash, timingSafeEqual } from 'node:crypto'
import jpeg from 'jpeg-js'
import { getPreset } from './avatar-presets.mjs'

export const random = (n = 32) => randomBytes(n).toString('base64url')
export const digest = (text) => createHash('sha256').update(text).digest('hex')
export function ensure(condition, message, status = 400) {
  if (!condition) throw Object.assign(new Error(message), { status })
}
export function field(value, min, max, label) {
  const val = typeof value === 'string' ? value.trim().normalize('NFC') : ''
  ensure(val.length >= min && val.length <= max && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u202a-\u202e\u2066-\u2069]/u.test(val),
    label + ' deve ter de ' + min + ' a ' + max + ' caracteres válidos.')
  return val
}
export function name(value) {
  return field(value, 2, 28, 'O nome').replace(/\s+/gu, ' ')
}
export function serverName(value) {
  return field(typeof value==='string'?value.replace(/\s+/gu,' '):'',2,48,'O nome do servidor')
}
export function same(buffer, other) {
  return !!other && buffer.length === other.length && timingSafeEqual(buffer, other)
}
export function picture(avatar) {
  if (getPreset(avatar)) return [avatar, null]
  ensure(typeof avatar === 'string' && avatar.startsWith('data:image/jpeg;base64,') &&
    avatar.length < 210000, 'Selecione uma foto válida.')
  try {
    const img = jpeg.decode(Buffer.from(avatar.slice(23), 'base64'), {
      useTArray: true, maxResolutionInMP: 0.1, maxMemoryUsageInMB: 12, tolerantDecoding: false
    })
    if (img.width !== 256 || img.height !== 256) throw new Error()
    return [-1, jpeg.encode(img, 90).data]
  } catch { ensure(false, 'Não foi possível ler a imagem. Escolha outra foto.') }
}

export function openDatabase(file) {
  const db = new DatabaseSync(file)
  const fresh = !db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='channels'").get()
  db.exec(`
    PRAGMA foreign_keys=ON;
    PRAGMA journal_mode=WAL;
    PRAGMA busy_timeout=3000;
    CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY, username TEXT UNIQUE NOT NULL, name TEXT NOT NULL,
      salt TEXT NOT NULL, hash BLOB NOT NULL, owner INTEGER DEFAULT 0 NOT NULL,
      avatar INTEGER NOT NULL DEFAULT 0, image BLOB, version INTEGER NOT NULL DEFAULT 0,
      bio TEXT NOT NULL DEFAULT ''
    );
    CREATE TABLE IF NOT EXISTS gallery (
      id INTEGER PRIMARY KEY AUTOINCREMENT, category TEXT NOT NULL CHECK(category IN ('group','meme')),
      label TEXT NOT NULL, image BLOB NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sessions (
      hash TEXT PRIMARY KEY, user INTEGER NOT NULL REFERENCES users(id), expires INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS invites (
      hash TEXT PRIMARY KEY, expires INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS channels (
      id INTEGER PRIMARY KEY, name TEXT NOT NULL, kind TEXT NOT NULL, topic TEXT NOT NULL DEFAULT '',
      UNIQUE(name,kind)
    );
    CREATE TABLE IF NOT EXISTS channel_sequence (id INTEGER PRIMARY KEY CHECK(id=1), last INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT, channel INTEGER NOT NULL REFERENCES channels(id),
      author INTEGER NOT NULL REFERENCES users(id), text TEXT NOT NULL, sent INTEGER NOT NULL,
      edited INTEGER DEFAULT 0, reply INTEGER REFERENCES messages(id) ON DELETE SET NULL
    );
    CREATE INDEX IF NOT EXISTS history ON messages(channel,id);
    CREATE TABLE IF NOT EXISTS stickers (
      id INTEGER PRIMARY KEY AUTOINCREMENT, owner INTEGER NOT NULL REFERENCES users(id),
      slot INTEGER CHECK(slot BETWEEN 0 AND 23), image BLOB NOT NULL,
      UNIQUE(owner,slot)
    );
    CREATE TABLE IF NOT EXISTS message_stickers (
      message INTEGER PRIMARY KEY REFERENCES messages(id) ON DELETE CASCADE,
      sticker INTEGER NOT NULL REFERENCES stickers(id)
    );
    CREATE TABLE IF NOT EXISTS message_images (
      message INTEGER PRIMARY KEY REFERENCES messages(id) ON DELETE CASCADE,
      mime TEXT NOT NULL, image BLOB NOT NULL
    );
    CREATE TABLE IF NOT EXISTS message_attachments (
      message INTEGER PRIMARY KEY REFERENCES messages(id) ON DELETE CASCADE,
      name TEXT NOT NULL, size INTEGER NOT NULL, bytes BLOB NOT NULL
    );
    CREATE TABLE IF NOT EXISTS polls (
      message INTEGER PRIMARY KEY REFERENCES messages(id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS poll_options (
      id INTEGER PRIMARY KEY, poll INTEGER NOT NULL REFERENCES polls(message) ON DELETE CASCADE, label TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS poll_votes (
      poll INTEGER NOT NULL REFERENCES polls(message) ON DELETE CASCADE,
      user INTEGER NOT NULL REFERENCES users(id), option INTEGER NOT NULL REFERENCES poll_options(id) ON DELETE CASCADE,
      PRIMARY KEY(poll,user)
    );
    CREATE TABLE IF NOT EXISTS reactions (
      message INTEGER NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
      user INTEGER NOT NULL REFERENCES users(id), emoji TEXT NOT NULL, PRIMARY KEY (message,user,emoji)
    );
  `)
  if (fresh) db.exec("INSERT INTO channels(id,name,kind,topic) VALUES\n      (1,'geral','text','O ponto de encontro da galera'),\n      (2,'partidas','text','Combine os jogos e horários'),\n      (3,'clipes','text','Compartilhe os links das melhores jogadas'),\n      (4,'Fogueira','voice',''), (5,'Em jogo','voice','');")
  db.exec('INSERT OR IGNORE INTO channel_sequence(id,last) SELECT 1,COALESCE(MAX(id),0) FROM channels')
  const get = (sql, ...p) => db.prepare(sql).get(...p)
  const all = (sql, ...p) => db.prepare(sql).all(...p)
  const run = (sql, ...p) => db.prepare(sql).run(...p)
  function tx(fn) {
    db.exec('BEGIN IMMEDIATE')
    try { const result = fn(); db.exec('COMMIT'); return result }
    catch (err) { db.exec('ROLLBACK'); throw err }
  }
  db.exec("CREATE TABLE IF NOT EXISTS guest_devices (key TEXT PRIMARY KEY,user INTEGER NOT NULL REFERENCES users(id)); CREATE TABLE IF NOT EXISTS app_migrations (name TEXT PRIMARY KEY)")
  if(!get("SELECT name FROM app_migrations WHERE name='guest-entry'")) {
    if(!fresh && file && file!==':memory:') db.prepare('VACUUM INTO ?').run(file+'.before-guest-'+Date.now()+'.sqlite')
    tx(()=>{
      run("UPDATE users SET salt='',hash=X''")
      run("DELETE FROM sessions")
      run("INSERT INTO app_migrations(name) VALUES('guest-entry')")
    })
  }
  const publicFields = 'id,username,name,owner,avatar,version,bio'
  const member = id => get('SELECT ' + publicFields + ' FROM users WHERE id=?', id)
  const members = () => all('SELECT ' + publicFields + ' FROM users ORDER BY id')
  const gallery = () => all('SELECT id+8 AS avatar,category,label FROM gallery ORDER BY id DESC')
  const channels = () => all('SELECT * FROM channels ORDER BY id')
  const messageSQL = `SELECT m.*, (SELECT sticker FROM message_stickers WHERE message=m.id) AS sticker, COALESCE((
    SELECT json_group_array(json_object('user',r.user,'emoji',r.emoji))
    FROM reactions r WHERE r.message=m.id),'[]') AS reacts FROM messages m`
  const unpack = row => {
    const poll = get('SELECT message FROM polls WHERE message=?',row.id)
    const image = !!get('SELECT message FROM message_images WHERE message=?',row.id)
    const attachment = get('SELECT name,size FROM message_attachments WHERE message=?',row.id)
    return { ...row, image, ...(attachment?{attachment}:{}), reacts:JSON.parse(row.reacts), ...(poll ? {poll:all(
      "SELECT o.id,o.label,COALESCE((SELECT json_group_array(user) FROM poll_votes WHERE option=o.id),'[]') AS voters FROM poll_options o WHERE o.poll=? ORDER BY o.id",row.id
    ).map(option=>({...option,voters:JSON.parse(option.voters)}))} : {}) }
  }
  const message = id => unpack(get(messageSQL + ' WHERE m.id=?', id))
  const history = (id, before, q) => all(messageSQL +
    ' WHERE m.channel=? AND m.id < ? AND instr(lower(m.text),lower(?))>0 ORDER BY m.id DESC LIMIT 60',
    id, before, q).map(unpack).reverse()
  const clean = () => {
    const now = Date.now()
    run('DELETE FROM sessions WHERE expires<=?', now)
    run('DELETE FROM invites WHERE expires<=?', now)
  }
  clean()
  return { get, all, run, tx, member, members, gallery, channels, message, history, clean, close: () => db.close() }
}

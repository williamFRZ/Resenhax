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
    CREATE TABLE IF NOT EXISTS server_log (
      id INTEGER PRIMARY KEY, at INTEGER NOT NULL, member TEXT NOT NULL,
      event TEXT NOT NULL, reason TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY, username TEXT UNIQUE NOT NULL, name TEXT NOT NULL,
      salt TEXT NOT NULL, hash BLOB NOT NULL, owner INTEGER DEFAULT 0 NOT NULL,
      avatar INTEGER NOT NULL DEFAULT 0, image BLOB, version INTEGER NOT NULL DEFAULT 0,
      bio TEXT NOT NULL DEFAULT '', role TEXT NOT NULL DEFAULT 'ltn'
    );
    CREATE TABLE IF NOT EXISTS birthdays (
      member INTEGER PRIMARY KEY REFERENCES users(id),
      month_day TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS community_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      creator INTEGER NOT NULL REFERENCES users(id),
      title TEXT NOT NULL, start_day TEXT NOT NULL, end_day TEXT NOT NULL, starts_at TEXT NOT NULL,
      description TEXT NOT NULL, cost_cents INTEGER, image BLOB
    );
    CREATE INDEX IF NOT EXISTS community_events_end_day ON community_events(end_day);
    CREATE TABLE IF NOT EXISTS community_event_votes (
      event INTEGER NOT NULL REFERENCES community_events(id),
      member INTEGER NOT NULL REFERENCES users(id),
      choice TEXT NOT NULL CHECK(choice IN ('going','not-going')),
      PRIMARY KEY(event,member)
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
    CREATE TABLE IF NOT EXISTS music_queue (
      message INTEGER PRIMARY KEY REFERENCES messages(id) ON DELETE CASCADE, url TEXT NOT NULL, kind TEXT NOT NULL
    );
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
    CREATE TABLE IF NOT EXISTS soundboard (
      id INTEGER PRIMARY KEY AUTOINCREMENT, owner INTEGER NOT NULL REFERENCES users(id),
      name TEXT NOT NULL, mime TEXT NOT NULL, bytes BLOB NOT NULL
    );
    CREATE TABLE IF NOT EXISTS soundboard_covers (
      sound INTEGER PRIMARY KEY REFERENCES soundboard(id) ON DELETE CASCADE,
      emoji TEXT, image BLOB, version INTEGER NOT NULL DEFAULT 1,
      CHECK((emoji IS NULL) <> (image IS NULL))
    );
    CREATE TABLE IF NOT EXISTS message_voice_notes (
      message INTEGER PRIMARY KEY REFERENCES messages(id) ON DELETE CASCADE,
      bytes BLOB NOT NULL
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
    CREATE TABLE IF NOT EXISTS friendships (
      first INTEGER NOT NULL REFERENCES users(id),
      second INTEGER NOT NULL REFERENCES users(id),
      requested_by INTEGER NOT NULL REFERENCES users(id),
      accepted INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY(first,second), CHECK(first<second)
    );
    CREATE TABLE IF NOT EXISTS user_blocks (
      blocker INTEGER NOT NULL REFERENCES users(id),
      blocked INTEGER NOT NULL REFERENCES users(id),
      PRIMARY KEY(blocker,blocked), CHECK(blocker<>blocked)
    );
    CREATE TABLE IF NOT EXISTS direct_threads (
      channel INTEGER PRIMARY KEY REFERENCES channels(id) ON DELETE CASCADE,
      first INTEGER NOT NULL REFERENCES users(id),
      second INTEGER NOT NULL REFERENCES users(id),
      UNIQUE(first,second), CHECK(first<second)
    );
    CREATE TABLE IF NOT EXISTS direct_reads (
      channel INTEGER NOT NULL REFERENCES direct_threads(channel) ON DELETE CASCADE,
      member INTEGER NOT NULL REFERENCES users(id), last_read INTEGER NOT NULL, pinned INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY(channel,member)
    );
    CREATE TABLE IF NOT EXISTS message_pins (
      message INTEGER PRIMARY KEY REFERENCES messages(id) ON DELETE CASCADE,
      pinned_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS reactions (
      message INTEGER NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
      user INTEGER NOT NULL REFERENCES users(id), emoji TEXT NOT NULL, PRIMARY KEY (message,user,emoji)
    );
  `)
  if(!db.prepare('PRAGMA table_info(users)').all().some(column=>column.name==='role'))
    db.exec("ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT 'ltn'")
  if(!db.prepare('PRAGMA table_info(users)').all().some(column=>column.name==='removed'))
    db.exec('ALTER TABLE users ADD COLUMN removed INTEGER NOT NULL DEFAULT 0')
  if(!db.prepare('PRAGMA table_info(direct_reads)').all().some(column=>column.name==='pinned'))
    db.exec('ALTER TABLE direct_reads ADD COLUMN pinned INTEGER NOT NULL DEFAULT 0')
  if (fresh) db.exec("INSERT INTO channels(id,name,kind,topic) VALUES\n      (1,'geral','text','O ponto de encontro da galera'),\n      (2,'partidas','text','Combine os jogos e horários'),\n      (3,'clipes','text','Compartilhe os links das melhores jogadas'),\n      (4,'Fogueira','voice',''), (5,'Em jogo','voice','');")
  db.exec('INSERT OR IGNORE INTO channel_sequence(id,last) SELECT 1,COALESCE(MAX(id),0) FROM channels')
  const statements = new Map()
  function statement(sql) {
    if (statements.has(sql)) return statements.get(sql)
    const next = db.prepare(sql)
    if (statements.size >= 128) statements.delete(statements.keys().next().value)
    statements.set(sql,next)
    return next
  }
  const get = (sql, ...params) => statement(sql).get(...params)
  const all = (sql, ...params) => statement(sql).all(...params)
  const run = (sql, ...params) => statement(sql).run(...params)
  function tx(fn) {
    db.exec('BEGIN IMMEDIATE')
    try { const result = fn(); db.exec('COMMIT'); return result }
    catch (err) { db.exec('ROLLBACK'); throw err }
  }
  const musicChannel=tx(()=>{
    const existing=get("SELECT id FROM channels WHERE kind='text' AND name IN ('música','musica') ORDER BY id LIMIT 1")
    if(existing)return existing.id
    const id=get('UPDATE channel_sequence SET last=last+1 WHERE id=1 RETURNING last').last
    run("INSERT INTO channels(id,name,kind) VALUES(?,'música','text')",id)
    return id
  })
  db.exec("CREATE TABLE IF NOT EXISTS guest_devices (key TEXT PRIMARY KEY,user INTEGER NOT NULL REFERENCES users(id)); CREATE TABLE IF NOT EXISTS app_migrations (name TEXT PRIMARY KEY)")
  if(!get("SELECT name FROM app_migrations WHERE name='guest-entry'")) {
    if(!fresh && file && file!==':memory:') db.prepare('VACUUM INTO ?').run(file+'.before-guest-'+Date.now()+'.sqlite')
    tx(()=>{
      run("UPDATE users SET salt='',hash=X''")
      run("DELETE FROM sessions")
      run("INSERT INTO app_migrations(name) VALUES('guest-entry')")
    })
  }
  if(!get("SELECT name FROM app_migrations WHERE name='direct-reads'")){
    tx(()=>{
      run(`INSERT OR IGNORE INTO direct_reads(channel,member,last_read)
        SELECT d.channel,d.first,MAX(m.id) FROM direct_threads d JOIN messages m ON m.channel=d.channel GROUP BY d.channel
        UNION ALL
        SELECT d.channel,d.second,MAX(m.id) FROM direct_threads d JOIN messages m ON m.channel=d.channel GROUP BY d.channel`)
      run("INSERT INTO app_migrations(name) VALUES('direct-reads')")
    })
  }
  const erasChannel=tx(()=>{
    const saved=get("SELECT value FROM settings WHERE key='eras-channel'")
    if(saved)return Number(saved.value)
    let label='eras'
    for(let suffix=2;get("SELECT id FROM channels WHERE kind='text' AND name=? COLLATE NOCASE",label);suffix++)
      label='eras-'+suffix
    const id=get('UPDATE channel_sequence SET last=last+1 WHERE id=1 RETURNING last').last
    run("INSERT INTO channels(id,name,kind) VALUES(?,?,'text')",id,label)
    run("INSERT INTO settings(key,value) VALUES('eras-channel',?)",String(id))
    return id
  })
  const currentCover=()=>get(`SELECT m.id FROM messages m JOIN message_images img ON img.message=m.id
    WHERE m.channel=? ORDER BY m.id DESC LIMIT 1`,erasChannel)?.id ?? null
  const publicFields = 'id,username,name,owner,avatar,version,bio,role,removed'
  const member = id => get('SELECT ' + publicFields + ' FROM users WHERE id=?', id)
  const members = () => all('SELECT ' + publicFields + ' FROM users ORDER BY id')
  const gallery = () => all('SELECT id+8 AS avatar,category,label FROM gallery ORDER BY id DESC')
  const channels = user => {
    const publicChannels=all("SELECT * FROM channels WHERE kind<>'direct' ORDER BY id")
      .map(channel=>channel.id===musicChannel?{...channel,music:true}:channel.id===erasChannel?{...channel,eras:true}:channel)
    if(!user)return publicChannels
    const direct=all(`SELECT c.id,'text' AS kind,1 AS direct,u.id AS peer,u.name,
      COALESCE(f.accepted,0) AS writable,COALESCE(r.pinned,0) AS pinned,
      (SELECT MAX(m.id) FROM messages m WHERE m.channel=c.id AND m.author=u.id AND m.id>COALESCE(r.last_read,0)) AS unread
      FROM direct_threads d
      JOIN channels c ON c.id=d.channel
      JOIN users u ON u.id=CASE WHEN d.first=? THEN d.second ELSE d.first END
      LEFT JOIN friendships f ON f.first=d.first AND f.second=d.second
      LEFT JOIN direct_reads r ON r.channel=c.id AND r.member=?
      WHERE d.first=? OR d.second=? ORDER BY c.id DESC`,user,user,user,user)
    return [...publicChannels,...direct]
  }
  function visibleChannel(user,id) {
    return get(`SELECT c.* FROM channels c LEFT JOIN direct_threads d ON d.channel=c.id
      WHERE c.id=? AND (c.kind<>'direct' OR d.first=? OR d.second=?)`,id,user,user)
  }
  function textChannel(user,id) {
    const channel=visibleChannel(user,id)
    ensure(channel && channel.kind!=='voice','Canal de texto não encontrado.')
    if(id===erasChannel)ensure(member(user)?.owner,'Só o proprietário pode publicar nas ERAs.',403)
    if(channel.kind==='direct')ensure(get(`SELECT 1 FROM direct_threads d
      JOIN friendships f USING(first,second) WHERE d.channel=? AND f.accepted=1`,id),
      'A conversa está disponível somente para leitura.',403)
    return channel
  }
  function visibleMessage(user,id) {
    const row=get('SELECT * FROM messages WHERE id=?',id)
    return row && visibleChannel(user,row.channel)?row:null
  }
  function visibleSticker(user,id) {
    return get(`SELECT s.image FROM stickers s WHERE s.id=? AND (s.owner=? OR EXISTS(
      SELECT 1 FROM message_stickers ms JOIN messages m ON m.id=ms.message JOIN channels c ON c.id=m.channel
      LEFT JOIN direct_threads d ON d.channel=c.id
      WHERE ms.sticker=s.id AND (c.kind<>'direct' OR d.first=? OR d.second=?)
    ))`,id,user,user,user)
  }
  const messageSQL = `SELECT m.*, ms.sticker,
    EXISTS(SELECT 1 FROM message_pins WHERE message=m.id) AS pinned,
    img.message IS NOT NULL AS image, vn.message IS NOT NULL AS voiceNote,
    polls.message IS NOT NULL AS hasPoll, ma.name AS attachmentName, ma.size AS attachmentSize,
    COALESCE((SELECT json_group_array(json_object('user',r.user,'emoji',r.emoji))
      FROM reactions r WHERE r.message=m.id),'[]') AS reacts
    FROM messages m
    LEFT JOIN message_stickers ms ON ms.message=m.id
    LEFT JOIN message_images img ON img.message=m.id
    LEFT JOIN message_voice_notes vn ON vn.message=m.id
    LEFT JOIN polls ON polls.message=m.id
    LEFT JOIN message_attachments ma ON ma.message=m.id`
  const unpack = ({image,voiceNote,hasPoll,attachmentName,attachmentSize,reacts,...message}) => {
    const result = {...message,image:!!image,reacts:JSON.parse(reacts)}
    if(voiceNote)result.voiceNote=true
    if(attachmentName!==null)result.attachment={name:attachmentName,size:attachmentSize}
    if(hasPoll)result.poll=all(`SELECT o.id,o.label,COALESCE((
      SELECT json_group_array(user) FROM poll_votes WHERE option=o.id
      ),'[]') AS voters FROM poll_options o WHERE o.poll=? ORDER BY o.id`,message.id)
      .map(option=>({...option,voters:JSON.parse(option.voters)}))
    return result
  }
  const message = id => unpack(get(messageSQL + ' WHERE m.id=?', id))
  const history = (id, before, q) => all(messageSQL +
    ' WHERE m.channel=? AND m.id < ? AND instr(lower(m.text),lower(?))>0 ORDER BY m.id DESC LIMIT 60',
    id, before, q).map(unpack).reverse()
  const archiveHistory=(channel,after)=>all(messageSQL+' WHERE m.channel=? AND m.id>? ORDER BY m.id LIMIT 120',channel,after).map(unpack)
  const backup=target=>db.prepare('VACUUM INTO ?').run(target)
  const pinned = channel => all(messageSQL +
    ' JOIN message_pins p ON p.message=m.id WHERE m.channel=? ORDER BY p.pinned_at DESC LIMIT 50',channel).map(unpack)
  const clean = () => {
    const now = Date.now()
    run('DELETE FROM sessions WHERE expires<=?', now)
    run('DELETE FROM invites WHERE expires<=?', now)
  }
  clean()
  return { get, all, run, tx, member, members, gallery, channels, visibleChannel, textChannel, visibleMessage, visibleSticker, musicChannel, erasChannel, currentCover, message, history, archiveHistory, backup, pinned, clean, close: () => db.close() }
}

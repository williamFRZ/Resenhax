const domains=new Set(['www.youtube.com','youtube.com','m.youtube.com','youtu.be'])
const validVideo=/^[\w-]{11}$/
const validPlaylist=/^[\w-]{2,128}$/

export function musicCommand(text) {
  const command=/^@dj(?:\s+(.*))?$/iu.exec(text)
  if(!command)return null
  const argument=command[1]?.trim()
  if(/^pr[oó]xima$/iu.test(argument || ''))return {next:true}
  let link
  try{link=new URL(argument)}catch{return {help:true}}
  if(link.protocol!=='https:' || !domains.has(link.hostname) || link.username || link.password || link.port)return {help:true}
  const list=link.searchParams.get('list') || ''
  const video=link.hostname==='youtu.be'?link.pathname.slice(1):
    link.pathname==='/watch'?link.searchParams.get('v'):
      /^\/(?:shorts|live)\/([\w-]{11})\/?$/u.exec(link.pathname)?.[1]
  const allowed=link.hostname==='youtu.be'?validVideo.test(video || ''):
    ['/watch','/playlist'].includes(link.pathname) || validVideo.test(video || '')
  if(allowed && validPlaylist.test(list))return {url:'https://www.youtube.com/playlist?list='+list,kind:'Playlist'}
  if(validVideo.test(video || ''))return {url:'https://www.youtube.com/watch?v='+video,kind:'Vídeo'}
  return {help:true}
}

export function musicQueue(db) {
  return db.all('SELECT message AS id, url, kind FROM music_queue ORDER BY message LIMIT 50')
}

export function respondToMusic(db,channel,request,command) {
  if(!command)return null
  db.run("INSERT OR IGNORE INTO users(username,name,salt,hash,bio) VALUES('resenhax-music-bot','DJ Resenhax','',X'','Fila de música do Resenhax')")
  const bot=db.get("SELECT id FROM users WHERE username='resenhax-music-bot'").id
  let text='Use @DJ seguido do link de um vídeo ou playlist do YouTube. Use @DJ próxima para avançar a fila.'
  if(command.next){
    db.run('DELETE FROM music_queue WHERE message=(SELECT min(message) FROM music_queue)')
    text=musicQueue(db).length?'Fila avançada. Abra o próximo item no YouTube.':'A fila está vazia.'
  }else if(command.url){
    if(musicQueue(db).length>=50)text='A fila está cheia. Avance para liberar espaço.'
    else {
      db.run('INSERT INTO music_queue(message,url,kind) VALUES(?,?,?)',request,command.url,command.kind)
      text=command.kind+' adicionado à fila. '+command.url
    }
  }
  const id=db.run('INSERT INTO messages(author,channel,text,sent) VALUES(?,?,?,?)',bot,channel,text,Date.now()).lastInsertRowid
  return {user:db.member(bot),message:db.message(id)}
}

const mediaLimit=96*1024*1024

export function* archiveRecords(db,user,title) {
  yield {type:'server',title}
  let remaining=mediaLimit
  const members=new Map(db.members().map(member=>[member.id,member.name]))
  function asset(row) {
    if(!row?.bytes)return undefined
    if(row.bytes.length>remaining)return {name:row.name,omitted:true}
    remaining-=row.bytes.length
    return {name:row.name,mime:row.mime,data:Buffer.from(row.bytes).toString('base64')}
  }
  function messageAsset(message) {
    const id=message.id
    if(message.image)return asset(db.get("SELECT 'Imagem' AS name,mime,image AS bytes FROM message_images WHERE message=?",id))
    if(message.sticker)return asset(db.get("SELECT 'Figurinha' AS name,'image/png' AS mime,image AS bytes FROM stickers WHERE id=?",message.sticker))
    if(message.voiceNote)return asset(db.get("SELECT 'Mensagem de voz' AS name,'audio/webm' AS mime,bytes FROM message_voice_notes WHERE message=?",id))
    if(message.attachment)return asset(db.get("SELECT name,'application/octet-stream' AS mime,bytes FROM message_attachments WHERE message=?",id))
  }
  for(const channel of db.channels(user).filter(item=>item.kind==='text')){
    yield {type:'channel',title:channel.direct?'Conversa com '+channel.name:'#'+channel.name}
    let after=0
    for(;;){
      const rows=db.archiveHistory(channel.id,after)
      if(!rows.length)break
      for(const message of rows)yield {type:'message',author:members.get(message.author)||'Usuário',sent:message.sent,
        text:message.text,poll:message.poll?.map(option=>option.label+' ('+option.voters.length+')'),asset:messageAsset(message)}
      after=rows.at(-1).id
    }
  }
  yield {type:'channel',title:'Minhas figurinhas'}
  for(const item of db.all("SELECT 'Figurinha ' || (slot+1) AS name,'image/png' AS mime,image AS bytes FROM stickers WHERE owner=? AND slot IS NOT NULL ORDER BY slot",user))
    yield {type:'message',text:item.name,asset:asset(item)}
  yield {type:'channel',title:'Mesa de sons'}
  for(const item of db.all(`SELECT s.name,s.mime,s.bytes,c.emoji,c.image FROM soundboard s
    LEFT JOIN soundboard_covers c ON c.sound=s.id ORDER BY s.id`)){
    yield {type:'message',text:item.emoji?item.emoji+' '+item.name:item.name,asset:asset(item)}
    if(item.image)yield {type:'message',text:'Capa de '+item.name,
      asset:asset({name:'Capa de '+item.name,mime:'image/webp',bytes:item.image})}
  }
}

import { ensure } from './db.mjs'

export function socialRoutes(db) {
  const list = user => ({
    people: db.all('SELECT DISTINCT g.user AS id FROM guest_devices g JOIN users u ON u.id=g.user WHERE g.user<>? AND u.removed=0',user).map(row=>row.id),
    friends: db.all(`SELECT CASE WHEN first=? THEN second ELSE first END AS id,
      CASE WHEN accepted=1 THEN 'accepted' WHEN requested_by=? THEN 'outgoing' ELSE 'incoming' END AS status
      FROM friendships WHERE first=? OR second=?`,user,user,user,user),
    blocked: db.all('SELECT blocked AS id FROM user_blocks WHERE blocker=?',user).map(row=>row.id)
  })

  function update(user, peer, action) {
    ensure(Number.isSafeInteger(peer) && peer>0 && peer!==user &&
      db.get('SELECT g.user FROM guest_devices g JOIN users u ON u.id=g.user WHERE g.user=? AND u.removed=0 LIMIT 1',peer),'Pessoa não encontrada.',404)
    const [first,second]=user<peer?[user,peer]:[peer,user]
    return db.tx(()=>{
      const friend=db.get('SELECT requested_by,accepted FROM friendships WHERE first=? AND second=?',first,second)
      if(action==='block') {
        db.run('INSERT OR IGNORE INTO user_blocks VALUES(?,?)',user,peer)
        db.run('DELETE FROM friendships WHERE first=? AND second=?',first,second)
        return
      }
      if(action==='unblock') {
        db.run('DELETE FROM user_blocks WHERE blocker=? AND blocked=?',user,peer)
        return
      }
      if(action==='remove') {
        db.run('DELETE FROM friendships WHERE first=? AND second=?',first,second)
        return
      }
      ensure(!db.get('SELECT 1 FROM user_blocks WHERE (blocker=? AND blocked=?) OR (blocker=? AND blocked=?)',
        first,second,second,first),'Esta pessoa está indisponível para conversar.',403)
      if(action==='request') {
        ensure(!friend,'Já existe um pedido ou amizade com essa pessoa.',409)
        db.run('INSERT INTO friendships(first,second,requested_by) VALUES(?,?,?)',first,second,user)
        return
      }
      if(action==='accept') {
        ensure(friend && !friend.accepted && friend.requested_by===peer,'Pedido indisponível.',404)
        db.run('UPDATE friendships SET accepted=1 WHERE first=? AND second=?',first,second)
        return
      }
      ensure(action==='direct','Ação inválida.')
      ensure(friend?.accepted,'Aceitem a amizade para iniciar a conversa.',403)
      const existing=db.get('SELECT channel FROM direct_threads WHERE first=? AND second=?',first,second)
      if(existing)return existing.channel
      const id=db.get('UPDATE channel_sequence SET last=last+1 WHERE id=1 RETURNING last').last
      db.run("INSERT INTO channels(id,name,kind) VALUES(?,?,'direct')",id,'direct-'+id)
      db.run('INSERT INTO direct_threads VALUES(?,?,?)',id,first,second)
      return id
    })
  }
  return {list,update}
}

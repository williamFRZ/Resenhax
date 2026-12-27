import {ensure,field} from './db.mjs'

export const maxSoundBytes=512*1024

export function storeSound(db,user,body) {
  const label=field(body.name,1,40,'O nome do som')
  ensure(typeof body.data==='string' && body.data.length%4===0 &&
    /^[A-Za-z0-9+/]+={0,2}$/.test(body.data),'Áudio inválido.')
  const bytes=Buffer.from(body.data,'base64')
  ensure(bytes.length>44 && bytes.length<=maxSoundBytes,'O som deve ter até 512 KB.')
  const wave=bytes.toString('ascii',0,4)==='RIFF' && bytes.toString('ascii',8,12)==='WAVE'
  const mp3=bytes.toString('ascii',0,3)==='ID3' || bytes[0]===255 && (bytes[1]&224)===224
  const webm=bytes.readUInt32BE(0)===0x1a45dfa3 && bytes.subarray(0,128).includes('webm') && bytes.subarray(0,4096).includes('A_OPUS')
  const mime=wave?'audio/wav':mp3?'audio/mpeg':webm?'audio/webm':null
  ensure(mime,'Use MP3, WAV ou WebM Opus.',415)
  ensure(db.get('SELECT count(*) AS total FROM soundboard').total<20,'A mesa comporta até 20 sons.',409)
  return db.run('INSERT INTO soundboard(owner,name,mime,bytes) VALUES(?,?,?,?)',user,label,mime,bytes).lastInsertRowid
}

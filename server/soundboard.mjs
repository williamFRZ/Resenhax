import sharp from 'sharp'
import {ensure,field} from './db.mjs'
import {validEmoji} from './emoji.mjs'
import {maxSoundCount} from './soundboard-limits.mjs'

export const maxSoundBytes=512*1024
const soundMetadata=`SELECT s.id,s.name,s.owner,c.emoji,CASE WHEN c.image IS NOT NULL THEN c.version END AS coverVersion
  FROM soundboard s LEFT JOIN soundboard_covers c ON c.sound=s.id`
export const listSounds=db=>db.all(soundMetadata+' ORDER BY s.id')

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
  return db.tx(()=>{
    ensure(db.get('SELECT count(*) AS total FROM soundboard').total<maxSoundCount,'A mesa comporta até '+maxSoundCount+' sons.',409)
    return db.run('INSERT INTO soundboard(owner,name,mime,bytes) VALUES(?,?,?,?)',user,label,mime,bytes).lastInsertRowid
  })
}

async function coverFor(db,user,cover) {
  if(cover.kind==='default')return null
  if(cover.kind==='emoji'){
    ensure(validEmoji(cover.value),'Escolha um emoji do catálogo.')
    return {emoji:cover.value,image:null}
  }
  let bytes
  if(cover.kind==='sticker'){
    ensure(Number.isSafeInteger(cover.value) && cover.value>0,'Escolha uma figurinha válida.')
    bytes=db.visibleSticker(user,cover.value)?.image
    ensure(bytes,'Figurinha não encontrada.',404)
  }else{
    ensure(cover.kind==='image' && typeof cover.value==='string' &&
      /^data:image\/webp;base64,[A-Za-z0-9+/]+={0,2}$/.test(cover.value),'Escolha uma imagem válida.')
    bytes=Buffer.from(cover.value.slice('data:image/webp;base64,'.length),'base64')
    ensure(bytes.length<=150000,'A imagem da capa é grande demais.',413)
  }
  try {
    const source=sharp(bytes,{limitInputPixels:192*192,failOn:'error'})
    const {format}=await source.metadata()
    ensure(format===(cover.kind==='sticker'?'png':'webp'),'Formato de capa inválido.')
    const image=await source.resize(160,160,{fit:'inside',withoutEnlargement:true}).webp({quality:85}).toBuffer()
    return {emoji:null,image}
  }catch{
    ensure(false,'Não foi possível abrir a imagem da capa.')
  }
}

export async function editSound(db,user,manage,id,body) {
  const name=field(body.name,1,40,'O nome do som')
  const editable='id=? AND (owner=? OR ?=1)'
  const args=[id,user,Number(manage)]
  if(body.cover!==undefined){
    ensure(body.cover && typeof body.cover==='object','Escolha uma capa válida.')
    ensure(db.get('SELECT id FROM soundboard WHERE '+editable,...args),'Som indisponível para editar.',404)
  }
  const cover=body.cover===undefined?undefined:await coverFor(db,user,body.cover)
  return db.tx(()=>{
    ensure(db.run('UPDATE soundboard SET name=? WHERE '+editable,name,...args).changes,'Som indisponível para editar.',404)
    if(cover===null)db.run('DELETE FROM soundboard_covers WHERE sound=?',id)
    else if(cover)db.run(`INSERT INTO soundboard_covers(sound,emoji,image) VALUES(?,?,?)
      ON CONFLICT(sound) DO UPDATE SET emoji=excluded.emoji,image=excluded.image,version=soundboard_covers.version+1`,id,cover.emoji,cover.image)
    return db.get(soundMetadata+' WHERE s.id=?',id)
  })
}

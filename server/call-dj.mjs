import {ensure,field,random} from './db.mjs'

export const maxDjBytes=12*1024*1024
const maxRooms=4
const lifetime=2*60*60*1000

export function callDj() {
  const rooms=new Map()

  function track(room) {
    const item=rooms.get(room)
    if(item && item.touched>Date.now()-lifetime)return item
    rooms.delete(room)
  }
  function snapshot(room) {
    const item=track(room)
    const now=Date.now()
    if(!item)return {now,track:null}
    const {id,name,paused,position,changed}=item
    return {now,track:{id,name,paused,position:position+(paused?0:(now-changed)/1000)}}
  }
  async function upload(room,req,name,check) {
    name=field(name,5,120,'O nome do arquivo')
    const extension=name.toLowerCase().split('.').at(-1)
    ensure(extension==='mp3' || extension==='wav','Escolha um arquivo MP3 ou WAV.',415)
    const advertised=Number(req.headers['content-length'])
    ensure(Number.isSafeInteger(advertised) && advertised>12 && advertised<=maxDjBytes,'O arquivo deve ter até 12 MB.',413)
    const chunks=[]
    let size=0
    for await(const chunk of req){
      size+=chunk.length
      ensure(size<=maxDjBytes,'O arquivo deve ter até 12 MB.',413)
      chunks.push(chunk)
    }
    check()
    const bytes=Buffer.concat(chunks)
    const wave=extension==='wav' && bytes.toString('ascii',0,4)==='RIFF' && bytes.toString('ascii',8,12)==='WAVE'
    const mp3=extension==='mp3' && (bytes.toString('ascii',0,3)==='ID3' || (bytes[0]===255 && (bytes[1]&224)===224))
    ensure(wave || mp3,'Áudio inválido.',415)
    for(const id of rooms.keys())track(id)
    ensure(rooms.has(room) || rooms.size<maxRooms,'O DJ já está em uso em outras salas.',409)
    const now=Date.now()
    rooms.set(room,{id:random(12),name,bytes,mime:wave?'audio/wav':'audio/mpeg',paused:false,position:0,changed:now,touched:now})
    return snapshot(room)
  }
  function control(room,{id,action,position}) {
    const item=track(room)
    ensure(item && item.id===id,'A faixa mudou. Tente novamente.',409)
    ensure(['play','pause','seek','stop'].includes(action),'Comando inválido.')
    if(action==='stop')rooms.delete(room)
    else {
      const now=Date.now()
      if(action==='seek') {
        ensure(typeof position==='number' && Number.isFinite(position) && position>=0 && position<=86400,'Tempo inválido.')
        item.position=position
      } else {
        if(!item.paused)item.position+=(now-item.changed)/1000
        item.paused=action==='pause'
      }
      item.touched=item.changed=now
    }
    return snapshot(room)
  }
  function stream(room,id,req,res) {
    const item=track(room)
    ensure(item?.id===id,'Faixa indisponível.',404)
    const size=item.bytes.length
    let start=0,end=size-1,status=200
    if(req.headers.range) {
      const parts=/^bytes=(\d*)-(\d*)$/.exec(req.headers.range)
      if(parts && (parts[1] || parts[2])) {
        start=parts[1]?Number(parts[1]):Math.max(0,size-Number(parts[2]))
        if(parts[1] && parts[2])end=Math.min(end,Number(parts[2]))
      }
      if(!parts || !(parts[1] || parts[2]) || start>=size || end<start){
        res.writeHead(416,{'Content-Range':'bytes */'+size})
        return res.end()
      }
      status=206
      res.setHeader('Content-Range','bytes '+start+'-'+end+'/'+size)
    }
    res.writeHead(status,{'Content-Type':item.mime,'Content-Length':end-start+1,'Accept-Ranges':'bytes'})
    return res.end(item.bytes.subarray(start,end+1))
  }
  return {snapshot,upload,control,stream,remove:room=>rooms.delete(room)}
}

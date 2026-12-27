import {ensure,field,random} from './db.mjs'
import {djCommand} from './dj-commands.mjs'
import {youtubeVideoId} from './music.mjs'

export const maxDjBytes=12*1024*1024
const maxTotalBytes=64*1024*1024
const maxRooms=4
const maxTracks=10
const lifetime=2*60*60*1000
const repeatModes=['off','track','queue']
const actions=['play','pause','seek','stop','next','previous','shuffle','repeat','jump','remove','clear']
const trackInfo=({id,name,duration,video})=>({id,name,duration,...(video?{video}:{})})

export function callDj(notify=()=>{}) {
  const rooms=new Map()
  let revision=0

  function snapshot(room) {
    const session=rooms.get(room)
    const now=Date.now()
    if(!session)return {now,revision,track:null,upcoming:[],history:[],repeat:'off'}
    const {tracks,index,paused,position,changed,repeat,generation,seekRevision}=session
    const current=tracks[index]
    const elapsed=position+(paused?0:(now-changed)/1000)
    return {now,revision,track:{...trackInfo(current),paused,generation,seekRevision,
      position:current.duration===null?elapsed:Math.min(current.duration,elapsed)},
      upcoming:tracks.slice(index+1).map(trackInfo),history:tracks.slice(0,index).map(trackInfo),repeat}
  }

  function remove(room) {
    clearTimeout(rooms.get(room)?.timer)
    rooms.delete(room)
  }

  function advance(room,session,automatic=false) {
    if(automatic && session.repeat==='track')start(session,session.index)
    else if(session.index+1<session.tracks.length)start(session,session.index+1)
    else if(session.repeat==='queue')start(session,0)
    else remove(room)
  }

  function start(session,index) {
    session.index=index
    session.position=0
    session.paused=false
    session.changed=Date.now()
    session.generation++
  }

  function arm(room,session) {
    clearTimeout(session.timer)
    const duration=session.tracks[session.index].duration
    const now=Date.now()
    const expiry=session.touched+lifetime
    const end=!session.paused && duration!==null?session.changed+(duration-session.position)*1000:Infinity
    session.timer=setTimeout(()=>{
      if(rooms.get(room)!==session)return
      if(Date.now()>=expiry)remove(room)
      else if(Date.now()>=end)advance(room,session,true)
      else {arm(room,session);return}
      publish(room,false)
    },Math.max(1,Math.ceil(Math.min(expiry,end)-now)))
    session.timer.unref()
  }

  function publish(room,touch=true) {
    const session=rooms.get(room)
    if(session){
      if(touch)session.touched=Date.now()
      arm(room,session)
    }
    revision++
    const state=snapshot(room)
    notify(room,state)
    return state
  }

  async function upload(room,req,name,check,duration=null) {
    name=field(name,5,120,'O nome do arquivo')
    const extension=name.toLowerCase().split('.').at(-1)
    ensure(extension==='mp3' || extension==='wav','Escolha um arquivo MP3 ou WAV.',415)
    ensure(duration===null || Number.isFinite(duration) && duration>0 && duration<=7200,
      'A faixa precisa ter duração de até duas horas.')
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
    const used=[...rooms.values()].flatMap(item=>item.tracks).reduce((total,track)=>total+(track.bytes?.length ?? 0),0)
    ensure(used+bytes.length<=maxTotalBytes,'O DJ está sem espaço. Remova faixas ou pare uma fila para liberar memória.',409)
    return enqueue(room,{id:random(12),name,bytes,duration,mime:wave?'audio/wav':'audio/mpeg'})
  }

  function enqueue(room,track) {
    let session=rooms.get(room)
    ensure(session || rooms.size<maxRooms,'O DJ já está em uso em outras salas.',409)
    if(!session){
      session={tracks:[],index:0,position:0,paused:!!track.video,changed:Date.now(),repeat:'off',generation:1,seekRevision:0}
      rooms.set(room,session)
    }
    if(session.tracks.length>=maxTracks && session.index>0 && session.repeat!=='queue') {
      session.tracks.shift()
      session.index--
    }
    ensure(session.tracks.length<maxTracks,'A fila chegou ao limite de 10 faixas. Remova uma faixa para continuar.',409)
    session.tracks.push(track)
    return publish(room)
  }

  function control(room,command) {
    if(command.action==='youtube'){
      const video=youtubeVideoId(command.url)
      ensure(video,'Cole o link de um vídeo individual do YouTube.')
      ensure(command.authorized===true,'Confirme que você tem autorização para reproduzir o vídeo.')
      const name=field(command.name ?? '',0,100,'O título') || 'YouTube · '+video
      return enqueue(room,{id:random(12),name,video,duration:null})
    }
    const {id,generation,action,position,mode,target,query,duration}=command.command===undefined?command:djCommand(command.command)
    if(action==='duration'){
      const session=rooms.get(room)
      const current=session?.tracks[session.index]
      if(!current?.video || current.id!==id || session.generation!==generation || current.duration!==null)return snapshot(room)
      ensure(Number.isFinite(duration) && duration>0 && duration<=7200,'Duração inválida.')
      current.duration=duration
      return publish(room)
    }
    ensure(actions.includes(action),'Comando inválido.',command.command===undefined && !rooms.has(room)?409:400)
    const session=rooms.get(room)
    ensure(session,'Envie uma faixa para começar a usar o DJ.',409)
    const current=session.tracks[session.index]
    if(command.command===undefined)ensure(current.id===id && (generation===undefined || generation===session.generation),
      'A faixa mudou. Tente novamente.',409)
    const {tracks,index}=session
    const now=Date.now()
    const elapsed=session.position+(session.paused?0:(now-session.changed)/1000)
    switch(action){
      case 'stop': remove(room);break
      case 'next': advance(room,session);break
      case 'previous': start(session,Math.max(0,index-1));break
      case 'play':
      case 'pause':
        session.position=elapsed
        session.changed=now
        session.paused=action==='pause'
        break
      case 'seek':
        ensure(typeof position==='number' && Number.isFinite(position) && position>=0 && position<=7200,'Tempo inválido.')
        session.position=Math.min(position,current.duration??7200)
        session.changed=now
        session.seekRevision++
        break
      case 'repeat':
        ensure(repeatModes.includes(mode),'Modo de repetição inválido.')
        session.repeat=mode
        break
      case 'shuffle':
        ensure(tracks.length-index>=3,'Adicione pelo menos duas próximas faixas para embaralhar.',409)
        for(let i=tracks.length-1;i>index+1;i--){
          const j=index+1+Math.floor(Math.random()*(i-index))
          const swap=tracks[i]
          tracks[i]=tracks[j]
          tracks[j]=swap
        }
        break
      case 'clear': tracks.splice(index+1);break
      case 'remove': {
        const removed=tracks.findIndex(track=>track.id===target)
        ensure(removed>index,'A faixa não está entre as próximas.',404)
        tracks.splice(removed,1)
        break
      }
      case 'jump': {
        const found=query?(/^\d+$/.test(query)?index+Number(query):
          tracks.findIndex(track=>track.name.toLowerCase().includes(query.toLowerCase()))):
          tracks.findIndex(track=>track.id===target)
        ensure(found>=0 && found<tracks.length,'Faixa não encontrada na fila.',404)
        start(session,found)
        break
      }
    }
    return publish(room)
  }

  function stream(room,id,req,res) {
    const session=rooms.get(room)
    const item=session?.tracks[session.index]
    ensure(item?.id===id && item.bytes,'Faixa indisponível.',404)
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
  return {snapshot,upload,control,stream,remove,close:()=>{for(const room of rooms.keys())remove(room)}}
}

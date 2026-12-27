const {BrowserWindow,shell}=require('electron')
const {createServer}=require('node:http')

const html=(video,shared)=>`<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>YouTube · Resenhax</title>
<link rel="stylesheet" href="/lab.css">
<script src="/lab.js" defer></script>
</head>
<body><main>
  <h1>YouTube no Resenhax</h1>
  <iframe id="player" title="Player oficial do YouTube" allow="encrypted-media; picture-in-picture; fullscreen" allowfullscreen></iframe>
  <div class="controls">
    <a href="https://www.youtube.com/watch?v=${video}" target="_blank" rel="noopener">Abrir no YouTube</a>
    ${shared?'<button id="shared-play" disabled>Tocar para a sala</button><label>Tempo da sala <input id="shared-seek" type="range" min="0" step="1" max="0" disabled></label>':''}
  </div>
  <output id="status" role="status">Carregando a API do YouTube…</output>
</main></body></html>`
const css=`*{box-sizing:border-box}
body{margin:0;background:linear-gradient(145deg,#b7ebff,#effdff 57%,#cef6dc);font:14px system-ui;color:#0c263b}
main{max-width:840px;margin:auto;padding:16px 20px 20px}
h1{font-size:22px;margin:0 0 4px}p{margin:0 0 12px;color:#34596d}
iframe{display:block;width:100%;min-width:200px;min-height:200px;aspect-ratio:16/9;border:0;border-radius:12px;background:#071725}
.controls{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin:12px 0}
button,a{border-radius:10px;border:1px solid #83c9ea;padding:8px 12px;color:#0b4062;background:linear-gradient(#fbffff,#caedff);font:inherit;font-weight:650}
a{text-decoration:none}button:disabled{opacity:.5}output{display:block;min-height:20px;color:#234b61}
`
function followRoom(player){
  const play=document.getElementById('shared-play')
  const seek=document.getElementById('shared-seek')
  const link=document.querySelector('.controls a')
  let track, loaded, reported, lastSeek, updating=false
  async function send(action,fields={}){
    if(!track)return
    const response=await fetch('/report',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({id:track.id,generation:track.generation,action,...fields})})
    if(!response.ok)throw Error('Controle da sala indisponível')
  }
  play.onclick=()=>{
    if(track.paused)player.playVideo()
    send(track.paused?'play':'pause').catch(()=>{})
  }
  seek.onchange=()=>send('seek',{position:Number(seek.value)}).catch(()=>{})
  seek.onblur=()=>{if(track?.duration)seek.value=track.position}
  async function sync(){
    if(updating)return
    updating=true
    try{
      const response=await fetch('/room')
      if(!response.ok)return
      track=await response.json()
      player.setVolume(track.volume)
      play.textContent=track.paused?'Tocar para a sala':'Pausar para a sala'
      play.disabled=false
      seek.disabled=!track.duration
      seek.max=track.duration || 0
      if(document.activeElement!==seek)seek.value=track.position
      const identity=track.id+':'+track.generation
      if(identity!==loaded){
        loaded=identity
        lastSeek=track.seekRevision
        link.href='https://www.youtube.com/watch?v='+track.video
        if(track.paused)player.cueVideoById(track.video,track.position)
        else player.loadVideoById(track.video,track.position)
        return
      }
      const current=player.getPlayerState()
      if(lastSeek!==track.seekRevision || [1,2].includes(current) && Math.abs(player.getCurrentTime()-track.position)>1.5){
        lastSeek=track.seekRevision
        player.seekTo(track.position,true)
      }
      if(track.paused && (current===1 || current===3))player.pauseVideo()
      if(!track.paused && (current===2 || current===5))player.playVideo()
      const duration=player.getDuration()
      if(!track.duration && current===1 && reported!==identity && Number.isFinite(duration) && duration>0 && duration<=7200){
        await send('duration',{duration})
        reported=identity
      }
    }catch{}finally{updating=false}
  }
  sync()
  setInterval(sync,750)
}

const js=(video,shared)=>`'use strict'
${shared?followRoom.toString():''}
const frame=document.getElementById('player')
const status=document.getElementById('status')
const url=new URL('https://www.youtube.com/embed/${video}')
url.search=new URLSearchParams({enablejsapi:1,origin:location.origin,autoplay:0,playsinline:1})
frame.src=url.href
let ready=false
const labels={0:'Vídeo encerrado.',1:'Reproduzindo no YouTube.',2:'Vídeo pausado.',3:'Carregando o vídeo…',5:'Vídeo preparado.'}
const errors={2:'Parâmetros inválidos.',5:'Falha no player HTML5.',100:'Vídeo indisponível.',
  101:'O vídeo não permite incorporação.',150:'O vídeo não permite incorporação.',153:'O YouTube recusou a identificação do player.'}
function fail(message){
  clearTimeout(timer)
  status.textContent=message
}
const timer=setTimeout(()=>fail('O player não respondeu. Confira a conexão com o YouTube.'),20000)
window.onYouTubeIframeAPIReady=()=>{
  new YT.Player(frame,{events:{
    onReady:({target})=>{
      ready=true
      clearTimeout(timer)
      status.textContent='Player pronto.'
      ${shared?'followRoom(target)':''}
    },
    onStateChange:event=>{
      if(ready && labels[event.data]!==undefined)
        status.textContent=labels[event.data]
    },
    onAutoplayBlocked:()=>{status.textContent='Aperte Play no player do YouTube para acompanhar a sala.'},
    onError:event=>fail(errors[event.data] || 'Falha do YouTube ('+event.data+').')
  }})
}
const api=document.createElement('script')
api.src='https://www.youtube.com/iframe_api'
api.addEventListener('error',()=>fail('Não foi possível carregar a API do YouTube.'))
document.head.append(api)
`

let lab, current, opening
async function createPlayer(parent,video,room) {
  const assets=new Map([
    ['/',['text/html; charset=utf-8',html(video,!!room)]],
    ['/lab.css',['text/css; charset=utf-8',css]],
    ['/lab.js',['text/javascript; charset=utf-8',js(video,!!room)]]
  ])
  let address
  const server=createServer(async(req,res)=>{
    if(!address || req.headers.host!==new URL(address).host){res.writeHead(404).end();return}
    if(room && req.method==='GET' && req.url==='/room'){
      const {received,track}=room
      const elapsed=track.position+(track.paused?0:(Date.now()-received)/1000)
      res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'})
      res.end(JSON.stringify({...track,position:Math.min(elapsed,track.duration ?? elapsed)}))
      return
    }
    if(room && req.method==='POST' && req.url==='/report' && req.headers.origin===new URL(address).origin &&
        req.headers['content-type']==='application/json'){
      try {
        let raw=''
        for await(const chunk of req){
          raw+=chunk
          if(raw.length>256){res.writeHead(413).end();return}
        }
        const {id,generation,action,position,duration}=JSON.parse(raw)
        if(id!==room.track.id || generation!==room.track.generation || parent.isDestroyed()){
          res.writeHead(409).end();return
        }
        if(!['play','pause','seek','duration'].includes(action)){res.writeHead(400).end();return}
        parent.webContents.send('youtube-room-action',{room:room.id,id,generation,action,position,duration})
        res.writeHead(204).end()
      }catch{res.writeHead(400).end()}
      return
    }
    const asset=req.method==='GET' && assets.get(req.url)
    if(!asset){res.writeHead(404);res.end();return}
    res.writeHead(200,{
      'Content-Type':asset[0],
      'Cache-Control':'no-store',
      'X-Content-Type-Options':'nosniff',
      'Referrer-Policy':'strict-origin-when-cross-origin',
      'Content-Security-Policy':"default-src 'none'; base-uri 'none'; frame-ancestors 'none'; object-src 'none'; connect-src 'self'; style-src 'self'; script-src 'self' https://www.youtube.com https://s.ytimg.com; frame-src https://www.youtube.com"
    })
    res.end(asset[1])
  })
  await new Promise((resolve,reject)=>{
    server.once('error',reject)
    server.listen(0,'127.0.0.1',resolve)
  })
  address='http://127.0.0.1:'+server.address().port+'/'
  const stop=()=>{server.close();server.closeAllConnections()}
  try {
    if(parent.isDestroyed())throw Error('Janela principal indisponível.')
    const window=lab=new BrowserWindow({
      parent,title:'YouTube · Resenhax',width:800,height:660,minWidth:420,minHeight:500,show:false,
      webPreferences:{partition:'resenhax-youtube-lab',sandbox:true,contextIsolation:true,nodeIntegration:false,
        webSecurity:true,webviewTag:false}
    })
    current={parent,video,room}
    window.on('closed',()=>{
      if(lab===window){lab=null;current=null}
      stop()
    })
    window.on('minimize',()=>window.close())
    window.webContents.on('will-navigate',(event,target)=>{if(target!==address)event.preventDefault()})
    window.webContents.on('will-redirect',(event,target)=>{if(target!==address)event.preventDefault()})
    window.webContents.setWindowOpenHandler(({url:target})=>{
      try{
        const parsed=new URL(target)
        if(parsed.protocol==='https:' && parsed.hostname==='www.youtube.com' && !parsed.username && !parsed.password)
          shell.openExternal(parsed.href).catch(()=>{})
      }catch{}
      return {action:'deny'}
    })
    await window.loadURL(address)
    window.show()
  } catch(error) {
    if(lab && !lab.isDestroyed())lab.destroy()
    else stop()
    throw error
  }
}

function showYoutubePlayer(parent,video,roomId,track) {
  if(!/^[\w-]{11}$/.test(video))throw Error('Identificador de vídeo inválido.')
  if(opening)return opening.then(()=>showYoutubePlayer(parent,video,roomId,track))
  if(lab && !lab.isDestroyed()){
    if(current.parent===parent && (roomId?current.room?.id===roomId:!current.room && current.video===video)){
      if(roomId)updateYoutubeRoom(parent,roomId,track)
      lab.show();lab.focus();return Promise.resolve()
    }
    lab.destroy()
  }
  const room=roomId?{id:roomId,track,received:Date.now()}:null
  opening=createPlayer(parent,video,room).finally(()=>{opening=null})
  return opening
}

function updateYoutubeRoom(parent,roomId,track){
  if(current?.parent!==parent || current.room?.id!==roomId)return
  if(!track){lab.destroy();return}
  current.room.track=track
  current.room.received=Date.now()
}

module.exports={showYoutubePlayer,updateYoutubeRoom}

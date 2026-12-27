const {BrowserWindow,shell}=require('electron')
const {createServer}=require('node:http')

const video='M7lc1UVf-VE'
const html=`<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Teste do YouTube · Resenhax</title>
<link rel="stylesheet" href="/lab.css">
<script src="/lab.js" defer></script>
</head>
<body><main>
  <h1>Teste do YouTube</h1>
  <p>Player oficial com o vídeo de demonstração do Google para desenvolvedores.</p>
  <iframe id="player" title="Player oficial do YouTube" allow="encrypted-media; picture-in-picture; fullscreen" allowfullscreen></iframe>
  <div class="controls">
    <button id="prepare" disabled>Preparar em 0:30</button>
    <button id="pause" disabled>Pausar</button>
    <a href="https://www.youtube.com/watch?v=${video}" target="_blank" rel="noopener">Abrir no YouTube</a>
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
const js=`'use strict'
const frame=document.getElementById('player')
const status=document.getElementById('status')
const prepare=document.getElementById('prepare')
const pause=document.getElementById('pause')
const url=new URL('https://www.youtube.com/embed/${video}')
url.search=new URLSearchParams({enablejsapi:1,origin:location.origin,autoplay:0,playsinline:1})
frame.src=url.href
let player,ready=false,preparing=false
const labels={0:'Vídeo encerrado.',1:'Reproduzindo no YouTube.',2:'Vídeo pausado.',3:'Carregando o vídeo…',5:'Vídeo preparado.'}
const errors={2:'Parâmetros inválidos.',5:'Falha no player HTML5.',100:'Vídeo indisponível.',
  101:'O vídeo não permite incorporação.',150:'O vídeo não permite incorporação.',153:'O YouTube recusou a identificação do player.'}
function fail(message){
  clearTimeout(timer)
  status.textContent=message
}
const timer=setTimeout(()=>fail('O player não respondeu. Confira a conexão com o YouTube.'),20000)
window.onYouTubeIframeAPIReady=()=>{
  player=new YT.Player(frame,{events:{
    onReady:()=>{
      ready=true
      clearTimeout(timer)
      prepare.disabled=false
      pause.disabled=false
      status.textContent='API pronta. Use os controles do player ou prepare o vídeo em 0:30.'
    },
    onStateChange:event=>{
      if(ready && labels[event.data]!==undefined)
        status.textContent=event.data===5 && preparing?'Vídeo preparado em 0:30.':labels[event.data]
    },
    onError:event=>fail(errors[event.data] || 'Falha do YouTube ('+event.data+').')
  }})
}
prepare.addEventListener('click',()=>{
  if(!ready)return
  preparing=true
  status.textContent='Preparando em 0:30…'
  player.cueVideoById({videoId:'${video}',startSeconds:30})
})
pause.addEventListener('click',()=>{if(ready)player.pauseVideo()})
const api=document.createElement('script')
api.src='https://www.youtube.com/iframe_api'
api.addEventListener('error',()=>fail('Não foi possível carregar a API do YouTube.'))
document.head.append(api)
`

let lab, opening
async function createLab(parent) {
  const assets=new Map([
    ['/',['text/html; charset=utf-8',html]],
    ['/lab.css',['text/css; charset=utf-8',css]],
    ['/lab.js',['text/javascript; charset=utf-8',js]]
  ])
  const server=createServer((req,res)=>{
    const asset=req.method==='GET' && assets.get(req.url)
    if(!asset){res.writeHead(404);res.end();return}
    res.writeHead(200,{
      'Content-Type':asset[0],
      'Cache-Control':'no-store',
      'X-Content-Type-Options':'nosniff',
      'Referrer-Policy':'strict-origin-when-cross-origin',
      'Content-Security-Policy':"default-src 'none'; base-uri 'none'; frame-ancestors 'none'; object-src 'none'; style-src 'self'; script-src 'self' https://www.youtube.com https://s.ytimg.com; frame-src https://www.youtube.com"
    })
    res.end(asset[1])
  })
  await new Promise((resolve,reject)=>{
    server.once('error',reject)
    server.listen(0,'127.0.0.1',resolve)
  })
  const address='http://127.0.0.1:'+server.address().port+'/'
  const stop=()=>{server.close();server.closeAllConnections()}
  try {
    if(parent.isDestroyed())throw Error('Janela principal indisponível.')
    const window=lab=new BrowserWindow({
      parent,title:'Teste do YouTube · Resenhax',width:800,height:660,minWidth:420,minHeight:500,show:false,
      webPreferences:{partition:'resenhax-youtube-lab',sandbox:true,contextIsolation:true,nodeIntegration:false,
        webSecurity:true,webviewTag:false}
    })
    window.on('closed',()=>{lab=null;stop()})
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

function showYoutubeLab(parent) {
  if(opening)return opening
  if(lab && !lab.isDestroyed()){lab.show();lab.focus();return Promise.resolve()}
  opening=createLab(parent).finally(()=>{opening=null})
  return opening
}

module.exports={showYoutubeLab}

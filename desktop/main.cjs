const { app, BrowserWindow, dialog, ipcMain, Menu, shell, desktopCapturer, globalShortcut, session, Tray } = require('electron')
const path = require('node:path')
const fs = require('node:fs')
const {spawn}=require('node:child_process')
const {randomBytes,createHash}=require('node:crypto')
const { pathToFileURL } = require('node:url')
const {createUpdater,newerInstalled,pruneOldVersions}=require('./updater.cjs')
const {confirmUpdate}=require('./update-dialog.cjs')
const {saveOffline}=require('./offline.cjs')
const {showYoutubePlayer,updateYoutubeRoom}=require('./youtube-lab.cjs')
const {hostStartup,loginArgs}=require('./host-startup.cjs')
const root = path.resolve(__dirname,'..')
const preview = process.env.BRASA_TEST_DIR && process.argv.includes('--user-data-dir='+process.env.BRASA_TEST_DIR) ? process.env.BRASA_TEST_DIR : ''
// Keep the existing database, server identity and Electron sessions on upgrade.
app.setPath('userData',preview ? path.resolve(preview) : path.join(app.getPath('appData'),'Brasa'))
app.setName('Resenhax')
const data = app.getPath('userData')
const preference = path.join(data,'servidor.txt')
const themeFile = path.join(data,'tema.txt')
const startupHost=app.isPackaged && !preview && process.platform==='win32'
  ? hostStartup(app,data,process.execPath) : null
const archiveFolder=path.join(data,'Historicos')
const archiveSnapshots=new Map(), archiveTasks=new Map()
let archiveSource, archiveTimer
const screenSources=new WeakMap()
const screenAudioBinary=path.join(root,'bin','screen-audio.exe')
const isolatedScreenAudio=process.platform==='win32' && fs.existsSync(screenAudioBinary)
const icon = path.join(__dirname,'..','dist','resenhax.png')
let win, tray, proc, local, origin, radmin, closing = false, choosing=false
const version=require('../package.json').version
let installing=false, updateTimer
const updater=createUpdater({
  bundledNotes:fs.readFileSync(path.join(__dirname,'release-notes.md'),'utf8'),
  version, data, enabled:app.isPackaged && !preview && process.platform==='win32' && process.arch==='x64',
  onChange:state=>{if(win && !win.isDestroyed())win.webContents.send('update-status',state)}
})
function validRemote(value) {
  const u = new URL(value)
  if (u.protocol !== 'https:' || u.username || u.password || u.search || u.pathname !== '/' ||
    (u.hash && !/^#convite=[a-zA-Z0-9_-]{20,32}$/.test(u.hash))) throw new Error('Endereço inválido')
  return u
}
function sameOrigin(address) {
  try { return new URL(address).origin === origin } catch { return false }
}
function owned(contents) { return win && !win.isDestroyed() && contents===win.webContents && sameOrigin(contents.getURL()) }
let confirmationPending=false
async function confirmPrompt(web,options) {
  if(confirmationPending || !owned(web))return false
  confirmationPending=true
  try {
    return await new Promise(resolve=>{
      let done=false
      const finish=value=>{
        if(done)return
        done=true
        clearTimeout(timer)
        ipcMain.removeListener('confirmation-result',answer)
        web.removeListener('destroyed',cancel)
        web.removeListener('did-start-navigation',cancel)
        resolve(value)
      }
      const answer=(event,value)=>{
        if(event.sender===web && event.senderFrame===web.mainFrame)finish(value===true && owned(web))
      }
      const cancel=()=>{if(!web.isDestroyed())web.send('confirmation-dismiss');finish(false)}
      const timer=setTimeout(cancel,60000)
      ipcMain.on('confirmation-result',answer)
      web.once('destroyed',cancel)
      web.once('did-start-navigation',cancel)
      web.send('confirmation-request',options)
    })
  } finally {confirmationPending=false}
}
async function startLocal() {
  if (!local) {
    const {serve}=await import(pathToFileURL(path.join(root,'server/app.mjs')))
    const {localMedia}=await import(pathToFileURL(path.join(root,'server/media.mjs')))
    const binary=path.join(root,'bin','livekit-server.exe')
    try { proc = await localMedia(binary) } catch(e) {
      if(preview) throw e
      dialog.showErrorBox('Resenhax','As chamadas não iniciaram. Confira se a pasta bin contém livekit-server.exe. O chat continua disponível.')
    }
    local=await serve({port:0,radmin:{data,binary}, file:path.join(data,'brasa.sqlite'),dist:path.join(root,'dist'),media:proc?.media})
  }
  return local.origin
}
function serverInfo(address) {
  if (!address) return null
  if (address.startsWith('wecall://')) return radmin.parseInvite(address)
  const {origin,hash}=validRemote(address)
  return {origin,hash,address:origin}
}
function recentServer() {
  try{return serverInfo(fs.readFileSync(preference,'utf8').trim())}catch{return null}
}
function radminSession(remote) {
  const ses=session.fromPartition('persist:radmin-'+remote.pin)
  ses.setCertificateVerifyProc(({hostname,certificate},done)=>{
    if(hostname!==remote.ip)return done(-2)
    done(radmin.matchesCertificate(certificate.data,hostname,remote.pin)?0:-2)
  })
  return ses
}
function deviceKey(site) {
  const file=path.join(data,'cliente.txt')
  let secret
  try{secret=fs.readFileSync(file,'utf8')}catch{
    secret=randomBytes(32).toString('hex')
    fs.writeFileSync(file,secret,{flag:'wx'})
  }
  return createHash('sha256').update(secret+'|'+(site.startsWith('http://127.0.0.1:')?'local':site)).digest('hex')
}
async function readLobby(remote) {
  if(!remote?.pin)return null
  try{
    radmin.vpnAddress()
    const response=await radminSession(remote).fetch(remote.origin+'/api/vpn-lobby',{
      headers:{Authorization:'Resenhax '+deviceKey(remote.origin)}, credentials:'include',
      redirect:'error',cache:'no-store',signal:AbortSignal.timeout(2500)
    })
    if(!response.ok)return null
    const body=await response.json()
    return {address:remote.address,ip:remote.ip,title:typeof body.title==='string'?body.title:undefined,
      hostName:typeof body.hostName==='string'?body.hostName:undefined,known:body.known===true,
      names:Array.isArray(body.names)?body.names.filter(name=>typeof name==='string').slice(0,50):[]}
  }catch{return null}
}
async function archiveNow(timeout=45000) {
  const source=archiveSource
  if(!source)return null
  if(archiveTasks.has(source.key))return archiveTasks.get(source.key)
  const task=saveOffline(archiveFolder,source,archiveSnapshots.get(source.key),AbortSignal.timeout(timeout))
    .then(result=>{if(result)archiveSnapshots.set(source.key,result);return result})
    .catch(()=>null).finally(()=>archiveTasks.delete(source.key))
  archiveTasks.set(source.key,task)
  return task
}
async function load(address,autoHost=false) {
  const remote=serverInfo(address)
  const partition=remote?.pin?'persist:radmin-'+remote.pin:undefined
  if (remote?.pin) {
    radmin.vpnAddress()
    const ses=radminSession(remote)
    // Validate the host before switching windows or sending a session cookie.
    try {
      const res=await ses.fetch(remote.origin+'/api/state',{credentials:'omit',redirect:'error',
        cache:'no-store',signal:AbortSignal.timeout(8000)})
      if (!res.ok || !(await res.json()).vpn) throw new Error('Servidor indisponível')
    } catch {
      if (win) throw new Error('Confira a VPN e o convite do anfitrião.')
      if (!preview) dialog.showErrorBox('Resenhax','Não consegui validar o servidor. Confira se o anfitrião está online e peça o endereço para voltar.')
      return load('')
    }
  }
  const previous=win, previousOrigin=origin
  origin=remote?.origin || await startLocal()
  const target=origin+'/'+(remote?.hash || (remote?.pin?'#retomar':!remote?(autoHost?'#host-auto':'#modo'):''))
  win=new BrowserWindow({width:1320,height:840,minWidth:890,minHeight:630,backgroundColor:'#17171d',
    icon,show:false,title:'Resenhax · '+(remote?.ip?'Radmin':remote?new URL(target).hostname:'Local'),
    webPreferences:{partition,preload:path.join(__dirname,'preload.cjs'),
      contextIsolation:true,nodeIntegration:false,sandbox:true,webSecurity:true,webviewTag:false,devTools:!app.isPackaged || !!preview}})
  setupSecurity()
  const current=win
  current.on('blur',()=>restoreShortcuts(current))
  current.webContents.on('did-start-navigation',()=>restoreShortcuts(current))
  let timer
  try {
    if (remote) timer=setTimeout(()=>{if(!current.isDestroyed())current.webContents.stop()},12000)
    await current.loadURL(target)
    if (!sameOrigin(current.webContents.getURL())) throw new Error('Origem inválida')
  } catch(err) {
    win=previous
    origin=previousOrigin
    if (previous) current.destroy()
    else if (remote) {
      win=current
      if(!preview) dialog.showErrorBox('Resenhax','O servidor não respondeu ou a identidade mudou. Confira a VPN e peça um endereço atualizado. Abrindo o modo local.')
      return load('')
    }
    throw err
  } finally {clearTimeout(timer)}
  if (!preview) {
    win.show()
    win.webContents.on('before-input-event',(_event,input)=>{
      if(input.type==='keyDown' && input.control && input.shift && input.code==='KeyL' && remote)change('')
    })
  }
  if(previous)archiveNow()
  previous?.destroy()
  archiveSource={session:current.webContents.session,site:origin,key:remote?.pin || (remote?origin:'local')}
  setTimeout(()=>archiveNow(),1500).unref()
  if (remote && local) {
    await local.close()
    local=null
    proc?.stop()
    proc=null
  }
}
async function change(address,automatic=false) {
  if (choosing || typeof address !== 'string' || address.length>400) return false
  choosing=true
  try {
    const url=serverInfo(address)
    if (url?.pin) radmin.vpnAddress()
    const accepted=automatic || await confirmPrompt(win.webContents,{title:'Trocar de servidor?',accept:'Conectar',detail:url ?
      'Aceite apenas convites de pessoas de confiança.\n\n'+url.origin+(url.pin?'\nRadmin VPN · Identidade '+url.pin.slice(0,12):'')+
      '\n\nAo trocar, a hospedagem neste PC será encerrada.' : 'Você voltará ao servidor local deste computador.'})
    if(!accepted)return false
    await load(address)
    fs.writeFileSync(preference,url?.address || '')
    return true
  } finally {choosing=false}
}
function clearScreenCapture(web) {
  const capture=screenSources.get(web)
  if(!capture)return
  screenSources.delete(web)
  capture.stopAudio?.()
  if(web.isDestroyed())return
  web.removeListener('did-start-navigation',capture.clear)
  web.removeListener('destroyed',capture.clear)
  if(capture.monitor) {
    const window=BrowserWindow.fromWebContents(web)
    if(window && !window.isDestroyed())window.setContentProtection(capture.wasProtected)
  }
}

function startScreenAudio(web,capture) {
  if(!isolatedScreenAudio || capture.stopAudio)return false
  return new Promise(resolve=>{
    const child=spawn(screenAudioBinary,[String(process.pid)],{windowsHide:true,stdio:['ignore','pipe','ignore']})
    let ready=false, stopped=false, remainder=Buffer.alloc(0)
    const timer=setTimeout(stop,5500)
    function stop() {
      if(stopped)return
      stopped=true
      clearTimeout(timer)
      delete capture.stopAudio
      child.kill()
      resolve(false)
    }
    capture.stopAudio=stop
    function ended() {
      if(stopped)return
      stop()
      if(ready && owned(web))web.send('screen-audio-pcm',null)
    }
    child.on('error',ended)
    child.on('close',ended)
    child.stdout.on('data',bytes=>{
      if(stopped)return
      if(!owned(web) || screenSources.get(web)!==capture)return stop()
      if(!ready){
        if(bytes[0]!==1)return stop()
        ready=true
        clearTimeout(timer)
        resolve(true)
        bytes=bytes.subarray(1)
      }
      if(remainder.length)bytes=Buffer.concat([remainder,bytes])
      const end=bytes.length-bytes.length%4
      remainder=bytes.subarray(end)
      if(end)web.send('screen-audio-pcm',Uint8Array.from(bytes.subarray(0,end)))
    })
  })
}

function setupSecurity(){
  const ses=win.webContents.session
  const consent=new Set()
  ses.setPermissionCheckHandler((web,perm,requestingOrigin)=>owned(web) && sameOrigin(requestingOrigin) &&
    ['media','display-capture','clipboard-sanitized-write','fullscreen','speaker-selection'].includes(perm))
  ses.setPermissionRequestHandler(async(web,perm,allow,info)=>{
    if(!owned(web) || !sameOrigin(info.requestingUrl) || !info.isMainFrame) return allow(false)
    if(['clipboard-sanitized-write','display-capture','fullscreen','speaker-selection'].includes(perm))return allow(true)
    if(perm!=='media' || !info.mediaTypes?.length) return allow(false)
    if(info.mediaTypes.every(type=>type==='audio'))return allow(true)
    const source=origin
    const key=source+'/'+info.mediaTypes.join(',')
    if(consent.has(key))return allow(true)
    const types=info.mediaTypes.map(t=>t==='audio'?'microfone':'câmera').join(' e ')
    const accepted=await confirmPrompt(web,{title:'Permissão de mídia',message:'Permitir acesso a '+types+'?',detail:source+' solicita acesso nesta sessão do Resenhax.',accept:'Permitir'})
    const ok=source===origin && owned(web) && accepted
    if(ok)consent.add(key)
    allow(ok)
  })
  ses.setDisplayMediaRequestHandler(async(request,respond)=>{
    if(!request.videoRequested || request.frame!==win.webContents.mainFrame || !sameOrigin(request.securityOrigin))return respond(null)
    try {
      const source=origin
      const web=win.webContents
      const screens=await desktopCapturer.getSources({ types:['screen','window'],thumbnailSize:{width:160,height:90} })
      if(!screens.length || source!==origin || !owned(web) || request.frame!==web.mainFrame)return respond(null)
      const chosen=await new Promise(resolve=>{
        let done=false
        const finish=value=>{
          if(done)return
          done=true
          clearTimeout(timer)
          ipcMain.removeListener('screen-choice-result',answer)
          web.removeListener('destroyed',cancel)
          web.removeListener('did-start-navigation',cancel)
          resolve(value)
        }
        const answer=(event,id,withAudio)=>{
          if(event.sender!==web || event.senderFrame!==web.mainFrame)return
          const video=screens.find(screen=>screen.id===id)
          finish(video?{video,withAudio:isolatedScreenAudio && withAudio===true}:null)
        }
        const cancel=()=>{ if(!web.isDestroyed())web.send('screen-choice-dismiss'); finish(null) }
        const timer=setTimeout(cancel,60000)
        ipcMain.on('screen-choice-result',answer)
        web.once('destroyed',cancel)
        web.once('did-start-navigation',cancel)
        let monitor=0
        web.send('screen-choice',screens.map(screen=>({id:screen.id,
          label:screen.id.startsWith('screen:')?'Monitor '+(++monitor):screen.name,canAudio:isolatedScreenAudio,thumbnail:screen.thumbnail.isEmpty()?'':screen.thumbnail.toDataURL()})))
      })
      if(!chosen || source!==origin || !owned(web))return respond(null)
      clearScreenCapture(web)
      const window=BrowserWindow.fromWebContents(web)
      const monitor=chosen.video.id.startsWith('screen:')
      const captureState={monitor, withAudio:chosen.withAudio,
        wasProtected:window.isContentProtected(), preview:monitor || chosen.video.id!==window.getMediaSourceId(),
        clear:()=>clearScreenCapture(web)}
      screenSources.set(web,captureState)
      web.once('did-start-navigation',captureState.clear)
      web.once('destroyed',captureState.clear)
      if(monitor)window.setContentProtection(true)
      respond({video:chosen.video})
    } catch {respond(null)}
  })
  if(!ses.listenerCount('will-download')) ses.on('will-download',(event,item,web)=>{
    const url=new URL(item.getURL())
    if(!owned(web) || !sameOrigin(url.href) || !/^\/api\/attachments\/\d+$/.test(url.pathname) ||
      url.search || url.hash || item.getURLChain().length!==1)event.preventDefault()
  })
  win.webContents.on('will-navigate',(e,url)=>{if(!sameOrigin(url))e.preventDefault()})
  win.webContents.on('will-redirect',(e,url)=>{if(!sameOrigin(url))e.preventDefault()})
  win.webContents.on('page-title-updated',e=>e.preventDefault())
  win.webContents.setWindowOpenHandler(({url})=>{
    try {
      const u=new URL(url)
      if (['https:','http:'].includes(u.protocol) && !u.username && !u.password && u.href.length<2000)
        confirmPrompt(win.webContents,{title:'Abrir no navegador?',detail:u.href,accept:'Abrir'}).then(accepted=>{if(accepted)shell.openExternal(u.href)})
    } catch {}
    return {action:'deny'}
  })
}
let shortcutRecorder
function restoreShortcuts(window) {
  if(shortcutRecorder!==window)return
  shortcutRecorder=null
  if(!preview)try{bindShortcuts(app.shortcutKeys)}catch{}
}
function bindShortcuts(keys) {
  const next={mic:keys?.mic || 'CommandOrControl+Shift+M',deaf:keys?.deaf || 'CommandOrControl+Shift+D'}
  if(Object.values(next).some(key=>typeof key!=='string' || key.length>80))throw Error('Escolha atalhos válidos.')
  const canonical=key=>key.toLowerCase().replace(/commandorcontrol|control/g,'ctrl').split('+').sort().join('+')
  if(canonical(next.mic)===canonical(next.deaf))throw Error('Escolha atalhos diferentes.')
  if(Object.values(next).some(key=>canonical(key)===canonical('Ctrl+Shift+L')))throw Error('Ctrl+Shift+L está reservado para trocar de servidor.')
  const previous=app.shortcutKeys
  const apply=(action,key)=>preview || /^(?:[A-Z0-9]|Mouse[1-5])$/.test(key) || globalShortcut.register(key,()=>{
    if(win && !win.isDestroyed())win.webContents.send('mute',action)
  })
  globalShortcut.unregisterAll()
  const localShortcut=()=>!preview && globalShortcut.register('CommandOrControl+Shift+L',()=>{change('').catch(()=>{})})
  try {
    localShortcut()
    for(const [action,key] of Object.entries(next)) {
      if(!apply(action,key))throw Error('Atalho indisponível: '+key)
    }
    fs.writeFileSync(path.join(data,'atalhos.json'),JSON.stringify(next))
    app.shortcutKeys=next
  }catch(e){
    globalShortcut.unregisterAll()
    localShortcut()
    if(previous)for(const [action,key] of Object.entries(previous))apply(action,key)
    throw e
  }
}
function registerSwitch(){
  const primary=event=>owned(event.sender) && event.senderFrame===win.webContents.mainFrame
  ipcMain.on('theme-preference',(event,value)=>{
    let preference=null
    if(primary(event)){
      try {
        if(value==='light' || value==='dark')fs.writeFileSync(themeFile,value)
        const saved=fs.readFileSync(themeFile,'utf8').trim()
        if(saved==='light' || saved==='dark')preference=saved
      } catch {}
    }
    event.returnValue=preference
  })
  ipcMain.handle('youtube-player',async(event,url)=>{
    if(!primary(event))return false
    const {youtubeVideoId}=await import('../server/music.mjs')
    const video=youtubeVideoId(url)
    if(!video)throw Error('Link de vídeo inválido.')
    const accepted=await confirmPrompt(event.sender,{
      title:'Abrir no player do Resenhax?',
      message:'Use o player interno para vídeos sem música protegida. Para ouvir música do YouTube, abra no navegador.',
      detail:'https://www.youtube.com/watch?v='+video,accept:'Abrir vídeo'
    })
    if(!accepted || !primary(event))return false
    await showYoutubePlayer(win,video)
    return true
  })
  ipcMain.handle('youtube-room',(event,room,track,open)=>{
    if(!primary(event) || !Number.isSafeInteger(room) || room<1)return false
    if(track!==null && (!track || !/^[\w-]{11}$/.test(track.video) || !/^[\w-]{16}$/.test(track.id) ||
      !Number.isSafeInteger(track.generation) || !Number.isFinite(track.position) || track.position<0 ||
      typeof track.paused!=='boolean' || !Number.isInteger(track.volume) || track.volume<0 || track.volume>100 ||
      !(track.duration===null || Number.isFinite(track.duration) && track.duration>0 && track.duration<=7200)))return false
    if(open===true && track)return showYoutubePlayer(win,track.video,room,track).then(()=>true)
    updateYoutubeRoom(win,room,track)
    return true
  })
  ipcMain.handle('screen-audio', (event,reuse)=>{
    if(!primary(event))return false
    if(reuse===false){clearScreenCapture(event.sender);return true}
    const capture=screenSources.get(event.sender)
    if(reuse==='audio-off' && capture){
      capture.stopAudio?.()
      return true
    }
    if(reuse!==true || !capture)return false
    return startScreenAudio(event.sender,capture)
  })
  ipcMain.handle('screen-share-info',event=>{
    if(!primary(event))return null
    const capture=screenSources.get(event.sender)
    return capture?{preview:capture.preview,monitor:capture.monitor,withAudio:capture.withAudio,canAudio:isolatedScreenAudio}:null
  })
  ipcMain.handle('playback-volume',(event,kind,value)=>{
    if(!primary(event) || !['dj','soundboard'].includes(kind))throw Error('Preferência de volume inválida.')
    const file=path.join(data,'volumes.json')
    let settings={}
    try{settings=JSON.parse(fs.readFileSync(file,'utf8')) || {}}catch{}
    if(value===undefined)return Number.isInteger(settings[kind]) && settings[kind]>=0 && settings[kind]<=100?settings[kind]:null
    if(!Number.isInteger(value) || value<0 || value>100)throw Error('Volume inválido.')
    const temp=file+'.tmp'
    fs.writeFileSync(temp,JSON.stringify({...settings,[kind]:value}),'utf8')
    fs.renameSync(temp,file)
    return value
  })
  ipcMain.handle('audio-devices',(event,value)=>{
    if(!primary(event))throw Error('Origem inválida.')
    const file=path.join(data,'dispositivos-audio.json')
    if(value===undefined){
      try{return JSON.parse(fs.readFileSync(file,'utf8'))}catch{return null}
    }
    if(!value || typeof value!=='object')throw Error('Dispositivos inválidos.')
    const preferences={}
    for(const kind of ['audioinput','audiooutput']){
      if(value[kind]===undefined)continue
      const {id,label}=value[kind] || {}
      if(typeof id!=='string' || !id || id.length>256 || typeof label!=='string' || label.length>512)
        throw Error('Dispositivo inválido.')
      preferences[kind]={id,label}
    }
    fs.writeFileSync(file,JSON.stringify(preferences))
    return preferences
  })
  ipcMain.handle('archive-now',async event=>primary(event)?!!await archiveNow():false)
  ipcMain.handle('archive-folder',async event=>{
    if(!primary(event))return false
    await fs.promises.mkdir(archiveFolder,{recursive:true})
    return !await shell.openPath(archiveFolder)
  })
  ipcMain.handle('host-backup',async event=>{
    if(!primary(event) || origin!==local?.origin)return false
    const web=event.sender
    const response=await web.session.fetch(origin+'/api/state',{credentials:'include',redirect:'error'})
    if(!response.ok || !(await response.json()).canHost || !primary(event))return false
    const result=await dialog.showSaveDialog(win,{
      title:'Salvar backup do Resenhax',
      defaultPath:path.join(app.getPath('documents'),'Resenhax-'+new Date().toISOString().slice(0,10)+'.sqlite'),
      filters:[{name:'Backup SQLite',extensions:['sqlite']}]
    })
    if(result.canceled || !result.filePath || !primary(event) || origin!==local?.origin)return false
    const temp=path.join(path.dirname(result.filePath),'.resenhax-backup-'+randomBytes(10).toString('hex'))
    try{
      local.backup(temp)
      fs.renameSync(temp,result.filePath)
      return true
    } finally{fs.rmSync(temp,{force:true})}
  })
  ipcMain.handle('host-startup',async(event,enabled)=>{
    if(!primary(event) || origin!==local?.origin || !startupHost)
      return {available:false}
    const web=event.sender
    const response=await web.session.fetch(origin+'/api/state',{credentials:'include',redirect:'error'})
    if(!response.ok || !(await response.json()).canHost || !primary(event))return {available:false}
    if(enabled!==undefined){
      if(typeof enabled!=='boolean')throw Error('Preferência inválida.')
      startupHost.set(enabled)
    }
    return {available:true,enabled:startupHost.enabled()}
  })
  ipcMain.handle('update-status',event=>primary(event)?updater.state():null)
  ipcMain.handle('install-update',async(event,dark)=>{
    if(!primary(event) || installing || updater.state().phase!=='available')return false
    installing=true
    try{
      const release=updater.state().available
      if(!await confirmUpdate(win,release,icon,typeof dark==='boolean'?dark:undefined) || !primary(event) || release!==updater.state().available)return false
      const exe=await updater.install()
      if(exe){app.relaunch({execPath:exe,args:process.argv.includes(loginArgs[0])?loginArgs:[]});app.quit();return true}
      return false
    }finally{installing=false}
  })
  const startup=(event)=>owned(event.sender) && event.senderFrame===win.webContents.mainFrame &&
    origin===local?.origin && new URL(event.sender.getURL()).hash==='#modo'
  let nearby, lastDiscovery=0
  ipcMain.handle('host-name',(event,value)=>{
    if(!startup(event) || choosing)throw Error('Abra a escolha de modo para definir o nome do servidor.')
    return local.rename(value)
  })
  ipcMain.handle('vpn-discover',async(event,target='')=>{
    if(!primary(event) || typeof target!=='string' || target.length>15)return []
    if(target)return startup(event)?radmin.discoverVpn(target):[]
    const remote=recentServer()
    if(!startup(event) && (!remote?.pin || remote.origin!==origin))return []
    if(!nearby || Date.now()-lastDiscovery>=4000){
      lastDiscovery=Date.now()
      nearby=radmin.discoverVpn().catch(()=>[])
    }
    return nearby
  })
  ipcMain.handle('vpn-lobby',event=>startup(event)?readLobby(recentServer()):null)
  ipcMain.handle('vpn-return',async event=>{
    if(!startup(event) || choosing)return false
    const remote=recentServer()
    if(!(await readLobby(remote))?.known || !startup(event))return false
    return change(remote.address,true)
  })
  ipcMain.handle('recent-server',event=>{
    if(!owned(event.sender) || event.senderFrame!==win.webContents.mainFrame || origin!==local?.origin)return ''
    return recentServer()?.address || ''
  })
  ipcMain.handle('sound-settings',(event,value)=>{
    if(!owned(event.sender) || event.senderFrame!==win.webContents.mainFrame)throw Error('Origem inválida.')
    const file=path.join(data,'sons.json')
    if(value!==undefined) {
      if(!value || !['enabled','calls'].every(key=>typeof value[key]==='boolean') || !Number.isFinite(value.volume) || value.volume<0 || value.volume>1)throw Error('Configuração de sons inválida.')
      const {enabled,calls,volume}=value
      const settings={enabled,calls,volume}
      fs.writeFileSync(file,JSON.stringify(settings))
      return settings
    }
    try{return JSON.parse(fs.readFileSync(file,'utf8'))}catch{return null}
  })
  ipcMain.handle('device-key',event=>{
    if(!owned(event.sender) || event.senderFrame!==win.webContents.mainFrame)throw Error('Origem inválida.')
    return deviceKey(origin)
  })
  ipcMain.handle('shortcuts',(event,keys)=>{
    if(!owned(event.sender) || event.senderFrame!==win.webContents.mainFrame)throw Error('Origem inválida.')
    if(keys)bindShortcuts(keys)
    return app.shortcutKeys || {mic:'Ctrl+Shift+M',deaf:'Ctrl+Shift+D'}
  })
  ipcMain.handle('capture-shortcuts',(event,active)=>{
    if(!owned(event.sender) || event.senderFrame!==win.webContents.mainFrame || typeof active!=='boolean')throw Error('Origem inválida.')
    if(active) {
      shortcutRecorder=win
      globalShortcut.unregisterAll()
    } else restoreShortcuts(win)
  })
  ipcMain.handle('select-server',(event,address)=>{
    if (owned(event.sender) && event.senderFrame===win.webContents.mainFrame)return change(address)
    return false
  })
}
function showWindow() {
  if(!win || win.isDestroyed())return
  if(win.isMinimized())win.restore()
  win.show()
  win.focus()
}
function createTray() {
  tray=new Tray(icon)
  tray.setToolTip('Resenhax')
  tray.on('click',showWindow)
  tray.setContextMenu(Menu.buildFromTemplate([
    {label:'Abrir Resenhax',click:showWindow},
    {label:'Ocultar na bandeja',click:()=>win?.hide()},
    {label:'Abrir históricos locais',click:()=>fs.promises.mkdir(archiveFolder,{recursive:true}).then(()=>shell.openPath(archiveFolder)).catch(()=>{})},
    {type:'separator'},
    {label:'Sair do Resenhax',click:()=>app.quit()}
  ]))
}
if(!app.requestSingleInstanceLock())app.quit()
else {
  app.on('second-instance',showWindow)
  app.whenReady().then(async()=>{
    Menu.setApplicationMenu(null)
    if(updater.state().phase!=='disabled'){
      const exe=await newerInstalled(data,version)
      if(exe){app.relaunch({execPath:exe,args:process.argv.includes(loginArgs[0])?loginArgs:[]});app.quit();return}
    }
    radmin=await import(pathToFileURL(path.join(root,'server/radmin.mjs')))
    registerSwitch()
    let keepOldVersions=false
    try { startupHost?.migrate() }
    catch(error) {
      keepOldVersions=true
      dialog.showErrorBox('Hospedagem automática',error.message)
    }
    let autoHost=false
    if(startupHost?.enabled() && process.argv.includes(loginArgs[0])){
      const site=await startLocal()
      const device=deviceKey(site)
      const deadline=Date.now()+120000
      for(;;){
        try {
          autoHost=await local.autoHost(device)
          if(!autoHost)dialog.showErrorBox('Hospedagem automática','Entre como anfitrião neste PC para retomar a hospedagem.')
          break
        } catch(error) {
          if(Date.now()>=deadline){
            dialog.showErrorBox('Hospedagem automática',error.message)
            break
          }
          await new Promise(resolve=>setTimeout(resolve,3000))
        }
      }
    }
    const recent=recentServer()
    await load(!autoHost && recent && !recent.pin ? recent.address : '',autoHost)
    createTray()
    archiveTimer=setInterval(()=>archiveNow(),90000)
    if(updater.state().phase!=='disabled' && !keepOldVersions){
      const cleanup=()=>pruneOldVersions(data,version,process.execPath).catch(()=>{})
      setTimeout(cleanup,4000).unref()
      setTimeout(cleanup,30000).unref()
    }
    updater.check()
    updateTimer=setInterval(()=>updater.check(),60_000)
    let keys
    try{keys=JSON.parse(fs.readFileSync(path.join(data,'atalhos.json'),'utf8'))}catch{}
    try{bindShortcuts(keys)}catch{}
  }).catch(e=>{
    if(preview)console.error(e)
    else dialog.showErrorBox('Não foi possível abrir o Resenhax',e.message)
    app.quit()
  })
  app.on('window-all-closed',()=>app.quit())
  app.on('before-quit',ev=>{
    if(closing)return
    closing=true
    ev.preventDefault()
    clearInterval(updateTimer)
    clearInterval(archiveTimer)
    tray?.destroy()
    globalShortcut.unregisterAll()
    const limit=new Promise(resolve=>setTimeout(resolve,4500).unref())
    Promise.race([archiveNow(4000),limit]).finally(async()=>{
      proc?.stop()
      try{await local?.close()}finally{app.quit()}
    })
  })
}

const { app, BrowserWindow, dialog, ipcMain, Menu, shell, desktopCapturer, globalShortcut, Tray } = require('electron')
const path = require('node:path')
const fs = require('node:fs')
const {execFile,spawn}=require('node:child_process')
const {createInterface}=require('node:readline')
const {randomBytes,createHash}=require('node:crypto')
const {createUpdater,newerInstalled,pruneOldVersions,stableInstallation,stableExe,clearStableBackup}=require('./updater.cjs')
const {confirmUpdate}=require('./update-dialog.cjs')
const root = path.resolve(__dirname,'..')
const preview = process.env.BRASA_TEST_DIR && process.argv.includes('--user-data-dir='+process.env.BRASA_TEST_DIR) ? process.env.BRASA_TEST_DIR : ''
// Keep the existing database, server identity and Electron sessions on upgrade.
app.setPath('userData',preview ? path.resolve(preview) : path.join(app.getPath('appData'),'Brasa'))
app.setName('Resenhax')
const data = app.getPath('userData')
const runsFromStablePath=process.execPath.toLowerCase()===stableExe(data).toLowerCase()
const captureModeFile=path.join(data,'captura-compativel')
const captureCompatibility=process.platform==='win32' && fs.existsSync(captureModeFile)
if(captureCompatibility)app.disableHardwareAcceleration()
const communityOrigin = preview && process.env.BRASA_TEST_COMMUNITY || 'https://54.20.193.106'
const themeFile = path.join(data,'tema.txt')
const screenSources=new WeakMap()
const screenChoices=new WeakMap()
const screenAudioBinary=path.join(root,'bin','screen-audio.exe')
const isolatedScreenAudio=process.platform==='win32' && fs.existsSync(screenAudioBinary)
const icon = path.join(__dirname,'..','dist','resenhax.png')
let win, tray, origin
let quitting=false
const version=require('../package.json').version
let installing=false, updateTimer
const updateCallPrefix='--resenhax-update-call='
const normalArguments=()=>process.argv.slice(1).filter(arg=>!arg.startsWith(updateCallPrefix))
function validUpdateCall(value) {
  return value && Number.isSafeInteger(value.member) && value.member>0 &&
    Number.isSafeInteger(value.channel) && value.channel>0 &&
    typeof value.mic==='boolean' && typeof value.deaf==='boolean'
}
const resumeArgument=process.argv.find(arg=>arg.startsWith(updateCallPrefix))
let updateCallResume
try {
  const value=JSON.parse(Buffer.from(resumeArgument.slice(updateCallPrefix.length),'base64url').toString())
  if(validUpdateCall(value))updateCallResume=value
}catch{}
let updateCall
const updater=createUpdater({
  bundledNotes:fs.readFileSync(path.join(__dirname,'release-notes.md'),'utf8'),
  version, data, enabled:app.isPackaged && !preview && process.platform==='win32' && process.arch==='x64',
  onChange:state=>{if(win && !win.isDestroyed())win.webContents.send('update-status',state)}
})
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
function deviceKey(site) {
  const file=path.join(data,'cliente.txt')
  let secret
  try{secret=fs.readFileSync(file,'utf8')}catch{
    secret=randomBytes(32).toString('hex')
    fs.writeFileSync(file,secret,{flag:'wx'})
  }
  // Keep existing Windows profiles when the community changes its network address.
  const identityOrigin = preview ? site : 'https://10.229.83.1'
  return createHash('sha256').update(secret+'|'+identityOrigin).digest('hex')
}
async function loadCommunity() {
  origin=new URL(communityOrigin).origin
  const current=new BrowserWindow({width:1320,height:840,minWidth:890,minHeight:630,
    backgroundColor:'#17171d',icon,show:false,title:'Resenhax',
    webPreferences:{preload:path.join(__dirname,'preload.cjs'),contextIsolation:true,nodeIntegration:false,
      sandbox:true,webSecurity:true,webviewTag:false,devTools:!app.isPackaged || !!preview}})
  win=current
  // Cloud calls use the default route to LiveKit.
  if(process.platform==='win32')current.webContents.setWebRTCIPHandlingPolicy('default_public_interface_only')
  setupSecurity()
  current.on('close',event=>{
    if(process.platform==='win32' && tray && !quitting){
      event.preventDefault()
      current.hide()
    }
  })
  current.on('blur',()=>restoreShortcuts(current))
  current.webContents.on('did-start-navigation',()=>restoreShortcuts(current))
  const timeout=setTimeout(()=>{if(!current.isDestroyed())current.webContents.stop()},12000)
  try {
    await current.loadURL(origin)
    if(!sameOrigin(current.webContents.getURL()))throw Error('Origem inválida')
  } catch(error) {
    current.destroy()
    win=null
    throw error
  } finally {clearTimeout(timeout)}
  if(!preview)current.show()
}
function clearScreenCapture(web) {
  screenChoices.get(web)?.()
  const capture=screenSources.get(web)
  if(!capture)return
  screenSources.delete(web)
  capture.stopAudio?.()
  if(web.isDestroyed())return
  web.removeListener('did-start-navigation',capture.clear)
  web.removeListener('destroyed',capture.clear)
}

function listAudioApps() {
  if(!isolatedScreenAudio)return []
  return new Promise(resolve=>{
    execFile(screenAudioBinary,[String(process.pid),'--list'],{windowsHide:true,timeout:3500,maxBuffer:256*1024},(error,output)=>{
      if(error)return resolve([])
      const apps=[]
      for(const line of output.trim().split(/\r?\n/)){
        const row=/^(\d+) (\d+) ([\w+/=]+)$/.exec(line)
        if(row)apps.push({pid:row[1],started:row[2],label:Buffer.from(row[3],'base64').toString('utf8').slice(0,140)})
      }
      resolve(apps.sort((a,b)=>a.label.localeCompare(b.label,'pt-BR')))
    })
  })
}

function audioAppKey(app) {return app.pid+'@'+app.started}
function screenShareInfo(capture){
  return {preview:capture.preview,monitor:capture.monitor,withAudio:capture.withAudio,canAudio:isolatedScreenAudio && capture.audioApps?.length!==0,
    audioKey:capture.audioApps?.map(audioAppKey).sort().join(',') ?? null}
}

async function startScreenAudio(web,capture) {
  if(!isolatedScreenAudio || capture.stopAudio)return false
  const sources=capture.audioApps ?? [null]
  const stopStreams=new Set()
  function stopAudio(){
    delete capture.stopAudio
    for(const stop of stopStreams)stop()
  }
  capture.stopAudio=stopAudio
  const ready=await Promise.all(sources.map(source=>openAudioStream(web,capture,source,stopStreams)))
  if(ready.every(Boolean) && stopStreams.size===sources.length)return true
  if(capture.stopAudio===stopAudio)stopAudio()
  return false
}

function openAudioStream(web,capture,source,stopStreams) {
  return new Promise(resolve=>{
    const args=source?[String(process.pid),source.pid,source.started]:[String(process.pid)]
    const child=spawn(screenAudioBinary,args,{windowsHide:true,stdio:['ignore','pipe','ignore']})
    let ready=false, stopped=false, remainder=Buffer.alloc(0)
    const timer=setTimeout(stop,5500)
    function stop() {
      if(stopped)return
      stopped=true
      clearTimeout(timer)
      stopStreams.delete(stop)
      child.kill()
      resolve(false)
    }
    stopStreams.add(stop)
    function ended() {
      if(stopped)return
      stop()
      if(ready && owned(web) && screenSources.get(web)===capture)
        web.send('screen-audio-pcm',null,stopStreams.size?source?.pid:null)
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
      if(end)web.send('screen-audio-pcm',Uint8Array.from(bytes.subarray(0,end)),source?.pid)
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
    if(!request.videoRequested || request.frame!==win.webContents.mainFrame || !sameOrigin(request.securityOrigin))return respond({})
    try {
      const source=origin
      const web=win.webContents
      const [screens,apps]=await Promise.all([
        desktopCapturer.getSources({types:['screen','window'],thumbnailSize:{width:160,height:90}}),
        listAudioApps()
      ])
      if(!screens.length || source!==origin || !owned(web) || request.frame!==web.mainFrame)return respond({})
      screenChoices.get(web)?.()
      const chosen=await new Promise(resolve=>{
        let done=false
        const finish=value=>{
          if(done)return
          done=true
          clearTimeout(timer)
          screenChoices.delete(web)
          ipcMain.removeListener('screen-choice-result',answer)
          web.removeListener('destroyed',cancel)
          web.removeListener('did-start-navigation',cancel)
          resolve(value)
        }
        const answer=(event,id,withAudio,pids)=>{
          if(event.sender!==web || event.senderFrame!==web.mainFrame)return
          const video=screens.find(screen=>screen.id===id)
          const audioApps=pids==null?null:apps.filter(app=>Array.isArray(pids) && pids.includes(app.pid)).slice(0,8)
          finish(video?{video,audioApps,withAudio:isolatedScreenAudio && withAudio===true && (audioApps===null || audioApps.length>0)}:null)
        }
        const cancel=()=>{ if(!web.isDestroyed())web.send('screen-choice-dismiss'); finish(null) }
        const timer=setTimeout(cancel,60000)
        screenChoices.set(web,cancel)
        ipcMain.on('screen-choice-result',answer)
        web.once('destroyed',cancel)
        web.once('did-start-navigation',cancel)
        let monitor=0
        web.send('screen-choice',screens.map(screen=>({id:screen.id,
          label:screen.id.startsWith('screen:')?'Monitor '+(++monitor):screen.name,canAudio:isolatedScreenAudio,thumbnail:screen.thumbnail.isEmpty()?'':screen.thumbnail.toDataURL()})),
          {switching:screenSources.has(web),withAudio:!!screenSources.get(web)?.stopAudio,
            audioPids:screenSources.get(web)?.audioApps?.map(app=>app.pid) ?? null,
            audioApps:apps.map(({pid,label})=>({pid,label}))})
      })
      if(!chosen || source!==origin || !owned(web) || request.frame!==web.mainFrame)return respond({})
      const window=BrowserWindow.fromWebContents(web)
      const monitor=chosen.video.id.startsWith('screen:')
      let preview=monitor
      if(!monitor && window && !window.isDestroyed()){
        try {preview=chosen.video.id!==window.getMediaSourceId()} catch {}
      }
      let captureState=screenSources.get(web)
      if(!captureState){
        captureState={clear:()=>clearScreenCapture(web)}
        screenSources.set(web,captureState)
        web.once('did-start-navigation',captureState.clear)
        web.once('destroyed',captureState.clear)
      }
      Object.assign(captureState,{monitor,withAudio:chosen.withAudio,audioApps:chosen.audioApps,
        preview})
      respond({video:chosen.video})
    } catch(error) {
      console.warn('Falha no seletor de compartilhamento:',error.message)
      respond({})
    }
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
let mouseListener
function stopMouseListener(){
  const child=mouseListener
  mouseListener=null
  child?.kill()
}
function updateMouseListener(keys){
  const enabled=isolatedScreenAudio && Object.values(keys).some(key=>/^Mouse[45]$/.test(key))
  if(!enabled){stopMouseListener();return}
  if(mouseListener)return
  const child=spawn(screenAudioBinary,[String(process.pid),'--mouse-shortcuts'],{windowsHide:true,stdio:['ignore','pipe','ignore']})
  mouseListener=child
  const lines=createInterface({input:child.stdout})
  lines.on('line',button=>{
    if(mouseListener!==child || shortcutRecorder || !win || !owned(win.webContents) || !/^[45]$/.test(button))return
    const action=Object.keys(app.shortcutKeys).find(key=>app.shortcutKeys[key]==='Mouse'+button)
    if(action)win.webContents.send('mute',action)
  })
  const closed=()=>{if(mouseListener===child)mouseListener=null}
  child.once('error',closed)
  child.once('close',closed)
}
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
  try {
    for(const [action,key] of Object.entries(next)) {
      if(!apply(action,key))throw Error('Atalho indisponível: '+key)
    }
    fs.writeFileSync(path.join(data,'atalhos.json'),JSON.stringify(next))
    app.shortcutKeys=next
    updateMouseListener(next)
  }catch(e){
    globalShortcut.unregisterAll()
    if(previous)for(const [action,key] of Object.entries(previous))apply(action,key)
    if(previous)updateMouseListener(previous)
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
  ipcMain.handle('screen-audio', (event,reuse)=>{
    if(!primary(event))return false
    if(reuse===false){clearScreenCapture(event.sender);return true}
    const capture=screenSources.get(event.sender)
    if(reuse==='audio-off' && capture){
      capture.stopAudio?.()
      return true
    }
    if(reuse!==true || !capture || capture.audioApps?.length===0)return false
    return startScreenAudio(event.sender,capture)
  })
  ipcMain.handle('screen-share-info',event=>{
    if(!primary(event))return null
    const capture=screenSources.get(event.sender)
    return capture?screenShareInfo(capture):null
  })
  ipcMain.handle('screen-audio-apps',async event=>{
    if(!primary(event) || !isolatedScreenAudio)return null
    const capture=screenSources.get(event.sender)
    if(!capture)return null
    const apps=await listAudioApps()
    if(!primary(event) || screenSources.get(event.sender)!==capture)return null
    return {apps:apps.map(app=>({id:audioAppKey(app),label:app.label})),
      selected:capture.audioApps?.map(audioAppKey) ?? null,enabled:!!capture.stopAudio}
  })
  ipcMain.handle('screen-audio-selection',async(event,ids)=>{
    if(!primary(event) || !isolatedScreenAudio)return null
    const capture=screenSources.get(event.sender)
    if(!capture)return null
    if(ids!==null && (!Array.isArray(ids) || ids.length>8 || ids.some(id=>typeof id!=='string' || !/^\d+@\d+$/.test(id))))
      throw Error('Seleção de áudio inválida.')
    const apps=ids?.length?await listAudioApps():[]
    if(!primary(event) || screenSources.get(event.sender)!==capture)return null
    capture.stopAudio?.()
    capture.audioApps=ids===null?null:apps.filter(app=>ids.includes(audioAppKey(app)))
    capture.withAudio=capture.audioApps===null || capture.audioApps.length>0
    return screenShareInfo(capture)
  })
  ipcMain.handle('playback-volume',(event,kind,value)=>{
    if(!primary(event) || kind!=='soundboard')throw Error('Preferência de volume inválida.')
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
  ipcMain.handle('update-status',event=>primary(event)?updater.state():null)
  ipcMain.on('update-call', (event,value)=>{
    if(!primary(event))return
    updateCall=validUpdateCall(value)?{frame:event.senderFrame,value}:null
  })
  ipcMain.handle('take-update-call',(event,member)=>{
    if(!primary(event))return null
    const resume=updateCallResume
    updateCallResume=null
    return resume?.member===member?resume:null
  })
  ipcMain.handle('install-update',async(event,dark)=>{
    if(!primary(event) || installing || updater.state().phase!=='available')return false
    installing=true
    try{
      if(!await updater.check({fresh:true}))return false
      while(primary(event) && updater.state().phase==='available'){
        const release=updater.state().available
        if(!await confirmUpdate(win,release,icon,typeof dark==='boolean'?dark:undefined) || !primary(event))return false
        if(!await updater.check({fresh:true}) || !primary(event))return false
        if(release!==updater.state().available)continue
        const exe=await updater.install()
        if(exe){
          const args=normalArguments()
          if(primary(event) && updateCall?.frame===event.senderFrame)
            args.push(updateCallPrefix+Buffer.from(JSON.stringify(updateCall.value)).toString('base64url'))
          app.relaunch({execPath:exe,args})
          app.quit()
          return true
        }
        return false
      }
      return false
    }finally{installing=false}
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
      stopMouseListener()
    } else restoreShortcuts(win)
  })
}
function showWindow() {
  if(!win || win.isDestroyed())return
  if(win.isMinimized())win.restore()
  win.show()
  win.focus()
}
async function changeCaptureCompatibility(){
  const web=win?.webContents
  if(!web || !owned(web))return
  const {response}=await dialog.showMessageBox(win,{
    type:'question', title:'Reiniciar o Resenhax?',
    message:captureCompatibility?'Desativar o modo de captura compatível?':'Ativar o modo de captura compatível?',
    detail:'O Resenhax será reiniciado. Se você estiver numa chamada, entre de novo depois.',
    buttons:['Reiniciar','Cancelar'],defaultId:1,cancelId:1
  })
  if(response!==0 || !owned(web))return
  try {
    if(captureCompatibility)fs.rmSync(captureModeFile,{force:true})
    else fs.writeFileSync(captureModeFile,'1')
    app.relaunch({args:normalArguments()})
    app.quit()
  }catch{
    dialog.showErrorBox('Captura compatível','Não foi possível salvar a preferência de captura.')
  }
}
function createTray() {
  tray=new Tray(icon)
  tray.setToolTip('Resenhax')
  tray.on('click',showWindow)
  tray.setContextMenu(Menu.buildFromTemplate([
    {label:'Abrir Resenhax',click:showWindow},
    {label:'Ocultar na bandeja',click:()=>win?.hide()},
    ...(process.platform==='win32'?[{
      label:captureCompatibility?'Desativar captura compatível…':'Ativar captura compatível…',
      click:changeCaptureCompatibility
    }]:[]),
    {type:'separator'},
    {label:'Sair do Resenhax',click:()=>app.quit()}
  ]))
}
if(!app.requestSingleInstanceLock())app.quit()
else {
  app.on('second-instance',showWindow)
  app.whenReady().then(async()=>{
    Menu.setApplicationMenu(null)
    if(updater.state().phase!=='disabled' && !runsFromStablePath){
      const exe=await newerInstalled(data,version)
      if(exe){app.relaunch({execPath:exe});app.quit();return}
      const fixed=await stableInstallation(data,process.execPath,version).catch(()=>null)
      if(fixed){app.relaunch({execPath:fixed,args:process.argv.slice(1)});app.quit();return}
    }
    registerSwitch()
    for(;;){
      try {await loadCommunity();break}
      catch(error){
        if(preview)throw error
        const certificate=/ERR_CERT_/.test(error.message)
        const result=await dialog.showMessageBox({
          type:'warning',title:'Resenhax',message:'Não foi possível acessar a Turma do Resenhax.',
          detail:certificate?'O certificado HTTPS do servidor não pôde ser validado.':'Confira sua conexão com a internet e tente novamente.',
          buttons:['Tentar novamente','Sair'],defaultId:0,cancelId:1
        })
        if(result.response!==0){app.quit();return}
      }
    }
    createTray()
    if(updater.state().phase!=='disabled'){
      if(runsFromStablePath)clearStableBackup(data).catch(()=>{})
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
  app.on('window-all-closed',()=>{if(tray)app.quit()})
  app.on('before-quit',()=>{
    quitting=true
    clearInterval(updateTimer)
    tray?.destroy()
    globalShortcut.unregisterAll()
    stopMouseListener()
  })
}

const { app, BrowserWindow, dialog, ipcMain, Menu, shell, desktopCapturer, globalShortcut, session } = require('electron')
const path = require('node:path')
const fs = require('node:fs')
const { pathToFileURL } = require('node:url')
const root = path.resolve(__dirname,'..')
const preview = process.env.BRASA_TEST_DIR && process.argv.includes('--user-data-dir='+process.env.BRASA_TEST_DIR) ? process.env.BRASA_TEST_DIR : ''
// Keep the existing database, server identity and Electron sessions on upgrade.
app.setPath('userData',preview ? path.resolve(preview) : path.join(app.getPath('appData'),'Brasa'))
app.setName('Resenhax')
const data = app.getPath('userData')
const preference = path.join(data,'servidor.txt')
const icon = path.join(__dirname,'brasa.png')
let win, proc, local, origin, radmin, closing = false, choosing=false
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
async function load(address) {
  const remote=serverInfo(address)
  const partition=remote?.pin?'persist:radmin-'+remote.pin:undefined
  if (remote?.pin) {
    radmin.vpnAddress()
    const ses=session.fromPartition(partition)
    ses.setCertificateVerifyProc(({hostname,certificate},done)=>{
      if (hostname!==remote.ip) return done(-2)
      done(radmin.matchesCertificate(certificate.data,hostname,remote.pin)?0:-2)
    })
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
  const target=origin+'/'+(remote?.hash || '')
  win=new BrowserWindow({width:1320,height:840,minWidth:890,minHeight:630,backgroundColor:'#17171d',
    icon,show:false,title:'Resenhax · '+(remote?.ip?'Radmin':remote?new URL(target).hostname:'Local'),
    webPreferences:{partition,preload:path.join(__dirname,'preload.cjs'),
      contextIsolation:true,nodeIntegration:false,sandbox:true,webSecurity:true,webviewTag:false,devTools:!app.isPackaged || !!preview}})
  setupSecurity()
  const current=win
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
      fs.writeFileSync(preference,'')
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
  previous?.destroy()
  if (remote && local) {
    await local.close()
    local=null
    proc?.stop()
    proc=null
  }
}
async function change(address) {
  if (choosing || typeof address !== 'string' || address.length>400) return false
  choosing=true
  try {
    const url=serverInfo(address)
    if (url?.pin) radmin.vpnAddress()
    const result=await dialog.showMessageBox(win,{type:'question',title:'Resenhax',buttons:['Cancelar','Conectar'],
      defaultId:0,cancelId:0,message:'Trocar de servidor?',detail:url ?
      'Aceite apenas convites de pessoas de confiança.\n\n'+url.origin+(url.pin?'\nRadmin VPN · Identidade '+url.pin.slice(0,12):'')+
      '\n\nAo trocar, a hospedagem neste PC será encerrada.' : 'Você voltará ao servidor local deste computador.'})
    if(result.response!==1)return false
    await load(address)
    fs.writeFileSync(preference,url?.address || '')
    return true
  } finally {choosing=false}
}
function setupSecurity(){
  const ses=win.webContents.session
  const consent=new Set()
  ses.setPermissionCheckHandler((web,perm,requestingOrigin)=>owned(web) && sameOrigin(requestingOrigin) &&
    ['media','display-capture','clipboard-sanitized-write'].includes(perm))
  ses.setPermissionRequestHandler(async(web,perm,allow,info)=>{
    if(!owned(web) || !sameOrigin(info.requestingUrl) || !info.isMainFrame) return allow(false)
    if(['clipboard-sanitized-write','display-capture'].includes(perm))return allow(true)
    if(perm!=='media' || !info.mediaTypes?.length) return allow(false)
    const source=origin
    const key=source+'/'+info.mediaTypes.join(',')
    if(consent.has(key))return allow(true)
    const types=info.mediaTypes.map(t=>t==='audio'?'microfone':'câmera').join(' e ')
    const result=await dialog.showMessageBox(win,{type:'question',buttons:['Cancelar','Permitir'],defaultId:0,cancelId:0,
      title:'Permissão de mídia',message:'Permitir acesso a ' + types + '?',detail:source+' solicita acesso nesta sessão do Resenhax.'})
    const ok=source===origin && owned(web) && result.response===1
    if(ok)consent.add(key)
    allow(ok)
  })
  ses.setDisplayMediaRequestHandler(async(request,respond)=>{
    if(!request.videoRequested || request.frame!==win.webContents.mainFrame || !sameOrigin(request.securityOrigin))return respond(null)
    try {
      const source=origin
      const screens=await desktopCapturer.getSources({ types:['screen'],thumbnailSize:{width:0,height:0} })
      const result=await dialog.showMessageBox(win,{type:'question',buttons:['Cancelar',...screens.map((_,i)=>'Tela '+(i+1))],
        defaultId:0,cancelId:0,message:'Compartilhar uma tela inteira?',detail:source+'\nTudo o que estiver visível na tela escolhida será transmitido, inclusive notificações. O áudio do computador ficará de fora.'})
      const chosen=screens[result.response-1]
      respond(chosen && source===origin?{video:chosen}:null)
    } catch {respond(null)}
  })
  if(!ses.listenerCount('will-download')) ses.on('will-download',event=>event.preventDefault())
  win.webContents.on('will-navigate',(e,url)=>{if(!sameOrigin(url))e.preventDefault()})
  win.webContents.on('will-redirect',(e,url)=>{if(!sameOrigin(url))e.preventDefault()})
  win.webContents.on('page-title-updated',e=>e.preventDefault())
  win.webContents.setWindowOpenHandler(({url})=>{
    try {
      const u=new URL(url)
      if (['https:','http:'].includes(u.protocol) && !u.username && !u.password && u.href.length<2000)
        dialog.showMessageBox(win,{buttons:['Cancelar','Abrir'],cancelId:0,defaultId:0,
          message:'Abrir no navegador?',detail:u.href}).then(result=>{ if(result.response===1)shell.openExternal(u.href) })
    } catch {}
    return {action:'deny'}
  })
}
function registerSwitch(){
  ipcMain.handle('select-server',(event,address)=>{
    if (owned(event.sender) && event.senderFrame===win.webContents.mainFrame)return change(address)
    return false
  })
}
if(!app.requestSingleInstanceLock())app.quit()
else {
  app.on('second-instance',()=>{if(win){win.restore();win.focus()}})
  app.whenReady().then(async()=>{
    Menu.setApplicationMenu(null)
    radmin=await import(pathToFileURL(path.join(root,'server/radmin.mjs')))
    registerSwitch()
    let address=''
    try {
      const saved=serverInfo(fs.readFileSync(preference,'utf8').trim())
      if(saved?.pin) radmin.vpnAddress()
      address=saved?.address || ''
    } catch {}
    await load(address)
    if(!preview) globalShortcut.register('CommandOrControl+Shift+M',()=>{
      if(win && !win.isDestroyed())win.webContents.send('mute')
    })
  }).catch(e=>{
    if(preview)console.error(e)
    else dialog.showErrorBox('Não foi possível abrir o Resenhax',e.message)
    app.quit()
  })
  app.on('window-all-closed',()=>app.quit())
  app.on('before-quit',ev=>{
    if(closing)return
    closing=true
    globalShortcut.unregisterAll()
    proc?.stop()
    if(local){ ev.preventDefault();local.close().finally(()=>app.quit()) }
  })
}

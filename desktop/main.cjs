const { app, BrowserWindow, dialog, ipcMain, Menu, shell, desktopCapturer, globalShortcut } = require('electron')
const path = require('node:path')
const fs = require('node:fs')
const { pathToFileURL } = require('node:url')
const root = path.resolve(__dirname,'..')
const preview = process.env.BRASA_TEST_DIR && process.argv.includes('--user-data-dir='+process.env.BRASA_TEST_DIR) ? process.env.BRASA_TEST_DIR : ''
if (preview) app.setPath('userData',path.resolve(preview))
app.setName('Brasa')
const data = app.getPath('userData')
const preference = path.join(data,'servidor.txt')
const icon = path.join(__dirname,'brasa.png')
let win, proc, local, origin, closing = false, choosing=false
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
      dialog.showErrorBox('Brasa','As chamadas não iniciaram. Confira se a pasta bin contém livekit-server.exe. O chat continua disponível.')
    }
    local=await serve({port:0, file:path.join(data,'brasa.sqlite'),dist:path.join(root,'dist'),media:proc?.media})
  }
  return local.origin
}
async function load(address) {
  let target = address ? validRemote(address).href : await startLocal()
  origin=new URL(target).origin
  win.setTitle('Brasa · ' + (address?new URL(target).hostname:'Local'))
  try { await win.loadURL(target) }
  catch(e) {
    if(!address) throw e
    dialog.showErrorBox('Brasa','Servidor indisponível. Vamos abrir o modo local. Para tentar de novo, use Trocar servidor.')
    fs.writeFileSync(preference,'')
    return load('')
  }
  if (address && local) {
    await local.close()
    local = null
    proc?.stop()
    proc = null
  }
}
async function change(address) {
  if (choosing || typeof address !== 'string' || address.length>400) return false
  choosing=true
  try {
    const url=address?validRemote(address):null
    const result=await dialog.showMessageBox(win,{type:'question',title:'Brasa',buttons:['Cancelar','Conectar'],
      defaultId:0,cancelId:0,message:'Trocar de servidor?',detail:url ?
      'Confira se você confia neste endereço antes de entrar.\n\n' + url.origin + '\n\nOs dados de cada servidor ficam separados.' :
      'Você voltará ao servidor local deste computador.'})
    if(result.response!==1)return false
    fs.writeFileSync(preference,url?.origin || '')
    await load(address)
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
      title:'Permissão de mídia',message:'Permitir acesso a ' + types + '?',detail:source+' solicita acesso nesta sessão do Brasa.'})
    const ok=source===origin && owned(web) && result.response===1
    if(ok)consent.add(key)
    allow(ok)
  })
  ses.setDisplayMediaRequestHandler(async(request,respond)=>{
    if(!request.videoRequested || request.frame!==win.webContents.mainFrame || !sameOrigin(request.securityOrigin))return respond(null)
    try {
      const source=origin
      const screens=await desktopCapturer.getSources({ types:['screen'],thumbnailSize:{width:0,height:0} })
      const result=await dialog.showMessageBox(win,{type:'question',buttons:['Cancelar',...screens.map((s,i)=>'Tela '+(i+1))],
        defaultId:0,cancelId:0,message:'Compartilhar uma tela inteira?',detail:source+'\nTudo o que estiver visível na tela escolhida será transmitido, inclusive notificações. O áudio do computador ficará de fora.'})
      const chosen=screens[result.response-1]
      respond(chosen && source===origin?{video:chosen}:null)
    } catch {respond(null)}
  })
  ses.on('will-download',event=>event.preventDefault())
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
    win=new BrowserWindow({width:1320,height:840,minWidth:890,minHeight:630,backgroundColor:'#17171d',
      icon,show:false,title:'Brasa',webPreferences:{preload:path.join(__dirname,'preload.cjs'),
        contextIsolation:true,nodeIntegration:false,sandbox:true,webSecurity:true,webviewTag:false,devTools:!app.isPackaged || !!preview}})
    setupSecurity()
    let address=''
    try { address=validRemote(fs.readFileSync(preference,'utf8').trim()).origin } catch {}
    await load(address)
    if(!preview) {
      win.show()
      globalShortcut.register('CommandOrControl+Shift+M',()=>{
        if(win && !win.isDestroyed())win.webContents.send('mute')
      })
      win.webContents.on('before-input-event',(event,input)=>{
        if(input.type==='keyDown' && input.control && input.shift && input.code==='KeyL' && !local)change('')
      })
    }
  }).catch(e=>{
    if(preview)console.error(e)
    else dialog.showErrorBox('Não foi possível abrir o Brasa',e.message)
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

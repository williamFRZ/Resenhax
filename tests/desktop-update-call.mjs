import assert from 'node:assert/strict'
import {mkdtemp} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {resolve} from 'node:path'
import {_electron} from 'playwright'
import {serve} from '../server/app.mjs'
import {localMedia} from '../server/media.mjs'
import {completeBirthday} from './birthday-fixture.mjs'

const data=await mkdtemp(resolve(tmpdir(),'resenhax-update-call-'))
const media=await localMedia(resolve('bin/livekit-server.exe'))
const site=await serve({port:0,file:':memory:',dist:resolve('dist'),media:media.media})
let app

async function launch(args=[]){
  const executablePath=process.env.BRASA_TEST_EXE
  app=await _electron.launch({executablePath,args:[...(executablePath?[]:['.']),'--user-data-dir='+data,'--use-fake-device-for-media-stream',...args],
    env:{...process.env,BRASA_TEST_DIR:data,BRASA_TEST_COMMUNITY:site.origin}})
  const page=await app.firstWindow()
  page.setDefaultTimeout(15000)
  return page
}

try{
  let page=await launch()
  await page.getByLabel('Apelido',{exact:true}).waitFor()
  await page.addInitScript(()=>{
    window.testPeerConnections=[]
    const PeerConnection=window.RTCPeerConnection
    window.RTCPeerConnection=class extends PeerConnection {
      constructor(...options){
        super(...options)
        window.testPeerConnections.push(this)
      }
    }
  })
  await page.reload()
  if(process.platform==='win32'){
    const policy=await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].webContents.getWebRTCIPHandlingPolicy())
    assert.equal(policy,'disable_non_proxied_udp')
    const localCandidates=await page.evaluate(async()=>{
      const peer=new RTCPeerConnection({iceServers:[]})
      try {
        peer.createDataChannel('probe')
        const candidates=[]
        await new Promise((resolve,reject)=>{
          const timeout=setTimeout(()=>reject(Error('A coleta ICE não terminou.')),5000)
          peer.onicecandidate=event=>{
            if(event.candidate)candidates.push(event.candidate.type)
            else {clearTimeout(timeout);resolve()}
          }
          peer.createOffer().then(offer=>peer.setLocalDescription(offer)).catch(error=>{
            clearTimeout(timeout)
            reject(error)
          })
        })
        return candidates
      }finally{peer.close()}
    })
    assert.ok(!localCandidates.includes('host'),'O Electron não deve anunciar candidatos da rede local.')
  }
  await app.evaluate(({ipcMain})=>ipcMain.on('update-call',(event,value)=>{
    if(event.senderFrame===event.sender.mainFrame)globalThis.lastUpdateCall=value
  }))
  await page.getByLabel('Apelido',{exact:true}).fill('Teste update')
  await page.evaluate(()=>localStorage.setItem('resenhax-new-year-2027:1','yes'))
  await page.getByRole('button',{name:'Entrar',exact:true}).click()
  await completeBirthday(page)
  await page.locator('.channel').filter({hasText:'Fogueira'}).click()
  if(process.platform==='win32'){
    await page.waitForFunction(async()=>{
      for(const peer of window.testPeerConnections){
        if(peer.connectionState!=='connected')continue
        const stats=await peer.getStats()
        for(const item of stats.values()){
          if(item.type!=='transport' || !item.selectedCandidatePairId)continue
          const pair=stats.get(item.selectedCandidatePairId)
          if(stats.get(pair.remoteCandidateId)?.protocol==='tcp')return true
        }
      }
      return false
    })
    console.log('A chamada estabeleceu conexão de mídia ICE/TCP.')
  }
  await page.getByRole('button',{name:'Silenciar microfone',exact:true}).click()
  await page.getByRole('button',{name:'Ativar microfone',exact:true}).waitFor()
  const saved=await app.evaluate(()=>globalThis.lastUpdateCall)
  assert.deepEqual(saved,{member:1,channel:4,mic:false,deaf:false})
  await app.close()

  // Relaunch with the same argument the installer passes to the new executable.
  const marker='--resenhax-update-call='+Buffer.from(JSON.stringify(saved)).toString('base64url')
  page=await launch([marker])
  await page.locator('.call-view').getByRole('button',{name:'Ativar microfone',exact:true}).waitFor()
  assert.equal(await page.locator('.top-channel').innerText(),'Fogueira')
  assert.equal(await page.evaluate(()=>window.brasa.takeUpdateCall(1)),null)
  await page.getByRole('button',{name:'Sair da chamada',exact:true}).click()
  await page.reload()
  await page.locator('.account').waitFor()
  assert.equal(await page.locator('.call-view').count(),0)
  await app.close()

  page=await launch()
  await page.locator('.account').waitFor()
  assert.equal(await page.locator('.call-view').count(),0)
  console.log('Retorno à call após atualização conferido com o microfone mutado. Uma abertura normal não reconecta à call.')
}finally{
  await app?.close().catch(()=>{})
  await site.close()
  await media.stop()
}

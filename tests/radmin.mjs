import { _electron as electron } from 'playwright'
import { resolve } from 'node:path'
import { mkdir, mkdtemp, readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { vpnAddress, parseInvite } from '../server/radmin.mjs'

const ip=vpnAddress()
const out=resolve('test-results')
await mkdir(out,{recursive:true})
const binary=process.env.BRASA_TEST_EXE
const clients=[]
const button=(page,name)=>page.getByRole('button',{name,exact:true}).first()
const click=(page,name)=>button(page,name).click()
async function start(dir) {
  const data=dir || await mkdtemp(resolve(out,'vpn-'))
  const instance=await electron.launch({
    executablePath:binary || undefined,
    args:[...(binary?[]:['.']),'--user-data-dir='+data,'--use-fake-device-for-media-stream'],
    env:{...process.env,BRASA_TEST_DIR:data},timeout:25000
  })
  clients.push(instance)
  await instance.evaluate(({dialog,app})=>{
    if(!app.commandLine.hasSwitch('use-fake-device-for-media-stream')) throw new Error('Dispositivos simulados ausentes')
    dialog.showMessageBox=async(_win,options)=>({response:options.title==='Permissão de mídia' || options.message==='Trocar de servidor?'?1:0})
  })
  const page=await instance.firstWindow({timeout:15000})
  page.setDefaultTimeout(14000)
  return {instance,data,page}
}
async function signup(p,name) {
  await p.fill('[name=name]',name)
  await p.locator('form .primary').click()
  await p.locator('.account').waitFor()
}
async function call(p) {
  p.on('console',msg=>{
    if(msg.type()==='error') console.log(msg.text().replace(/access_token=\S+/g,'...').replaceAll(ip,'vpn').slice(0,125))
  })
  await p.evaluate(()=>{
    window.pcs=[]
    const RTC=window.RTCPeerConnection
    window.RTCPeerConnection=class extends RTC{constructor(...args){super(...args);window.pcs.push(this)}}
    // Synthetic moving pattern. Never invoke the native desktop picker or capture a monitor.
    MediaDevices.prototype.getDisplayMedia=async()=>{
      const c=document.createElement('canvas')
      c.width=640; c.height=360
      const ctx=c.getContext('2d')
      let i=0
      const paint=()=>{ctx.fillStyle='#284B71';ctx.fillRect(0,0,640,360)
        ctx.fillStyle='#ffffff';ctx.fillRect(i++%640,20,40,100)}
      paint()
      const interval=setInterval(paint,70)
      const stream=c.captureStream(15)
      const track=stream.getVideoTracks()[0]
      const stop=track.stop.bind(track)
      track.stop=()=>{clearInterval(interval);stop()}
      return stream
    }
  })
  await p.locator('.channel').filter({hasText:'Fogueira'}).click()
  await click(p,'Ativar microfone')
  await p.getByRole('dialog',{name:'Permissão de mídia'}).getByRole('button',{name:'Permitir'}).click()
  await button(p,'Silenciar microfone').waitFor()
}
async function incoming(p,kind) {
  await p.waitForFunction(async k=>{
    for(const c of window.pcs) {
      const stats=await c.getStats()
      for(const r of stats.values()) {
        if(r.type==='inbound-rtp' && r.kind===k && (k==='audio'?r.packetsReceived>5:r.framesDecoded>3))return true
      }
    }
    return false
  },kind,{timeout:20000})
}
try {
  const host=await start(), a=host.page
  await click(a,'Hospedar neste PC')
  await a.getByLabel('Nome do servidor').fill('Resenha da VPN')
  await click(a,'Continuar')
  await signup(a,'anfitriao')
  await click(a,'Hospedar via Radmin')
  await Promise.race([button(a,'Gerar convite Radmin').waitFor(),a.locator('dialog .error').waitFor().then(async()=>{
    throw new Error(await a.locator('dialog .error').innerText())
  })])
  await click(a,'Gerar convite Radmin')
  const invite=await a.getByLabel('Convite',{exact:true}).inputValue()
  assert.equal(parseInvite(invite).ip,ip)
  console.log('Anfitrião e convite na interface Radmin OK')
  const guest=await start(), first=guest.page
  await first.locator('.login-form').waitFor()
  await first.getByRole('list',{name:'Anfitriões online no Radmin'}).getByText('anfitriao',{exact:true}).waitFor()
  // A wrong pin must fail without replacing the open local window.
  const parsed=parseInvite(invite)
  const invalid=invite.replace(parsed.pin,'a'.repeat(64))
  const rejected=first.evaluate(async text=>{
    try { await window.brasa.change(text); return false } catch { return true }
  },invalid)
  await first.getByRole('dialog',{name:'Trocar de servidor?'}).getByRole('button',{name:'Conectar'}).click()
  assert.equal(await rejected,true)
  console.log('Identidade divergente rejeitada antes do cadastro OK')
  await click(first,'Entrar como cliente')
  await first.getByText('Buscar pelo IP do anfitrião',{exact:true}).click()
  await first.getByLabel('IP do anfitrião no Radmin').fill(ip)
  const loaded=guest.instance.waitForEvent('window',{timeout:12000})
  await first.getByRole('button',{name:'Buscar',exact:true}).click()
  await first.getByRole('button',{name:/Resenha da VPN/}).click()
  await first.getByRole('dialog',{name:'Trocar de servidor?'}).getByRole('button',{name:'Conectar'}).click()
  const b=await loaded
  b.setDefaultTimeout(16000)
  await b.locator('[name=name]').waitFor()
  assert.equal(await b.evaluate(()=>window.isSecureContext),true)
  assert.equal(new URL(b.url()).origin,parseInvite(invite).origin)
  assert.equal(await readFile(resolve(guest.data,'servidor.txt'),'utf8'),parseInvite(invite).address)
  await b.fill('[name=name]','visitante')
  await click(b,'Entrar')
  await b.getByText('Aguardando aprovação…',{exact:true}).waitFor()
  await a.getByText('visitante',{exact:true}).waitFor()
  await click(a,'Aprovar')
  await b.locator('.account').waitFor()
  assert.equal(await b.locator('.cover').innerText(),'Resenha da VPN')
  await click(a,'Fechar')
  await click(b,'Mostrar membros')
  await b.locator('.heading').filter({hasText:'Online — 2'}).waitFor()
  await click(b,'Ocultar membros')
  const forbidden=await b.evaluate(async()=> (await fetch('/api/radmin',{method:'POST',headers:{'Content-Type':'application/json'},body:'{"enabled":false}'})).status)
  assert.equal(forbidden,403)
  await b.fill('textarea','Teste VPN')
  await b.locator('textarea').press('Enter')
  await a.getByText('Teste VPN',{exact:true}).waitFor()
  await guest.instance.evaluate(({ipcMain})=>{
    ipcMain.removeHandler('vpn-discover')
    ipcMain.handle('vpn-discover',()=>[{title:'Outro servidor',hostName:'Outro anfitrião',ip:'26.1.2.4',
      address:'wecall://26.1.2.4:4391/'+'c'.repeat(64)}])
  })
  await click(b,'Ver hosts')
  await b.getByRole('dialog',{name:'Ver hosts'}).getByRole('button',{name:/Outro servidor/}).click()
  const switching=b.getByRole('dialog',{name:'Trocar de servidor?'})
  await switching.getByText(/26\.1\.2\.4/).waitFor()
  await switching.getByRole('button',{name:'Cancelar',exact:true}).click()
  await b.getByRole('dialog',{name:'Ver hosts'}).getByRole('button',{name:'Fechar',exact:true}).click()
  console.log('HTTPS, cadastro, bloqueio do controle remoto, presença e chat OK')
  await call(a)
  const list=b.getByRole('list',{name:'Participantes de Fogueira'})
  await list.getByRole('button',{name:/anfitriao$/}).locator('.avatar img').waitFor()
  await call(b)
  await list.getByRole('button',{name:/visitante$/}).waitFor()
  await Promise.all([incoming(a,'audio'),incoming(b,'audio')])
  console.log('Pacotes de áudio recebidos nos dois sentidos OK')
  for(const [p,q] of [[a,b],[b,a]]) {
    await click(p,'Compartilhar tela')
    await button(p,'Parar de compartilhar').waitFor()
    await incoming(q,'video')
    await q.waitForFunction(()=>document.querySelector('.share video')?.videoWidth>0)
    await click(p,'Parar de compartilhar')
    await q.locator('.share').waitFor({state:'detached'})
  }
  console.log('Tela sintética transmitida, decodificada e interrompida nos dois sentidos OK')
  for (const p of [a,b]) await click(p,'Sair da chamada')
  b.removeAllListeners('console')
  await guest.instance.close()
  const again=await start(guest.data)
  const returning=again.instance.waitForEvent('window',{timeout:12000})
  await again.page.getByLabel('Pessoas online no Radmin').getByText('anfitriao',{exact:true}).waitFor()
  const returned=await returning
  await returned.locator('.account').waitFor()
  await returned.getByText('Teste VPN',{exact:true}).waitFor()
  await click(a,'Convidar amigos')
  await click(a,'Parar hospedagem')
  await button(a,'Hospedar via Radmin').waitFor()
  await returned.locator('.reconnect').waitFor()
  console.log('Presença na abertura, retorno automático sem convite e encerramento pelo anfitrião OK')
} finally { for (const instance of clients.reverse()) await instance.close().catch(()=>{}) }

import { chromium } from '@playwright/test'
import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import { mkdir } from 'node:fs/promises'
import { serve } from '../server/app.mjs'
import { localMedia } from '../server/media.mjs'

const out = resolve('test-results')
await mkdir(out,{recursive:true})
const proc = await localMedia(process.env.LIVEKIT_BIN || resolve('bin/livekit-server.exe'))
const server = await serve({ file:':memory:', port:0, dist:resolve('dist'), media:proc.media })
let browser, a,b
const errors=[]
async function page(){
  const ctx=await browser.newContext({viewport:{width:1320,height:820}, locale:'pt-BR',permissions:['microphone','camera']})
  const p=await ctx.newPage()
  p.setDefaultTimeout(7000)
  p.on('console',msg=>{if(['warning','error'].includes(msg.type()))console.log(msg.text().replace(/access_token=[^&\s]+/g,'access_token=...').slice(0,220))})
  p.on('pageerror',e=>{errors.push(e.message);console.error(e.message)})
  await p.goto(server.origin)
  await p.locator('.login-form').waitFor()
  return p
}
const btn=(p,name)=>p.getByRole('button',{name,exact:true}).first()
const click=(p,name)=>btn(p,name).click()
const shot=async(p,name)=>{
  await p.evaluate(()=>document.fonts.ready)
  await p.waitForTimeout(180)
  await p.screenshot({path:resolve(out,name+'.png')})
}
async function signup(p,username,code){
  if(code) await click(p,'Criar conta')
  await p.fill('[name=username]',username)
  await p.fill('[name=password]','somente-para-teste')
  if(code){
    await p.fill('[name=invite]',code)
    await click(p,'Alterar foto de perfil')
    await click(p,'Keitwo')
    await click(p,'Usar esta foto')
  }
  await p.locator('form [type=submit],form .primary').first().click()
  await p.locator('.account').waitFor()
}
async function send(p,text){
  await p.locator('textarea').fill(text)
  assert.equal(await p.locator('textarea').inputValue(),text)
  await p.locator('textarea').press('Enter')
  await p.getByText(text,{exact:true}).first().waitFor()
}
async function videoFrames(p){
  await p.waitForFunction(async()=>{
    for(const c of window.peersForTest){
      const s=await c.getStats()
      let a=false,v=false
      s.forEach(r=>{if(r.type==='inbound-rtp'){
        if(r.kind==='audio' && r.packetsReceived>3)a=true
        if(r.kind==='video' && r.framesDecoded>2)v=true
      }})
      if(a && v)return true
    }
    return false
  },null,{timeout:16000})
}
try {
  browser=await chromium.launch({headless:true,executablePath:process.env.BRASA_TEST_CHROME || undefined,
    args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream','--autoplay-policy=no-user-gesture-required']})
  const register=async p=>p.evaluate(()=>{
    window.peersForTest=[]
    const Original=window.RTCPeerConnection
    window.RTCPeerConnection=class extends Original{constructor(...args){super(...args);window.peersForTest.push(this)}}
  })
  a=await page()
  await shot(a,'inicio')
  await signup(a,'luna')
  await shot(a,'vazio')
  await click(a,'Convidar amigos')
  await click(a,'Gerar código')
  const code=await a.getByLabel('Convite',{exact:true}).inputValue()
  await click(a,'Fechar')
  b=await page()
  await signup(b,'caio',code)
  await b.locator('.heading').filter({hasText:'Online — 2'}).waitFor()
  await send(a,'Quem fecha uma partida hoje?')
  await b.getByText('Quem fecha uma partida hoje?').waitFor()
  await send(b,'Bora! Já tô abrindo o jogo 🎮')
  await a.locator('.message').last().filter({hasText:'Bora!'}).waitFor()
  await a.locator('.message').last().hover()
  await a.locator('.message').last().getByLabel('Reagir').click()
  await click(a,'🔥')
  await b.locator('.reacts').waitFor()
  await a.locator('dialog').waitFor({state:'detached'})
  await send(a,'Me chama na Fogueira quando entrar.')
  await shot(a,'sala')
  console.log('Cadastro, convite, presença, texto e reação OK')
  await click(a,'Editar perfil')
  await click(a,'Alterar foto de perfil')
  await a.getByLabel('Enviar foto').setInputFiles('public/acampamento.png')
  await a.locator('canvas').waitFor()
  await a.locator('input[type=range]').press('ArrowRight')
  await shot(a,'recorte')
  await click(a,'Usar esta foto')
  await a.locator('input[name=name]').fill('Luna')
  await a.locator('input[name=bio]').fill('No lobby')
  await click(a,'Salvar alterações')
  await b.locator('.message img[src*="v=1"]').first().waitFor()
  await b.waitForFunction(()=>document.querySelector('.message img')?.naturalWidth===256)
  await a.reload()
  await a.locator('.account img').waitFor()
  console.log('Foto JPEG, recorte, persistência e atualização remota OK')
  await register(a); await register(b)
  for (const p of [a,b]) {
    await p.locator('.channel').filter({hasText:'Fogueira'}).click()
    await btn(p,'Ativar microfone').waitFor({timeout:18000})
    await click(p,'Ativar microfone')
    await btn(p,'Silenciar microfone').waitFor()
    await click(p,'Ativar câmera')
    await btn(p,'Desligar câmera').waitFor()
  }
  await Promise.all([videoFrames(a),videoFrames(b)])
  for(const p of [a,b]) await p.waitForFunction(()=>[...document.querySelectorAll('video')].filter(v=>v.currentTime>0.25 && v.videoWidth>10).length===2 && [...document.querySelectorAll('audio')].some(t=>!t.paused && !t.muted && t.currentTime>0.25))
  await shot(a,'chamada')
  for(const p of [a,b]) await click(p,'Desligar câmera')
  await a.waitForFunction(()=>document.querySelectorAll('.tile video').length===0)
  await shot(a,'voz')
  console.log('Dois clientes com áudio RTP e vídeo decodificado em ambas as direções OK')
  await click(a,'Silenciar áudio')
  await btn(a,'Ouvir chamada').waitFor()
  await btn(a,'Ativar microfone').waitFor()
  await click(a,'Sair da chamada')
  await click(b,'Sair da chamada')
  await a.getByLabel('Buscar no canal').fill('partida')
  await a.locator('.message').first().waitFor()
  await a.waitForTimeout(450)
  assert.equal(await a.locator('.message').count(),1)
  await a.getByLabel('Buscar no canal').fill('')
  await a.locator('.message').nth(2).waitFor()
  await a.locator('.message').nth(2).hover()
  await a.locator('.message').nth(2).getByLabel('Editar').click()
  await a.getByLabel('Editar mensagem').fill('Já entrei!')
  await click(a,'Salvar edição')
  await b.getByText('Já entrei!').waitFor()
  await a.locator('.message').nth(2).hover()
  await a.locator('.message').nth(2).getByLabel('Excluir').click()
  await click(a,'Excluir mensagem')
  await b.locator('.message').nth(2).waitFor({state:'detached'})
  await click(a,'Novo canal de texto')
  await a.locator('[name=label]').fill('teste de canal')
  await click(a,'Criar canal')
  await b.locator('.channel').filter({hasText:'teste-de-canal'}).waitFor()
  await click(a,'Editar perfil')
  await click(a,'Sair da conta')
  await a.getByRole('heading',{name:'Boas-vindas de volta'}).waitFor()
  await a.fill('[name=username]','luna')
  await a.fill('[name=password]','somente-para-teste')
  await a.locator('form .primary').click()
  await a.locator('.account img').waitFor()
  await a.setViewportSize({width:980,height:640})
  await shot(a,'compacto')
  assert.deepEqual(errors,[])
  console.log('Silenciar, busca, edição, exclusão, criação de canal e novo login OK')
} catch(e) {
  for (const [i,p] of [a,b].entries()) if(p)await shot(p,'erro'+i).catch(()=>{})
  throw e
} finally { await browser?.close(); await server.close(); proc.stop() }

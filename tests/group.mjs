import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import { mkdir } from 'node:fs/promises'
import { serve } from '../server/app.mjs'
import { localMedia } from '../server/media.mjs'

const group=['Luna','Caio','Leo','Bia','Rafa','Gui','Maya','Dani','Tom','Theo']
const out=resolve('test-results')
await mkdir(out,{recursive:true})
const proc=await localMedia(process.env.LIVEKIT_BIN || resolve('bin/livekit-server.exe'))
const server=await serve({port:0,file:':memory:',dist:resolve('dist'),media:proc.media})
const url=server.origin
let browser
const pages=[]
let admin=''
async function post(route,data){
  const res=await fetch(url+'/api/'+route,{method:'POST',headers:{
    'Content-Type':'application/json',Origin:url,Cookie:route==='invite'?admin:''
  },body:JSON.stringify(data)})
  const json=await res.json()
  assert.equal(res.status,200,json.error)
  if(route==='invite')return json.code
  return res.headers.get('set-cookie').split(';')[0]
}
const sample = p=>p.evaluate(async()=>{
  const tracks=new Map()
  for(const peer of window.testPeers) {
    const stats=await peer.getStats()
    stats.forEach(r=>{
      if(r.type==='inbound-rtp' && r.kind==='audio' && r.packetsReceived>0)tracks.set(r.ssrc,r.packetsReceived)
    })
  }
  return { streams:tracks.size, playing:[...document.querySelectorAll('audio')].filter(a=>!a.paused && a.currentTime>0 && !a.muted).length,
    packets:[...tracks.values()].reduce((a,b)=>a+b,0), users:document.querySelectorAll('.tile').length }
})
try{
  browser=await chromium.launch({headless:true,executablePath:process.env.BRASA_TEST_CHROME || undefined,
    args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream','--autoplay-policy=no-user-gesture-required','--disable-background-timer-throttling','--disable-renderer-backgrounding']})
  for(const [i,name] of group.entries()){
    const invite=i?await post('invite',{}):''
    const cookie=await post('register',{name,username:'jogador'+i,avatar:i%9,password:'senha-para-teste',invite})
    if(!i)admin=cookie
    const context=await browser.newContext({viewport:{width:1320,height:820},permissions:['microphone','camera']})
    await context.addCookies([{name:'brasa',value:cookie.split('=')[1],url,httpOnly:true,sameSite:'Strict'}])
    const p=await context.newPage()
    pages.push(p)
    await p.addInitScript(()=>{
      window.testPeers=[]
      const Original=window.RTCPeerConnection
      window.RTCPeerConnection=class extends Original{constructor(...args){super(...args);window.testPeers.push(this)}}
    })
    p.setDefaultTimeout(18000)
    await p.goto(url)
    await p.locator('.channel').filter({hasText:'Fogueira'}).click()
    await p.getByLabel('Ativar microfone').click()
    await p.getByLabel('Silenciar microfone').waitFor()
    console.log('Conectados',i+1)
  }
  const first=pages[0]
  await first.getByLabel('Ampliar chamada').click()
  let samples
  for(let i=0;i<15;i++){
    await first.waitForTimeout(1000)
    samples=await Promise.all(pages.map(sample))
    if(samples.every(x=>x.playing===9 && x.streams===9 && x.users===10))break
  }
  console.log('Recepção nos dez clientes',samples)
  await first.screenshot({path:resolve(out,'dez-pessoas.png')})
  assert.ok(samples.every(x=>x.playing===9 && x.streams===9 && x.users===10))
  await first.getByLabel('Ativar câmera').click()
  await first.getByLabel('Desligar câmera').waitFor()
  await first.getByLabel('Desligar câmera').waitFor()
  const visible=await first.locator('.tiles').evaluate(x=>x.scrollHeight<=x.clientHeight+2)
  assert.equal(visible,true,'A grade tem rolagem inesperada')
  const watches=await Promise.allSettled(pages.slice(1).map(p=>p.waitForFunction(()=>document.querySelector('video')?.currentTime>0.2)))
  for (const [i,result] of watches.entries()) {
    if (result.status==='fulfilled')continue
    console.log('Vídeo com problema',i+2, await pages[i+1].evaluate(async()=>{
      const v=document.querySelector('video'), stats=[]
      for(const peer of window.testPeers) (await peer.getStats()).forEach(r=>{
        if(r.type==='inbound-rtp' && r.kind==='video')stats.push([r.packetsReceived,r.framesDecoded])
      })
      return [!!v,v?.currentTime,v?.paused,v?.videoWidth,document.visibilityState,stats,v?.getBoundingClientRect().y]
    }))
    await pages[i+1].screenshot({path:resolve(out,'remoto'+i+'.png')})
  }
  assert.ok(watches.every(r=>r.status==='fulfilled'))
  const end=await Promise.all(pages.map(sample))
  assert.ok(end.every((s,i)=>s.packets>samples[i].packets && s.playing===9))
  console.log('10/10 com 9 áudios remotos e 9/9 recebendo o vídeo de um participante.')
} finally{await browser?.close();await server.close();proc.stop()}

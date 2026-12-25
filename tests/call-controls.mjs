import {chromium} from 'playwright'
import assert from 'node:assert/strict'
import {serve} from '../server/app.mjs'
import {localMedia} from '../server/media.mjs'
import {resolve} from 'node:path'
const media=await localMedia(resolve('bin/livekit-server.exe'))
const server=await serve({port:0,file:':memory:',dist:resolve('dist'),media:media.media})
const browser=await chromium.launch({headless:true,executablePath:process.env.BRASA_TEST_CHROME,args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream','--autoplay-policy=no-user-gesture-required']})
try{
 const a=await browser.newPage(),b=await browser.newPage()
 for(const [p,n] of [[a,'Amigo A'],[b,'Amigo B']]){
  p.setDefaultTimeout(20000)
  await p.addInitScript(()=>{
    window.denoise={nodes:0,errors:0}
    window.pitch={nodes:0,errors:0}
    const Original=AudioWorkletNode
    window.AudioWorkletNode=class extends Original {
      constructor(context,name,options){
        super(context,name,options)
        if(name.endsWith('/rnnoise')){
          window.denoise.nodes++
          this.addEventListener('processorerror',()=>window.denoise.errors++)
        }
        if(name==='resenhax-chipmunk'){
          window.pitch.nodes++
          this.addEventListener('processorerror',()=>window.pitch.errors++)
        }
      }
    }
  })
  await p.goto(server.origin);await p.getByLabel('Apelido',{exact:true}).fill(n);assert.equal(await p.locator('input[type=password]').count(),0);await p.getByRole('button',{name:'Entrar',exact:true}).click();await p.locator('.account').waitFor()
 }
 await a.getByRole('button',{name:'Mostrar membros',exact:true}).click()
 await a.getByText('Online — 2',{exact:true}).waitFor()
 await a.getByRole('button',{name:'Ocultar membros',exact:true}).click()
 const draft=a.getByRole('textbox',{name:'Enviar mensagem'})
 await draft.fill('rascunho preservado')
 await draft.evaluate(node=>{
  const canvas=document.createElement('canvas');canvas.width=32;canvas.height=32
  const base64=canvas.toDataURL().split(',')[1]
  const bytes=Uint8Array.from(atob(base64),value=>value.charCodeAt(0))
  const data=new DataTransfer()
  data.items.add(new File([bytes],'captura.png',{type:'image/png'}))
  node.dispatchEvent(new ClipboardEvent('paste',{clipboardData:data,bubbles:true,cancelable:true}))
 })
 await a.getByRole('img',{name:'Imagem colada'}).waitFor()
 await a.getByRole('button',{name:'Enviar imagem',exact:true}).click()
 await b.getByRole('img',{name:'Imagem enviada'}).waitFor()
 assert.equal(await draft.inputValue(),'rascunho preservado')
 await a.evaluate(async()=>{
 const canvas=document.createElement('canvas');canvas.width=192;canvas.height=192
 const image=canvas.toDataURL('image/png')
 const res=await fetch('/api/stickers/save',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({slot:0,image})})
 const item=await res.json()
 await fetch('/api/message',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({channel:1,sticker:item.id})})
 })
 await b.locator('.message').last().hover();await b.getByLabel('Salvar figurinha').click()
 const rows=await b.evaluate(async()=>await(await fetch('/api/stickers')).json());assert.equal(rows.length,1)
 for(const p of [a,b]){
  await p.locator('.channel').filter({hasText:'Fogueira'}).click();await p.getByLabel('Ativar microfone',{exact:true}).click();await p.getByLabel('Silenciar microfone',{exact:true}).waitFor()
  await p.waitForFunction(()=>window.denoise.nodes>0)
 }
 await a.getByLabel('Ampliar chamada',{exact:true}).click()
 await a.getByRole('button',{name:'geral',exact:true}).click()
 await draft.waitFor()
 assert.equal(await draft.inputValue(),'rascunho preservado')
 assert.equal(await a.locator('.tile').count(),0)
 assert.ok(await a.locator('.call-dock').evaluate(node=>node.offsetHeight<100))
 await a.waitForFunction(()=>[...document.querySelectorAll('audio')].some(el=>!el.paused && el.currentTime>0))
 await a.locator('.return-call').click()
 await a.getByLabel('Volume de Amigo B',{exact:true}).fill('35')
 await a.waitForFunction(()=>[...document.querySelectorAll('audio')].some(el=>Math.abs(el.volume-.35)<.01))
 await a.getByRole('button',{name:'Mutar usuário'}).click()
 await a.waitForFunction(()=>[...document.querySelectorAll('audio')].some(el=>el.muted))
 await a.getByLabel('Configurações de áudio').click()
 const reduction=a.getByLabel('Supressão avançada de ruído',{exact:true})
 await reduction.uncheck()
 await reduction.check()
 await a.waitForFunction(()=>window.denoise.nodes>=2)
 await a.getByLabel('Efeito de voz').selectOption('robot')
 await a.waitForFunction(()=>document.querySelector('select')?.value==='robot')
 await a.getByLabel('Efeito de voz').selectOption({label:'Voz de esquilo'})
 await a.waitForFunction(()=>window.pitch.nodes===1 && window.denoise.nodes>=4)
 await a.getByRole('button',{name:'Fechar',exact:true}).click()
 await a.getByLabel('Silenciar microfone',{exact:true}).click()
 await a.getByLabel('Ativar microfone',{exact:true}).click()
 await a.waitForFunction(()=>window.pitch.nodes===2)
 assert.equal(await a.evaluate(()=>window.pitch.errors),0)
 await a.evaluate(()=>{
  const canvas=document.createElement('canvas');canvas.width=960;canvas.height=540
  const ctx=canvas.getContext('2d');let count=0
  const timer=setInterval(()=>{ctx.fillStyle=count++%2?'#1c829a':'#62aa73';ctx.fillRect(0,0,960,540)},100)
  navigator.mediaDevices.getDisplayMedia=async()=>{const stream=canvas.captureStream(10);stream.getVideoTracks()[0].addEventListener('ended',()=>clearInterval(timer));return stream}
 })
 await a.getByLabel('Compartilhar tela',{exact:true}).click()
 await a.getByLabel('Parar de compartilhar',{exact:true}).waitFor()
 console.log('Tela sintética publicada.')
 await b.locator('.share video').waitFor()
 await b.waitForFunction(()=>document.querySelector('.share video')?.videoWidth>0)
 const aspect=await b.locator('.share').evaluate(el=>{const r=el.getBoundingClientRect();return r.width/r.height})
 assert.ok(Math.abs(aspect-16/9)<.03,'Proporção da tela recebida: '+aspect)
 await b.getByLabel('Ampliar chamada',{exact:true}).click()
 const expandedAspect=await b.locator('.share').evaluate(el=>{const r=el.getBoundingClientRect();return r.width/r.height})
 assert.ok(Math.abs(expandedAspect-16/9)<.03,'Proporção na chamada ampliada: '+expandedAspect)
 await b.getByLabel('Tela cheia',{exact:true}).click()
 await b.waitForFunction(()=>!!document.fullscreenElement)
 await b.getByLabel('Sair da tela cheia',{exact:true}).click()
 await b.waitForFunction(()=>!document.fullscreenElement)
 await b.getByLabel('Ocultar tela',{exact:true}).click()
 assert.equal(await b.locator('.share').count(),0)
 await b.getByRole('button',{name:'Mostrar tela de Amigo A'}).click()
 await b.locator('.share').waitFor()
 await b.waitForFunction(()=>document.querySelector('.share video')?.videoWidth>0)
 await b.screenshot({path:'test-results/controles-transmissao.png'})
 await a.getByLabel('Parar de compartilhar',{exact:true}).click()
 console.log('Proporção, tela cheia e ocultar transmissão verificados.')
 await b.close();await a.getByRole('button',{name:'geral',exact:true}).click()
 await a.getByRole('button',{name:'Mostrar membros',exact:true}).click()
 await a.getByText('Online — 1',{exact:true}).waitFor()
 assert.equal(await a.getByText('Offline',{exact:false}).count(),0)
 assert.equal(await a.evaluate(()=>window.denoise.errors),0)
 console.log('Entrada sem senha, presença online, salvar figurinha, volume e mute verificados em dois clientes.')
}catch(error){console.error('Falha no teste de controles:',error.message);throw error}finally{await browser.close();await server.close();media.stop()}


import {chromium} from 'playwright'
import assert from 'node:assert/strict'
import {serve} from '../server/app.mjs'
import {localMedia} from '../server/media.mjs'
import {resolve} from 'node:path'
import {readFile} from 'node:fs/promises'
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
    window.audioSinks=[]
    HTMLMediaElement.prototype.setSinkId=async function(id){window.audioSinks.push(id)}
    window.audioGains=[]
    const setTarget=AudioParam.prototype.setTargetAtTime
    AudioParam.prototype.setTargetAtTime=function(value,...args){
      window.audioGains.push(value)
      return setTarget.call(this,value,...args)
    }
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
 await a.getByRole('textbox',{name:'Enviar mensagem'}).press('Enter')
 await b.getByRole('img',{name:'Imagem enviada'}).waitFor()
 await b.evaluate(()=>{
  navigator.clipboard.write=async ([item])=>{
    const png=await item.getType('image/png')
    const bitmap=await createImageBitmap(png)
    window.copiedImage=[png.type,bitmap.width,bitmap.height]
    bitmap.close()
  }
 })
 await b.locator('.message').last().hover()
 await b.getByLabel('Copiar imagem',{exact:true}).click()
 await b.getByText('Imagem copiada.',{exact:true}).waitFor()
 assert.deepEqual(await b.evaluate(()=>window.copiedImage),['image/png',32,32])
 assert.equal(await draft.inputValue(),'rascunho preservado')
 const tray=a.getByRole('button',{name:'Opções da mensagem'})
 await tray.hover()
 await a.getByRole('button',{name:'Inserir emoji',exact:true}).waitFor()
 await a.getByRole('button',{name:'Criar enquete',exact:true}).waitFor()
 const choosingFile=a.waitForEvent('filechooser')
 await a.getByRole('button',{name:'Enviar documento',exact:true}).click()
 await (await choosingFile).setFiles({name:'Guia.txt',mimeType:'text/plain',buffer:Buffer.from('Arquivo de teste')})
 const download=b.waitForEvent('download')
 await b.getByRole('link',{name:/Guia\.txt/}).click()
 assert.equal(await readFile(await (await download).path(),'utf8'),'Arquivo de teste')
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
  await p.locator('.channel').filter({hasText:'Fogueira'}).click()
  await p.getByLabel('Silenciar microfone',{exact:true}).waitFor()
  await p.waitForFunction(()=>window.denoise.nodes>0)
 }
 assert.equal(await a.getByLabel('Ampliar chamada',{exact:true}).count(),0)
 await a.getByRole('button',{name:'geral',exact:true}).click()
 await draft.waitFor()
 assert.equal(await draft.inputValue(),'rascunho preservado')
 assert.equal(await a.locator('.tile').count(),0)
 assert.ok(await a.locator('.call-dock').evaluate(node=>node.offsetHeight<100))
 await a.waitForFunction(()=>[...document.querySelectorAll('audio')].some(el=>!el.paused && el.currentTime>0))
 await a.locator('.return-call').click()
 await a.getByLabel('Volume de Amigo B',{exact:true}).fill('200')
 await a.waitForFunction(()=>window.audioGains.at(-1)===2)
 await a.getByRole('button',{name:'Mutar usuário'}).click()
 await a.waitForFunction(()=>window.audioGains.at(-1)===0)
 await a.getByRole('list',{name:'Participantes de Fogueira'}).getByRole('button',{name:/Amigo B$/}).click()
 const peerSettings=a.getByRole('dialog',{name:'Áudio de Amigo B'})
 assert.equal(await peerSettings.getByLabel('Volume de Amigo B').inputValue(),'200')
 await peerSettings.getByLabel('Volume de Amigo B').fill('48')
 await peerSettings.getByRole('button',{name:'Ouvir usuário'}).click()
 await peerSettings.getByRole('button',{name:'Fechar',exact:true}).click()
 await a.waitForFunction(()=>window.audioGains.at(-1)===.48)
 await a.getByLabel('Configurações de áudio').click()
 const audioSettings=a.getByRole('dialog',{name:'Configurações de áudio'})
 const microphone=audioSettings.getByLabel('Microfone',{exact:true})
 const output=audioSettings.getByLabel('Saída de áudio',{exact:true})
 const micId=await microphone.locator('option').nth(2).getAttribute('value')
 const outputId=await output.locator('option').nth(1).getAttribute('value')
 await microphone.selectOption(micId)
 await output.selectOption(outputId)
 await a.waitForFunction(id=>window.audioSinks.includes(id),outputId)
 assert.equal(await microphone.inputValue(),micId)
 await audioSettings.getByRole('button',{name:'Fechar',exact:true}).click()
 await a.getByRole('button',{name:'Editar perfil',exact:true}).click()
 const profile=a.getByRole('dialog',{name:'Meu perfil'})
 const reduction=profile.getByLabel('Supressão avançada de ruído',{exact:true})
 await reduction.uncheck()
 await reduction.check()
 await a.waitForFunction(()=>window.denoise.nodes>=2)
 await profile.getByRole('button',{name:'Fechar',exact:true}).click()
 await a.getByLabel('Configurações de áudio').click()
 await audioSettings.getByRole('tab',{name:'Efeitos de voz'}).click()
 await a.getByLabel('Efeito de voz').selectOption('robot')
 assert.equal(await a.getByLabel('Efeito de voz').inputValue(),'robot')
 await a.getByLabel('Efeito de voz').selectOption({label:'Voz de esquilo'})
 await a.waitForFunction(()=>window.pitch.nodes===1 && window.denoise.nodes>=4)
 await a.getByRole('button',{name:'Fechar',exact:true}).click()
 await a.getByLabel('Silenciar microfone',{exact:true}).click()
 await a.getByLabel('Ativar microfone',{exact:true}).click()
 await a.waitForFunction(()=>window.pitch.nodes>=2)
 assert.equal(await a.evaluate(()=>window.pitch.errors),0)
 await b.getByLabel('Ativar câmera',{exact:true}).click()
 await b.locator('.participant-strip video').dblclick()
 await b.locator('.share-stage[data-focus="camera"] video').waitFor()
 await b.getByRole('button',{name:'Voltar à grade'}).click()
 await b.getByLabel('Desligar câmera',{exact:true}).click()
 await a.evaluate(()=>{
  window.brasa={screenAudioChoice:true,screenAudio:async()=>true,onMute:()=>()=>{}}
  const canvas=document.createElement('canvas');canvas.width=960;canvas.height=540
  const ctx=canvas.getContext('2d');let count=0
  const timer=setInterval(()=>{ctx.fillStyle=count++%2?'#1c829a':'#62aa73';ctx.fillRect(0,0,960,540)},100)
  let captures=0
  navigator.mediaDevices.getDisplayMedia=async()=>{
    const stream=canvas.captureStream(10)
    if(++captures===1){
      stream.getVideoTracks()[0].addEventListener('ended',()=>clearInterval(timer))
      return stream
    }
    const audio=new AudioContext(), destination=audio.createMediaStreamDestination()
    const oscillator=audio.createOscillator()
    oscillator.connect(destination)
    oscillator.start()
    stream.addTrack(destination.stream.getAudioTracks()[0])
    destination.stream.getAudioTracks()[0].addEventListener('ended',()=>audio.close())
    return stream
  }
 })
 await a.getByLabel('Compartilhar tela',{exact:true}).click()
 await a.getByLabel('Parar de compartilhar',{exact:true}).waitFor()
 await a.getByText('Você está compartilhando',{exact:true}).waitFor()
 assert.equal(await a.locator('.share video').count(),0)
 assert.equal(await a.getByLabel('Tela cheia',{exact:true}).count(),0)
 console.log('Tela sintética publicada.')
 await b.locator('.share video').waitFor()
 await b.getByRole('list',{name:'Participantes de Fogueira'}).getByText('Ao vivo',{exact:true}).waitFor()
 await b.evaluate(()=>{AnalyserNode.prototype.getFloatTimeDomainData=function(samples){samples.fill(.04)}})
 await b.locator('.voice-member.talking').filter({hasText:'Amigo A'}).waitFor()
 await b.locator('.participant-strip .tile.talking').filter({hasText:'Amigo A'}).waitFor()
 await b.waitForFunction(()=>document.querySelector('.share video')?.videoWidth>0)
 await b.locator('.share video').evaluate(video=>{window.sharedVideo=video})
 const mixer=b.getByLabel('Volume da transmissão de Amigo A')
 assert.equal(await mixer.count(),0)
 await a.getByRole('button',{name:'Ligar áudio do computador'}).click()
 await mixer.waitFor()
 await a.getByRole('button',{name:'Desligar áudio do computador'}).click()
 await mixer.waitFor({state:'detached'})
 await a.getByRole('button',{name:'Ligar áudio do computador'}).click()
 await mixer.waitFor()
 assert.equal(await b.locator('.share video').evaluate(video=>video===window.sharedVideo),true)
 await b.locator('.share video').dblclick()
 await b.locator('.share-stage[data-focus="screen_share"]').waitFor()
 await b.locator('.share video').dblclick()
 await b.locator('.share-stage:not([data-focus])').waitFor()
 const aspect=await b.locator('.share').evaluate(el=>{const r=el.getBoundingClientRect();return r.width/r.height})
 assert.ok(Math.abs(aspect-16/9)<.03,'Proporção da tela recebida: '+aspect)
 const stage=b.locator('.share-stage')
 const before=await stage.evaluate(el=>el.clientHeight)
 await b.getByLabel('Ocultar participantes da chamada',{exact:true}).click()
 assert.equal(await b.locator('.participant-strip').count(),0)
 assert.ok(await stage.evaluate(el=>el.clientHeight)>before)
 const expandedAspect=await b.locator('.share').evaluate(el=>{const r=el.getBoundingClientRect();return r.width/r.height})
 assert.ok(Math.abs(expandedAspect-16/9)<.03,'Proporção na chamada ampliada: '+expandedAspect)
 await b.getByLabel('Volume da transmissão de Amigo A').fill('27')
 await b.waitForFunction(()=>window.audioGains.at(-1)===.27)
 await b.getByLabel('Mutar tela',{exact:true}).click()
 await b.waitForFunction(()=>window.audioGains.at(-1)===0)
 await b.getByLabel('Mostrar participantes da chamada',{exact:true}).click()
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
 await b.getByRole('list',{name:'Participantes de Fogueira'}).getByText('Ao vivo',{exact:true}).waitFor({state:'detached'})
 console.log('Mixer, proporção, faixa de participantes e tela cheia verificados.')
 await b.close();await a.getByRole('button',{name:'geral',exact:true}).click()
 await a.getByRole('button',{name:'Mostrar membros',exact:true}).click()
 await a.getByText('Online — 1',{exact:true}).waitFor()
 assert.equal(await a.getByText('Offline',{exact:false}).count(),0)
 assert.equal(await a.evaluate(()=>window.denoise.errors),0)
 console.log('Entrada sem senha, presença online, salvar figurinha, volume e mute verificados em dois clientes.')
}catch(error){console.error('Falha no teste de controles:',error.message);throw error}finally{await browser.close();await server.close();media.stop()}


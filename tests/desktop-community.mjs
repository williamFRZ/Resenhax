import {completeBirthday} from './birthday-fixture.mjs'
import assert from 'node:assert/strict'
import { _electron } from 'playwright'
import { mkdtemp,writeFile } from 'node:fs/promises'
import { createHash, X509Certificate } from 'node:crypto'
import { createServer } from 'node:https'
import { createServer as reserve } from 'node:net'
import { request } from 'node:http'
import { resolve } from 'node:path'
import { tmpdir } from 'node:os'
import selfsigned from 'selfsigned'
import { serve } from '../server/app.mjs'
const cert=await selfsigned.generate([{name:'commonName',value:'127.0.0.1'}],{extensions:[{name:'subjectAltName',altNames:[{type:7,ip:'127.0.0.1'}]}]})
const spki=createHash('sha256').update(new X509Certificate(cert.cert).publicKey.export({type:'spki',format:'der'})).digest('base64')
const sock=reserve()
await new Promise(ok=>sock.listen(0,'127.0.0.1',ok))
const port=sock.address().port
await new Promise(ok=>sock.close(ok))
const tls=createServer({key:cert.private,cert:cert.cert},(req,res)=>{
  const upstream=request({hostname:'127.0.0.1',port,path:req.url,method:req.method,headers:req.headers},answer=>{
    res.writeHead(answer.statusCode,answer.headers)
    answer.pipe(res)
  })
  upstream.on('error',()=>{res.writeHead(502);res.end()})
  req.pipe(upstream)
})
await new Promise(ok=>tls.listen(0,'127.0.0.1',ok))
const origin='https://127.0.0.1:'+tls.address().port
const data=await mkdtemp(resolve(tmpdir(),'resenhax-cloud-'))
const compatibility=process.platform==='win32' && process.env.RESENHAX_TEST_CAPTURE_COMPAT==='1'
if(compatibility)await writeFile(resolve(data,'captura-compativel'),'1')
const bootstrap='codigo-inicial-para-o-teste'
const site=await serve({origin,port,bootstrap,file:':memory:',dist:resolve('dist')})
let app
async function launch(){
  const executablePath=process.env.BRASA_TEST_EXE
  app=await _electron.launch({executablePath,args:[...(executablePath?[]:['.']),'--user-data-dir='+data,'--ignore-certificate-errors-spki-list='+spki],
    env:{...process.env,BRASA_TEST_DIR:data,BRASA_TEST_COMMUNITY:origin},timeout:15000})
  const page=await app.firstWindow()
  page.setDefaultTimeout(12000)
  return page
}
try{
  let page=await launch()
  await page.clock.setFixedTime(new Date('2026-12-30T12:00:00-03:00'))
  if(compatibility)assert.equal(await app.evaluate(({app})=>app.isHardwareAccelerationEnabled()),false)
  await page.getByRole('heading',{name:'Bem-vindos ao Resenhax'}).waitFor()
  assert.equal(new URL(page.url()).origin,origin)
  await page.getByLabel('Código de convite').fill(origin+'/#convite='+bootstrap)
  await page.getByLabel('Apelido').fill('FrEZ teste')
  await page.getByRole('button',{name:'Entrar',exact:true}).click()
  const birthdayMonth=page.getByLabel('Mês',{exact:true})
  await birthdayMonth.waitFor()
  assert.equal(await birthdayMonth.evaluate(field=>{
    const box=field.getBoundingClientRect()
    return document.elementFromPoint(box.x+box.width/2,box.y+box.height/2)===field
  }),true,'O fundo da tela deve ficar atrás do campo de aniversário.')
  await completeBirthday(page)
  await page.locator('.account').waitFor()
  if(process.platform==='win32'){
    const target=await app.evaluateHandle(async({BrowserWindow})=>{
      const window=new BrowserWindow({width:320,height:240})
      await window.loadURL('data:text/html,<title>Janela de teste da captura</title><body>Captura</body>')
      return window
    })
    for(const kind of ['Monitores','Janelas']){
      await page.evaluate(()=>{
        const button=document.createElement('button')
        button.textContent='Testar captura nativa'
        button.style='position:fixed;top:0;left:0;z-index:9999'
        button.onclick=()=>{
          button.remove()
          window.captureResult=navigator.mediaDevices.getDisplayMedia({video:true,audio:false}).then(stream=>{
            const live=stream.getVideoTracks()[0]?.readyState
            stream.getTracks().forEach(track=>track.stop())
            return live
          },error=>error.name+': '+error.message)
        }
        document.body.append(button)
      })
      await page.getByRole('button',{name:'Testar captura nativa'}).click()
      const picker=page.getByRole('dialog',{name:/Compartilhar tela|Trocar tela transmitida/})
      await picker.getByRole('tab',{name:kind}).click()
        if(process.env.RESENHAX_TEST_AUDIO_TONES==='1'){
          await picker.getByLabel('Incluir áudio do computador').check()
          await picker.getByLabel('Áudio da transmissão').selectOption('apps')
          await picker.getByLabel(/Resenhax audio test 440/).check()
          assert.equal(await picker.getByLabel(/Resenhax audio test 880/).isChecked(),false)
        }
      const sources=picker.getByRole('tabpanel',{name:kind})
      await (kind==='Janelas'?sources.getByRole('button',{name:'Janela de teste da captura',exact:true}):sources.getByRole('button').first()).click()
      assert.equal(await page.evaluate(()=>window.captureResult),'live',kind)
        if(process.env.RESENHAX_TEST_AUDIO_TONES==='1'){
          const [wanted,other]=await page.evaluate(async()=>{
            const frequencies=[440,880]
            const re=[0,0],im=[0,0]
            let frame=0
            let timer, unsubscribe
            try{
              return await new Promise((resolve,reject)=>{
                timer=setTimeout(()=>reject(Error('Sem áudio do aplicativo selecionado')),8000)
                unsubscribe=window.brasa.onScreenPcm(bytes=>{
                  if(bytes===null){reject(Error('A captura de áudio parou'));return}
                  const pcm=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength)
                  for(let offset=0;offset<bytes.length;offset+=4,frame++){
                    const value=pcm.getInt16(offset,true)
                    for(const [index,hz] of frequencies.entries()){
                      const angle=2*Math.PI*hz*frame/44100
                      re[index]+=value*Math.cos(angle)
                      im[index]+=value*Math.sin(angle)
                    }
                  }
                  if(frame>=44100)resolve(re.map((value,index)=>Math.round(2*Math.hypot(value,im[index])/frame)))
                })
                window.brasa.screenAudio(true).then(ok=>{if(!ok)reject(Error('Captura de áudio indisponível'))},reject)
              })
            }finally{clearTimeout(timer);unsubscribe?.()}
          })
          assert.ok(wanted>100 && other<wanted/12,kind+' deve isolar o aplicativo selecionado: '+[wanted,other])
          console.log(kind+': níveis de áudio do app marcado e do app desmarcado '+[wanted,other].join('/'))
        }
      await page.evaluate(()=>window.brasa.screenAudio(false))
    }
    await target.evaluate(window=>window.destroy())
    console.log('Captura de monitor e janela conferida no modo '+(compatibility?'compatível.':'padrão.'))
  }
  assert.equal(await page.getByRole('button',{name:'Ver hosts'}).count(),0)
  assert.equal(await page.getByRole('button',{name:'Históricos locais'}).count(),0)
  await page.getByRole('button',{name:'Eventos',exact:true}).click()
  const events=page.getByRole('dialog',{name:'Eventos',exact:true})
  await events.getByRole('button',{name:'Criar',exact:true}).click()
  const start=events.getByLabel('Dia de início')
  await start.fill(await start.getAttribute('min'))
  await events.getByLabel('Título',{exact:true}).fill('Evento de teste')
  await events.getByLabel(/Horário/).fill('19:00')
  await events.getByRole('button',{name:'Publicar evento'}).click()
  const going=events.getByRole('button',{name:/^Vou /})
  await going.click()
  await events.getByRole('button',{name:/^Vou 1$/}).waitFor()
  await going.hover()
  const goingTip=events.locator('.event-attendance-option').first().getByRole('tooltip')
  assert.equal(await goingTip.innerText(),'FrEZ teste')
  assert.equal(await goingTip.evaluate(node=>getComputedStyle(node).opacity),'1')
  const notGoing=events.getByRole('button',{name:/^Não vou /})
  await notGoing.click()
  await events.getByRole('button',{name:/^Não vou 1$/}).waitFor()
  assert.equal(await going.getAttribute('aria-pressed'),'false')
  assert.equal(await notGoing.getAttribute('aria-pressed'),'true')
  await events.getByRole('button',{name:'Fechar',exact:true}).click()
  await page.getByRole('button',{name:'Editar perfil',exact:true}).click()
  const settings=page.getByRole('dialog',{name:'Configurações',exact:true})
  await settings.getByRole('button',{name:'Tela',exact:true}).click()
  const light=settings.getByRole('button',{name:'Modo claro',exact:true})
  const dark=settings.getByRole('button',{name:'Modo escuro',exact:true})
  assert.equal(await light.getAttribute('aria-pressed'),'true')
  await dark.click()
  await page.waitForFunction(()=>document.documentElement.dataset.theme==='dark')
  await light.click()
  await page.waitForFunction(()=>document.documentElement.dataset.theme==='light')
  await dark.click()
  await page.waitForFunction(()=>document.documentElement.dataset.theme==='dark')
  assert.equal(await dark.getAttribute('aria-pressed'),'true')
  await settings.getByRole('button',{name:'Fechar',exact:true}).click()
  await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].webContents.session.clearStorageData({storages:['cookies']}))
  await app.close()
  page=await launch()
  await page.locator('.account').waitFor()
  assert.equal(new URL(page.url()).origin,origin)
  assert.equal(await page.locator('html').getAttribute('data-theme'),'dark')
  assert.match(await page.locator('.account').innerText(),/FrEZ teste/)
  async function setBrasiliaTime(iso){
    await page.clock.setFixedTime(new Date(iso))
    await page.evaluate(()=>window.dispatchEvent(new Event('focus')))
  }
  const previouslyOpened=page.getByRole('dialog',{name:'Feliz 2027'})
  if(await previouslyOpened.isVisible())await previouslyOpened.getByRole('button',{name:'Voltar ao servidor'}).click()
  await clearGreeting()
  await setBrasiliaTime('2026-12-31T23:49:50-03:00')
  const rehearsal=page.getByRole('dialog',{name:'Simulacro da virada'})
  await rehearsal.getByRole('timer').waitFor()
  assert.equal(await rehearsal.getByRole('timer').innerText(),'10')
  await setBrasiliaTime('2026-12-31T23:50:00-03:00')
  await rehearsal.getByRole('heading',{name:'Feliz 2027!'}).waitFor()
  await rehearsal.getByRole('button',{name:'Voltar ao servidor'}).click()
  await rehearsal.waitFor({state:'detached'})
  assert.equal(await page.evaluate(()=>Object.keys(localStorage).some(key=>key.startsWith('resenhax-new-year-2027:'))),false)
  await setBrasiliaTime('2026-12-31T23:59:50-03:00')
  await page.getByRole('dialog',{name:'Contagem para 2027'}).getByRole('timer').waitFor()
  await setBrasiliaTime('2027-01-01T00:00:00-03:00')
  await page.getByRole('dialog',{name:'Feliz 2027'}).getByRole('heading',{name:'Feliz 2027!'}).waitFor()
  const greeting=page.getByRole('dialog',{name:'Feliz 2027'})
  await page.waitForFunction(()=>Object.keys(localStorage).some(key=>key.startsWith('resenhax-new-year-2027:')))
  await setBrasiliaTime('2027-01-10T23:59:59-03:00')
  await page.reload()
  await page.locator('.account').waitFor()
  assert.equal(await greeting.count(),0,'A saudação já exibida não deve reaparecer ao entrar')
  async function clearGreeting(){
    await page.evaluate(()=>{
      for(const key of Object.keys(localStorage))if(key.startsWith('resenhax-new-year-2027:'))localStorage.removeItem(key)
    })
  }
  await clearGreeting()
  await page.reload()
  await greeting.getByRole('heading',{name:'Feliz 2027!'}).waitFor()
  assert.equal(await page.getByRole('timer').count(),0,'Quem entrou depois da virada não deve ver a contagem')
  await setBrasiliaTime('2027-01-11T00:00:00-03:00')
  await clearGreeting()
  await page.reload()
  await page.locator('.account').waitFor()
  assert.equal(await greeting.count(),0,'A saudação expira ao terminar o dia 10')
  if(process.platform==='win32'){
    const visibility=await app.evaluate(({BrowserWindow})=>{
      const window=BrowserWindow.getAllWindows()[0]
      window.show()
      window.close()
      return {destroyed:window.isDestroyed(),visible:window.isVisible()}
    })
    assert.deepEqual(visibility,{destroyed:false,visible:false},'O X deve recolher a janela sem encerrar')
  }
  console.log('Simulacro das 23h50 e comemoração oficial à meia-noite conferidos separadamente.')
  console.log('Convite inicial, reconexão HTTPS sem cookie, mesmo apelido e tema escuro conferidos.')
}finally{
  if(app)await app.close().catch(()=>{})
  await site.close()
  await new Promise(ok=>tls.close(ok))
}

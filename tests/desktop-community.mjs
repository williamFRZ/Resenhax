import {completeBirthday} from './birthday-fixture.mjs'
import assert from 'node:assert/strict'
import { _electron } from 'playwright'
import { mkdtemp } from 'node:fs/promises'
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
const bootstrap='codigo-inicial-para-o-teste'
const site=await serve({origin,port,bootstrap,file:':memory:',dist:resolve('dist')})
let app
async function launch(){
  app=await _electron.launch({args:['.','--user-data-dir='+data,'--ignore-certificate-errors-spki-list='+spki],
    env:{...process.env,BRASA_TEST_DIR:data,BRASA_TEST_COMMUNITY:origin},timeout:15000})
  const page=await app.firstWindow()
  page.setDefaultTimeout(12000)
  return page
}
try{
  let page=await launch()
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
      const sources=picker.getByRole('tabpanel',{name:kind})
      await (kind==='Janelas'?sources.getByRole('button',{name:'Janela de teste da captura',exact:true}):sources.getByRole('button').first()).click()
      assert.equal(await page.evaluate(()=>window.captureResult),'live',kind)
      await page.evaluate(()=>window.brasa.screenAudio(false))
    }
    await target.evaluate(window=>window.destroy())
  }
  assert.equal(await page.getByRole('button',{name:'Ver hosts'}).count(),0)
  assert.equal(await page.getByRole('button',{name:'Históricos locais'}).count(),0)
  await page.getByRole('button',{name:'Ativar modo escuro'}).click()
  await page.waitForFunction(()=>document.documentElement.dataset.theme==='dark')
  await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].webContents.session.clearStorageData({storages:['cookies']}))
  await app.close()
  page=await launch()
  await page.locator('.account').waitFor()
  assert.equal(new URL(page.url()).origin,origin)
  assert.equal(await page.locator('html').getAttribute('data-theme'),'dark')
  assert.match(await page.locator('.account').innerText(),/FrEZ teste/)
  console.log('Convite inicial, reconexão HTTPS sem cookie, mesmo apelido e tema escuro conferidos.')
}finally{
  if(app)await app.close().catch(()=>{})
  await site.close()
  await new Promise(ok=>tls.close(ok))
}

import {completeBirthday} from './birthday-fixture.mjs'
import {chromium} from 'playwright'
import assert from 'node:assert/strict'
import {resolve} from 'node:path'
import {mkdir} from 'node:fs/promises'
import {serve} from '../server/app.mjs'
import {localMedia} from '../server/media.mjs'
import {getPreset} from '../server/avatar-presets.mjs'

await mkdir('test-results',{recursive:true})
const media=await localMedia(resolve('bin/livekit-server.exe'))
const server=await serve({port:0,file:':memory:',dist:resolve('dist'),media:media.media})
const browser=await chromium.launch({headless:true,executablePath:process.env.BRASA_TEST_CHROME || undefined,
  args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream','--mute-audio']})
const errors=[],assetResponses=[]
const cues=page=>page.evaluate(()=>window.testUiSounds.filter(cue=>cue.duration>.4).length)
const clicks=page=>page.evaluate(()=>window.testUiSounds.filter(cue=>cue.duration<.4 && Math.abs(cue.duration-.25)>.005).length)
async function settings(page){
  await page.getByRole('button',{name:'Editar perfil',exact:true}).click()
  await page.getByRole('button',{name:'Geral',exact:true}).click()
  await page.getByRole('tab',{name:'Sons',exact:true}).click()
}
const close=page=>page.getByRole('dialog',{name:'Configurações',exact:true}).getByRole('button',{name:'Fechar',exact:true}).click()
const join=async page=>{
  await page.locator('.channel').filter({hasText:'Fogueira'}).click()
  await page.getByLabel('Silenciar microfone',{exact:true}).waitFor()
}
try {
  const a=await browser.newPage({viewport:{width:1280,height:820}}), b=await browser.newPage()
  for(const [page,name] of [[a,'Amigo A'],[b,'Amigo B']]) {
    page.setDefaultTimeout(18000)
    page.on('pageerror',error=>errors.push(error.message))
    page.on('response',response=>{if(response.url().endsWith('.wav'))assetResponses.push({status:response.status(),type:response.headers()['content-type']})})
    await page.addInitScript(()=>{
      window.testUiSounds=[]
      const original=AudioContext.prototype.createBufferSource
      AudioContext.prototype.createBufferSource=function(...args){
        const source=original.apply(this,args),start=source.start.bind(source)
        source.start=(...args)=>{if(source.buffer)window.testUiSounds.push({duration:source.buffer.duration});return start(...args)}
        return source
      }
    })
    await page.goto(server.origin)
    await page.getByLabel('Apelido',{exact:true}).fill(name)
    await page.getByRole('button',{name:'Entrar',exact:true}).click()
    await completeBirthday(page)
    await page.locator('.account').waitFor()
  }
  await a.getByRole('button',{name:'Editar perfil',exact:true}).click()
  await a.getByRole('button',{name:'Alterar foto de perfil',exact:true}).click()
  const picker=a.getByRole('dialog',{name:'Foto de perfil'})
  await picker.getByRole('button',{name:'Damiani',exact:true}).scrollIntoViewIfNeeded()
  assert.ok((await picker.getByRole('button',{name:'Damiani',exact:true}).locator('img').getAttribute('src')).endsWith('/pete-magrela.png'))
  await picker.getByRole('button',{name:'Pete Magrela',exact:true}).scrollIntoViewIfNeeded()
  assert.ok((await picker.getByRole('button',{name:'Pete Magrela',exact:true}).locator('img').getAttribute('src')).endsWith('/damiani.png'))
  await picker.getByRole('button',{name:'Fechar',exact:true}).click()
  await a.getByRole('dialog',{name:'Configurações',exact:true}).getByRole('button',{name:'Fechar',exact:true}).click()
  assert.equal(getPreset(-45).label,'Damiani');assert.equal(getPreset(-46).label,'Pete Magrela')
  assert.equal(await a.evaluate(()=>window.testUiSounds.length),0)
  await join(a)
  await a.waitForFunction(()=>window.testUiSounds.filter(cue=>cue.duration>.4).length===1)
  await join(b)
  await a.getByText('Amigo B entrou na call.',{exact:true}).waitFor()
  await a.waitForFunction(()=>window.testUiSounds.filter(cue=>cue.duration>.4).length===2)
  assert.equal(await cues(b),1,'Quem entra não recebe avisos falsos de participantes existentes')
  await b.getByLabel('Sair da chamada',{exact:true}).click()
  await a.getByText('Amigo B saiu da call.',{exact:true}).waitFor()
  await a.waitForFunction(()=>window.testUiSounds.filter(cue=>cue.duration>.4).length===3)
  for(const page of [a,b])await page.waitForFunction(()=>window.testUiSounds.some(cue=>Math.abs(cue.duration-.55)<.005))
  assert.equal(await clicks(a),0)
  console.log('Cliques silenciosos e avisos de entrada e saída verificados em dois clientes.')

  await settings(a)
  await a.getByLabel('Avisos de chamada e transmissão',{exact:true}).uncheck()
  await a.getByLabel('Volume dos sons',{exact:true}).fill('22')
  await a.screenshot({path:'test-results/sons-do-aplicativo.png'})
  await close(a)
  const beforeClick=await clicks(a),beforeCall=await cues(a)
  await a.getByLabel('Ativar modo escuro',{exact:true}).click()
  assert.equal(await clicks(a),beforeClick)
  await join(b)
  await a.getByText('Amigo B entrou na call.',{exact:true}).waitFor()
  assert.equal(await cues(a),beforeCall)
  await b.getByLabel('Sair da chamada',{exact:true}).click()
  await a.getByText('Amigo B saiu da call.',{exact:true}).waitFor()
  assert.equal(await cues(a),beforeCall)

  await a.reload()
  await a.locator('.account').waitFor()
  await settings(a)
  assert.equal(await a.getByLabel('Volume dos sons',{exact:true}).inputValue(),'22')
  assert.equal(await a.getByLabel('Avisos de chamada e transmissão',{exact:true}).isChecked(),false)
  await a.getByLabel('Avisos de chamada e transmissão',{exact:true}).check()
  await a.getByLabel('Ativar sons do aplicativo',{exact:true}).uncheck()
  const preview=a.getByRole('button',{name:'Testar entrada',exact:true})
  assert.equal(await preview.isEnabled(),false)
  await a.getByLabel('Ativar sons do aplicativo',{exact:true}).check()
  await close(a)
  await join(a)
  await a.waitForFunction(()=>window.testUiSounds.some(cue=>cue.duration>.4))
  await a.getByLabel('Silenciar áudio',{exact:true}).click()
  const beforeDeaf=await cues(a)
  await join(b)
  await a.getByText('Amigo B entrou na call.',{exact:true}).waitFor()
  assert.equal(await cues(a),beforeDeaf)
  await b.getByLabel('Sair da chamada',{exact:true}).click()
  await a.getByText('Amigo B saiu da call.',{exact:true}).waitFor()
  assert.equal(await cues(a),beforeDeaf)
  assert.ok(assetResponses.length>=4)
  assert.ok(assetResponses.every(response=>response.status===200 && response.type==='audio/wav'))
  assert.deepEqual(errors,[])
  console.log('Volume, opções independentes, silêncio da call e persistência verificados. Avatares corrigidos.')
}finally{await browser.close();await server.close();media.stop()}

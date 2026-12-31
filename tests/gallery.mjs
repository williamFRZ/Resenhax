import {completeBirthday} from './birthday-fixture.mjs'
import { chromium } from 'playwright'
import jpeg from 'jpeg-js'
import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import { mkdir } from 'node:fs/promises'
import { serve } from '../server/app.mjs'
import { presets, sadAvatar } from '../server/avatar-presets.mjs'

await mkdir('test-results',{recursive:true})
const app=await serve({port:0,file:':memory:',dist:resolve('dist')})
const browser=await chromium.launch({headless:true,executablePath:process.env.BRASA_TEST_CHROME || undefined})
const click=(p,label)=>p.getByRole('button',{name:label,exact:true}).first().click()
const shot=async (p,label)=>{
  await p.evaluate(()=>document.fonts.ready)
  await p.screenshot({animations:'disabled',path:resolve('test-results',label+'.png')})
}
async function join(user,invite='') {
  const p=await browser.newPage({viewport:{width:1280,height:800}})
  p.setDefaultTimeout(8000)
  await p.goto(app.origin+(invite?'#convite='+invite:''))
  await p.locator('.login-form').waitFor()
  assert.equal(await p.title(),'Resenhax')
  await p.fill('[name=name]',user)
  await p.locator('form .primary').click()
  await completeBirthday(p)
  await p.locator('.account').waitFor()
  if (!invite) {
    await click(p,'Editar perfil')
    await click(p,'Alterar foto de perfil')
    const picker=p.getByRole('dialog',{name:'Foto de perfil'})
    assert.equal(await picker.locator('input[type=file]').count(),0)
    await click(p,'FrEZ')
    await click(p,'Usar esta foto')
    await p.locator('.account img[src="/avatars/frez.png"]').waitFor()
    await click(p,'Fechar')
  }
  return p
}
async function edit(p){
  await click(p,'Editar perfil')
  await click(p,'Alterar foto de perfil')
}
try {
  const owner=await join('luna')
  await owner.locator('.account img[src="/avatars/frez.png"]').waitFor()
  await click(owner,'Convidar amigos')
  await click(owner,'Gerar código')
  const code=await owner.getByLabel('Convite',{exact:true}).inputValue()
  await click(owner,'Fechar')
  const guest=await join('leo',code)
  const image='data:image/jpeg;base64,'+jpeg.encode({width:256,height:256,data:Buffer.alloc(256*256*4,140)}).data.toString('base64')
  const response=await owner.request.post(app.origin+'/api/gallery',{headers:{origin:app.origin},data:{category:'meme',label:'Avatar antigo',image}})
  assert.ok(response.ok(),await response.text())
  const {avatar}=await response.json()
  const profile=await guest.request.post(app.origin+'/api/profile',{headers:{origin:app.origin},data:{name:'Leo',bio:'Em jogo',avatar}})
  assert.ok(profile.ok(),await profile.text())
  const current=guest.locator('.account img[src="/api/gallery/'+avatar+'"]')
  await current.waitFor()

  for (const page of [owner,guest]) {
    await edit(page)
    const picker=page.getByRole('dialog',{name:'Foto de perfil'})
    assert.equal(await picker.locator('input[type=file]').count(),0)
    assert.equal(await picker.getByRole('group',{name:'Coleções'}).count(),0)
    assert.equal(await picker.getByRole('button',{name:'Avatar antigo',exact:true}).count(),0)
    assert.deepEqual(await picker.locator('.choose').evaluateAll(choices=>choices.map(choice=>choice.getAttribute('aria-label'))),
      presets.map(preset=>preset.label))
  }
  const picker=guest.getByRole('dialog',{name:'Foto de perfil'})
  assert.equal(await picker.locator('.picker-head img').getAttribute('src'),'/api/gallery/'+avatar)
  await click(guest,'Usar esta foto')
  await picker.waitFor({state:'detached'})
  await guest.reload()
  await current.waitFor()

  await edit(guest)
  const grid=picker.locator('.avatar-grid')
  const images=grid.locator('img')
  await images.first().waitFor()
  assert.ok(await images.count()<presets.length)
  await shot(guest,'resenhax-perfil')
  for (const preset of presets) {
    const choice=grid.getByRole('button',{name:preset.label,exact:true})
    await choice.scrollIntoViewIfNeeded()
    await choice.locator('img').waitFor()
  }
  await guest.waitForFunction(expected=>{
    const portraits=[...document.querySelectorAll('.avatar-grid img')]
    return portraits.length===expected && portraits.every(img=>img.naturalWidth===512 && img.naturalHeight===512)
  },presets.length)
  const latestPreset=presets.at(-1)
  await click(guest,latestPreset.label)
  await click(guest,'Usar esta foto')
  await guest.locator('.account img[src="'+latestPreset.src+'"]').waitFor()
  await guest.reload()
  await guest.locator('.account img[src="'+latestPreset.src+'"]').waitFor()
  await owner.getByRole('dialog',{name:'Foto de perfil'}).getByRole('button',{name:'Fechar',exact:true}).click()
  await owner.getByRole('dialog',{name:'Configurações',exact:true}).getByRole('button',{name:'Fechar',exact:true}).click()
  await click(guest,'Editar perfil')
  const editor=guest.getByRole('dialog',{name:'Configurações',exact:true})
  await editor.getByRole('textbox',{name:'Status'}).fill('Ainda não salvo')
  const saveAvatar=guest.waitForResponse(r=>new URL(r.url()).pathname==='/api/profile' && r.request().method()==='POST')
  await click(guest,sadAvatar.label)
  assert.ok((await saveAvatar).ok())
  const sadImage='img[src="'+sadAvatar.src+'"]'
  await editor.locator('.photo-sample '+sadImage).waitFor()
  await click(owner,'Mostrar membros')
  await owner.locator('.members .person').filter({hasText:'Leo'}).locator(sadImage).waitFor()
  await guest.waitForFunction(src=>{
    const picture=document.querySelector('.photo-sample img')
    return picture?.getAttribute('src')===src && picture.naturalWidth===512 && picture.naturalHeight===512
  },sadAvatar.src)
  assert.equal(await editor.getByRole('textbox',{name:'Status'}).inputValue(),'Ainda não salvo')
  await guest.reload()
  await guest.locator('.account '+sadImage).waitFor()
  await edit(guest)
  assert.equal(await picker.getByRole('button',{name:sadAvatar.label,exact:true}).count(),0)
  await picker.getByRole('button',{name:'Fechar',exact:true}).click()
  await editor.getByRole('textbox',{name:'Status'}).fill('Rascunho preservado')
  await click(guest,'Alterar foto de perfil')
  await click(guest,'FrEZ')
  await click(guest,'Usar esta foto')
  await picker.waitFor({state:'detached'})
  await guest.locator('.account img[src="/avatars/frez.png"]').waitFor()
  assert.equal(await editor.getByRole('textbox',{name:'Status'}).inputValue(),'Rascunho preservado')
  await guest.reload()
  await guest.locator('.account img[src="/avatars/frez.png"]').waitFor()
  assert.equal(await guest.locator('.account .names small').textContent(),'Em jogo')
  console.log('Avatares predefinidos, compatibilidade e troca instantânea com “to triste” OK')
} finally { await browser.close(); await app.close() }

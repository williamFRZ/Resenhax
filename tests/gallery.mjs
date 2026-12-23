import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import { mkdir } from 'node:fs/promises'
import { serve } from '../server/app.mjs'
import { presets } from '../server/avatar-presets.mjs'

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
  if (!invite) await shot(p,'resenhax-login')
  await p.fill('[name=username]',user)
  await p.fill('[name=password]','somente-para-teste')
  await p.locator('form .primary').click()
  await p.locator('.account').waitFor()
  return p
}
async function edit(p){
  await click(p,'Editar perfil')
  await click(p,'Alterar foto de perfil')
}
try {
  const owner=await join('luna')
  await click(owner,'Convidar amigos')
  await click(owner,'Gerar código')
  const code=await owner.getByLabel('Convite',{exact:true}).inputValue()
  await click(owner,'Fechar')
  const guest=await join('leo',code)
  await edit(owner)
  await owner.waitForFunction((expected)=>{
    const portraits=[...document.querySelectorAll('.avatar-grid img')]
    return portraits.length===expected && portraits.every(img=>img.naturalWidth===512 && img.naturalHeight===512)
  }, presets.length)
  await shot(owner,'resenhax-perfil')
  await click(owner,'Galera')
  await shot(owner,'resenhax-galera')
  await click(owner,'Memes')
  await edit(guest)
  await click(guest,'Memes')
  assert.equal(await guest.locator('.add-shared').count(),0)
  await owner.locator('.add-shared input').setInputFiles('public/acampamento.png')
  await owner.getByLabel('Nome do avatar').fill('Acampamento')
  await click(owner,'Adicionar')
  await click(guest,'Acampamento')
  await guest.waitForFunction(()=>document.querySelector('.picker-head img')?.naturalWidth===256)
  await shot(guest,'resenhax-memes')
  await click(guest,'Usar esta foto')
  await click(guest,'Salvar alterações')
  await guest.locator('.account img').waitFor()
  await guest.reload()
  await guest.locator('.account img').waitFor()
  await click(owner,'Remover Acampamento')
  await click(owner,'Remover')
  await guest.locator('.account img[src="/avatars/kholt.png"]').waitFor()
  await edit(guest)
  const latestPreset = presets.at(-1)
  await click(guest,latestPreset.label)
  await click(guest,'Usar esta foto')
  await click(guest,'Salvar alterações')
  await guest.reload()
  await guest.locator('.account img[src="' + latestPreset.src + '"]').waitFor()
  console.log('Galeria, recorte, sincronização, seleção, persistência e remoção OK')
} finally { await browser.close(); await app.close() }

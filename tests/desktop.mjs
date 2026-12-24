import { _electron as electron } from 'playwright'
import { resolve } from 'node:path'
import { mkdir,mkdtemp } from 'node:fs/promises'
import assert from 'node:assert/strict'

const out=resolve('test-results')
await mkdir(out,{recursive:true})
const data=await mkdtemp(resolve(out,'isolated-'))
for (let step=0;step<2;step++) {
  const binary=(!step && process.env.BRASA_UPGRADE_FROM) || process.env.BRASA_TEST_EXE
  const instance=await electron.launch({
    executablePath:binary || undefined,
    args:[...(binary?[]:['.']),'--user-data-dir='+data,'--use-fake-device-for-media-stream'],
    env:{...process.env,BRASA_TEST_DIR:data},
    timeout:15000
  })
  try {
    const page=await instance.firstWindow({timeout:9000})
    page.setDefaultTimeout(15000)
    page.on('pageerror',err=>console.error(err.message))
    page.on('console',msg=>{ if(msg.type()==='error')console.log(msg.text().slice(0,150)) })
    if (!step) {
      await page.locator('.login-form').waitFor()
      await page.evaluate(()=>document.fonts.ready)
      if (!binary) await page.screenshot({path:resolve(out,'desktop.png'),timeout:25000})
      await page.getByLabel('Trocar servidor').click()
      await page.getByLabel('Fechar',{exact:true}).click()
      await page.fill('[name=username]','teste01')
      await page.fill('[name=password]','apenas-um-teste')
      await page.locator('form .primary').click()
      await page.locator('.account').waitFor()
      await page.locator('textarea').fill('Persistência no computador')
      await page.locator('textarea').press('Enter')
      await page.locator('article').waitFor()
      await page.locator('.channel').filter({hasText:'Fogueira'}).click()
      await page.getByLabel('Ativar microfone').waitFor({timeout:15000})
      // Only in the isolated test instance, with Chromium synthetic devices.
      await instance.evaluate(({dialog,app})=>{
        if(!app.commandLine.hasSwitch('use-fake-device-for-media-stream')) throw new Error('Dispositivos simulados ausentes')
        dialog.showMessageBox=async(_win,options)=>({response:options.title==='Permissão de mídia'?1:0})
      })
      await page.getByLabel('Ativar microfone').click()
      await page.getByRole('dialog',{name:'Permissão de mídia'}).getByRole('button',{name:'Permitir'}).click()
      await page.getByLabel('Silenciar microfone').waitFor()
      await page.getByLabel('Ativar câmera').click()
      await page.getByRole('dialog',{name:'Permissão de mídia'}).getByRole('button',{name:'Permitir'}).click()
      await page.getByLabel('Desligar câmera').waitFor()
      await page.waitForFunction(()=>document.querySelector('video')?.videoWidth>0)
      await page.getByLabel('Sair da chamada').click()
      console.log('Janela, cadastro, mensagem e sala de voz OK')
    } else {
      await page.locator('.account').waitFor()
      assert.equal(await page.title(),'Resenhax')
      assert.match(await page.locator('article').innerText(),/Persistência no computador/)
      console.log('Sessão e mensagem recuperadas ao reabrir OK')
    }
  } finally { await instance.close() }
}

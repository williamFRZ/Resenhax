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
    args:[...(binary?[]:['.']),'--user-data-dir='+data,'--use-fake-device-for-media-stream','--mute-audio'],
    env:{...process.env,BRASA_TEST_DIR:data},
    timeout:15000
  })
  try {
    const page=await instance.firstWindow({timeout:9000})
    page.setDefaultTimeout(15000)
    page.on('pageerror',err=>console.error(err.message))
    page.on('console',msg=>{ if(msg.type()==='error')console.log(msg.text().slice(0,150)) })
    const oldBuild=step===0 && process.env.BRASA_UPGRADE_FROM
    if (!step) {
      await page.locator('.login-form').waitFor()
      await page.evaluate(()=>document.fonts.ready)
      if (!binary) await page.screenshot({path:resolve(out,'desktop.png'),timeout:25000})
      if(!oldBuild) {
        await instance.evaluate(({ipcMain})=>{
          ipcMain.removeHandler('vpn-discover')
          ipcMain.handle('vpn-discover',()=>[
            {title:'Servidor Azul',hostName:'Amigo Azul',ip:'26.1.2.3',address:'wecall://26.1.2.3:4391/'+'a'.repeat(64)},
            {title:'Servidor Verde',hostName:'Amigo Verde',ip:'26.1.2.4',address:'wecall://26.1.2.4:4391/'+'b'.repeat(64)}
          ])
        })
        const hosts=page.getByRole('list',{name:'Anfitriões online no Radmin'})
        await hosts.getByText('Amigo Azul',{exact:true}).waitFor()
        await hosts.getByText('Amigo Verde',{exact:true}).waitFor()
      }
      await page.getByRole('button',{name:'Entrar como cliente'}).click()
      if(oldBuild)await page.getByLabel('Fechar',{exact:true}).click()
      else {
        await page.getByRole('heading',{name:'Escolha um servidor'}).waitFor()
        await page.getByRole('button',{name:/Servidor Azul/}).waitFor()
        await page.getByRole('button',{name:/Servidor Verde/}).click()
        const confirm=page.getByRole('dialog',{name:'Trocar de servidor?'})
        await confirm.getByText(/26\.1\.2\.4/).waitFor()
        await confirm.getByRole('button',{name:'Cancelar',exact:true}).click()
        await page.getByRole('button',{name:'Voltar',exact:true}).click()
      }
      await page.getByRole('button',{name:'Hospedar neste PC'}).click()
      if(!oldBuild) {
        await page.getByLabel('Nome do servidor').fill('Resenha do teste')
        await page.getByRole('button',{name:'Continuar',exact:true}).click()
      }
      await page.fill('[name=name]','teste01')
      await page.locator('form .primary').click()
      await page.locator('.account').waitFor()
      if(!oldBuild) {
        assert.equal(await page.locator('.cover').innerText(),'Resenha do teste')
        assert.equal(await page.locator('.cover svg').count(),0)
      }
      await page.getByRole('dialog',{name:'Convidar amigos'}).getByRole('button',{name:'Fechar',exact:true}).click()
      await page.getByRole('button',{name:'Sons do aplicativo',exact:true}).click()
      await page.getByLabel('Volume dos sons',{exact:true}).fill('23')
      await page.getByLabel('Avisos de entrada e saída da call',{exact:true}).uncheck()
      await page.getByRole('dialog',{name:'Sons do aplicativo'}).getByRole('button',{name:'Fechar',exact:true}).click()
      assert.equal((await page.evaluate(()=>window.brasa.soundSettings())).volume,.23)
      await page.locator('textarea').fill('Persistência no computador')
      await page.locator('textarea').press('Enter')
      await page.locator('article').waitFor()
      await page.locator('.channel').filter({hasText:'Fogueira'}).click()
      await page.getByLabel('Ativar microfone').waitFor({timeout:15000})
      await page.getByLabel('Configurações de áudio').click()
      const shortcut=page.getByRole('button',{name:'Gravar atalho do microfone'})
      await shortcut.click()
      await shortcut.getByText('Pressione as teclas…').waitFor()
      await page.keyboard.press('Control+Alt+K')
      await shortcut.getByText('Ctrl + Alt + K').waitFor()
      await page.getByRole('button',{name:'Salvar atalhos'}).click()
      await page.getByText('Atalhos salvos.',{exact:true}).waitFor()
      await page.getByRole('dialog',{name:'Áudio e transmissão'}).getByRole('button',{name:'Fechar',exact:true}).click()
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
      await page.getByRole('button',{name:'Hospedar neste PC'}).click()
      assert.equal(await page.getByLabel('Nome do servidor').inputValue(),
        process.env.BRASA_UPGRADE_FROM?'Turma do Resenhax':'Resenha do teste')
      await page.getByRole('button',{name:'Continuar',exact:true}).click()
      await page.locator('.account').waitFor()
      await page.getByRole('dialog',{name:'Convidar amigos'}).getByRole('button',{name:'Fechar',exact:true}).click()
      assert.equal(await page.title(),'Resenhax')
      assert.match(await page.locator('article').innerText(),/Persistência no computador/)
      await page.getByRole('button',{name:'Sons do aplicativo',exact:true}).click()
      await page.waitForFunction(()=>document.querySelector('[aria-label="Volume dos sons"]')?.value==='23')
      assert.equal(await page.getByLabel('Avisos de entrada e saída da call',{exact:true}).isChecked(),false)
      console.log('Sessão e mensagem recuperadas ao reabrir OK')
    }
  } finally { await instance.close() }
}

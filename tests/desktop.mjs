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
      if(!oldBuild){
        await instance.evaluate(({BrowserWindow})=>{
          BrowserWindow.getAllWindows()[0].webContents.send('update-status',{phase:'available',available:'0.4.0-beta.9',
            installedNotes:{version:'0.4.0-beta.8',text:'## Novidades\n- Resumo da versão instalada'},
            availableNotes:{version:'0.4.0-beta.9',text:'## Correções\n- **Correção de teste**\n- <script>alert(1)</script>'}})
        })
        const update=page.getByRole('button',{name:'Atualizar para 0.4.0-beta.9'})
        await update.waitFor()
        assert.ok(await update.isEnabled())
        assert.equal(await update.innerText(),'Atualizar')
        await page.getByRole('button',{name:'O que há de novo?',exact:true}).click()
        const notes=page.getByRole('dialog',{name:'O que há de novo?'})
        await notes.getByRole('heading',{name:'Correções',exact:true}).waitFor()
        await notes.getByText('Correção de teste',{exact:true}).waitFor()
        assert.equal(await notes.locator('script').count(),0)
        await notes.getByRole('button',{name:'Instalada',exact:true}).click()
        await notes.getByText('Resumo da versão instalada',{exact:true}).waitFor()
        await notes.getByRole('button',{name:'Fechar',exact:true}).click()
        for(const accepted of [false,true]){
          const opened=instance.waitForEvent('window',{timeout:12000})
          const confirmation=instance.evaluate(({app,BrowserWindow})=>
            process.mainModule.require(app.getAppPath()+'/desktop/update-dialog.cjs')
              .confirmUpdate(BrowserWindow.getAllWindows()[0],'0.4.0-beta.9',undefined,true))
          const notice=await opened
          notice.setDefaultTimeout(12000)
          await notice.getByText('Versão 0.4.0-beta.9',{exact:true}).waitFor()
          assert.equal(await notice.locator('html').getAttribute('data-theme'),'dark')
          await notice.getByRole('button',{name:accepted?'Atualizar':'Agora não',exact:true}).click()
          assert.equal(await confirmation,accepted)
        }
      }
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
      await page.getByRole('button',{name:'Editar perfil',exact:true}).click()
      await page.getByRole('button',{name:'Geral',exact:true}).click()
      await page.getByRole('tab',{name:'Sons',exact:true}).click()
      await page.getByLabel('Volume dos sons',{exact:true}).fill('23')
      await page.getByLabel('Avisos de entrada e saída da call',{exact:true}).uncheck()
      await page.getByRole('dialog',{name:'Configurações',exact:true}).getByRole('button',{name:'Fechar',exact:true}).click()
      assert.equal((await page.evaluate(()=>window.brasa.soundSettings())).volume,.23)
      await page.locator('textarea').fill('Persistência no computador')
      await page.locator('textarea').press('Enter')
      await page.locator('article').waitFor()
      if(!oldBuild){
        await page.getByRole('button',{name:'música',exact:true}).click()
        const music=page.getByRole('region',{name:'Fila do DJ Resenhax'})
        await music.getByText('DJ Resenhax',{exact:true}).waitFor()
        await page.getByRole('textbox',{name:'Enviar mensagem'}).fill('@DJ https://youtu.be/abcdefghijk')
        await page.getByRole('textbox',{name:'Enviar mensagem'}).press('Enter')
        await music.getByText('Fila · 1 item',{exact:true}).click()
        assert.equal(await music.getByRole('link',{name:/Abrir no YouTube/}).getAttribute('href'),
          'https://www.youtube.com/watch?v=abcdefghijk')
        await page.getByRole('button',{name:'geral',exact:true}).click()
        await instance.evaluate(({app,BrowserWindow})=>{
          const session=BrowserWindow.getAllWindows()[0].webContents.session
          app.testAttachment=new Promise(resolve=>{
            const timer=setTimeout(()=>resolve('timeout'),12000)
            session.once('will-download',(_event,item)=>{
              const path=process.mainModule.require('node:path')
              item.setSavePath(path.join(app.getPath('userData'),'recebido.txt'))
              item.once('done',(_event,state)=>{clearTimeout(timer);resolve(state)})
            })
          })
        })
        const added=await page.evaluate(async()=> (await fetch('/api/attachment/send',{
          method:'POST',headers:{'Content-Type':'application/json'},
          body:JSON.stringify({channel:1,name:'Documento de teste.txt',data:btoa('Resenhax')})
        })).ok)
        assert.equal(added,true)
        await page.getByRole('link',{name:/Documento de teste\.txt/}).click()
        assert.equal(await instance.evaluate(({app})=>app.testAttachment),'completed')
      }
      await page.locator('.channel').filter({hasText:'Fogueira'}).click()
      if(oldBuild)await page.getByLabel('Ativar microfone').waitFor({timeout:15000})
      else{
        await page.getByLabel('Silenciar microfone').waitFor()
        assert.equal(await page.getByRole('dialog',{name:'Permissão de mídia'}).count(),0)
      }
      await page.getByLabel('Configurações de áudio').click()
      if(!oldBuild)await page.getByRole('tab',{name:'Atalhos'}).click()
      const shortcut=page.getByRole('button',{name:oldBuild?'Gravar atalho do microfone':'Gravar atalho para ativar/desativar microfone'})
      await shortcut.click()
      await shortcut.getByText(oldBuild?'Pressione as teclas…':'Pressione uma tecla ou botão…').waitFor()
      await page.keyboard.press('Control+Alt+K')
      await shortcut.getByText('Ctrl + Alt + K').waitFor()
      await page.getByRole('button',{name:'Salvar atalhos'}).click()
      await page.getByText('Atalhos salvos.',{exact:true}).waitFor()
      if(!oldBuild){
        await shortcut.click()
        await shortcut.getByText('Pressione uma tecla ou botão…').waitFor()
        await page.keyboard.press('K')
        const output=page.getByRole('button',{name:'Gravar atalho para ativar/desativar áudio'})
        await output.click()
        await output.getByText('Pressione uma tecla ou botão…').waitFor()
        await output.click({button:'middle'})
        await output.getByText('Mouse 2',{exact:true}).waitFor()
        await page.getByRole('button',{name:'Salvar atalhos'}).click()
        await page.getByText('Atalhos salvos.',{exact:true}).waitFor()
        assert.deepEqual(await page.evaluate(()=>window.brasa.shortcuts()),{mic:'K',deaf:'Mouse2'})
      }
      await page.getByRole('dialog',{name:oldBuild?'Áudio e transmissão':'Configurações de áudio'}).getByRole('button',{name:'Fechar',exact:true}).click()
      // Only in the isolated test instance, with Chromium synthetic devices.
      await instance.evaluate(({dialog,app})=>{
        if(!app.commandLine.hasSwitch('use-fake-device-for-media-stream')) throw new Error('Dispositivos simulados ausentes')
        dialog.showMessageBox=async(_win,options)=>({response:options.title==='Permissão de mídia'?1:0})
      })
      if(oldBuild){
        await page.getByLabel('Ativar microfone').click()
        await page.getByRole('dialog',{name:'Permissão de mídia'}).getByRole('button',{name:'Permitir'}).click()
      }
      await page.getByLabel('Silenciar microfone').waitFor()
      if(!oldBuild){
        await page.keyboard.press('K')
        await page.getByLabel('Ativar microfone').waitFor()
        await page.keyboard.press('K')
        await page.getByLabel('Silenciar microfone').waitFor()
        await page.locator('.participant-grid').click({button:'middle'})
        await page.getByLabel('Ouvir chamada',{exact:true}).waitFor()
        await page.locator('.participant-grid').click({button:'middle'})
        await page.getByLabel('Silenciar áudio',{exact:true}).waitFor()
      }
      await page.getByLabel('Ativar câmera').click()
      await page.getByRole('dialog',{name:'Permissão de mídia'}).getByRole('button',{name:'Permitir'}).click()
      await page.getByLabel('Desligar câmera').waitFor()
      await page.waitForFunction(()=>document.querySelector('video')?.videoWidth>0)
      if(!oldBuild){
        await page.evaluate(()=>window.brasa.audioDevices({audioinput:{id:'default',label:''}}))
        await page.getByLabel('Compartilhar tela',{exact:true}).click()
        const picker=page.getByRole('dialog',{name:'Compartilhar tela'})
        const monitors=picker.getByRole('tab',{name:'Monitores'})
        const windows=picker.getByRole('tab',{name:'Janelas'})
        assert.equal(await monitors.getAttribute('aria-selected'),'true')
        assert.equal(await picker.getByRole('tabpanel',{name:'Janelas'}).count(),0)
        const audio=picker.getByLabel('Incluir áudio do computador')
        assert.equal(await audio.isChecked(),false)
        await audio.check()
        await windows.click()
        await picker.getByRole('tabpanel',{name:'Janelas'}).waitFor()
        assert.equal(await audio.isChecked(),true)
        await windows.press('ArrowLeft')
        await picker.getByRole('tabpanel',{name:'Monitores'}).waitFor()
        await picker.getByRole('button',{name:'Cancelar',exact:true}).click()
        await page.getByLabel('Compartilhar tela',{exact:true}).waitFor()
      }
      await page.getByLabel('Sair da chamada').click()
      if(!oldBuild){
        await page.getByRole('button',{name:'Ativar modo escuro',exact:true}).click()
        await page.waitForFunction(()=>document.documentElement.dataset.theme==='dark')
      }
      console.log('Janela, cadastro, mensagem e sala de voz OK')
    } else {
      if(!process.env.BRASA_UPGRADE_FROM){
        assert.deepEqual(await page.evaluate(()=>window.brasa.audioDevices()),{audioinput:{id:'default',label:''}})
        await page.waitForFunction(()=>document.documentElement.dataset.theme==='dark')
      }
      await page.getByRole('button',{name:'Hospedar neste PC'}).click()
      assert.equal(await page.getByLabel('Nome do servidor').inputValue(),
        process.env.BRASA_UPGRADE_FROM?'Turma do Resenhax':'Resenha do teste')
      await page.getByRole('button',{name:'Continuar',exact:true}).click()
      await page.locator('.account').waitFor()
      await page.getByRole('dialog',{name:'Convidar amigos'}).getByRole('button',{name:'Fechar',exact:true}).click()
      assert.equal(await page.title(),'Resenhax')
      await page.locator('article').getByText('Persistência no computador',{exact:true}).waitFor()
      await page.getByRole('button',{name:'Editar perfil',exact:true}).click()
      await page.getByRole('button',{name:'Geral',exact:true}).click()
      await page.getByRole('tab',{name:'Sons',exact:true}).click()
      await page.waitForFunction(()=>document.querySelector('[aria-label="Volume dos sons"]')?.value==='23')
      assert.equal(await page.getByLabel('Avisos de entrada e saída da call',{exact:true}).isChecked(),false)
      console.log('Sessão e mensagem recuperadas ao reabrir OK')
    }
  } finally { await instance.close() }
}

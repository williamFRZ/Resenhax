const {BrowserWindow,nativeTheme}=require('electron')

// The update prompt is served by the installed app, even when the main window is on another server.
async function confirmUpdate(parent,version,icon,dark=nativeTheme.shouldUseDarkColors) {
  if(!/^[0-9a-z.-]+$/i.test(version))return false
  const prompt=new BrowserWindow({parent,modal:true,show:false,width:470,height:340,
    resizable:false,minimizable:false,maximizable:false,autoHideMenuBar:true,icon,
    webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false,devTools:false}})
  const result=new Promise(resolve=>{
    prompt.on('closed',()=>resolve(false))
    prompt.webContents.setWindowOpenHandler(()=>({action:'deny'}))
    prompt.webContents.on('will-navigate',(event,url)=>{
      event.preventDefault()
      const target=new URL(url)
      resolve(target.origin==='https://resenhax.invalid' && target.pathname==='/atualizar')
      prompt.close()
    })
  })
  const page=`<!doctype html><html lang="pt-BR" data-theme="${dark===true?'dark':'light'}"><meta charset="utf-8">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; form-action https://resenhax.invalid">
    <title>Atualizar o Resenhax</title>
    <style>
      :root{color-scheme:light;font:14px 'Segoe UI',sans-serif;color:#103850;background:#dbf4ff}
      body{margin:0;min-height:100vh;display:grid;place-items:center;background:radial-gradient(at 85% 0%,#fff,transparent 55%),linear-gradient(145deg,#d9f4ff,#8be0ed)}
      main{box-sizing:border-box;width:calc(100% - 36px);padding:23px;border-radius:18px;background:#f6fcffe0;border:1px solid #fff;box-shadow:0 10px 28px #17588228}
      h1{font-size:23px;margin:8px 0}p{line-height:1.5;margin:8px 0 20px}
      .version{display:inline-block;padding:4px 9px;background:#c2efff;border-radius:20px;font-weight:700;color:#07517a}
      form{display:flex;justify-content:flex-end;gap:10px}
      button{font:inherit;font-weight:650;padding:8px 14px;border-radius:10px;border:1px solid #79bddb;background:#effbff;color:#103850;cursor:pointer}
      .primary{color:white;border-color:#097ba8;background:linear-gradient(#149cd0,#0073a9 53%,#075986 54%,#137cac);box-shadow:inset 0 1px 0 #ffffff80}
      button:focus-visible{outline:2px solid #0885b5;outline-offset:2px}
      :root[data-theme="dark"]{color-scheme:dark;color:#e9faff;background:#092238}
      [data-theme="dark"] body{background:linear-gradient(145deg,#13283e,#0d4961)}
      [data-theme="dark"] main{background:#0c2236eb;border-color:#39627d}
      [data-theme="dark"] button:not(.primary){background:#1d3d55;color:#e9faff;border-color:#42748f}
    </style>
    <main><span class="version">Versão ${version}</span>
      <h1>Atualizar o Resenhax?</h1>
      <p>O aplicativo vai baixar a nova versão do GitHub e reabrir. Se você estiver em uma chamada, o Resenhax tentará voltar à mesma sala.</p>
      <form action="https://resenhax.invalid/atualizar">
        <button formaction="https://resenhax.invalid/cancelar" autofocus>Agora não</button>
        <button class="primary">Atualizar</button>
      </form>
    </main></html>`
  try{
    await prompt.loadURL('data:text/html;charset=utf-8,'+encodeURIComponent(page))
    if(!prompt.isDestroyed())prompt.show()
    return await result
  }catch{
    if(!prompt.isDestroyed())prompt.close()
    return false
  }
}

module.exports={confirmUpdate}

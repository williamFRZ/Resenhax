const fs = require('node:fs')
const path = require('node:path')

const loginArgs = ['--resenhax-host']
const name = 'ResenhaxRadmin'

function hostStartup(app, data, executable) {
  const file = path.join(data, 'hospedar-ao-entrar.txt')
  function entry(target) {
    // openAtLogin only checks Electron's default registry entry on Windows.
    return app.getLoginItemSettings({path:target, args:loginArgs}).launchItems
      .find(item=>item.name===name && item.scope==='user')
  }
  function write(target, openAtLogin, enabled=openAtLogin) {
    app.setLoginItemSettings({name, path:target, args:loginArgs, openAtLogin, enabled})
    if(openAtLogin ? entry(target)?.enabled!==enabled : entry(target))
      throw new Error('O Windows não confirmou a configuração de inicialização do Resenhax.')
    fs.writeFileSync(file, openAtLogin ? target : '', 'utf8')
  }
  return {
    enabled() { return entry(executable)?.enabled===true },
    set(enabled) { write(executable, enabled) },
    migrate() {
      let previous
      try { previous=fs.readFileSync(file,'utf8').trim() }
      catch(error) { if(error.code!=='ENOENT')throw error }
      if(!previous || previous.toLowerCase()===executable.toLowerCase())return
      const item=entry(previous)
      if(item)write(executable,true,item.enabled)
    }
  }
}

module.exports = {hostStartup, loginArgs}

import { createRequire } from 'node:module'
import { dirname, join, resolve, basename } from 'node:path'
import { cpSync, copyFileSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'

const require = createRequire(import.meta.url)
const electron = dirname(require('electron'))
const out = resolve('release','Brasa-'+Date.now())
const src = join(out,'resources','app')
mkdirSync(src,{recursive:true})
for (const file of readdirSync(electron)){
  if(file==='resources')continue
  cpSync(join(electron,file),join(out,file==='electron.exe'?'Brasa.exe':file),{recursive:true})
}
for(const file of ['package.json','package-lock.json','dist','server','bin','desktop/main.cjs','desktop/preload.cjs','desktop/brasa.png']){
  cpSync(file,join(src,file),{recursive:true})
}
const lock = JSON.parse(readFileSync('package-lock.json'))
const notices=join(out,'Licencas')
mkdirSync(notices)
for (const [pkg,item] of Object.entries(lock.packages)){
  if (!pkg)continue
  if (!item.dev)cpSync(pkg,join(src,pkg),{recursive:true})
  if (item.dev && !/node_modules\/(react|react-dom|scheduler|lucide-react|livekit-client|@livekit\/(mutex|protocol)|machina|jose|events|loglevel|sdp|sdp-transform|webrtc-adapter|rxjs|tslib|typed-emitter|@fontsource-variable\/[^/]+)$/.test(pkg)) continue
  for(const file of readdirSync(pkg).filter(x=>/^(licen[sc]e|notice|copyright)([.-]|$)/i.test(x))){
    copyFileSync(join(pkg,file),join(notices,pkg.slice(13).replaceAll('/','-')+'-'+file.replace(/\.txt$/i,'')+'.txt'))
  }
}
copyFileSync('bin/LICENSE',join(notices,'livekit-server.txt'))
copyFileSync('desktop/protobuf-LICENSE.txt',join(notices,'protobuf.txt'))
writeFileSync(join(out,'LEIA-ME.txt'),'Brasa 0.1 para Windows x64\r\n\r\nExtraia a pasta inteira e execute Brasa.exe.\r\nA primeira conta administra o servidor local. Use a engrenagem para trocar a foto.\r\nNo modo local, os convites só funcionam no mesmo PC. Para entrar no servidor do grupo, use Trocar servidor na tela de entrada e cole o link HTTPS de confiança.\r\nPara voltar ao modo local, pressione Ctrl+Shift+L no aplicativo.\r\nEsta versão de teste não tem assinatura digital nem atualização automática.\r\n')
const zip=join(dirname(out),basename(out)+'-Windows-x64.zip')
execFileSync('tar.exe',['-a','-cf',zip,'-C',out,'.'],{windowsHide:true})
console.log(zip)

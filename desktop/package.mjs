import { createRequire } from 'node:module'
import { dirname, join, resolve } from 'node:path'
import { cpSync, copyFileSync, mkdirSync, readdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { NtExecutable, NtExecutableResource } from 'pe-library'
import { Data, Resource } from 'resedit'
import { renderIcon } from './icon.mjs'

const require = createRequire(import.meta.url)
const electron = dirname(require('electron'))
const build = resolve('release','build-'+Date.now())
const out = join(build,'Resenhax')
const src = join(out,'resources','app')
mkdirSync(src,{recursive:true})
for (const file of readdirSync(electron)){
  if(file==='resources' || file==='electron.exe')continue
  cpSync(join(electron,file),join(out,file),{recursive:true})
}
const exe = NtExecutable.from(readFileSync(join(electron,'electron.exe')),{ignoreCert:true})
const resources = NtExecutableResource.from(exe)
const group = Resource.IconGroupEntry.fromEntries(resources.entries)[0]
if (!group) throw new Error('Ícone original do executável não encontrado.')
const icons = [16,24,32,48,64,128,256].map(size=>Data.RawIconItem.from(renderIcon(size),size,size,32))
Resource.IconGroupEntry.replaceIconsForResource(resources.entries,group.id,group.lang,icons)
resources.outputResource(exe)
writeFileSync(join(out,'Resenhax.exe'),Buffer.from(exe.generate()))

for(const file of ['package.json','package-lock.json','dist','server','bin','desktop/main.cjs','desktop/preload.cjs','desktop/updater.cjs','desktop/host-startup.cjs','desktop/offline.cjs','desktop/update-dialog.cjs','desktop/youtube-lab.cjs','desktop/release-notes.md']){
  cpSync(file,join(src,file),{recursive:true})
}
const lock = JSON.parse(readFileSync('package-lock.json'))
const notices=join(out,'Licencas')
mkdirSync(notices)
for (const [pkg,item] of Object.entries(lock.packages)){
  if (!pkg || !existsSync(pkg))continue
  if (!item.dev)cpSync(pkg,join(src,pkg),{recursive:true})
  if (item.dev && !/node_modules\/(react|react-dom|scheduler|lucide-react|livekit-client|@livekit\/(mutex|protocol)|machina|jose|events|loglevel|sdp|sdp-transform|webrtc-adapter|rxjs|tslib|typed-emitter|@sapphi-red\/web-noise-suppressor|@fontsource-variable\/[^/]+)$/.test(pkg)) continue
  for(const file of readdirSync(pkg).filter(x=>/^(licen[sc]e|notice|copyright)([.-]|$)/i.test(x))){
    copyFileSync(join(pkg,file),join(notices,pkg.slice(13).replaceAll('/','-')+'-'+file.replace(/\.txt$/i,'')+'.txt'))
  }
}
copyFileSync('bin/LICENSE',join(notices,'livekit-server.txt'))
copyFileSync('desktop/protobuf-LICENSE.txt',join(notices,'protobuf.txt'))
copyFileSync('desktop/rnnoise-wasm-LICENSE.txt',join(notices,'rnnoise-wasm.txt'))
copyFileSync('desktop/rnnoise-LICENSE.txt',join(notices,'rnnoise.txt'))
copyFileSync('desktop/Firewall-Radmin.ps1',join(out,'Firewall-Radmin.ps1'))
copyFileSync('docs/RADMIN.md',join(out,'RADMIN.md'))
copyFileSync('docs/ATUALIZACOES.md',join(out,'ATUALIZACOES.md'))
copyFileSync('docs/PREVIA-0.4.md',join(out,'NOTAS-0.4.md'))
copyFileSync('docs/SONS.md',join(out,'SONS.md'))
writeFileSync(join(out,'LEIA-ME.txt'),[
  'Resenhax ' + lock.version + ' | Windows x64',
  '',
  'Feche a versão anterior, extraia a pasta inteira e abra Resenhax.exe.',
  'Radmin VPN: todos entram na mesma rede privada. O anfitrião mantém o PC e o app ligados.',
  'Servidor na nuvem via WireGuard: use o túnel e o certificado fornecidos pelo administrador. Com o túnel ativo, abra Trocar servidor e informe o endereço HTTPS do grupo.',
  'Anfitrião: escolha Hospedar neste PC, defina o nome do servidor e entre com seu apelido. Abra Convidar amigos > Hospedar via Radmin. Aprove os novos dispositivos.',
  'Convidado: escolha Entrar como cliente e selecione o servidor. Depois de aprovado, o mesmo dispositivo volta sozinho.',
  'Entrem em Fogueira e ativem o microfone. Em Compartilhar tela, escolha um monitor ou uma janela e marque Incluir áudio do computador se desejar.',
  'Galeria: clique na engrenagem > Alterar foto. Escolha um dos avatares da coleção.',
  'No perfil, o botão “to triste” aplica o avatar especial na hora. Ctrl+Shift+L volta ao servidor local.',
  'Veja RADMIN.md para mais detalhes, inclusive as regras de firewall opcionais e como removê-las.',
  'O botão no canto superior direito consulta as prévias publicadas no GitHub e baixa uma versão nova após sua confirmação.',
  'Esta versão de teste não tem assinatura digital.'
].join('\r\n')+'\r\n')
const zip=join(build,'Resenhax-'+lock.version+'-Windows-x64.zip')
execFileSync('tar.exe',['-a','-cf',zip,'-C',out,'.'],{windowsHide:true})
console.log(zip)

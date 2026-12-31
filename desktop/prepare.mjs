import { createHash } from 'node:crypto'
import { existsSync,readFileSync,writeFileSync,mkdirSync,unlinkSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'

if (process.platform!=='win32' || process.arch!=='x64') throw new Error('Este pacote é para Windows x64.')
const sha = data => createHash('sha256').update(data).digest('hex')
const verify = () => existsSync('bin/livekit-server.exe') && existsSync('bin/LICENSE') &&
  sha(readFileSync('bin/livekit-server.exe')) === '7a01a65b6bda14cc832a309998c41976a290364b2d55df5615b25af461b7a9b9'
if(!verify()){
  mkdirSync('bin',{recursive:true})
  const url = 'https://github.com/livekit/livekit/releases/download/v1.14.1/livekit_1.14.1_windows_amd64.zip'
  const r = await fetch(url)
  if(!r.ok) throw new Error('Falha ao baixar o LiveKit ' + r.status)
  const bytes = Buffer.from(await r.arrayBuffer())
  if(sha(bytes)!=='e97e314cde8907ed0a99aebca43f569f9e1ddb0a04e995c37bd04c4acf202734')throw new Error('Arquivo inesperado.')
  writeFileSync('bin/media.zip',bytes,{flag:'wx'})
  execFileSync('tar.exe',['-xf','bin/media.zip','-C','bin'],{windowsHide:true})
  unlinkSync('bin/media.zip')
  if(!verify())throw new Error('Falha na verificação do executável do LiveKit.')
}
console.log('Servidor LiveKit 1.14.1 pronto.')
const compiler=join(process.env.SystemRoot,'Microsoft.NET','Framework64','v4.0.30319','csc.exe')
execFileSync(compiler,['/nologo','/platform:x64','/optimize+','/out:bin\\screen-audio.exe','desktop\\ScreenAudio.cs','desktop\\MouseShortcuts.cs'],{windowsHide:true,stdio:'inherit'})

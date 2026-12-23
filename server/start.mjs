import { join, resolve } from 'node:path'
import { mkdirSync, existsSync } from 'node:fs'
import { serve } from './app.mjs'
import { localMedia } from './media.mjs'

const env = process.env
const data = resolve(env.DATA_DIR || 'data')
mkdirSync(data, { recursive:true })
const binary = env.LIVEKIT_BIN || resolve('bin/livekit-server.exe')
const proc = !env.PUBLIC_ORIGIN && !env.LIVEKIT_URL && existsSync(binary) ? await localMedia(binary) : null
const media = env.LIVEKIT_URL ? { url:env.LIVEKIT_URL, key:env.LIVEKIT_API_KEY, secret:env.LIVEKIT_API_SECRET } : proc?.media
const server = await serve({ host:env.BIND || '127.0.0.1', port:Number(env.PORT || 4390), file:join(data,'brasa.sqlite'),
  title:env.COMMUNITY_NAME || undefined, origin:env.PUBLIC_ORIGIN, bootstrap:env.BOOTSTRAP_CODE,
  dist:resolve('dist'), media })
console.log('Resenhax em ' + server.origin + (media ? ' · chamadas ativas' : ' · configure o LiveKit para chamadas'))
let closing = false
async function close() {
  if (closing) return
  closing = true
  proc?.stop()
  await server.close()
}
process.on('SIGINT',close)
process.on('SIGTERM',close)

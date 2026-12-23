import { randomBytes } from 'node:crypto'
import { writeFileSync } from 'node:fs'
const [chat,rtc] = process.argv.slice(2)
const valid = addr => typeof addr==='string' && addr.length < 254 &&
  /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(addr)
if (!valid(chat) || !valid(rtc) || chat===rtc) throw new Error('Informe dois nomes DNS distintos em minúsculas, sem protocolo ou barra.')
const key = length => randomBytes(length).toString('hex')
const fields = [
  'CHAT_DOMAIN='+chat, 'RTC_DOMAIN='+rtc, 'COMMUNITY_NAME=Turma do Resenhax',
  'LIVEKIT_API_KEY=brasa'+key(12), 'LIVEKIT_API_SECRET='+key(32), 'BOOTSTRAP_CODE='+key(24)
]
writeFileSync('.env',fields.join('\n')+'\n',{flag:'wx',mode:0o600})
console.log('Arquivo .env criado. Use BOOTSTRAP_CODE só no primeiro cadastro. Guarde o arquivo em local privado.')

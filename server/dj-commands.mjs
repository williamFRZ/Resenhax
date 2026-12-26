import {ensure} from './db.mjs'

const commands=new Map([
  ['pausa','pause'],['retomar','play'],['proxima','next'],['anterior','previous'],
  ['parar','stop'],['embaralhar','shuffle'],['repetir','repeat'],['tocar','jump'],['tempo','seek']
])
const repeatModes={desligado:'off',faixa:'track',fila:'queue'}

export function djCommand(value) {
  ensure(typeof value==='string' && value.length<=240,'Comando do DJ inválido.')
  const [,verb='',argument='']=/^\/dj(?:\s+(\S+))?(?:\s+(.+))?$/iu.exec(value.trim()) ?? []
  const action=commands.get(verb.toLowerCase().normalize('NFD').replace(/\p{M}/gu,''))
  ensure(action,'Comando inválido. Digite /dj ajuda para ver as opções.')
  if(action==='seek'){
    const parts=argument.split(':')
    ensure(parts.length<=3 && parts.every(part=>/^\d{1,5}$/.test(part)),'Informe o tempo como 90, 1:30 ou 1:02:03.')
    return {action,position:parts.reduce((total,part)=>total*60+Number(part),0)}
  }
  if(action==='repeat'){
    const mode=repeatModes[argument.trim().toLowerCase()]
    ensure(typeof mode==='string','Use /dj repetir desligado, faixa ou fila.')
    return {action,mode}
  }
  if(action==='jump'){
    ensure(argument.trim(),'Informe o nome da faixa ou sua posição na fila.')
    return {action,query:argument.trim()}
  }
  ensure(!argument,'Esse comando não precisa de um argumento.')
  return {action}
}

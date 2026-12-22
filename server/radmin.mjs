import { networkInterfaces } from 'node:os'
import { isIPv4, connect } from 'node:net'
import { createServer as https } from 'node:https'
import { createServer as tls } from 'node:tls'
import { readFile, writeFile } from 'node:fs/promises'
import { X509Certificate } from 'node:crypto'
import { join } from 'node:path'
import { localMedia } from './media.mjs'

const isVpn = ip => isIPv4(ip) && ip.startsWith('26.')
export function vpnAddress(interfaces=networkInterfaces()) {
  const adapters = Object.entries(interfaces).filter(([name])=>/^Radmin VPN(?: \d+)?$/i.test(name))
  const ips = adapters.flatMap(([,items])=>items).filter(i=>!i.internal && isVpn(i.address))
  if (ips.length !== 1) throw new Error('Ligue o Radmin VPN e confira o adaptador Radmin VPN com IPv4 26.x.x.x.')
  return ips[0].address
}

export function parseInvite(text) {
  const parts = /^wecall:\/\/(26\.\d{1,3}\.\d{1,3}\.\d{1,3}):4391\/([a-f0-9]{64})(#convite=[a-zA-Z0-9_-]{24})?$/.exec(text)
  if (!parts || !isVpn(parts[1])) throw new Error('Convite do Radmin inválido.')
  const [,ip,pin,hash=''] = parts
  return { ip,pin,origin:'https://' + ip + ':4391',hash, address:text.split('#')[0] }
}
const fingerprint = x => x.fingerprint256.replaceAll(':','').toLowerCase()

// Trust only this specific host certificate in the invitation's dedicated session.
export function matchesCertificate(pem, ip, pin, now=Date.now()) {
  try {
    const x = new X509Certificate(pem)
    return isVpn(ip) && fingerprint(x)===pin && x.checkIP(ip)===ip &&
      Date.parse(x.validFrom)<=now && now<Date.parse(x.validTo) && x.verify(x.publicKey)
  } catch { return false }
}

async function identity(data,ip) {
  const file = join(data,'radmin-tls.json')
  try {
    const stored = JSON.parse(await readFile(file,'utf8'))
    const pin = fingerprint(new X509Certificate(stored.cert))
    if (matchesCertificate(stored.cert,ip,pin,Date.now()+86400000)) return { ...stored,pin }
  } catch (err) { if (err.code!=='ENOENT') throw err }
  const { generate } = await import('selfsigned')
  const { cert,private:key } = await generate([{name:'commonName',value:ip}],{
    keySize:2048, algorithm:'sha256', notBeforeDate:new Date(Date.now()-300000),
    extensions:[{name:'basicConstraints',cA:false},{name:'extKeyUsage',serverAuth:true},
      {name:'subjectAltName',altNames:[{type:7,ip}]}]
  })
  const pin = fingerprint(new X509Certificate(cert))
  if (!matchesCertificate(cert,ip,pin)) throw new Error('Certificado inválido.')
  await writeFile(file,JSON.stringify({cert,key}),{mode:0o600})
  return { cert,key,pin }
}

export async function hostVpn({data,binary},http) {
  const ip = vpnAddress()
  const {cert,key,pin} = await identity(data,ip)
  const origin = 'https://'+ip+':4391'
  const signal = 'wss://'+ip+':4392'
  const sockets = new Set()
  const options = {cert,key,minVersion:'TLSv1.2',handshakeTimeout:10000}
  const app = https(options,(req,res)=>http.emit('request',req,res))
  app.on('upgrade',(req,socket,head)=>http.emit('upgrade',req,socket,head))
  let proc
  const media = tls(options, socket => {
    if (!proc) return socket.destroy()
    const upstream = connect({host:'127.0.0.1',port:Number(new URL(proc.media.url).port)})
    for (const [from,to] of [[socket,upstream],[upstream,socket]]) {
      from.on('error',()=>from.destroy())
      from.on('close',()=>to.destroy())
      from.pipe(to)
    }
  })
  function listen(server,port) {
    server.prependListener('connection', socket=>{
      if (!isVpn(socket.remoteAddress) || sockets.size>=180) return socket.destroy()
      sockets.add(socket)
      socket.on('close',()=>sockets.delete(socket))
    })
    return new Promise((resolve,reject)=>server.once('error',reject).listen(port,ip,resolve))
  }
  function stop() {
    for (const s of [app,media]) if (s.listening) s.close()
    for (const socket of sockets) socket.destroy()
    proc?.stop()
  }
  try {
    proc = await localMedia(binary,ip)
    await listen(media,4392)
    await listen(app,4391)
    return { origin, signal, stop, media:proc.media, ip, address:'wecall://'+ip+':4391/'+pin }
  } catch(err) { stop(); throw err }
}

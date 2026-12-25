import { networkInterfaces } from 'node:os'
import { isIPv4, connect } from 'node:net'
import { createServer as https } from 'node:https'
import { createServer as tls } from 'node:tls'
import { readFile, writeFile } from 'node:fs/promises'
import { randomBytes, X509Certificate } from 'node:crypto'
import { join } from 'node:path'
import { localMedia } from './media.mjs'
import { name, serverName } from './db.mjs'
import { createSocket } from 'node:dgram'

const isVpn = ip => isIPv4(ip) && ip.startsWith('26.')
const discoveryPort=4393
const discoveryGroup='239.255.43.93'
const probe=/^resenhax-(find|list) ([a-f0-9]{24})$/


function listenUdp(socket,port,address) {
  return new Promise((resolve,reject)=>{
    socket.once('error',reject)
    socket.bind(port,address,()=>{
      socket.removeListener('error',reject)
      resolve()
    })
  })
}

export async function advertiseVpn(ip,pin,describe=()=>[]) {
  const receiver=createSocket({type:'udp4',reuseAddr:true})
  const sender=createSocket('udp4')
  const close=()=>{for(const socket of [receiver,sender])try{socket.close()}catch{}}
  try{
    await listenUdp(sender,0,ip)
    await listenUdp(receiver,discoveryPort,'0.0.0.0')
    sender.on('error',()=>{})
    receiver.on('error',()=>{})
    try{receiver.addMembership(discoveryGroup,ip)}catch{}
    receiver.on('message',(bytes,{address,port})=>{
      if(bytes.length!==38 || !isVpn(address) || !port)return
      const query=probe.exec(bytes.toString())
      if(!query)return
      const details=query[1]==='list'?Buffer.from(JSON.stringify(describe())).toString('base64url'):''
      sender.send('resenhax-host '+query[2]+' '+pin+(details?' '+details:''),port,address,()=>{})
    })
    return close
  }catch{close();return ()=>{}}
}

export async function discoverVpn(target='') {
  const ip=vpnAddress()
  if(target && !isVpn(target))throw new Error('Use o IPv4 26.x.x.x mostrado no Radmin.')
  const socket=createSocket('udp4')
  try{
    await listenUdp(socket,0,ip)
    socket.on('error',()=>{})
    const nonce=randomBytes(12).toString('hex')
    const hosts=new Map()
    socket.on('message',(bytes,{address})=>{
      if(bytes.length<103 || bytes.length>464 || !isVpn(address))return
      const [marker,token,pin,encoded,...rest]=bytes.toString().split(' ')
      if(marker!=='resenhax-host' || token!==nonce || !/^[a-f0-9]{64}$/.test(pin) || rest.length)return
      const existing=hosts.get(address)
      if(existing?.title || (!existing && hosts.size>=12))return
      let title, hostName
      if(encoded && /^[a-zA-Z0-9_-]{1,360}$/.test(encoded)){
        try{
          const details=JSON.parse(Buffer.from(encoded,'base64url').toString('utf8'))
          if(Array.isArray(details)){
            title=serverName(details[0])
            if(details[1])hostName=name(details[1])
          }
        }catch{}
      }
      hosts.set(address,{ip:address,title,hostName,address:'wecall://'+address+':4391/'+pin})
    })
    const destinations=target?[target]:[discoveryGroup,'26.255.255.255']
    try{socket.setMulticastInterface(ip);socket.setMulticastTTL(1);socket.setBroadcast(true)}catch{}
    for(const address of destinations)for(const kind of ['find','list'])
      socket.send('resenhax-'+kind+' '+nonce,discoveryPort,address,()=>{})
    await new Promise(resolve=>setTimeout(resolve,850))
    return [...hosts.values()]
  }finally{try{socket.close()}catch{}}
}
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

export async function hostVpn({data,binary},http,describe) {
  const ip = vpnAddress()
  const {cert,key,pin} = await identity(data,ip)
  const origin = 'https://'+ip+':4391'
  const signal = 'wss://'+ip+':4392'
  const sockets = new Set()
  const options = {cert,key,minVersion:'TLSv1.2',handshakeTimeout:10000}
  const app = https(options,(req,res)=>http.emit('request',req,res))
  app.on('upgrade',(req,socket,head)=>http.emit('upgrade',req,socket,head))
  let proc, stopDiscovery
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
    stopDiscovery?.()
    for (const s of [app,media]) if (s.listening) s.close()
    for (const socket of sockets) socket.destroy()
    proc?.stop()
  }
  try {
    proc = await localMedia(binary,ip)
    await listen(media,4392)
    await listen(app,4391)
    stopDiscovery=await advertiseVpn(ip,pin,describe)
    return { origin, signal, stop, media:proc.media, ip, address:'wecall://'+ip+':4391/'+pin }
  } catch(err) { stop(); throw err }
}

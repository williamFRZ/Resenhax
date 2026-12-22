import { spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { createServer } from 'node:net'
import { createSocket } from 'node:dgram'
import { setTimeout as wait } from 'node:timers/promises'

function available(udp) {
  return new Promise((resolve,reject) => {
    const socket = udp ? createSocket('udp4') : createServer()
    socket.on('error',reject)
    socket[udp ? 'bind':'listen'](0,'127.0.0.1', () => {
      const port = socket.address().port
      socket.close(() => resolve(port))
    })
  })
}

// Test mode is isolated from the cloud configuration. Its keys expire with the process.
export async function localMedia(binary, vpnIP) {
  const port = await available(false)
  const key = 'brasa' + randomBytes(8).toString('hex')
  const secret = randomBytes(32).toString('hex')
  const config = {
    port, bind_addresses:['127.0.0.1'],
    rtc: { node_ip:vpnIP || '127.0.0.1', use_external_ip:false,
      tcp_port:vpnIP?0:await available(false), udp_port:vpnIP?7882:await available(true),
      enable_loopback_candidate:!vpnIP, ips:{ includes:[(vpnIP || '127.0.0.1')+'/32'] },
      stun_servers:['127.0.0.1:9'] },
    keys:{ [key]:secret }, logging:{ level:'warn' }
  }
  const child = spawn(binary, [], { windowsHide:true, stdio:['ignore','ignore','pipe'],
    env:{ ...process.env, LIVEKIT_CONFIG:JSON.stringify(config) } })
  let failure, errorText = ''
  child.stderr.on('data', chunk => {
    errorText = (errorText + chunk).slice(-1500)

  })
  child.once('error', err => { failure = err })
  const stop = () => { if (child.exitCode === null && !child.killed) child.kill() }
  process.once('exit', stop)
  child.once('exit', () => process.off('exit',stop))
  for (let i=0; i<90; i++) {
    if (failure) throw failure
    if (child.exitCode !== null) throw new Error('LiveKit não iniciou. ' + errorText.replaceAll(secret,'***'))
    try {
      const r = await fetch('http://127.0.0.1:' + port + '/', { signal:AbortSignal.timeout(500) })
      if (r.ok) return { stop, media:{ key,secret,url:'ws://127.0.0.1:' + port } }
    } catch { /* starting */ }
    await wait(80)
  }
  stop()
  throw new Error('Tempo de espera do LiveKit excedido.')
}

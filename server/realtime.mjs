import { WebSocketServer, WebSocket } from 'ws'

export function realtime(http, db, validOrigin, session) {
  const hub = new WebSocketServer({ noServer: true, maxPayload: 512, perMessageDeflate: false })
  const send = (client, data) => {
    if (client.bufferedAmount > 1024 * 1024 || client.until <= Date.now()) return client.terminate()
    if (client.readyState === WebSocket.OPEN) client.send(JSON.stringify(data))
  }
  const broadcast = data => {
    for (const client of hub.clients) send(client, data)
  }
  const watches=new Map()
  const sendWatch=(client,channel,state)=>{
    const time=state?state.time+(state.playing?(Date.now()-state.updated)/1000:0):0
    send(client,{type:'watch',channel,state:state?{...state,time,updated:Date.now()}:null})
  }
  function presence() {
    const online = new Map()
    for (const c of hub.clients) {
      if (!online.has(c.user) || c.voice) online.set(c.user, { id:c.user, voice:c.voice, muted:c.muted })
    }
    broadcast({ type:'presence', online:[...online.values()] })
  }
  http.on('upgrade', (req, socket, head) => {
    const s = session(req)
    if (req.url !== '/events' || !validOrigin(req) || !s) return socket.destroy()
    hub.handleUpgrade(req, socket, head, client => {
      Object.assign(client, { user:s.user, token:s.hash, until:s.expires, alive:true, voice:null, muted:true })
      client.on('pong', () => { client.alive = true })
      client.on('error', () => client.terminate())
      client.on('close', presence)
      let lastTyping = 0, lastVoice = 0
      client.on('message', raw => {
        let data
        try { data = JSON.parse(raw.toString()) } catch { return }
        const now = Date.now()
        if (data?.type === 'typing' && Number.isSafeInteger(data.channel) && now - lastTyping > 1000) {
          lastTyping = now
          broadcast({ type:'typing', user:s.user, channel:data.channel })
        }
        if(data?.type==='watch' && client.voice===data.channel) {
          const previous=watches.get(data.channel)
          const now=Date.now()
          const time=previous?previous.time+(previous.playing?(now-previous.updated)/1000:0):0
          let state
          if(data.action==='load' && typeof data.video==='string' && /^[\w-]{11}$/.test(data.video)) state={video:data.video,time:0,playing:false,updated:now}
          else if(data.action==='close')state=null
          else if(previous && ['play','pause','seek'].includes(data.action)) {
            if(data.action==='seek' && (!Number.isFinite(data.time)||data.time<0||data.time>86400))return
            state={...previous,time:data.action==='seek'?data.time:time,playing:data.action==='play'?true:data.action==='pause'?false:previous.playing,updated:now}
          } else return
          watches.set(data.channel,state)
          for(const c of hub.clients)if(c.voice===data.channel)sendWatch(c,data.channel,state)
        }
        // Presence is a display hint. LiveKit itself checks signed room grants.
        if (data?.type === 'voice' && now - lastVoice > 80) {
          lastVoice = now
          client.voice = Number.isSafeInteger(data.channel) &&
            db.get("SELECT id FROM channels WHERE kind='voice' AND id=?", data.channel)?.id || null
          if(client.voice)sendWatch(client,client.voice,watches.get(client.voice) || null)
          client.muted = !!data.muted
          presence()
        }
      })
      send(client, { type:'sync', members:db.members(), channels:db.channels(), gallery:db.gallery() })
      presence()
    })
  })
  const timer = setInterval(() => {
    db.clean()
    for (const c of hub.clients) {
      if (!c.alive || c.until <= Date.now()) c.terminate()
      else { c.alive = false; c.ping() }
    }
  }, 25000)
  return {
    broadcast,
    removeVoice(id) {
      watches.delete(id)
      for(const client of hub.clients) if(client.voice===id) client.voice=null
      presence()
    },
    revoke(hash) { for (const c of hub.clients) if (c.token === hash) c.close(4001, 'logout') },
    stop() {
      clearInterval(timer)
      for (const c of hub.clients) c.terminate()
      hub.close()
    }
  }
}

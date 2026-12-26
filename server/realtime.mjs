import { WebSocketServer, WebSocket } from 'ws'

export function realtime(http, db, validOrigin, session) {
  const hub = new WebSocketServer({ noServer: true, maxPayload: 512, perMessageDeflate: false })
  const send = (client, data) => {
    if (client.bufferedAmount > 1024 * 1024 || client.until <= Date.now()) return client.terminate()
    if (client.readyState === WebSocket.OPEN) client.send(JSON.stringify(data))
  }
  const broadcast = (data, recipients) => {
    const channel=data.message?.channel ?? data.channel
    for (const client of hub.clients) {
      if(recipients && !recipients.includes(client.user))continue
      if(channel!==undefined && !db.visibleChannel(client.user,channel))continue
      send(client,data.type==='channels'?{type:'channels',channels:db.channels(client.user)}:data)
    }
  }
  function onlineMembers() {
    const online = new Map()
    for (const c of hub.clients) {
      if (c.readyState===WebSocket.OPEN && c.until>Date.now() && (!online.has(c.user) || c.voice))
        online.set(c.user, { id:c.user, voice:c.voice, muted:c.muted, sharing:!!c.voice && !!c.sharing })
    }
    return [...online.values()]
  }
  function presence() {
    broadcast({ type:'presence', online:onlineMembers() })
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
          const channel=db.visibleChannel(s.user,data.channel)
          if(!channel || channel.kind==='voice')return
          try{db.textChannel(s.user,data.channel)}catch{return}
          lastTyping = now
          broadcast({ type:'typing', user:s.user, channel:data.channel })
        }
        // Presence is a display hint. LiveKit itself checks signed room grants.
        if (data?.type === 'voice' && now - lastVoice > 80) {
          lastVoice = now
          client.voice = Number.isSafeInteger(data.channel) &&
            db.get("SELECT id FROM channels WHERE kind='voice' AND id=?", data.channel)?.id || null
          client.muted = !!data.muted
          client.sharing = data.sharing===true
          presence()
        }
      })
      send(client, { type:'sync', members:db.members(), channels:db.channels(s.user), gallery:db.gallery() })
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
    onlineMembers,
    broadcastVoice(room,data) {
      for(const client of hub.clients)if(client.voice===room)send(client,data)
    },
    removeVoice(id) {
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

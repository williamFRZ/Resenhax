import React, { useEffect, useRef, useState } from 'react'
import { Mic, MicOff, Headphones, HeadphoneOff, Video, VideoOff, PhoneOff, MonitorUp, ScreenShareOff, AudioLines, Maximize2, Minimize2, LoaderCircle } from 'lucide-react'
import { Avatar, Icon, api } from './common'

export function useCall(report, send, connected) {
  const [channel,setChannel] = useState(null)
  const [room,setRoom] = useState(null)
  const [deaf,setDeaf] = useState(false)
  const [pending,setPending] = useState(false)
  const [expanded,expand] = useState(false)
  const [,render] = useState(0)
  const live = useRef(null), seq = useRef(0)
  const mic = !!room?.localParticipant.isMicrophoneEnabled
  function leave() {
    seq.current++
    const prev = live.current
    live.current = null
    if (prev) { prev.removeAllListeners(); prev.disconnect() }
    setRoom(null); setChannel(null); setDeaf(false); setPending(false); expand(false)
  }
  useEffect(() => () => { seq.current++; live.current?.disconnect() },[])
  useEffect(() => {
    if (!connected) return
    const t = setTimeout(()=>send({type:'voice', channel:room?channel.id:null, muted:!mic}),120)
    return () => clearTimeout(t)
  },[room,channel,mic,connected,send])
  async function join(next) {
    if (channel?.id === next.id) return expand(!expanded)
    leave()
    const current = seq.current
    setChannel(next)
    try {
      const [creds, {Room,RoomEvent,VideoPresets}] = await Promise.all([api('call',{channel:next.id}), import('livekit-client')])
      if (seq.current !== current) return
      const client = new Room({
        adaptiveStream:true, dynacast:true, videoCaptureDefaults:{resolution:VideoPresets.h360.resolution},
        audioCaptureDefaults:{ echoCancellation:true, noiseSuppression:true, autoGainControl:true },
        publishDefaults:{ simulcast:true, dtx:true, stopMicTrackOnMute:true }
      })
      live.current = client
      for (const event of ['ParticipantConnected','ParticipantDisconnected','TrackSubscribed','TrackUnsubscribed',
        'TrackMuted','TrackUnmuted','LocalTrackPublished','LocalTrackUnpublished','ActiveSpeakersChanged',
        'AudioPlaybackStatusChanged','ConnectionStateChanged']) {
        client.on(RoomEvent[event],()=>render(x=>x+1))
      }
      client.on(RoomEvent.Disconnected,()=>{
        if (live.current === client) { leave(); report('Você foi desconectado da chamada.') }
      })
      await client.connect(creds.url, creds.token)
      if (current !== seq.current) { await client.disconnect(); return }
      setRoom(client)
      client.startAudio().catch(()=>{})
    } catch(e) {
      if (current === seq.current) {
        leave()
        report(e.message.includes('Configure')?e.message:'Não foi possível entrar. Se usa Radmin, confira a VPN e as portas TCP 4392 e UDP 7882 do anfitrião.')
      }
    }
  }
  async function toggle(type) {
    if (pending || !room) return
    const local = room.localParticipant
    setPending(true)
    try {
      if (type==='mic') {
        if (!mic && deaf) setDeaf(false)
        await local.setMicrophoneEnabled(!mic)
      }
      if (type==='deaf') {
        if (mic) await local.setMicrophoneEnabled(false)
        setDeaf(!deaf)
        if (deaf) await room.startAudio()
      }
      if (type==='cam') await local.setCameraEnabled(!local.isCameraEnabled)
      if (type==='screen') await local.setScreenShareEnabled(!local.isScreenShareEnabled,{
        audio:false,resolution:{width:1280,height:720,frameRate:15},contentHint:'detail'
      },{screenShareEncoding:{maxBitrate:1500000,maxFramerate:15}})
    } catch(e) {
      if (type==='screen') report('A tela não foi compartilhada.')
      else report(e.name === 'NotFoundError'?'Dispositivo não encontrado. Confira o que está conectado.':'Verifique as permissões do microfone e da câmera.')
    } finally { setPending(false) }
  }
  useEffect(()=>{
    if (!room) return
    return window.brasa?.onMute(()=>toggle('mic'))
  },[room,mic,deaf,pending])
  return { room, channel, join, leave, toggle, mic, deaf, expanded, expand, pending }
}

function Stream({track, audio=false, silent=false, mirror=false, volume=1}) {
  const ref = useRef()
  useEffect(() => {
    const node = ref.current
    track.attach(node)
    if (audio) node.muted = silent
    return () => { track.detach(node) }
  },[track])
  useEffect(()=>{if(audio && ref.current)ref.current.volume=volume},[audio,volume])
  return audio ? <audio autoPlay muted={silent} ref={ref}/> :
    <video className={mirror?'mirror':''} autoPlay muted playsInline ref={ref}/>
}

export function CallPanel({call, people}) {
  const { channel,room,leave,toggle,mic,deaf,expanded,expand,pending } = call
  const [volumes,setVolumes] = useState({})
  if (!channel) return null
  const local = room?.localParticipant
  const peers = room ? [local,...room.remoteParticipants.values()] : []
  const screen = local?.isScreenShareEnabled, camera = local?.isCameraEnabled
  const tile = (peer,sharing=false) => {
    const person = people[peer.identity]
    const track = peer.getTrackPublication(sharing?'screen_share':'camera')?.track
    if (sharing && !track) return null
    return <div key={peer.identity + (sharing?'s':'')} className={'tile ' + (peer.isSpeaking?'talking ':'') + (sharing?'share':'')}
      onDoubleClick={()=>expand(!expanded)}>
      {track && (sharing || peer.isCameraEnabled) ? <Stream track={track} mirror={!sharing && peer === local}/> :
        <Avatar user={person} size={expanded?84:52}/>}
      {!sharing && peer!==local && <label className="peer-volume" onDoubleClick={e=>e.stopPropagation()} onClick={e=>e.stopPropagation()}>
        <span>Volume {person?.name || peer.name}</span>
        <input type="range" min="0" max="100" value={Math.round((volumes[peer.identity] ?? 1)*100)}
          aria-label={'Volume de '+(person?.name || peer.name)} onChange={e=>setVolumes(previous=>({...previous,[peer.identity]:Number(e.target.value)/100}))}/>
      </label>}
      <span>{sharing?<MonitorUp/>:!peer.isMicrophoneEnabled?<MicOff/>:peer.isSpeaking?<AudioLines/>:null}
        {person?.name || peer.name}{peer===local?' (você)':''}</span>
    </div>
  }
  return <section className={'call ' + (expanded?'expanded':'')} aria-label="Chamada">
    <div className="call-head">
      <b>{room?<AudioLines/>:<LoaderCircle className="spin"/>}{channel.name}</b>
      <small>{room?room.state==='connected'?peers.length + (peers.length===1?' pessoa':' pessoas'):'Reconectando…':'Conectando…'}</small>
      <Icon label={expanded?'Recolher chamada':'Ampliar chamada'} onClick={()=>expand(!expanded)}>{expanded?<Minimize2/>:<Maximize2/>}</Icon>
    </div>
    {room && <>
      <div className={'tiles ' + (peers.length>4?'crowded':'')}>{peers.map(p=>tile(p,true))}{peers.map(p=>tile(p))}</div>
      {peers.slice(1).flatMap(peer=>[...peer.audioTrackPublications.values()].filter(t=>t.track)
        .map(t=><Stream key={t.trackSid} track={t.track} audio silent={deaf} volume={volumes[peer.identity] ?? 1}/>))}
      {!room.canPlaybackAudio && <button className="listen" onClick={()=>room.startAudio()}>Ativar som da chamada</button>}
    </>}
    <div className="controls" title={window.brasa?'Ctrl + Shift + M alterna o microfone':''}>
      {room && <>
        <Icon className={!mic?'muted':''} disabled={pending} label={mic?'Silenciar microfone':'Ativar microfone'} onClick={()=>toggle('mic')}>{mic?<Mic/>:<MicOff/>}</Icon>
        <Icon className={deaf?'muted':''} disabled={pending} label={deaf?'Ouvir chamada':'Silenciar áudio'} onClick={()=>toggle('deaf')}>{deaf?<HeadphoneOff/>:<Headphones/>}</Icon>
        <Icon className={camera?'lit':''} disabled={pending} label={camera?'Desligar câmera':'Ativar câmera'} onClick={()=>toggle('cam')}>{camera?<Video/>:<VideoOff/>}</Icon>
        <Icon className={screen?'lit':''} disabled={pending} label={screen?'Parar de compartilhar':'Compartilhar tela'} onClick={()=>toggle('screen')}>{screen?<ScreenShareOff/>:<MonitorUp/>}</Icon>
      </>}
      <Icon label="Sair da chamada" className="hangup" onClick={leave}><PhoneOff/></Icon>
    </div>
  </section>
}

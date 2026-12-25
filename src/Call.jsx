import React, { useEffect, useRef, useState } from 'react'
import { Mic, MicOff, Headphones, HeadphoneOff, Video, VideoOff, PhoneOff, MonitorUp, ScreenShareOff, AudioLines, Maximize2, Minimize2, LoaderCircle, Settings2, VolumeX } from 'lucide-react'
import {voiceEffect} from './voice-effect'
import { Avatar, Icon, Modal, api } from './common'

export function useCall(report, send, connected) {
  const [channel,setChannel] = useState(null)
  const [room,setRoom] = useState(null)
  const [deaf,setDeaf] = useState(false)
  const [pending,setPending] = useState(false)
  const [expanded,expand] = useState(false)
  const [,render] = useState(0)
  const [noise,setNoise]=useState(true)
  const [effect,setEffect]=useState('normal')
  const [shareAudio,setShareAudio]=useState(false)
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
        await local.setMicrophoneEnabled(!mic,{echoCancellation:true,noiseSuppression:noise,autoGainControl:true,...(effect!=='normal'?{processor:voiceEffect(effect)}:{})})
      }
      if (type==='deaf') {
        if (mic) await local.setMicrophoneEnabled(false)
        setDeaf(!deaf)
        if (deaf) await room.startAudio()
      }
      if (type==='cam') await local.setCameraEnabled(!local.isCameraEnabled)
      if (type==='screen') await local.setScreenShareEnabled(!local.isScreenShareEnabled,{
        audio:shareAudio,resolution:{width:3840,height:2160,frameRate:30},contentHint:'detail'
      },{screenShareEncoding:{maxBitrate:6000000,maxFramerate:30}})
    } catch(e) {
      if (type==='screen') report('A tela não foi compartilhada.')
      else report(e.name === 'NotFoundError'?'Dispositivo não encontrado. Confira o que está conectado.':'Verifique as permissões do microfone e da câmera.')
    } finally { setPending(false) }
  }
  useEffect(()=>{
    if (!room) return
    return window.brasa?.onMute(action=>toggle(action==='deaf'?'deaf':'mic'))
  },[room,mic,deaf,pending,noise,effect,shareAudio])
  return { room, channel, join, leave, toggle, mic, deaf, expanded, expand, pending, noise, setNoise, shareAudio, setShareAudio, effect, setEffect, report }
}

function resizeVideo({currentTarget:video}) {
  const tile=video.closest('.share')
  if(tile && video.videoWidth && video.videoHeight)tile.style.aspectRatio=video.videoWidth+'/'+video.videoHeight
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
    <video onLoadedMetadata={resizeVideo} onResize={resizeVideo} className={mirror?'mirror':''} autoPlay muted playsInline ref={ref}/>
}

export function CallPanel({call, people}) {
  const { channel,room,leave,toggle,mic,deaf,expanded,expand,pending } = call
  const [volumes,setVolumes] = useState({})
  const [muted,setMuted]=useState({})
  const [hidden,setHidden]=useState({})
  const [screenMute,setScreenMute]=useState({})
  const [settings,setSettings]=useState(false)
  const [keys,setKeys]=useState({mic:'Ctrl+Shift+M',deaf:'Ctrl+Shift+D'})
  useEffect(()=>{
    let active=true
    window.brasa?.shortcuts?.().then(value=>{if(active)setKeys(value)}).catch(()=>{})
    return ()=>{active=false}
  },[])
  if (!channel) return null
  const local = room?.localParticipant
  const peers = room ? [local,...room.remoteParticipants.values()] : []
  const screen = local?.isScreenShareEnabled, camera = local?.isCameraEnabled
  const tile = (peer,sharing=false) => {
    const person = people[peer.identity]
    const track = peer.getTrackPublication(sharing?'screen_share':'camera')?.track
    if (sharing && (!track || hidden[peer.identity])) return null
    return <div key={peer.identity + (sharing?'s':'')} className={'tile ' + (peer.isSpeaking?'talking ':'') + (sharing?'share':'')}
      onDoubleClick={e=>{if(sharing)e.currentTarget.requestFullscreen().catch(()=>{});else expand(!expanded)}}>
      {track && (sharing || peer.isCameraEnabled) ? <Stream track={track} mirror={!sharing && peer === local}/> :
        <Avatar user={person} size={expanded?84:52}/>}
      {sharing && <div className="share-actions">
        <Icon label="Tela cheia" onClick={e=>e.currentTarget.closest('.tile').requestFullscreen().catch(()=>{})}><Maximize2/></Icon>
        {peer!==local && <><Icon label={screenMute[peer.identity]?'Ouvir tela':'Mutar tela'} onClick={()=>setScreenMute(v=>({...v,[peer.identity]:!v[peer.identity]}))}><VolumeX/></Icon>
        <Icon label="Ocultar tela" onClick={()=>setHidden(v=>({...v,[peer.identity]:true}))}><ScreenShareOff/></Icon></>}
      </div>}
      {!sharing && peer!==local && <button className="peer-mute" onClick={()=>setMuted(v=>({...v,[peer.identity]:!v[peer.identity]}))}>{muted[peer.identity]?'Ouvir usuário':'Mutar usuário'}</button>}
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
        .map(t=><Stream key={t.trackSid} track={t.track} audio silent={deaf || (t.source==='screen_share_audio'?!!screenMute[peer.identity]:!!muted[peer.identity])} volume={t.source==='screen_share_audio'?1:volumes[peer.identity] ?? 1}/>))}
      {peers.filter(peer=>hidden[peer.identity]).map(peer=><button key={peer.identity} className="btn secondary" onClick={()=>setHidden(v=>({...v,[peer.identity]:false}))}>Mostrar tela de {people[peer.identity]?.name || peer.name}</button>)}
      {!room.canPlaybackAudio && <button className="listen" onClick={()=>room.startAudio()}>Ativar som da chamada</button>}
    </>}
    <div className="controls">
      {room && <>
        <Icon className={!mic?'muted':''} disabled={pending} label={mic?'Silenciar microfone':'Ativar microfone'} onClick={()=>toggle('mic')}>{mic?<Mic/>:<MicOff/>}</Icon>
        <Icon className={deaf?'muted':''} disabled={pending} label={deaf?'Ouvir chamada':'Silenciar áudio'} onClick={()=>toggle('deaf')}>{deaf?<HeadphoneOff/>:<Headphones/>}</Icon>
        <Icon className={camera?'lit':''} disabled={pending} label={camera?'Desligar câmera':'Ativar câmera'} onClick={()=>toggle('cam')}>{camera?<Video/>:<VideoOff/>}</Icon>
        <Icon className={screen?'lit':''} disabled={pending} label={screen?'Parar de compartilhar':'Compartilhar tela'} onClick={()=>toggle('screen')}>{screen?<ScreenShareOff/>:<MonitorUp/>}</Icon>
      </>}
      <Icon label="Configurações de áudio" onClick={()=>setSettings(true)}><Settings2/></Icon>
      <Icon label="Sair da chamada" className="hangup" onClick={leave}><PhoneOff/></Icon>
    </div>
    {settings && <Modal title="Áudio e transmissão" close={()=>setSettings(false)}>
      {window.brasa?.shortcuts && <form className="stack" onSubmit={async e=>{
        e.preventDefault()
        const form=e.currentTarget
        const data=new FormData(form)
        try{setKeys(await window.brasa.shortcuts({mic:data.get('mic'),deaf:data.get('deaf')}));form.querySelector('output').textContent='Atalhos salvos.'}
        catch(error){form.querySelector('output').textContent=error.message}
      }}>
        <label>Atalho do microfone<input name="mic" defaultValue={keys.mic}/></label>
        <label>Atalho do áudio<input name="deaf" defaultValue={keys.deaf}/></label>
        <button className="btn secondary">Salvar atalhos</button><output role="status"/>
      </form>}
      <label>Efeito de voz<select value={call.effect} onChange={async e=>{
        const mode=e.target.value
        try{
          const track=room?.localParticipant.getTrackPublication('microphone')?.track
          if(track){if(mode==='normal')await track.stopProcessor();else await track.setProcessor(voiceEffect(mode))}
          call.setEffect(mode)
        }catch{call.report('Não foi possível aplicar o efeito de voz.')}
      }}><option value="normal">Natural</option><option value="radio">Rádio</option><option value="robot">Robô</option></select></label>
      <label><input type="checkbox" checked={call.noise} onChange={async e=>{
        const value=e.target.checked
        try{await room?.localParticipant.getTrackPublication('microphone')?.track?.restartTrack({echoCancellation:true,noiseSuppression:value,autoGainControl:true});call.setNoise(value)}catch{call.report('Não foi possível alterar a redução de ruído.')}
      }}/> Reduzir ruído do microfone</label>
      <label><input type="checkbox" checked={call.shareAudio} onChange={e=>call.setShareAudio(e.target.checked)}/> Compartilhar áudio do computador na próxima transmissão</label>
    </Modal>}
  </section>
}

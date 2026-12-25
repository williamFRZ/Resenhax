import React, { useEffect, useRef, useState } from 'react'
import { Mic, MicOff, Headphones, HeadphoneOff, Video, VideoOff, PhoneOff, MonitorUp, ScreenShareOff, AudioLines, Maximize2, Minimize2, LoaderCircle, Settings2, VolumeX } from 'lucide-react'
import {ShortcutRecorder} from './ShortcutRecorder'
import {voiceEffect} from './voice-effect'
import { Avatar, Icon, Modal, api } from './common'
import {playSound,muteCallSounds,resetCallSounds} from './sounds'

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
  const ready=useRef(false), quiet=useRef(deaf)
  quiet.current=deaf
  useEffect(()=>{muteCallSounds(deaf);return ()=>muteCallSounds(false)},[deaf])
  const mic = !!room?.localParticipant.isMicrophoneEnabled
  function leave() {
    seq.current++
    const prev = live.current
    const notify=ready.current && !quiet.current
    ready.current=false
    resetCallSounds()
    live.current = null
    if (prev) { prev.removeAllListeners(); prev.disconnect() }
    if(notify)playSound('leave')
    setRoom(null); setChannel(null); setDeaf(false); setPending(false); expand(false)
  }
  useEffect(() => () => {
    seq.current++;ready.current=false
    resetCallSounds()
    live.current?.removeAllListeners();live.current?.disconnect()
  },[])
  useEffect(() => {
    if (!connected) return
    const t = setTimeout(()=>send({type:'voice', channel:room?channel.id:null, muted:!mic}),120)
    return () => clearTimeout(t)
  },[room,channel,mic,connected,send])
  async function join(next) {
    if (channel?.id === next.id) return
    leave()
    const current = seq.current
    setChannel(next)
    try {
      const [creds, {Room,RoomEvent,VideoPresets}] = await Promise.all([api('call',{channel:next.id}), import('livekit-client')])
      if (seq.current !== current) return
      const client = new Room({
        adaptiveStream:true, dynacast:true, videoCaptureDefaults:{resolution:VideoPresets.h360.resolution},
        audioCaptureDefaults:{ echoCancellation:true, noiseSuppression:false, autoGainControl:true },
        publishDefaults:{ simulcast:true, dtx:true, stopMicTrackOnMute:true }
      })
      live.current = client
      const participantNotice=(peer,kind)=>{
        if(live.current!==client || !ready.current || client.state!=='connected')return
        report((peer.name || 'Uma pessoa')+(kind==='join'?' entrou na call.':' saiu da call.'))
        if(!quiet.current)playSound(kind)
      }
      client.on(RoomEvent.ParticipantConnected,peer=>participantNotice(peer,'join'))
      client.on(RoomEvent.ParticipantDisconnected,peer=>participantNotice(peer,'leave'))
      client.on(RoomEvent.Reconnecting,()=>{ready.current=false;resetCallSounds()})
      client.on(RoomEvent.Reconnected,()=>{if(live.current===client)ready.current=true})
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
      ready.current=true
      setRoom(client)
      playSound('join')
      client.startAudio().catch(()=>{})
    } catch(e) {
      if (current === seq.current) {
        leave()
        report(e.message.includes('Configure')?e.message:'Não foi possível entrar. Se usa Radmin, confira a VPN e as portas TCP 4392 e UDP 7882 do anfitrião.')
      }
    }
  }
  const fallback=()=>report('O filtro avançado não carregou. Usando a redução de ruído do sistema.')
  const processor=(mode,suppression)=>mode!=='normal' || suppression ? voiceEffect(mode,suppression,fallback) : undefined
  async function applyProcessor(track,next) {
    if(track.getProcessor()?.name===next?.name)return
    await track.applyConstraints({noiseSuppression:false})
    if(next)await track.setProcessor(next)
    else await track.stopProcessor()
  }
  async function configureMic(mode,suppression) {
    if(pending)return
    setPending(true)
    setEffect(mode)
    setNoise(suppression)
    try {
      const track=room?.localParticipant.getTrackPublication('microphone')?.track
      if(track && mic)await applyProcessor(track,processor(mode,suppression))
    }catch{
      setEffect(effect)
      setNoise(noise)
      report('Não foi possível alterar o filtro do microfone.')
    }
    finally{setPending(false)}
  }
  async function toggle(type) {
    if (pending || !room) return
    const local = room.localParticipant
    setPending(true)
    try {
      if (type==='mic') {
        if (!mic && deaf) setDeaf(false)
        const next=processor(effect,noise)
        const publication=await local.setMicrophoneEnabled(!mic,{echoCancellation:true,noiseSuppression:noise,autoGainControl:true})
        if(!mic && publication?.track)await applyProcessor(publication.track,next)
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
  return { room, channel, join, leave, toggle, mic, deaf, expanded, expand, pending, noise, configureMic, shareAudio, setShareAudio, effect, report }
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

export function CallPanel({call, people, visible, onShow}) {
  const { channel,room,leave,toggle,mic,deaf,expanded,expand,pending } = call
  const [volumes,setVolumes] = useState({})
  const [muted,setMuted]=useState({})
  const [hidden,setHidden]=useState({})
  const [screenMute,setScreenMute]=useState({})
  const [settings,setSettings]=useState(false)
  const [fullscreen,setFullscreen]=useState(null)
  useEffect(()=>{
    const update=()=>setFullscreen(document.fullscreenElement?.dataset.share || null)
    document.addEventListener('fullscreenchange',update)
    return ()=>document.removeEventListener('fullscreenchange',update)
  },[])
  function toggleFullscreen(element) {
    const task=document.fullscreenElement ? document.exitFullscreen() : element.requestFullscreen()
    task.catch(()=>call.report('Não foi possível mudar o modo de tela cheia.'))
  }
  if (!channel) return null
  const local = room?.localParticipant
  const peers = room ? [local,...room.remoteParticipants.values()] : []
  const screen = local?.isScreenShareEnabled, camera = local?.isCameraEnabled
  const tile = (peer,sharing=false) => {
    const person = people[peer.identity]
    const track = peer.getTrackPublication(sharing?'screen_share':'camera')?.track
    if (sharing && (!track || hidden[peer.identity])) return null
    return <div key={peer.identity + (sharing?'s':'')} className={'tile ' + (peer.isSpeaking?'talking ':'') + (sharing?'share':'')}
      data-share={sharing?peer.identity:undefined}
      onDoubleClick={e=>{if(e.target.closest('button,input'))return;if(sharing)toggleFullscreen(e.currentTarget);else expand(!expanded)}}>
      {track && (sharing || peer.isCameraEnabled) ? <Stream track={track} mirror={!sharing && peer === local}/> :
        <Avatar user={person} size={expanded?84:52}/>}
      {sharing && <div className="share-actions">
        <Icon label={fullscreen===peer.identity?'Sair da tela cheia':'Tela cheia'} onClick={e=>toggleFullscreen(e.currentTarget.closest('.tile'))}>{fullscreen===peer.identity?<Minimize2/>:<Maximize2/>}</Icon>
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
  return <section className={'call '+(visible?'call-view':'call-dock')+(visible && expanded?' expanded':'')} aria-label="Chamada">
    {visible && <div className="call-head">
      <b>{room?<AudioLines/>:<LoaderCircle className="spin"/>}{channel.name}</b>
      <small>{room?room.state==='connected'?peers.length + (peers.length===1?' pessoa':' pessoas'):'Reconectando…':'Conectando…'}</small>
      <Icon label={expanded?'Recolher chamada':'Ampliar chamada'} onClick={()=>expand(!expanded)}>{expanded?<Minimize2/>:<Maximize2/>}</Icon>
    </div>}
    {room && <>
      {visible && <div className={'tiles ' + (peers.length>4?'crowded':'')}>{peers.map(p=>tile(p,true))}{peers.map(p=>tile(p))}</div>}
      {peers.slice(1).flatMap(peer=>[...peer.audioTrackPublications.values()].filter(t=>t.track)
        .map(t=><Stream key={t.trackSid} track={t.track} audio silent={deaf || (t.source==='screen_share_audio'?!!screenMute[peer.identity]:!!muted[peer.identity])} volume={t.source==='screen_share_audio'?1:volumes[peer.identity] ?? 1}/>))}
      {visible && peers.filter(peer=>hidden[peer.identity]).map(peer=><button key={peer.identity} className="btn secondary" onClick={()=>setHidden(v=>({...v,[peer.identity]:false}))}>Mostrar tela de {people[peer.identity]?.name || peer.name}</button>)}
      {!room.canPlaybackAudio && <button className="listen" onClick={()=>room.startAudio()}>Ativar som da chamada</button>}
    </>}
    <div className="controls">
      {!visible && <button className="return-call btn secondary" onClick={onShow}><AudioLines/><span>{channel.name}</span></button>}
      {room && <>
        <Icon className={!mic?'muted':''} disabled={pending} label={mic?'Silenciar microfone':'Ativar microfone'} onClick={()=>toggle('mic')}>{mic?<Mic/>:<MicOff/>}</Icon>
        <Icon className={deaf?'muted':''} disabled={pending} label={deaf?'Ouvir chamada':'Silenciar áudio'} onClick={()=>toggle('deaf')}>{deaf?<HeadphoneOff/>:<Headphones/>}</Icon>
        {(visible || camera) && <Icon className={camera?'lit':''} disabled={pending} label={camera?'Desligar câmera':'Ativar câmera'} onClick={()=>toggle('cam')}>{camera?<Video/>:<VideoOff/>}</Icon>}
        {(visible || screen) && <Icon className={screen?'lit':''} disabled={pending} label={screen?'Parar de compartilhar':'Compartilhar tela'} onClick={()=>toggle('screen')}>{screen?<ScreenShareOff/>:<MonitorUp/>}</Icon>}
      </>}
      <Icon label="Configurações de áudio" onClick={()=>setSettings(true)}><Settings2/></Icon>
      <Icon label="Sair da chamada" className="hangup" onClick={leave}><PhoneOff/></Icon>
    </div>
    {settings && <Modal title="Áudio e transmissão" close={()=>setSettings(false)}>
      {window.brasa?.shortcuts && <ShortcutRecorder/>}
      <label>Efeito de voz<select disabled={pending} value={call.effect} onChange={e=>call.configureMic(e.target.value,call.noise)}>
        <option value="normal">Natural</option><option value="radio">Rádio</option><option value="robot">Robô</option>
        <option value="chipmunk">Voz de esquilo</option>
      </select></label>
      <label><input type="checkbox" disabled={pending} checked={call.noise}
        onChange={e=>call.configureMic(call.effect,e.target.checked)}/> Supressão avançada de ruído</label>
      <label><input type="checkbox" checked={call.shareAudio} onChange={e=>call.setShareAudio(e.target.checked)}/> Compartilhar áudio do computador na próxima transmissão</label>
    </Modal>}
  </section>
}

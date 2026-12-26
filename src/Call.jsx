import React, { useEffect, useRef, useState } from 'react'
import { Mic, MicOff, Headphones, HeadphoneOff, Video, VideoOff, PhoneOff, MonitorUp, ScreenShareOff, AudioLines, Maximize2, Minimize2, LoaderCircle, Settings2, Volume2, VolumeX, Users } from 'lucide-react'
import {ShortcutRecorder} from './ShortcutRecorder'
import {AudioDeviceSettings,useAudioDevices} from './AudioDevices'
import {voiceEffect} from './voice-effect'
import { Avatar, Icon, Modal, api } from './common'
import {playSound,muteCallSounds,resetCallSounds} from './sounds'
import {useVoiceActivity} from './voiceActivity'

export function useCall(report, send, connected) {
  const [channel,setChannel] = useState(null)
  const [room,setRoom] = useState(null)
  const [deaf,setDeaf] = useState(false)
  const [pending,setPending] = useState(false)
  const [settings,setSettings]=useState(false)
  const [volumes,setVolumes]=useState({})
  const [muted,setMuted]=useState({})
  const [,render] = useState(0)
  const [noise,setNoise]=useState(true)
  const [effect,setEffect]=useState('normal')
  const audio=useAudioDevices(room,settings,report)
  const speaking=useVoiceActivity(room)
  const live = useRef(null), seq = useRef(0)
  const ready=useRef(false), quiet=useRef(deaf)
  quiet.current=deaf
  useEffect(()=>{muteCallSounds(deaf);return ()=>muteCallSounds(false)},[deaf])
  const mic = !!room?.localParticipant.isMicrophoneEnabled
  const sharing=!!room?.localParticipant.isScreenShareEnabled
  function leave() {
    seq.current++
    const prev = live.current
    const notify=ready.current && !quiet.current
    ready.current=false
    resetCallSounds()
    live.current = null
    if (prev) { prev.removeAllListeners(); prev.disconnect() }
    if(notify)playSound('leave')
    setRoom(null); setChannel(null); setDeaf(false); setPending(false); setSettings(false)
  }
  useEffect(() => () => {
    seq.current++;ready.current=false
    resetCallSounds()
    live.current?.removeAllListeners();live.current?.disconnect()
  },[])
  useEffect(() => {
    if (!connected) return
    const t = setTimeout(()=>send({type:'voice', channel:room?channel.id:null, muted:!mic, sharing}),120)
    return () => clearTimeout(t)
  },[room,channel,mic,sharing,connected,send])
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
      setPending(true)
      setRoom(client)
      playSound('join')
      client.startAudio().catch(()=>{})
      try {
        await enableMic(client)
      }catch{
        if(live.current===client)report('Você entrou na chamada. Permita o acesso ao microfone para falar.')
      }finally{
        if(live.current===client)setPending(false)
      }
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
  async function enableMic(client) {
    const requested=audio.microphone(await audio.refresh())
    if(live.current!==client)return
    const publication=await client.localParticipant.setMicrophoneEnabled(true,{echoCancellation:true,noiseSuppression:noise,autoGainControl:true,
      deviceId:requested==='default'?'default':{exact:requested}})
    if(!publication?.track || live.current!==client)return
    const preferred=audio.microphone(await audio.refresh())
    const actual=await publication.track.getDeviceId(false)
    if(live.current!==client)return
    if(preferred!==requested || (preferred!=='default' && preferred!==actual))await client.switchActiveDevice('audioinput',preferred).catch(()=>{
      if(live.current===client)report('O microfone escolhido não está disponível. Usando o microfone atual.')
    })
    if(live.current===client)await applyProcessor(publication.track,processor(effect,noise))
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
        if(mic)await local.setMicrophoneEnabled(false)
        else await enableMic(room)
      }
      if (type==='deaf') {
        if (mic) await local.setMicrophoneEnabled(false)
        setDeaf(!deaf)
        if (deaf) await room.startAudio()
      }
      if (type==='cam') await local.setCameraEnabled(!local.isCameraEnabled)
      if (type==='screen') await local.setScreenShareEnabled(!local.isScreenShareEnabled,{
        audio:!window.brasa || window.brasa.screenAudioChoice===true,resolution:{width:3840,height:2160,frameRate:30},contentHint:'detail'
      },{screenShareEncoding:{maxBitrate:6000000,maxFramerate:30}})
    } catch(e) {
      if (type==='screen') report('A tela não foi compartilhada.')
      else report(e.name === 'NotFoundError'?'Dispositivo não encontrado. Confira o que está conectado.':'Verifique as permissões do microfone e da câmera.')
    } finally { setPending(false) }
  }
  useEffect(()=>{
    if (!room) return
    return window.brasa?.onMute(action=>toggle(action==='deaf'?'deaf':'mic'))
  },[room,mic,deaf,pending,noise,effect])
  return { room, channel, join, leave, toggle, mic, deaf, pending, noise, configureMic, effect, report,
    settings,setSettings,volumes,muted,audio,speaking,
    setVolume:(id,value)=>setVolumes(previous=>({...previous,[id]:value})),
    toggleMute:id=>setMuted(previous=>({...previous,[id]:!previous[id]})) }
}

function resizeVideo({currentTarget:video}) {
  const tile=video.closest('.stage-tile')
  if(tile && video.videoWidth && video.videoHeight)
    tile.style.setProperty('--share-ratio',video.videoWidth/video.videoHeight)
}

function Stream({track, audio=false, silent=false, mirror=false, volume=1}) {
  const ref = useRef()
  useEffect(() => {
    const node = ref.current
    track.attach(node)
    return () => { track.detach(node) }
  },[track])
  useEffect(()=>{
    if(!audio)return
    ref.current.muted=silent
    ref.current.volume=volume
  },[track,audio,silent,volume])
  return audio ? <audio autoPlay muted={silent} ref={ref}/> :
    <video onLoadedMetadata={resizeVideo} onResize={resizeVideo} className={mirror?'mirror':''} autoPlay muted playsInline ref={ref}/>
}

export function PeerAudio({call,id,name}) {
  const muted=!!call.muted[id]
  const label=muted?'Ouvir usuário':'Mutar usuário'
  return <>
    <label className="peer-volume">
      <span>Volume {name}</span>
      <input type="range" min="0" max="100" value={Math.round((call.volumes[id] ?? 1)*100)}
        aria-label={'Volume de '+name} onChange={e=>call.setVolume(id,Number(e.target.value)/100)}/>
    </label>
    <button className="peer-mute btn secondary" aria-label={label} title={label} aria-pressed={muted} onClick={()=>call.toggleMute(id)}>
      {muted?<VolumeX/>:<Volume2/>}<span>{label}</span>
    </button>
  </>
}

export function CallPanel({call, people, visible, onShow}) {
  const { channel,room,leave,toggle,mic,deaf,pending,volumes,muted,settings,setSettings } = call
  const [hidden,setHidden]=useState({})
  const [screenVolumes,setScreenVolumes]=useState({})
  const [screenMute,setScreenMute]=useState({})
  const [hidePeople,setHidePeople]=useState(false)
  const [fullscreen,setFullscreen]=useState(null)
  const [focus,setFocus]=useState(null)
  const local = room?.localParticipant
  const peers = room ? [local,...room.remoteParticipants.values()] : []
  const shares=peers.filter(peer=>peer.getTrackPublication('screen_share')?.track && !hidden[peer.identity])
  const focused=focus?.source==='screen_share'
    ?shares.find(peer=>peer.identity===focus.id)
    :focus && peers.find(peer=>peer.identity===focus.id && peer.isCameraEnabled && peer.getTrackPublication('camera')?.track)
  useEffect(()=>{
    if(focus && !focused)setFocus(null)
  },[focus,focused])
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
  const screen = local?.isScreenShareEnabled, camera = local?.isCameraEnabled
  const tile = (peer,sharing=false,inStage=sharing) => {
    const person = people[peer.identity]
    const talking=call.speaking.has(peer.identity)
    const source=sharing?'screen_share':'camera'
    const track=peer.getTrackPublication(source)?.track
    const active=track && (sharing || peer.isCameraEnabled)
    if (sharing && (!track || hidden[peer.identity])) return null
    return <div key={peer.identity + (sharing?'s':'')} className={'tile ' + (!sharing && talking?'talking ':'') + (inStage?'stage-tile ':'')+(sharing?'share':'')}
      data-share={sharing?peer.identity:undefined}
      onDoubleClick={active?e=>{
        if(e.target.closest('button,input,label,.share-actions'))return
        setFocus(previous=>previous?.id===peer.identity && previous.source===source?null:{id:peer.identity,source})
      }:undefined}>
      {active ? <Stream track={track} mirror={!sharing && peer === local}/> :
        <Avatar user={person} size={44}/>}
      {sharing && <div className="share-actions">
        <Icon label={fullscreen===peer.identity?'Sair da tela cheia':'Tela cheia'} onClick={e=>toggleFullscreen(e.currentTarget.closest('.tile'))}>{fullscreen===peer.identity?<Minimize2/>:<Maximize2/>}</Icon>
        {peer!==local && <>
        {peer.getTrackPublication('screen_share_audio')?.track && <div className="share-mixer">
          <Icon label={screenMute[peer.identity]?'Ouvir tela':'Mutar tela'} onClick={()=>setScreenMute(v=>({...v,[peer.identity]:!v[peer.identity]}))}>{screenMute[peer.identity]?<VolumeX/>:<Volume2/>}</Icon>
          <input type="range" min="0" max="100" aria-label={'Volume da transmissão de '+(person?.name || peer.name)}
            value={Math.round((screenVolumes[peer.identity] ?? 1)*100)}
            onChange={e=>setScreenVolumes(v=>({...v,[peer.identity]:Number(e.target.value)/100}))}/>
          <output>{Math.round((screenVolumes[peer.identity] ?? 1)*100)}%</output>
        </div>}
        <Icon label="Ocultar tela" onClick={()=>setHidden(v=>({...v,[peer.identity]:true}))}><ScreenShareOff/></Icon></>}
      </div>}
      {!inStage && peer!==local && <PeerAudio call={call} id={peer.identity} name={person?.name || peer.name}/>}
      {peer.isScreenShareEnabled && !sharing && <b className="live-badge">Ao vivo</b>}
      <span>{sharing?<MonitorUp/>:!peer.isMicrophoneEnabled?<MicOff/>:talking?<AudioLines/>:null}
        {person?.name || peer.name}{peer===local?' (você)':''}</span>
    </div>
  }
  return <section className={'call '+(visible?'call-view':'call-dock')} aria-label="Chamada">
    {visible && room?.state!=='connected' && <div className="call-status" role="status"><LoaderCircle className="spin"/>{room?'Reconectando…':'Conectando…'}</div>}
    {room && <>
      {visible && <>
        <div className="share-stage" data-multiple={!focused && shares.length>1} data-focus={focused?focus.source:undefined}>
          {focused
            ? <div className="share-slot" key={focused.identity}>{tile(focused,focus.source==='screen_share',true)}</div>
            : shares.map(peer=><div className="share-slot" key={peer.identity}>{tile(peer,true)}</div>)}
        </div>
        {peers.filter(peer=>hidden[peer.identity] && peer.getTrackPublication('screen_share')?.track).map(peer=><button key={peer.identity} className="btn secondary" onClick={()=>setHidden(v=>({...v,[peer.identity]:false}))}>Mostrar tela de {people[peer.identity]?.name || peer.name}</button>)}
        {!hidePeople && <div className="participant-strip" aria-label="Participantes da chamada">{peers.map(peer=>tile(peer))}</div>}
      </>}
      {peers.slice(1).flatMap(peer=>[...peer.audioTrackPublications.values()].filter(t=>t.track)
        .map(t=><Stream key={t.trackSid} track={t.track} audio silent={deaf || (t.source==='screen_share_audio'?!!screenMute[peer.identity]:!!muted[peer.identity])}
          volume={(t.source==='screen_share_audio'?screenVolumes:volumes)[peer.identity] ?? 1}/>))}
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
      {focused && visible && <button className="btn secondary" onClick={()=>setFocus(null)}>Voltar à grade</button>}
      {room && visible && <Icon label={hidePeople?'Mostrar participantes da chamada':'Ocultar participantes da chamada'}
        aria-pressed={hidePeople} onClick={()=>setHidePeople(value=>!value)}><Users/></Icon>}
      <Icon label="Configurações de áudio" onClick={()=>setSettings(true)}><Settings2/></Icon>
      <Icon label="Sair da chamada" className="hangup" onClick={leave}><PhoneOff/></Icon>
    </div>
    {settings && <Modal title="Configurações de áudio" close={()=>setSettings(false)}>
      <AudioDeviceSettings audio={call.audio} pending={pending}/>
      {window.brasa?.shortcuts && <ShortcutRecorder/>}
      <label>Efeito de voz<select disabled={pending} value={call.effect} onChange={e=>call.configureMic(e.target.value,call.noise)}>
        <option value="normal">Natural</option><option value="radio">Rádio</option><option value="robot">Robô</option>
        <option value="chipmunk">Voz de esquilo</option>
      </select></label>
      <label><input type="checkbox" disabled={pending} checked={call.noise}
        onChange={e=>call.configureMic(call.effect,e.target.checked)}/> Supressão avançada de ruído</label>
    </Modal>}
  </section>
}

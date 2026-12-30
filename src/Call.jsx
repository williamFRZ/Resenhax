import React, { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Mic, MicOff, ArrowDown, ArrowUp, Headphones, HeadphoneOff, Video, VideoOff, PhoneOff, MonitorUp, ScreenShareOff, ChevronDown, AudioLines, Maximize2, Minimize2, LoaderCircle, Settings2, Volume2, VolumeX, Activity } from 'lucide-react'
import {Soundboard} from './Soundboard'
import {CallDj} from './CallDj'
import {ShortcutRecorder} from './ShortcutRecorder'
import {AudioDeviceSettings,useAudioDevices} from './AudioDevices'
import {voiceEffect} from './voice-effect'
import { Avatar, Icon, Modal, api } from './common'
import {playSound,muteCallSounds,resetCallSounds} from './sounds'
import {useVoiceActivity} from './voiceActivity'
import {useLocalShortcuts,holdLabel,keyboardHoldShortcut,mouseShortcut,storedHoldShortcut} from './local-shortcuts'
import {sharePresets,defaultShareQuality} from './share-quality'
import {openScreenAudio} from './screen-audio'
import {usePeerVolumes} from './playback-volume'

export function useCall(report, send, connected, memberId) {
  const [channel,setChannel] = useState(null)
  const [room,setRoom] = useState(null)
  const [deaf,setDeaf] = useState(false)
  const [pending,setPending] = useState(false)
  const [screenInfo,setScreenInfo]=useState(null)
  const [settings,setSettings]=useState(false)
  const [volumes,setVolume]=usePeerVolumes(memberId)
  const [muted,setMuted]=useState({})
  const [,render] = useState(0)
  const [noise,setNoise]=useState(true)
  const [effect,setEffect]=useState('normal')
  const [quality,setQuality]=useState(()=>localStorage.getItem('resenhax-share-quality') || defaultShareQuality)
  const [pushToTalk,setPushToTalk]=useState(()=>localStorage.getItem('resenhax-push-to-talk')==='yes')
  const [pushShortcut,setPushShortcut]=useState(storedHoldShortcut)
  useEffect(()=>{
    const refresh=()=>setPushShortcut(storedHoldShortcut())
    window.addEventListener('push-to-talk-shortcut-changed',refresh)
    return ()=>window.removeEventListener('push-to-talk-shortcut-changed',refresh)
  },[])
  const pushToTalkRef=useRef(pushToTalk)
  const pushWanted=useRef(false), pushTask=useRef(Promise.resolve())
  const retryTimer=useRef(null), retryState=useRef(null), latestJoin=useRef()
  const connectedNow=useRef(connected)
  connectedNow.current=connected
  const audio=useAudioDevices(room,settings,report)
  const speaking=useVoiceActivity(room)
  const live = useRef(null), seq = useRef(0)
  const screenAudioSource=useRef(null)
  const ready=useRef(false), quiet=useRef(deaf)
  quiet.current=deaf
  const suspendingPlayback=deaf
  useEffect(()=>{muteCallSounds(suspendingPlayback);return ()=>muteCallSounds(false)},[suspendingPlayback])
  const mic = !!room?.localParticipant.isMicrophoneEnabled
  const sharing=!!room?.localParticipant.isScreenShareEnabled
  function leave() {
    clearTimeout(retryTimer.current)
    retryState.current=null
    pushWanted.current=false
    seq.current++
    const prev = live.current
    const notify=ready.current && !quiet.current
    ready.current=false
    resetCallSounds()
    live.current = null
    setScreenInfo(null)
    closeScreenAudio()
    window.brasa?.screenAudio?.(false).catch(()=>{})
    if (prev) { prev.removeAllListeners(); prev.disconnect() }
    if(notify)playSound('leave')
    setRoom(null); setChannel(null); setDeaf(false); setPending(false); setSettings(false)
  }
  useEffect(() => () => {
    seq.current++;ready.current=false
    clearTimeout(retryTimer.current)
    retryState.current=null
    pushWanted.current=false
    resetCallSounds()
    closeScreenAudio()
    live.current?.removeAllListeners();live.current?.disconnect()
  },[])
  useEffect(() => {
    if (!connected) return
    const t = setTimeout(()=>send({type:'voice', channel:room?channel.id:null, muted:!mic, sharing}),120)
    return () => clearTimeout(t)
  },[room,channel,mic,sharing,connected,send])
  function reconnect(next) {
    const retry=retryState.current ?? {until:Date.now()+90000,attempt:0}
    retryState.current=retry
    if(Date.now()>=retry.until){
      leave()
      report('A chamada não voltou. Selecione a sala para tentar novamente.')
      return
    }
    const delay=Math.min(8000,1000*(2**retry.attempt))
    retryTimer.current=setTimeout(()=>{
      if(retryState.current!==retry)return
      if(connectedNow.current){retry.attempt++;latestJoin.current(next,true)}
      else reconnect(next)
    },delay)
  }
  async function join(next,retrying=false) {
    if(!retrying && channel?.id===next.id)return
    if(!retrying)leave()
    const current=++seq.current
    setChannel(next)
    try {
      const [creds, {Room,RoomEvent,VideoPresets,DisconnectReason}] = await Promise.all([api('call',{channel:next.id}), import('livekit-client')])
      if (seq.current !== current) return
      const client = new Room({
        adaptiveStream:true, dynacast:true, webAudioMix:true, videoCaptureDefaults:{resolution:VideoPresets.h360.resolution},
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
      const mediaNotice=(source,kind)=>(publication,peer)=>{
        if(publication.source===source && live.current===client && ready.current &&
          client.state==='connected' && client.remoteParticipants.has(peer.identity) && !quiet.current)playSound(kind)
      }
      client.on(RoomEvent.TrackPublished,mediaNotice('screen_share','shareStart'))
      client.on(RoomEvent.TrackUnpublished,mediaNotice('screen_share','shareStop'))
      client.on(RoomEvent.TrackMuted,mediaNotice('microphone','micMute'))
      client.on(RoomEvent.TrackUnmuted,mediaNotice('microphone','micUnmute'))
      client.on(RoomEvent.Reconnecting,()=>{ready.current=false;resetCallSounds()})
      client.on(RoomEvent.Reconnected,()=>{if(live.current===client)ready.current=true})
      for (const event of ['ParticipantConnected','ParticipantDisconnected','TrackSubscribed','TrackUnsubscribed',
        'TrackMuted','TrackUnmuted','LocalTrackPublished','LocalTrackUnpublished','ActiveSpeakersChanged',
        'AudioPlaybackStatusChanged','ConnectionStateChanged']) {
        client.on(RoomEvent[event],()=>render(x=>x+1))
      }
      client.on(RoomEvent.LocalTrackUnpublished,publication=>{
        if(live.current!==client)return
        if(publication.source==='screen_share_audio')closeScreenAudio()
        if(publication.source==='screen_share'){
          setScreenInfo(null)
          closeScreenAudio()
          window.brasa?.screenAudio?.(false).catch(()=>{})
        }
      })
      let joined=false
      client.on(RoomEvent.Disconnected,reason=>{
        if(live.current!==client || !joined)return
        const retryable=[undefined,DisconnectReason.UNKNOWN_REASON,DisconnectReason.SERVER_SHUTDOWN,
          DisconnectReason.STATE_MISMATCH,DisconnectReason.SIGNAL_CLOSE,DisconnectReason.CONNECTION_TIMEOUT,DisconnectReason.MEDIA_FAILURE]
        if(!retryable.includes(reason)){
          leave()
          report('Você foi desconectado da chamada.')
          return
        }
        ++seq.current
        ready.current=false
        pushWanted.current=false
        resetCallSounds()
        live.current=null
        setRoom(null)
        setScreenInfo(null)
        closeScreenAudio()
        setPending(false)
        window.brasa?.screenAudio?.(false).catch(()=>{})
        client.removeAllListeners()
        reconnect(next)
        report('Tentando retornar à chamada…')
      })
      await client.connect(creds.url, creds.token)
      if (current !== seq.current) { await client.disconnect(); return }
      joined=true
      retryState.current=null
      ready.current=true
      setPending(true)
      setRoom(client)
      playSound('join')
      client.startAudio().catch(()=>{})
      try {
        if(!pushToTalkRef.current && !quiet.current)await enableMic(client)
      }catch{
        if(live.current===client)report('Você entrou na chamada. Permita o acesso ao microfone para falar.')
      }finally{
        if(live.current===client)setPending(false)
      }
    } catch(e) {
      if (current === seq.current) {
        if(retrying){
          live.current?.removeAllListeners()
          live.current?.disconnect()
          live.current=null
          reconnect(next)
          return
        }
        leave()
        report(e.message.includes('Configure')?e.message:'Não foi possível entrar. Se usa Radmin, confira a VPN e as portas TCP 4392 e UDP 7882 do anfitrião.')
      }
    }
  }
  latestJoin.current=join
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
  async function changePushToTalk(enabled) {
    if(pending)return
    pushToTalkRef.current=enabled
    setPushToTalk(enabled)
    localStorage.setItem('resenhax-push-to-talk',enabled?'yes':'no')
    if(!enabled || !room)return
    try{await room.localParticipant.setMicrophoneEnabled(false)}
    catch{report('Não foi possível silenciar o microfone.')}
  }
  useEffect(()=>{
    if(!room || !pushToTalk)return
    function release() {
      if(!pushWanted.current)return
      pushWanted.current=false
      pushTask.current=pushTask.current.then(async()=>{
        if(live.current===room)await room.localParticipant.setMicrophoneEnabled(false)
      }).catch(()=>report('Não foi possível silenciar o microfone.'))
    }
    const canPress=event=>!quiet.current && !document.querySelector('dialog[open]') &&
      !event.target.closest?.('input,textarea,select,button,a,label,[contenteditable],[role=tab],video')
    function press(event) {
      if(!canPress(event))return
      event.preventDefault()
      event.stopImmediatePropagation()
      if(event.repeat || pushWanted.current)return
      pushWanted.current=true
      pushTask.current=pushTask.current.then(async()=>{
        if(!pushWanted.current || live.current!==room || quiet.current)return
        await enableMic(room)
        if(!pushWanted.current && live.current===room)await room.localParticipant.setMicrophoneEnabled(false)
      }).catch(()=>report('Não foi possível ativar o microfone.'))
    }
    const keydown=event=>{if(keyboardHoldShortcut(event)===pushShortcut)press(event)}
    const pointerdown=event=>{if(event.pointerType==='mouse' && mouseShortcut(event)===pushShortcut)press(event)}
    const end=event=>{if(pushWanted.current){event.preventDefault();release()}}
    const keyup=event=>{if(event.code===pushShortcut)end(event)}
    const pointerup=event=>{if(event.pointerType==='mouse' && mouseShortcut(event)===pushShortcut)end(event)}
    const context=event=>{if(pushShortcut==='Mouse3' && canPress(event))event.preventDefault()}
    const visibility=()=>{if(document.hidden)release()}
    window.addEventListener('keydown',keydown,true)
    window.addEventListener('keyup',keyup,true)
    window.addEventListener('pointerdown',pointerdown,true)
    window.addEventListener('pointerup',pointerup,true)
    window.addEventListener('pointercancel',release)
    window.addEventListener('contextmenu',context)
    window.addEventListener('blur',release)
    document.addEventListener('visibilitychange',visibility)
    return ()=>{
      release()
      window.removeEventListener('keydown',keydown,true)
      window.removeEventListener('keyup',keyup,true)
      window.removeEventListener('pointerdown',pointerdown,true)
      window.removeEventListener('pointerup',pointerup,true)
      window.removeEventListener('pointercancel',release)
      window.removeEventListener('contextmenu',context)
      window.removeEventListener('blur',release)
      document.removeEventListener('visibilitychange',visibility)
    }
  },[room,pushToTalk,pushShortcut,audio.microphone(),noise,effect,report])
  function changeQuality(value) {
    localStorage.setItem('resenhax-share-quality',value)
    setQuality(value)
  }
  async function toggle(type) {
    if (pending || !room) return
    const local = room.localParticipant
    setPending(true)
    try {
      if (type==='mic') {
        if(pushToTalkRef.current){report('Segure '+holdLabel(pushShortcut)+' para falar.');return}
        if (!mic && deaf) setDeaf(false)
        if(mic)await local.setMicrophoneEnabled(false)
        else await enableMic(room)
      }
      if (type==='deaf') {
        pushWanted.current=false
        if (mic) await local.setMicrophoneEnabled(false)
        setDeaf(!deaf)
        if (deaf) await room.startAudio()
      }
      if (type==='cam') await local.setCameraEnabled(!local.isCameraEnabled)
      if (type==='screen') {
        const {width,height,frameRate,maxBitrate}=sharePresets[quality] ?? sharePresets[defaultShareQuality]
        const enabled=!local.isScreenShareEnabled
        await local.setScreenShareEnabled(enabled,{
          audio:!window.brasa ? {restrictOwnAudio:true} : false,
          resolution:{width,height,frameRate},contentHint:frameRate>30?'motion':'detail'
        },{screenShareEncoding:{maxBitrate,maxFramerate:frameRate}})
        const info=enabled?await window.brasa?.screenShareInfo?.().catch(()=>null):null
        if(live.current===room){
          setScreenInfo(info ?? null)
          if(info?.withAudio)await publishScreenAudio(room)
        }
      }
    } catch(e) {
      if (type==='screen') {
        if(!local.isScreenShareEnabled)window.brasa?.screenAudio?.(false).catch(()=>{})
        report('A tela não foi compartilhada.')
      }
      else report(e.name === 'NotFoundError'?'Dispositivo não encontrado. Confira o que está conectado.':'Verifique as permissões do microfone e da câmera.')
    } finally { setPending(false) }
  }
  async function switchScreen() {
    if(pending || !room)return
    const local=room.localParticipant
    const publication=local.getTrackPublication('screen_share')
    const outgoing=publication?.track
    if(!outgoing)return
    const {width,height,frameRate}=sharePresets[quality] ?? sharePresets[defaultShareQuality]
    const desktop=window.brasa
    let capture
    setPending(true)
    try{
      capture=await navigator.mediaDevices.getDisplayMedia({
        video:{width:{ideal:width},height:{ideal:height},frameRate},
        audio:desktop?false:{restrictOwnAudio:true}
      })
      const [video]=capture.getVideoTracks()
      if(live.current!==room || local.getTrackPublication('screen_share')!==publication)return
      if(!video || video.readyState!=='live')throw Error('Tela não disponível')
      video.contentHint=frameRate>30?'motion':'detail'
      await outgoing.replaceTrack(video,{userProvidedTrack:false})
      if(live.current!==room || local.getTrackPublication('screen_share')!==publication)return

      const audioPublication=local.getTrackPublication('screen_share_audio')
      const audioTrack=audioPublication?.track
      if(desktop){
        const info=await desktop.screenShareInfo?.().catch(()=>null)
        if(live.current!==room || local.getTrackPublication('screen_share')!==publication)return
        if(info)setScreenInfo(info)
        if(info?.withAudio===true && !audioTrack)await publishScreenAudio(room)
        if(info?.withAudio===false && audioTrack)await local.unpublishTrack(audioTrack,true)
      }else{
        const [audio]=capture.getAudioTracks()
        if(audio && audioTrack)await audioTrack.replaceTrack(audio,{userProvidedTrack:false})
        else if(audio)await local.publishTrack(audio,{source:'screen_share_audio',forceStereo:true})
        else if(audioTrack)await local.unpublishTrack(audioTrack,true)
      }
    }catch(error){
      if(live.current===room && !['NotAllowedError','AbortError'].includes(error.name))
        report(outgoing.mediaStreamTrack===capture?.getVideoTracks()[0]
          ?'A tela foi trocada, mas não foi possível ajustar o áudio.'
          :'Não foi possível trocar a tela.')
    }finally{
      const activeTracks=['screen_share','screen_share_audio'].map(source=>local.getTrackPublication(source)?.track?.mediaStreamTrack)
      capture?.getTracks().forEach(track=>{if(!activeTracks.includes(track))track.stop()})
      if(live.current===room)setPending(false)
    }
  }
  function closeScreenAudio() {
    screenAudioSource.current?.close()
    screenAudioSource.current=null
    window.brasa?.screenAudio?.('audio-off').catch(()=>{})
  }
  async function publishScreenAudio(target) {
    const local=target.localParticipant
    let source
    const failed=()=>{
      if(!source || screenAudioSource.current!==source)return
      closeScreenAudio()
      local.unpublishTrack(source.track,true).catch(()=>{})
      if(live.current===target)report('A captura de áudio parou. A imagem continua sendo compartilhada.')
    }
    try{
      source=await openScreenAudio(window.brasa,failed)
      if(target!==live.current || !local.isScreenShareEnabled)throw Error('A transmissão acabou')
      screenAudioSource.current=source
      await local.publishTrack(source.track,{source:'screen_share_audio',forceStereo:true})
      if(target!==live.current || !local.isScreenShareEnabled || source.track.readyState==='ended')
        await local.unpublishTrack(source.track,true)
    }catch{
      source?.close()
      if(target===live.current){
        closeScreenAudio()
        if(local.isScreenShareEnabled)report('O Windows não conseguiu isolar o áudio do Resenhax. A imagem continua sendo compartilhada.')
      }
    }
  }
  async function toggleScreenAudio() {
    if(pending || !room || !room.localParticipant.isScreenShareEnabled)return
    const local=room.localParticipant
    setPending(true)
    try{
      const publication=local.getTrackPublication('screen_share_audio')
      if(publication?.track)await local.unpublishTrack(publication.track,true)
      else await publishScreenAudio(room)
    }catch{
      if(room===live.current)report('Não foi possível alterar o áudio da transmissão.')
    }finally{if(room===live.current)setPending(false)}
  }
  useEffect(()=>{
    if (!room) return
    return window.brasa?.onMute(action=>toggle(action==='deaf'?'deaf':'mic'))
  },[room,mic,deaf,pending,noise,effect,pushShortcut])
  useLocalShortcuts(room,action=>toggle(action==='deaf'?'deaf':'mic'))
  return { room, channel, join, leave, toggle, switchScreen, toggleScreenAudio, mic, deaf, suspendingPlayback, pending, noise, configureMic, effect, report,
    settings,setSettings,volumes,muted,audio,speaking,screenInfo,quality,changeQuality,pushToTalk,pushShortcut,changePushToTalk,
    retrying:!!retryState.current,
    setVolume,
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
    if(audio)track.setVolume(silent?0:volume)
  },[track,audio,silent,volume])
  return audio ? <audio autoPlay muted ref={ref}/> :
    <video onLoadedMetadata={resizeVideo} onResize={resizeVideo} className={mirror?'mirror':''} autoPlay muted playsInline ref={ref}/>
}

export function PeerAudio({call,id,name,compact=false}) {
  const muted=!!call.muted[id]
  const label=muted?'Ouvir usuário':'Mutar usuário'
  const percent=Math.round((call.volumes[id] ?? 1)*100)
  return <div className="peer-audio-controls">
    <label className="peer-volume">
      {compact ? <span className="peer-volume-mark" aria-hidden="true"><Mic/><ArrowDown/></span> : <span>Volume</span>}
      <input type="range" min="0" max="200" value={percent} aria-valuetext={percent+'%'}
        aria-label={'Volume de '+name} onChange={e=>call.setVolume(id,Number(e.target.value)/100)}/>
      {compact ? <span className="peer-volume-mark" aria-hidden="true"><Mic/><ArrowUp/></span> : <output>{percent}%</output>}
    </label>
    <button className="peer-mute btn secondary" aria-label={label} title={label} aria-pressed={muted} onClick={()=>call.toggleMute(id)}>
      {muted?<VolumeX/>:<Volume2/>}<span>{label}</span>
    </button>
  </div>
}

function StreamStats({track,own}) {
  const [shown,setShown]=useState(false)
  const [info,setInfo]=useState('')
  useEffect(()=>{
    if(!shown)return
    let active=true, previous
    async function sample() {
      try {
        const report=await track.getRTCStatsReport()
        if(!active || !report)return
        const candidates=[...report.values()].filter(metric=>metric.type===(own?'outbound-rtp':'inbound-rtp') &&
          (metric.kind==='video' || metric.mediaType==='video') && metric.frameWidth)
        const metric=candidates.sort((a,b)=>b.frameWidth-a.frameWidth)[0]
        if(!metric){setInfo('Aguardando vídeo…');return}
        const bytes=own?metric.bytesSent:metric.bytesReceived
        const rate=previous?.id===metric.id && metric.timestamp>previous.timestamp && bytes>=previous.bytes
          ?Math.round(8*(bytes-previous.bytes)/(metric.timestamp-previous.timestamp)):null
        previous={id:metric.id,bytes,timestamp:metric.timestamp}
        setInfo([metric.frameWidth+' × '+metric.frameHeight,metric.framesPerSecond && Math.round(metric.framesPerSecond)+' FPS',
          rate===null?null:rate+' kb/s'].filter(Boolean).join(' · '))
      } catch{if(active)setInfo('Dados indisponíveis')}
    }
    sample()
    const timer=setInterval(sample,1500)
    return ()=>{active=false;clearInterval(timer)}
  },[track,own,shown])
  return <div className="stream-stats">
    <Icon label={shown?'Ocultar dados da transmissão':'Dados da transmissão'} aria-expanded={shown}
      onClick={()=>setShown(value=>!value)}><Activity/></Icon>
    {shown && <output>{info || 'Aguardando vídeo…'}</output>}
  </div>
}

function CallSettings({call}) {
  const [active,setActive]=useState('audio')
  const tabs=[['audio','Áudio'],['shortcuts','Atalhos'],['effects','Efeitos de voz'],['stream','Transmissão']]
  return <Modal title="Configurações de áudio" close={()=>call.setSettings(false)} cls="call-settings">
    <div className="call-settings-layout">
      <div className="call-settings-nav" role="tablist" aria-label="Configurações da chamada" aria-orientation="vertical">
        {tabs.map(([id,label],index)=><button type="button" role="tab" className="btn secondary"
          key={id} id={'call-tab-'+id} aria-selected={active===id} aria-controls={'call-settings-'+id}
          tabIndex={active===id?0:-1} onClick={()=>setActive(id)} onKeyDown={event=>{
            const offsets={ArrowUp:-1,ArrowDown:1,ArrowLeft:-1,ArrowRight:1}
            if(!(event.key in offsets))return
            const [target]=tabs[(index+offsets[event.key]+tabs.length)%tabs.length]
            event.preventDefault()
            setActive(target)
            document.getElementById('call-tab-'+target)?.focus()
          }}>{label}</button>)}
      </div>
      <div className="call-settings-content">
        <section role="tabpanel" id="call-settings-audio" aria-labelledby="call-tab-audio" hidden={active!=='audio'}>
          <AudioDeviceSettings audio={call.audio} pending={call.pending}/>
          <button type="button" role="switch" aria-checked={call.pushToTalk} aria-label="Pressionar para falar"
            className="btn secondary call-ptt" disabled={call.pending} onClick={()=>call.changePushToTalk(!call.pushToTalk)}>
            <Mic aria-hidden="true"/><span>Pressionar para falar</span><kbd>{holdLabel(call.pushShortcut)}</kbd>
            <span className="call-ptt-switch" aria-hidden="true"/>
          </button>
        </section>
        <section role="tabpanel" id="call-settings-shortcuts" aria-labelledby="call-tab-shortcuts" hidden={active!=='shortcuts'}>
          <ShortcutRecorder/>
        </section>
        <section role="tabpanel" id="call-settings-stream" aria-labelledby="call-tab-stream" hidden={active!=='stream'}>
          <label>Qualidade da próxima transmissão<select value={sharePresets[call.quality]?call.quality:defaultShareQuality}
            onChange={e=>call.changeQuality(e.target.value)}>
            {Object.entries(sharePresets).map(([id,preset])=><option key={id} value={id}>{preset.label}</option>)}
          </select></label>
        </section>
        <section role="tabpanel" id="call-settings-effects" aria-labelledby="call-tab-effects" hidden={active!=='effects'}>
          <label>Efeito de voz<select disabled={call.pending} value={call.effect} onChange={e=>call.configureMic(e.target.value,call.noise)}>
            <option value="normal">Natural</option><option value="radio">Rádio</option><option value="robot">Robô</option>
            <option value="chipmunk">Voz de esquilo</option>
          </select></label>
        </section>
      </div>
    </div>
  </Modal>
}

export function CallPanel({call, people, visible, onShow}) {
  const { channel,room,leave,toggle,mic,deaf,pending,volumes,muted,settings,setSettings } = call
  const [ownPreview,setOwnPreview]=useState(false)
  useEffect(()=>{if(!call.screenInfo?.preview)setOwnPreview(false)},[call.screenInfo])
  const [hidden,setHidden]=useState({})
  const [screenVolumes,setScreenVolumes]=useState({})
  const [screenMute,setScreenMute]=useState({})
  const [hidePeople,setHidePeople]=useState(false)
  const [fullscreen,setFullscreen]=useState(null)
  const [focus,setFocus]=useState(null)
  const stageRef=useRef(null)
  const focusMotion=useRef(null)
  const local = room?.localParticipant
  const remote=room?[...room.remoteParticipants.values()]:[]
  const peers=local?[local,...remote]:[]
  const participantTiles=local?[local,...remote.filter(peer=>peer.isCameraEnabled),...remote.filter(peer=>!peer.isCameraEnabled)]:[]
  const shares=peers.filter(peer=>peer.getTrackPublication('screen_share')?.track && !hidden[peer.identity])
  const focused=focus?.source==='screen_share'
    ?shares.find(peer=>peer!==local && peer.identity===focus.id)
    :focus && peers.find(peer=>peer.identity===focus.id && peer.isCameraEnabled && peer.getTrackPublication('camera')?.track)
  useEffect(()=>{
    if(focus && !focused)setFocus(null)
  },[focus,focused])
  useEffect(()=>{
    const update=()=>setFullscreen(document.fullscreenElement?.dataset.share || null)
    document.addEventListener('fullscreenchange',update)
    return ()=>document.removeEventListener('fullscreenchange',update)
  },[])
  const largeTiles=!focused && !peers.some(peer=>peer.isScreenShareEnabled)
  const stageCollapsed=largeTiles && !hidePeople
  function changeFocus(next) {
    if(!document.fullscreenElement && !window.matchMedia('(prefers-reduced-motion: reduce)').matches){
      const tiles=stageRef.current?.querySelectorAll('[data-stage-media]') ?? []
      focusMotion.current=new Map([...tiles].map(tile=>[tile.dataset.stageMedia,tile.getBoundingClientRect()]))
    }
    setFocus(next)
  }
  useLayoutEffect(()=>{
    const before=focusMotion.current
    focusMotion.current=null
    if(!before)return
    const tiles=stageRef.current?.querySelectorAll('[data-stage-media]') ?? []
    const animations=[]
    for(const tile of tiles){
      const previous=before.get(tile.dataset.stageMedia)
      const current=tile.getBoundingClientRect()
      if(!current.width || !current.height)continue
      const resized=previous?.width && previous.height && (
        Math.abs(previous.width-current.width)>1 || Math.abs(previous.height-current.height)>1 ||
        Math.abs(previous.left-current.left)>1 || Math.abs(previous.top-current.top)>1)
      const start=resized
        ? {transform: 'translate('+ (previous.left-current.left)+'px, '+(previous.top-current.top)+
          'px) scale('+previous.width/current.width+', '+previous.height/current.height+')'}
        : {transform:'translateY(6px) scale(.98)',opacity:.75}
      animations.push(tile.animate([{...start,transformOrigin:resized?'top left':'center'},
        {transform:'none',opacity:1,transformOrigin:resized?'top left':'center'}],
      {duration:280,easing:'cubic-bezier(.22,.72,.25,1)'}))
    }
    return ()=>animations.forEach(animation=>animation.cancel())
  },[focus])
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
    const ownShare=sharing && peer===local
    const withAudio=ownShare && !!local.getTrackPublication('screen_share_audio')?.track
    const active=!ownShare && track && (sharing || peer.isCameraEnabled)
    if (sharing && (!track || hidden[peer.identity])) return null
    return <div key={peer.identity + (sharing?'s':'')} className={'tile ' + (!sharing && talking?'talking ':'') + (inStage?'stage-tile ':'')+(sharing?'share':'')}
      data-share={sharing?peer.identity:undefined}
      data-stage-media={inStage?source+':'+peer.identity:undefined}
      onDoubleClick={active?e=>{
        if(e.target.closest('button,input,label,.share-actions'))return
        changeFocus(focus?.id===peer.identity && focus.source===source?null:{id:peer.identity,source})
      }:undefined}>
      {ownShare && ownPreview && call.screenInfo?.preview && <Stream track={track}/>}
      {ownShare ? <div className={'own-share-status '+(ownPreview?'previewing':'')}><MonitorUp/><b role="status">Você está compartilhando</b>
        {call.screenInfo?.preview && <button className="btn secondary" onClick={()=>setOwnPreview(value=>!value)}>{ownPreview?'Ocultar minha prévia':'Ver minha prévia'}</button>}
        {(withAudio || call.screenInfo?.canAudio) && <button className={'btn '+(withAudio?'primary':'secondary')}
          aria-pressed={withAudio} disabled={pending} onClick={call.toggleScreenAudio}>
          {withAudio?<Volume2/>:<VolumeX/>}{withAudio?'Desligar áudio do computador':'Ligar áudio do computador'}
        </button>}
      </div> :
        active ? <Stream track={track} mirror={!sharing && peer === local}/> :
        <Avatar user={person} size={largeTiles?'clamp(52px, 32cqmin, 170px)':44}/>}
      {ownShare && <div className="share-actions"><StreamStats track={track} own/>
        {ownPreview && <Icon label={fullscreen===peer.identity?'Sair da tela cheia':'Tela cheia'}
          onClick={e=>toggleFullscreen(e.currentTarget.closest('.tile'))}>{fullscreen===peer.identity?<Minimize2/>:<Maximize2/>}</Icon>}
      </div>}
      {sharing && !ownShare && <div className="share-actions">
        <StreamStats track={track} own={false}/>
        <Icon label={fullscreen===peer.identity?'Sair da tela cheia':'Tela cheia'} onClick={e=>toggleFullscreen(e.currentTarget.closest('.tile'))}>{fullscreen===peer.identity?<Minimize2/>:<Maximize2/>}</Icon>
        {peer.getTrackPublication('screen_share_audio')?.track && <div className="share-mixer">
          <Icon label={screenMute[peer.identity]?'Ouvir tela':'Mutar tela'} onClick={()=>setScreenMute(v=>({...v,[peer.identity]:!v[peer.identity]}))}>{screenMute[peer.identity]?<VolumeX/>:<Volume2/>}</Icon>
          <input type="range" min="0" max="100" aria-label={'Volume da transmissão de '+(person?.name || peer.name)}
            value={Math.round((screenVolumes[peer.identity] ?? 1)*100)}
            onChange={e=>setScreenVolumes(v=>({...v,[peer.identity]:Number(e.target.value)/100}))}/>
          <output>{Math.round((screenVolumes[peer.identity] ?? 1)*100)}%</output>
        </div>}
        <Icon label="Ocultar tela" onClick={()=>setHidden(v=>({...v,[peer.identity]:true}))}><ScreenShareOff/></Icon>
      </div>}
      {peer.isScreenShareEnabled && !sharing && <b className="live-badge">Ao vivo</b>}
      <span>{sharing?<MonitorUp/>:!peer.isMicrophoneEnabled?<MicOff/>:talking?<AudioLines/>:null}
        {person?.name || peer.name}{peer===local?' (você)':''}</span>
    </div>
  }
  return <section className={'call '+(visible?'call-view':'call-dock')} aria-label="Chamada">
    {room && <CallDj key={channel.id} room={channel.id} visible={visible} deaf={call.suspendingPlayback} output={call.audio.output} report={call.report}/>}
    {visible && room?.state!=='connected' && <div className="call-status" role="status"><LoaderCircle className="spin"/>{room || call.retrying?'Reconectando…':'Conectando…'}</div>}
    {room && <>
      {visible && <>
        <div ref={stageRef} className="share-stage" data-collapsed={stageCollapsed} inert={stageCollapsed}
          data-multiple={!focused && shares.length>1} data-focus={focused?focus.source:undefined}>
          {focused
            ? <div className="share-slot" key={focused.identity}>{tile(focused,focus.source==='screen_share',true)}</div>
            : shares.map(peer=><div className="share-slot" key={peer.identity}>{tile(peer,true)}</div>)}
        </div>
        {peers.filter(peer=>hidden[peer.identity] && peer.getTrackPublication('screen_share')?.track).map(peer=><button key={peer.identity} className="btn secondary" onClick={()=>setHidden(v=>({...v,[peer.identity]:false}))}>Mostrar tela de {people[peer.identity]?.name || peer.name}</button>)}
        <section className={'participant-panel'+(largeTiles?' participant-grid':'')} data-collapsed={hidePeople} aria-labelledby="call-participants">
          <h3 id="call-participants">
            <button type="button" className="participant-tab" aria-expanded={!hidePeople} aria-controls="call-participant-drawer"
              onClick={()=>setHidePeople(value=>!value)}>
              Participantes <ChevronDown aria-hidden="true"/>
            </button>
          </h3>
          <div id="call-participant-drawer" className="participant-drawer" inert={hidePeople} aria-hidden={hidePeople}>
            <div className="participant-drawer-clip">
              <div className="participant-strip" style={largeTiles?{'--tiles-across':Math.ceil(Math.sqrt(participantTiles.length))}:undefined}>
                {participantTiles.map(peer=><div className="participant-card" key={peer.identity}>
                  {tile(peer)}
                  {peer!==local && <PeerAudio call={call} id={peer.identity} name={people[peer.identity]?.name || peer.name} compact/>}
                </div>)}
              </div>
            </div>
          </div>
        </section>
      </>}
      {peers.slice(1).flatMap(peer=>[...peer.audioTrackPublications.values()].filter(t=>t.track)
        .map(t=><Stream key={t.trackSid} track={t.track} audio silent={call.suspendingPlayback || (t.source==='screen_share_audio'?!!screenMute[peer.identity]:!!muted[peer.identity])}
          volume={(t.source==='screen_share_audio'?screenVolumes:volumes)[peer.identity] ?? 1}/>))}
      {!room.canPlaybackAudio && <button className="listen" onClick={()=>room.startAudio()}>Ativar som da chamada</button>}
    </>}
    <div className="controls">
      {!visible && <button className="return-call btn secondary" onClick={onShow}><AudioLines/><span>{channel.name}</span></button>}
      {room && <>
        <Icon className={!mic?'muted':''} disabled={pending} label={mic?'Silenciar microfone':'Ativar microfone'} onClick={()=>toggle('mic')}>{mic?<Mic/>:<MicOff/>}</Icon>
        <Icon className={deaf?'muted':''} disabled={pending} label={deaf?'Ouvir chamada':'Silenciar áudio'} onClick={()=>toggle('deaf')}>{deaf?<HeadphoneOff/>:<Headphones/>}</Icon>
        {(visible || camera) && <Icon className={camera?'lit':''} disabled={pending} label={camera?'Desligar câmera':'Ativar câmera'} onClick={()=>toggle('cam')}>{camera?<Video/>:<VideoOff/>}</Icon>}
        {screen?<div className="screen-split" role="group" aria-label="Controles da transmissão">
          <Icon className="lit" disabled={pending} label="Parar de compartilhar" onClick={()=>toggle('screen')}><ScreenShareOff/></Icon>
          <Icon className="lit" disabled={pending} label="Trocar tela transmitida" onClick={call.switchScreen}><ChevronDown/></Icon>
        </div>:visible && <Icon disabled={pending} label="Compartilhar tela" onClick={()=>toggle('screen')}><MonitorUp/></Icon>}
      </>}
      {focused && visible && <button className="btn secondary" onClick={()=>changeFocus(null)}>Voltar à grade</button>}
      {room && <Soundboard key={channel.id} room={channel.id} user={people[local.identity] || {id:Number(local.identity)}} silent={call.suspendingPlayback}
        output={call.audio.output} report={call.report}/>}
      <Icon label="Configurações de áudio" onClick={()=>setSettings(true)}><Settings2/></Icon>
      <Icon label="Sair da chamada" className="hangup" onClick={leave}><PhoneOff/></Icon>
    </div>
    {settings && <CallSettings call={call}/>}
  </section>
}

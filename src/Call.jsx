import React, { useEffect, useEffectEvent, useLayoutEffect, useId, useRef, useState } from 'react'
import { Mic, MicOff, Headphones, HeadphoneOff, Video, VideoOff, PhoneOff, MonitorUp, ScreenShareOff, ChevronDown, ChevronUp, AudioLines, Maximize2, Minimize2, LoaderCircle, Settings2, Menu, Keyboard, WandSparkles, Bell, Volume2, VolumeX } from 'lucide-react'
import {Soundboard,SoundCue} from './Soundboard'
import {PartyAvatar} from './Birthdays'
import {SoundSettings} from './SoundSettings'
import {ShortcutRecorder} from './ShortcutRecorder'
import {AudioDeviceSettings,useAudioDevices} from './AudioDevices'
import {voiceEffect} from './voice-effect'
import { Icon, Modal, api } from './common'
import {playSound,muteCallSounds,resetCallSounds} from './sounds'
import {useVoiceActivity} from './voiceActivity'
import {useLocalShortcuts,holdLabel,keyboardHoldShortcut,mouseShortcut,storedHoldShortcut} from './local-shortcuts'
import {shareQuality,defaultShareQuality,shareResolutions,shareFrameRates,applyShareQuality} from './share-quality'
import {openScreenAudio} from './screen-audio'
import {usePeerVolumes} from './playback-volume'
import {ScreenAudioMixer} from './ScreenAudioPicker'
import {screenErrorReasons} from '../server/roles.mjs'

function logScreenError(event,error) {
  if(error.name==='AbortError')return
  const reason=screenErrorReasons.includes(error.name)?error.name:'Other'
  api('server-log/screen-error',{event,reason}).catch(()=>{})
}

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
  async function join(next,retrying=false,resume) {
    if(!retrying && channel?.id===next.id)return
    if(!retrying)leave()
    if(resume?.deaf){
      quiet.current=true
      setDeaf(true)
    }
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
      const mediaNotice=(source,kind,includeSelf=false)=>(publication,peer)=>{
        if(publication.source===source && live.current===client && ready.current &&
          client.state==='connected' && !quiet.current &&
          (client.remoteParticipants.has(peer.identity) || includeSelf && peer===client.localParticipant))playSound(kind)
      }
      client.on(RoomEvent.TrackPublished,mediaNotice('screen_share','shareStart'))
      client.on(RoomEvent.TrackUnpublished,mediaNotice('screen_share','shareStop'))
      client.on(RoomEvent.TrackMuted,mediaNotice('microphone','micMute',true))
      client.on(RoomEvent.TrackUnmuted,mediaNotice('microphone','micUnmute',true))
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
        if(resume?.mic!==false && !pushToTalkRef.current && !quiet.current)await enableMic(client)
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
  async function changeQuality(value) {
    if(pending || value===quality)return
    const local=room?.localParticipant
    const publication=local?.getTrackPublication('screen_share')
    if(publication?.track){
      const current=()=>live.current===room && local.getTrackPublication('screen_share')===publication
      setPending(true)
      try{
        await applyShareQuality(publication,shareQuality(value))
        if(!current())return
      } catch {
        if(current()){
          await applyShareQuality(publication,shareQuality(quality)).catch(()=>{})
          report('Não foi possível mudar a qualidade da transmissão.')
        }
        return
      } finally {
        setPending(false)
      }
    }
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
        const {width,height,frameRate,contentHint,publish}=shareQuality(quality)
        const enabled=!local.isScreenShareEnabled
        await local.setScreenShareEnabled(enabled,{
          audio:!window.brasa ? {restrictOwnAudio:true} : false,
          resolution:{width,height,frameRate},contentHint
        },publish)
        const info=enabled?await window.brasa?.screenShareInfo?.().catch(()=>null):null
        if(live.current===room){
          setScreenInfo(info ?? null)
          if(info?.withAudio)await publishScreenAudio(room)
        }
      }
    } catch(e) {
      if (type==='screen') {
        if(!local.isScreenShareEnabled){
          logScreenError('start',e)
          window.brasa?.screenAudio?.(false).catch(()=>{})
        }
        if(e.name==='NotReadableError')report('O Windows não conseguiu capturar a fonte selecionada. Confira se a tela está ativa ou a janela está aberta e tente de novo.')
        else if(!['NotAllowedError','AbortError'].includes(e.name))report('Não foi possível iniciar a transmissão. Tente compartilhar novamente.')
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
    const {capture:videoConstraints,contentHint}=shareQuality(quality)
    const desktop=window.brasa
    let capture
    setPending(true)
    try{
      capture=await navigator.mediaDevices.getDisplayMedia({
        video:videoConstraints,
        audio:desktop?false:{restrictOwnAudio:true}
      })
      const [video]=capture.getVideoTracks()
      if(live.current!==room || local.getTrackPublication('screen_share')!==publication)return
      if(!video || video.readyState!=='live')throw Error('Tela não disponível')
      video.contentHint=contentHint
      await outgoing.replaceTrack(video,{userProvidedTrack:false})
      if(live.current!==room || local.getTrackPublication('screen_share')!==publication)return

      const audioPublication=local.getTrackPublication('screen_share_audio')
      const audioTrack=audioPublication?.track
      if(desktop){
        const info=await desktop.screenShareInfo?.().catch(()=>null)
        if(live.current!==room || local.getTrackPublication('screen_share')!==publication)return
        const changed=info?.audioKey!==screenInfo?.audioKey
        if(info)setScreenInfo(info)
        if(info && audioTrack && (!info.withAudio || changed)){
          await closeScreenAudio()
          await local.unpublishTrack(audioTrack,true)
        }
        if(info?.withAudio && (!audioTrack || changed))await publishScreenAudio(room)
      }else{
        const [audio]=capture.getAudioTracks()
        if(audio && audioTrack)await audioTrack.replaceTrack(audio,{userProvidedTrack:false})
        else if(audio)await local.publishTrack(audio,{source:'screen_share_audio',forceStereo:true})
        else if(audioTrack)await local.unpublishTrack(audioTrack,true)
      }
    }catch(error){
      if(live.current===room)logScreenError('switch',error)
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
    return window.brasa?.screenAudio?.('audio-off').catch(()=>{})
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
      else return true
    }catch{
      source?.close()
      if(target===live.current){
        closeScreenAudio()
        if(local.isScreenShareEnabled)report('O Windows não conseguiu capturar o áudio escolhido. A imagem continua sendo compartilhada.')
      }
    }
    return false
  }
  async function configureScreenAudio(ids) {
    if(pending || !room?.localParticipant.isScreenShareEnabled || !window.brasa?.selectScreenAudio)return false
    const local=room.localParticipant
    setPending(true)
    try{
      const track=local.getTrackPublication('screen_share_audio')?.track
      await closeScreenAudio()
      if(track)await local.unpublishTrack(track,true)
      if(live.current!==room || !local.isScreenShareEnabled)return false
      const info=await window.brasa.selectScreenAudio(ids)
      if(!info || live.current!==room || !local.isScreenShareEnabled)return false
      setScreenInfo(info)
      if(info.withAudio)return await publishScreenAudio(room)
      if(ids?.length){
        report('Os aplicativos selecionados foram fechados. Abra o mixer novamente.')
        return false
      }
      return true
    }catch{
      if(live.current===room)report('Não foi possível aplicar o áudio da transmissão.')
      return false
    }finally{if(live.current===room)setPending(false)}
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
  const handleDesktopMute=useEffectEvent(action=>toggle(action==='deaf'?'deaf':'mic'))
  useEffect(()=>{
    if (!room) return
    return window.brasa?.onMute(action=>handleDesktopMute(action))
  },[room])
  useLocalShortcuts(room,action=>toggle(action==='deaf'?'deaf':'mic'))
  return { room, channel, join, leave, toggle, switchScreen, toggleScreenAudio, configureScreenAudio, mic, deaf, suspendingPlayback, pending, noise, configureMic, effect, report,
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

export function PeerAudio({call,id,name,compact=false,controlsId}) {
  const muted=!!call.muted[id]
  const label=muted?'Ouvir usuário':'Mutar usuário'
  const percent=Math.round((call.volumes[id] ?? 1)*100)
  return <div id={controlsId} className="peer-audio-controls">
    <label className="peer-volume">
      {!compact && <span>Volume</span>}
      <input type="range" min="0" max="200" value={percent} aria-valuetext={percent+'%'}
        aria-label={'Volume de '+name} onChange={e=>call.setVolume(id,Number(e.target.value)/100)}/>
      {!compact && <output>{percent}%</output>}
    </label>
    <button className="peer-mute btn secondary" aria-label={label} title={label} aria-pressed={muted} onClick={()=>call.toggleMute(id)}>
      {muted?<VolumeX/>:<Volume2/>}<span>{label}</span>
    </button>
  </div>
}

function ParticipantAudio({call,id,name}) {
  const [open,setOpen]=useState(false)
  const controlsId=useId()
  return <>
    <Icon className="peer-audio-toggle" label={(open?'Ocultar':'Mostrar')+' controles de áudio de '+name}
      aria-expanded={open} aria-controls={open?controlsId:undefined} onClick={()=>setOpen(value=>!value)}><Menu/></Icon>
    {open && <PeerAudio call={call} id={id} name={name} controlsId={controlsId} compact/>}
  </>
}

function ShareQualityFields({call}) {
  const {resolution,frameRate}=shareQuality(call.quality)
  return <div className="share-quality-fields">
    <label>Resolução<select aria-label="Resolução" value={resolution} disabled={call.pending}
      onChange={event=>call.changeQuality(event.target.value+frameRate)}>
      {shareResolutions.map(value=><option key={value} value={value}>{value==='2160p'?'4K (2160p)':value}</option>)}
    </select></label>
    <label>Quadros por segundo<select aria-label="Quadros por segundo" value={frameRate} disabled={call.pending}
      onChange={event=>call.changeQuality(resolution+event.target.value)}>
      {shareFrameRates.map(value=><option key={value} value={value}>{value} FPS</option>)}
    </select></label>
  </div>
}

export function GeneralSettings({call}) {
  const idPrefix=useId()
  const [active,setActive]=useState('audio')
  const tabs=[['audio','Áudio',Headphones],['shortcuts','Atalhos',Keyboard],['effects','Efeitos de voz',WandSparkles],['stream','Transmissão',MonitorUp],['sounds','Sons',Bell]]
  return <div className="call-settings-layout">
      <div className="call-settings-nav" role="tablist" aria-label="Configurações da chamada" aria-orientation="vertical">
        {tabs.map(([id,label,Symbol],index)=><button type="button" role="tab" className="btn secondary"
          key={id} id={idPrefix+'-tab-'+id} aria-selected={active===id} aria-controls={idPrefix+'-panel-'+id}
          tabIndex={active===id?0:-1} onClick={()=>setActive(id)} onKeyDown={event=>{
            const offsets={ArrowUp:-1,ArrowDown:1,ArrowLeft:-1,ArrowRight:1}
            if(!(event.key in offsets))return
            const [target]=tabs[(index+offsets[event.key]+tabs.length)%tabs.length]
            event.preventDefault()
            setActive(target)
            document.getElementById(idPrefix+'-tab-'+target)?.focus()
          }}><Symbol aria-hidden="true"/>{label}</button>)}
      </div>
      <div className="call-settings-content">
        <section role="tabpanel" id={idPrefix+'-panel-audio'} aria-labelledby={idPrefix+'-tab-audio'} hidden={active!=='audio'}>
          <AudioDeviceSettings audio={call.audio} pending={call.pending}/>
          <button type="button" role="switch" aria-checked={call.pushToTalk} aria-label="Pressionar para falar"
            className="btn secondary call-ptt" disabled={call.pending} onClick={()=>call.changePushToTalk(!call.pushToTalk)}>
            <Mic aria-hidden="true"/><span>Pressionar para falar</span><kbd>{holdLabel(call.pushShortcut)}</kbd>
            <span className="call-ptt-switch" aria-hidden="true"/>
          </button>
        </section>
        <section role="tabpanel" id={idPrefix+'-panel-shortcuts'} aria-labelledby={idPrefix+'-tab-shortcuts'} hidden={active!=='shortcuts'}>
          <ShortcutRecorder/>
        </section>
        <section role="tabpanel" id={idPrefix+'-panel-stream'} aria-labelledby={idPrefix+'-tab-stream'} hidden={active!=='stream'}>
          <ShareQualityFields call={call}/>
        </section>
        <section role="tabpanel" id={idPrefix+'-panel-effects'} aria-labelledby={idPrefix+'-tab-effects'} hidden={active!=='effects'}>
          <label>Efeito de voz<select disabled={call.pending} value={call.effect} onChange={e=>call.configureMic(e.target.value,call.noise)}>
            <option value="normal">Natural</option><option value="radio">Rádio</option><option value="robot">Robô</option>
            <option value="chipmunk">Voz de esquilo</option>
          </select></label>
        </section>
        <section role="tabpanel" id={idPrefix+'-panel-sounds'} aria-labelledby={idPrefix+'-tab-sounds'} hidden={active!=='sounds'}>
          <SoundSettings/>
        </section>
      </div>
    </div>
}

function CallSettings({call}) {
  return <Modal title="Configurações de áudio" close={()=>call.setSettings(false)} cls="call-settings">
    <GeneralSettings call={call}/>
  </Modal>
}

export function CallPanel({call, people, celebrating, soundCues, visible, onShow, canManageSounds=false}) {
  const { channel,room,leave,toggle,mic,deaf,pending,volumes,muted,settings,setSettings } = call
  const [ownPreview,setOwnPreview]=useState(false)
  const [qualityOpen,setQualityOpen]=useState(false)
  const [audioMixerOpen,setAudioMixerOpen]=useState(false)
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
  const connected=room?.state==='connected'
  const connectingStatus=room || call.retrying?'Reconectando…':'Conectando…'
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
  const screen = local?.isScreenShareEnabled, camera = local?.isCameraEnabled
  useEffect(()=>{if(!screen || !visible){setQualityOpen(false);setAudioMixerOpen(false)}},[screen,visible])
  if (!channel) return null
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
        <PartyAvatar user={person} size={largeTiles?'clamp(52px, 32cqmin, 170px)':44}
          celebration={celebrating?.size>0} birthday={celebrating?.has(Number(peer.identity))}/>}
      {ownShare && <div className="share-actions">
        {call.screenInfo && window.brasa?.screenAudioApps && <Icon label="Mixer de áudio da transmissão"
          disabled={pending} onClick={()=>setAudioMixerOpen(true)}><AudioLines/></Icon>}
        <Icon label="Qualidade da transmissão" disabled={pending} onClick={()=>setQualityOpen(true)}><Settings2/></Icon>
        {ownPreview && <Icon label={fullscreen===peer.identity?'Sair da tela cheia':'Tela cheia'}
          onClick={e=>toggleFullscreen(e.currentTarget.closest('.tile'))}>{fullscreen===peer.identity?<Minimize2/>:<Maximize2/>}</Icon>}
      </div>}
      {sharing && !ownShare && <div className="share-actions">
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
      {!sharing && soundCues?.[peer.identity]?.room===channel.id && <SoundCue cue={soundCues[peer.identity]}/>}
      <span>{sharing?<MonitorUp/>:!peer.isMicrophoneEnabled?<MicOff/>:talking?<AudioLines/>:null}
        {person?.name || peer.name}{peer===local?' (você)':''}</span>
    </div>
  }
  return <section className={'call '+(visible?'call-view':'call-dock')} aria-label="Chamada">
    {visible && !connected && <div className="call-status" role="status"><LoaderCircle className="spin"/>{connectingStatus}</div>}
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
                {participantTiles.map(peer=><div className="participant-card" key={peer.identity} data-mic-muted={!peer.isMicrophoneEnabled}>
                  {tile(peer)}
                  {peer!==local && <ParticipantAudio call={call} id={peer.identity} name={people[peer.identity]?.name || peer.name}/>}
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
      {!visible && <button type="button" className="return-call" onClick={onShow}
        aria-label={'Voltar à chamada '+channel.name} title={'Voltar à chamada '+channel.name}>
        <span className="dock-signal" data-connected={connected} aria-hidden="true">
          {connected?<AudioLines/>:<LoaderCircle className="spin"/>}
        </span>
        <span className="dock-room">
          <small role="status">{connected?'Em chamada':connectingStatus}</small>
          <strong>{channel.name}</strong>
        </span>
        <ChevronUp className="dock-return-arrow" aria-hidden="true"/>
      </button>}
      <div className="call-actions" role="group" aria-label="Controles da chamada">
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
        {room && <Soundboard key={channel.id} room={channel.id} canManageSounds={canManageSounds} user={people[local.identity] || {id:Number(local.identity)}} silent={call.suspendingPlayback}
          output={call.audio.output} report={call.report}/>}
        <Icon label="Configurações de áudio" onClick={()=>setSettings(true)}><Settings2/></Icon>
        <Icon label="Sair da chamada" className="hangup" onClick={leave}><PhoneOff/></Icon>
      </div>
    </div>
    {settings && <CallSettings call={call}/>}
    {screen && visible && qualityOpen && <Modal title="Qualidade da transmissão" close={()=>setQualityOpen(false)}>
      <ShareQualityFields call={call}/>
    </Modal>}
    {screen && visible && audioMixerOpen && <ScreenAudioMixer close={()=>setAudioMixerOpen(false)} apply={call.configureScreenAudio}/>}
  </section>
}

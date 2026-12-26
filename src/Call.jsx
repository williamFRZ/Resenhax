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
    window.brasa?.screenAudio?.(false).catch(()=>{})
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
      client.on(RoomEvent.Reconnecting,()=>{ready.current=false;resetCallSounds()})
      client.on(RoomEvent.Reconnected,()=>{if(live.current===client)ready.current=true})
      for (const event of ['ParticipantConnected','ParticipantDisconnected','TrackSubscribed','TrackUnsubscribed',
        'TrackMuted','TrackUnmuted','LocalTrackPublished','LocalTrackUnpublished','ActiveSpeakersChanged',
        'AudioPlaybackStatusChanged','ConnectionStateChanged']) {
        client.on(RoomEvent[event],()=>render(x=>x+1))
      }
      client.on(RoomEvent.LocalTrackUnpublished,publication=>{
        if(publication.source==='screen_share' && live.current===client)window.brasa?.screenAudio?.(false).catch(()=>{})
      })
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
  async function toggleScreenAudio() {
    if(pending || !room || !room.localParticipant.isScreenShareEnabled)return
    const local=room.localParticipant
    setPending(true)
    let audioTrack
    try{
      const publication=local.getTrackPublication('screen_share_audio')
      if(publication?.track){await local.unpublishTrack(publication.track,true);return}
      if(!await window.brasa?.screenAudio?.(true))throw Error('Fonte indisponível')
      const stream=await navigator.mediaDevices.getDisplayMedia({video:{frameRate:{ideal:1}},audio:true})
        .finally(()=>window.brasa.screenAudio('cancel').catch(()=>{}))
      stream.getVideoTracks().forEach(track=>track.stop())
      audioTrack=stream.getAudioTracks()[0]
      if(!audioTrack || room!==live.current || !local.isScreenShareEnabled)throw Error('Áudio indisponível')
      await local.publishTrack(audioTrack,{source:'screen_share_audio'})
      if(room!==live.current || !local.isScreenShareEnabled)await local.unpublishTrack(audioTrack,true)
    }catch{
      audioTrack?.stop()
      if(room===live.current)report('Não foi possível alterar o áudio da transmissão.')
    }finally{if(room===live.current)setPending(false)}
  }
  useEffect(()=>{
    if (!room) return
    return window.brasa?.onMute(action=>toggle(action==='deaf'?'deaf':'mic'))
  },[room,mic,deaf,pending,noise,effect])
  return { room, channel, join, leave, toggle, toggleScreenAudio, mic, deaf, pending, noise, configureMic, effect, report,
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
    if(audio)track.setVolume(silent?0:volume)
  },[track,audio,silent,volume])
  return audio ? <audio autoPlay muted ref={ref}/> :
    <video onLoadedMetadata={resizeVideo} onResize={resizeVideo} className={mirror?'mirror':''} autoPlay muted playsInline ref={ref}/>
}

export function PeerAudio({call,id,name}) {
  const muted=!!call.muted[id]
  const label=muted?'Ouvir usuário':'Mutar usuário'
  const percent=Math.round((call.volumes[id] ?? 1)*100)
  return <div className="peer-audio-controls">
    <label className="peer-volume">
      <span>Volume</span>
      <input type="range" min="0" max="200" value={percent} aria-valuetext={percent+'%'}
        aria-label={'Volume de '+name} onChange={e=>call.setVolume(id,Number(e.target.value)/100)}/>
      <output>{percent}%</output>
    </label>
    <button className="peer-mute btn secondary" aria-label={label} title={label} aria-pressed={muted} onClick={()=>call.toggleMute(id)}>
      {muted?<VolumeX/>:<Volume2/>}<span>{label}</span>
    </button>
  </div>
}

function CallSettings({call}) {
  const [active,setActive]=useState('audio')
  const tabs=[['audio','Áudio'],...(window.brasa?.shortcuts?[['shortcuts','Atalhos']]:[]),['effects','Efeitos de voz']]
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
        </section>
        {window.brasa?.shortcuts && <section role="tabpanel" id="call-settings-shortcuts" aria-labelledby="call-tab-shortcuts" hidden={active!=='shortcuts'}>
          <ShortcutRecorder/>
        </section>}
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
      onDoubleClick={active?e=>{
        if(e.target.closest('button,input,label,.share-actions'))return
        setFocus(previous=>previous?.id===peer.identity && previous.source===source?null:{id:peer.identity,source})
      }:undefined}>
      {ownShare ? <div className="own-share-status"><MonitorUp/><b role="status">Você está compartilhando</b>
        {(withAudio || window.brasa?.screenAudio) && <button className={'btn '+(withAudio?'primary':'secondary')}
          aria-pressed={withAudio} disabled={pending} onClick={call.toggleScreenAudio}>
          {withAudio?<Volume2/>:<VolumeX/>}{withAudio?'Desligar áudio do computador':'Ligar áudio do computador'}
        </button>}
      </div> :
        active ? <Stream track={track} mirror={!sharing && peer === local}/> :
        <Avatar user={person} size={44}/>}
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
        {!hidePeople && <section className="participant-panel" aria-labelledby="call-participants">
          <h3 id="call-participants">Participantes</h3>
          <div className="participant-strip">
            {peers.map(peer=><div className="participant-card" key={peer.identity}>
              {tile(peer)}
              {peer!==local && <PeerAudio call={call} id={peer.identity} name={people[peer.identity]?.name || peer.name}/>}
            </div>)}
          </div>
        </section>}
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
    {settings && <CallSettings call={call}/>}
  </section>
}

import React,{useEffect,useRef,useState} from 'react'
import {ListMusic,Music2,Pause,Play,SkipBack,SkipForward,Square,Trash2,Upload,Volume2,VolumeX} from 'lucide-react'
import {api,Icon,Modal} from './common'
import {usePlaybackVolume} from './playback-volume'

const format=seconds=>Math.floor(seconds/60)+':'+String(Math.floor(seconds%60)).padStart(2,'0')
const repeatModes=[['off','Desligada'],['track','Faixa'],['queue','Fila']]
const title=name=>name.replace(/\.(mp3|wav)$/i,'')

function readDuration(file) {
  const audio=document.createElement('audio')
  const url=URL.createObjectURL(file)
  return new Promise((resolve,reject)=>{
    const timeout=setTimeout(()=>finish(),5000)
    function finish(seconds) {
      clearTimeout(timeout)
      audio.removeAttribute('src')
      audio.load()
      URL.revokeObjectURL(url)
      if(Number.isFinite(seconds) && seconds>0 && seconds<=7200)resolve(seconds)
      else reject(Error('Não foi possível ler a duração de '+file.name+'.'))
    }
    audio.addEventListener('loadedmetadata',()=>finish(audio.duration),{once:true})
    audio.addEventListener('error',()=>finish(),{once:true})
    audio.preload='metadata'
    audio.src=url
  })
}

export function CallDj({room,visible,deaf,output,report}) {
  const [state,setState]=useState(null)
  const [duration,setDuration]=useState(0)
  const [elapsed,setElapsed]=useState(0)
  const [seek,setSeek]=useState(null)
  const [blocked,setBlocked]=useState(false)
  const [uploading,setUploading]=useState(false)
  const [panel,setPanel]=useState('')
  const [addingLink,setAddingLink]=useState(false)
  const [youtubeDraft,setYoutubeDraft]=useState('')
  const [volume,setVolume]=usePlaybackVolume('dj','resenhax-dj-volume',100)
  const player=useRef(null), input=useRef(null), seekTimer=useRef(null)
  const received=useRef(0), latest=useRef(null), uploadController=useRef(null), joined=useRef(false)
  const endpoint='call-dj?room='+room

  function apply(next){
    const before=latest.current
    if(before && (next.revision<before.revision || next.now<before.now && !(next.revision>before.revision)))return
    if(before?.track?.id!==next.track?.id || before?.track?.generation!==next.track?.generation) {
      clearTimeout(seekTimer.current)
      setSeek(null);setElapsed(0);setDuration(next.track?.duration ?? 0);setBlocked(false)
    }
    latest.current=next
    received.current=performance.now()
    setState(next)
  }

  useEffect(()=>{
    let alive=true
    joined.current=true
    async function load(){
      try{const next=await api(endpoint);if(alive)apply(next)}catch{}
    }
    const changed=e=>{if(e.detail.room===room)apply(e.detail.state)}
    const showPanel=e=>{
      if(e.detail.room!==room)return
      if(e.detail.panel==='youtube')setYoutubeDraft(e.detail.url ?? '')
      setPanel(e.detail.panel)
    }
    window.addEventListener('resenhax-dj',changed)
    window.addEventListener('resenhax-dj-panel',showPanel)
    load()
    const interval=setInterval(load,5000)
    return ()=>{
      alive=false
      joined.current=false
      window.brasa?.youtubeRoom?.(room,null).catch(()=>{})
      clearInterval(interval)
      clearTimeout(seekTimer.current)
      uploadController.current?.abort()
      window.removeEventListener('resenhax-dj',changed)
      window.removeEventListener('resenhax-dj-panel',showPanel)
    }
  },[room,endpoint])

  const track=state?.track
  const upcoming=state?.upcoming ?? []
  const history=state?.history ?? []
  useEffect(()=>{
    if(!track?.video){
      window.brasa?.youtubeRoom?.(room,null).catch(()=>{})
      return
    }
    const timer=setInterval(()=>setElapsed(track.position+(track.paused?0:(performance.now()-received.current)/1000)),250)
    setDuration(track.duration || 0)
    window.brasa?.youtubeRoom?.(room,{...track,volume:deaf?0:volume}).catch(()=>{})
    return ()=>clearInterval(timer)
  },[room,track,volume,deaf])
  useEffect(()=>window.brasa?.onYoutubeRoomAction?.(async event=>{
    if(event.room!==room || event.id!==latest.current?.track?.id || event.generation!==latest.current?.track?.generation)return
    const {id,generation,action,position,duration}=event
    try{
      const next=await api(endpoint,{id,generation,action,position,duration})
      if(joined.current)apply(next)
    }catch(e){report(e.message)}
  }),[room,endpoint,report])

  async function openYoutube(){
    try{
      if(!await window.brasa.youtubeRoom(room,{...track,volume:deaf?0:volume},true))throw Error()
      const current=latest.current?.track
      await window.brasa.youtubeRoom(room,joined.current && current?.video?{...current,volume:deaf?0:volume}:null)
    }catch{report('Não foi possível abrir o player do YouTube.')}
  }

  async function addYoutube(event){
    event.preventDefault()
    const form=new FormData(event.currentTarget)
    setAddingLink(true)
    try{
      const next=await api(endpoint,{action:'youtube',url:String(form.get('url')).trim(),name:String(form.get('title')).trim(),authorized:form.has('authorized')})
      if(!joined.current)return
      apply(next)
      setPanel('')
    }catch(e){report(e.message)}
    finally{setAddingLink(false)}
  }
  useEffect(()=>{
    const audio=player.current
    if(audio && typeof audio.setSinkId==='function')audio.setSinkId(output || '').catch(()=>{})
  },[track?.id,track?.generation,output])
  useEffect(()=>{
    if(player.current)player.current.volume=volume/100
  },[track?.id,track?.generation,volume])
  useEffect(()=>{
    const audio=player.current
    if(!audio || !track)return
    function sync() {
      const desired=track.position+(track.paused?0:(performance.now()-received.current)/1000)
      const ended=Number.isFinite(audio.duration) && desired>=audio.duration
      const tolerance=track.paused ? .05 : .5
      if(audio.readyState && Math.abs(audio.currentTime-desired)>tolerance)
        audio.currentTime=Number.isFinite(audio.duration)?Math.min(desired,audio.duration):desired
      if(track.paused || ended){audio.pause();return}
      if(audio.paused)audio.play().then(()=>setBlocked(false)).catch(error=>{
        if(error.name==='NotAllowedError')setBlocked(true)
      })
    }
    const ready=()=>{
      if(Number.isFinite(audio.duration))setDuration(audio.duration)
      sync()
    }
    audio.addEventListener('loadedmetadata',ready)
    audio.addEventListener('durationchange',ready)
    ready()
    const timer=setInterval(sync,1500)
    return ()=>{
      clearInterval(timer)
      audio.removeEventListener('loadedmetadata',ready)
      audio.removeEventListener('durationchange',ready)
    }
  },[track])

  async function command(action,options={}) {
    if(!track)return
    try{
      apply(await api(endpoint,{id:track.id,generation:track.generation,action,...options}))
    }catch(error){report(error.message)}
  }

  async function upload(event) {
    const files=Array.from(event.target.files ?? [])
    event.target.value=''
    if(!files.length || uploading)return
    if(files.length>10){report('Selecione até 10 faixas de cada vez.');return}
    const controller=new AbortController()
    uploadController.current=controller
    setUploading(true)
    try{
      for(const file of files){
        if(!/\.(mp3|wav)$/i.test(file.name) || file.size>12*1024*1024) {
          report('Use arquivos MP3 ou WAV de até 12 MB.')
          continue
        }
        try{
          const seconds=await readDuration(file)
          if(controller.signal.aborted)return
          const params=new URLSearchParams({room,name:file.name,duration:seconds})
          const response=await fetch('/api/call-dj/upload?'+params,{method:'POST',body:file,signal:controller.signal,
            headers:{'Content-Type':'application/octet-stream'}})
          const result=await response.json()
          if(!response.ok) {
            report(result.error || 'O DJ não conseguiu abrir o áudio.')
            if(response.status===409 || response.status===429)return
            continue
          }
          apply(result)
        } catch(error){if(!controller.signal.aborted)report(error.message)}
      }
    } finally{
      if(!controller.signal.aborted)setUploading(false)
      uploadController.current=null
    }
  }

  function seekTo(value) {
    setSeek(value)
    clearTimeout(seekTimer.current)
    seekTimer.current=setTimeout(async()=>{await command('seek',{position:value});setSeek(null)},200)
  }

  return <>
    <section className="call-dj" aria-label="DJ da chamada" hidden={!visible && !blocked}>
      <div className="call-dj-controls">
        <Music2 size={18}/>
        <b title={track?.name}>{track?title(track.name):'DJ da chamada'}</b>
        {track && <>
          <Icon label="Faixa anterior" disabled={!history.length} onClick={()=>command('previous')}><SkipBack/></Icon>
          <Icon label={track.paused?'Tocar para a sala':'Pausar para a sala'}
            onClick={()=>command(track.paused?'play':'pause')}>{track.paused?<Play/>:<Pause/>}</Icon>
          <Icon label="Próxima faixa" disabled={!upcoming.length && state.repeat!=='queue'} onClick={()=>command('next')}><SkipForward/></Icon>
          <Icon label="Parar música para a sala" onClick={()=>command('stop')}><Square/></Icon>
        </>}
        <Icon label="Abrir fila do DJ" onClick={()=>setPanel('queue')}><ListMusic/></Icon>
        {track?.video && window.brasa?.youtubeRoom && <button type="button" className="btn primary" onClick={openYoutube}>Ouvir YouTube</button>}
        {blocked && !track?.paused && <button className="btn secondary" onClick={()=>player.current?.play().then(()=>setBlocked(false)).catch(()=>{})}>Ativar som do DJ</button>}
        <button className="btn secondary" type="button" disabled={uploading} onClick={()=>input.current?.click()}>
          <Upload/>{uploading?'Enviando…':track?'Adicionar faixas':'Tocar arquivo'}
        </button>
      </div>
      <input ref={input} hidden type="file" multiple accept=".mp3,.wav,audio/mpeg,audio/wav" onChange={upload}/>
      {track && <>
        {!track.video && <audio key={track.id+':'+track.generation} ref={player} preload="auto" muted={deaf} onTimeUpdate={e=>setElapsed(e.currentTarget.currentTime)}
          onError={()=>report('Não foi possível tocar o áudio da sala.')}
          src={'/api/call-dj/audio?room='+room+'&id='+encodeURIComponent(track.id)}/>}
        <div className="call-dj-time">
          <output>{format(seek ?? elapsed)}</output>
          <input type="range" aria-label="Tempo da música para toda a sala" min={0} max={duration || 0}
            disabled={!duration} step=".1" value={Math.min(seek ?? elapsed,duration)} onChange={e=>seekTo(Number(e.target.value))}/>
          <output>{format(duration)}</output>
        </div>
      </>}
      <label className="dj-local-volume">
        {volume ? <Volume2 aria-hidden="true"/> : <VolumeX aria-hidden="true"/>}
        <span>Volume do DJ</span>
        <input aria-label="Volume do DJ" aria-valuetext={volume+'%'} type="range" min="0" max="100" value={volume}
          onChange={e=>setVolume(Number(e.target.value))}/>
      </label>
    </section>
    {panel==='queue' && <Modal title="Fila do DJ" close={()=>setPanel('')} cls="dj-queue">
      {track?<div className="dj-now"><b>{title(track.name)}</b><small> Faixa atual</small></div>:<p>A fila está vazia. Adicione um arquivo na chamada.</p>}
      {!!upcoming.length && <ol className="dj-queue-list">
        {upcoming.map(item=><li key={item.id}>
          <button type="button" className="btn secondary" title={item.name} onClick={()=>command('jump',{target:item.id})}>
            <span>{title(item.name)}</span>{item.duration!==null && <small>{format(item.duration)}</small>}
          </button>
          <Icon label={'Remover '+title(item.name)} onClick={()=>command('remove',{target:item.id})}><Trash2/></Icon>
        </li>)}
      </ol>}
      {track && <div className="dj-queue-actions">
        <label>Repetição<select aria-label="Repetição do DJ" value={state.repeat} onChange={e=>command('repeat',{mode:e.target.value})}>
          {repeatModes.map(([mode,label])=><option key={mode} value={mode}>{label}</option>)}
        </select></label>
        <button className="btn secondary" type="button" disabled={upcoming.length<2} onClick={()=>command('shuffle')}>Embaralhar</button>
        <button className="btn secondary" type="button" disabled={!upcoming.length} onClick={()=>command('clear')}>Limpar próximas</button>
      </div>}
      <button className="btn secondary" type="button" onClick={()=>setPanel('help')}>Comandos do DJ</button>
      {window.brasa?.youtubeRoom && <button className="btn secondary" type="button" onClick={()=>{setYoutubeDraft('');setPanel('youtube')}}>Adicionar link do YouTube</button>}
    </Modal>}
    {panel==='youtube' && <Modal title="Adicionar link do YouTube" close={()=>setPanel('')} cls="dj-queue">
      <form className="stack" onSubmit={addYoutube}>
        <label>Link do vídeo<input type="url" name="url" defaultValue={youtubeDraft} required maxLength="1000" autoFocus/></label>
        <label>Título (opcional)<input name="title" maxLength="100"/></label>
        <label className="profile-noise"><input type="checkbox" name="authorized" required/>Tenho autorização para reproduzir este vídeo.</label>
        <button type="submit" className="btn primary" disabled={addingLink}>{addingLink?'Adicionando…':'Adicionar à fila'}</button>
      </form>
    </Modal>}
    {panel==='help' && <Modal title="Comandos do DJ" close={()=>setPanel('')} cls="dj-queue">
      <ul className="dj-command-list">
        <li><code>/dj fila</code> Abre a fila.</li>
        <li><code>/dj tocar 2</code> Toca a segunda próxima faixa. Também aceita o nome de um arquivo da fila.</li>
        <li><code>/dj pausa</code> e <code>/dj retomar</code> Controlam a reprodução da sala.</li>
        <li><code>/dj próxima</code> e <code>/dj anterior</code> Trocam de faixa.</li>
        <li><code>/dj tempo 1:30</code> Salta para 1 minuto e 30 segundos.</li>
        <li><code>/dj repetir faixa</code> Também aceita <strong>fila</strong> e <strong>desligado</strong>.</li>
        <li><code>/dj embaralhar</code> Mistura as próximas faixas.</li>
        <li><code>/dj parar</code> Encerra a reprodução e limpa a fila.</li>
      </ul>
    </Modal>}
  </>
}

import React,{useEffect,useRef,useState} from 'react'
import {Music2,Pause,Play,Square,Upload} from 'lucide-react'
import {api,Icon} from './common'

const format=seconds=>Math.floor(seconds/60)+':'+String(Math.floor(seconds%60)).padStart(2,'0')

export function CallDj({room,visible,deaf,output,report}) {
  const [state,setState]=useState(null)
  const [duration,setDuration]=useState(0)
  const [elapsed,setElapsed]=useState(0)
  const [seek,setSeek]=useState(null)
  const [blocked,setBlocked]=useState(false)
  const [uploading,setUploading]=useState(false)
  const player=useRef(null), input=useRef(null), seekTimer=useRef(null)
  const received=useRef(0), latest=useRef(null)
  const endpoint='call-dj?room='+room
  function apply(next){
    if(next.now<(latest.current?.now ?? 0))return
    if(latest.current?.track?.id!==next.track?.id) {
      clearTimeout(seekTimer.current)
      setSeek(null);setElapsed(0);setDuration(0);setBlocked(false)
    }
    latest.current=next
    received.current=performance.now()
    setState(next)
  }
  useEffect(()=>{
    let alive=true
    async function load(){
      try{const next=await api(endpoint);if(alive)apply(next)}catch{}
    }
    const changed=e=>{if(e.detail.room===room)apply(e.detail.state)}
    window.addEventListener('resenhax-dj',changed)
    load()
    const interval=setInterval(load,5000)
    return ()=>{
      alive=false
      clearInterval(interval)
      clearTimeout(seekTimer.current)
      window.removeEventListener('resenhax-dj',changed)
    }
  },[room,endpoint])
  const track=state?.track
  useEffect(()=>{
    const audio=player.current
    if(audio && typeof audio.setSinkId==='function')audio.setSinkId(output || '').catch(()=>{})
  },[track?.id,output])
  useEffect(()=>{
    const audio=player.current
    if(!audio || !track)return
    function sync() {
      const desired=track.position+(track.paused?0:(performance.now()-received.current)/1000)
      const ended=Number.isFinite(audio.duration) && desired>=audio.duration
      if(audio.readyState && Math.abs(audio.currentTime-desired)>.5)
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
  },[state,track])
  async function command(action,position) {
    if(!track)return
    try{apply(await api(endpoint,{id:track.id,action,position}))}catch(error){report(error.message)}
  }
  async function upload(event) {
    const file=event.target.files?.[0]
    event.target.value=''
    if(!file)return
    if(!/\.(mp3|wav)$/i.test(file.name) || file.size>12*1024*1024) {
      report('Escolha uma música MP3 ou WAV de até 12 MB.')
      return
    }
    setUploading(true)
    try{
      const response=await fetch('/api/call-dj/upload?room='+room+'&name='+encodeURIComponent(file.name),
        {method:'POST',headers:{'Content-Type':'application/octet-stream'},body:file})
      const result=await response.json()
      if(!response.ok)throw Error(result.error || 'O DJ não conseguiu abrir o áudio.')
      apply(result)
    } catch(error){report(error.message)}
    finally{setUploading(false)}
  }
  return <section className="call-dj" aria-label="DJ da chamada" hidden={!visible && !blocked}>
    <div className="call-dj-controls">
      <Music2 size={18}/><b title={track?.name}>{track?.name || 'DJ da chamada'}</b>
      {track && <>
        <Icon label={track.paused?'Tocar para a sala':'Pausar para a sala'}
          onClick={()=>command(track.paused?'play':'pause')}>{track.paused?<Play/>:<Pause/>}</Icon>
        <Icon label="Parar música para a sala" onClick={()=>command('stop')}><Square/></Icon>
      </>}
      {blocked && <button className="btn secondary" onClick={()=>player.current?.play().then(()=>setBlocked(false)).catch(()=>{})}>Ativar som do DJ</button>}
      <button className="btn secondary" type="button" disabled={uploading} onClick={()=>input.current?.click()}>
        <Upload/>{uploading?'Enviando…':track?'Trocar faixa':'Tocar arquivo'}
      </button>
    </div>
    <input ref={input} hidden type="file" accept=".mp3,.wav,audio/mpeg,audio/wav" onChange={upload}/>
    {track && <>
      <audio key={track.id} ref={player} preload="auto" muted={deaf} onTimeUpdate={e=>setElapsed(e.currentTarget.currentTime)}
        onError={()=>report('Não foi possível tocar o áudio da sala.')}
        src={'/api/call-dj/audio?room='+room+'&id='+encodeURIComponent(track.id)}/>
      <div className="call-dj-time">
        <output>{format(seek ?? elapsed)}</output>
        <input type="range" aria-label="Tempo da música para toda a sala" min={0} max={duration || 0}
          disabled={!duration} step=".1" value={Math.min(seek ?? elapsed,duration)}
          onChange={e=>{
            const value=Number(e.target.value)
            setSeek(value)
            clearTimeout(seekTimer.current)
            seekTimer.current=setTimeout(async()=>{await command('seek',value);setSeek(null)},200)
          }}/>
        <output>{format(duration)}</output>
      </div>
    </>}
  </section>
}

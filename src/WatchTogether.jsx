import React, {useEffect,useRef,useState} from 'react'
import {Icon} from './common'
import {X} from 'lucide-react'

export function WatchTogether({channel,state,send}) {
  const frame=useRef()
  const [link,setLink]=useState('')
  const [error,setError]=useState('')
  function command(func,args=[]) {
    frame.current?.contentWindow?.postMessage(JSON.stringify({event:'command',func,args}),'https://www.youtube.com')
  }
  useEffect(()=>{
    if(!state?.video)return
    const apply=()=>{
      const time=state.time+(state.playing?Math.max(0,Date.now()-state.updated)/1000:0)
      command('seekTo',[Math.max(0,time),true])
      command(state.playing?'playVideo':'pauseVideo')
    }
    apply()
    const timer=setInterval(apply,5000)
    return ()=>clearInterval(timer)
  },[state])
  function update(action,extra={}){send({type:'watch',channel:channel.id,action,...extra})}
  function load(e) {
    e.preventDefault()
    try {
      const url=new URL(link)
      if(!['www.youtube.com','youtube.com','youtu.be','m.youtube.com'].includes(url.hostname))throw Error()
      const video=url.hostname==='youtu.be'?url.pathname.slice(1):url.searchParams.get('v') || url.pathname.split('/').at(-1)
      if(!/^[\w-]{11}$/.test(video))throw Error()
      update('load',{video});setError('')
    }catch{setError('Cole um link válido do YouTube.')}
  }
  return <div className="watch-together">
    <form className="row" onSubmit={load}>
      <input aria-label="Link do YouTube" type="url" placeholder="Link do YouTube para assistir juntos" value={link} onChange={e=>setLink(e.target.value)}/>
      <button className="btn secondary">Assistir juntos</button>
    </form>
    {error && <p className="error">{error}</p>}
    {state?.video && <>
      <iframe referrerPolicy="strict-origin-when-cross-origin" ref={frame} title="Assistir juntos" src={'https://www.youtube.com/embed/'+state.video+'?enablejsapi=1&controls=0&origin='+encodeURIComponent(location.origin)} allow="autoplay; encrypted-media; fullscreen" allowFullScreen onLoad={()=>{command('seekTo',[state.time,true]);command(state.playing?'playVideo':'pauseVideo')}}/>
      <div className="row">
        <button className="btn secondary" onClick={()=>update(state.playing?'pause':'play')}>{state.playing?'Pausar para todos':'Reproduzir para todos'}</button>
        <label>Ir para o segundo<input type="number" min="0" max="86400" defaultValue={Math.floor(state.time)} key={state.video} onKeyDown={e=>{if(e.key==='Enter')update('seek',{time:Number(e.currentTarget.value)})}} onBlur={e=>{if(e.currentTarget.value!=='')update('seek',{time:Number(e.currentTarget.value)})}}/></label>
        <Icon label="Fechar vídeo para todos" onClick={()=>update('close')}><X/></Icon>
      </div>
    </>}
  </div>
}

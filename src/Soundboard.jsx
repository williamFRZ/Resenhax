import React,{useEffect,useEffectEvent,useId,useRef,useState} from 'react'
import {Music2,Pencil,Play,RotateCcw,Trash2,X} from 'lucide-react'
import {api,Icon,Modal} from './common'

import {usePlaybackVolume} from './playback-volume'
import {SoundTrim,decodeSound,maxSoundBytes,maxSoundSeconds,soundExcerpt} from './SoundTrim'
const soundUrl=id=>'/api/soundboard/audio/'+id

function RenameSound({sound,save,close}){
  const [name,setName]=useState(sound.name)
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  return <Modal title="Renomear áudio" close={close} cls="sound-edit">
    <form className="stack" onSubmit={async event=>{
      event.preventDefault()
      if(busy || !name.trim())return
      setBusy(true)
      setError('')
      try{await save(name.trim());close()}
      catch(error){setError(error.message);setBusy(false)}
    }}>
      <label>Nome do áudio<input value={name} onChange={event=>setName(event.target.value)} required maxLength={40} disabled={busy}/></label>
      {error && <p className="error" role="alert">{error}</p>}
      <button className="btn primary" disabled={busy || !name.trim() || name.trim()===sound.name}>
        {busy?'Salvando…':'Salvar nome'}
      </button>
    </form>
  </Modal>
}

export function Soundboard({room,user,silent,output,report,canManageSounds}) {
  const [open,setOpen]=useState(false)
  const [sounds,setSounds]=useState([])
  const [volume,setVolume]=usePlaybackVolume('soundboard','resenhax-mesa-volume',50)
  const [pending,setPending]=useState(false)
  const [clip,setClip]=useState(null)
  const [editing,setEditing]=useState(null)
  const input=useRef(), trigger=useRef(), drawer=useRef()
  const players=useRef(new Map())
  const titleId=useId()
  const play=useEffectEvent(event=>{
    if(event.detail.room!==room || silent || !volume)return
    const player=new Audio(soundUrl(event.detail.id))
    player.volume=volume/100
    function stop(){
      clearTimeout(limit)
      player.removeEventListener('ended',stop)
      player.removeEventListener('error',stop)
      player.pause()
      player.removeAttribute('src')
      player.load()
      players.current.delete(player)
    }
    const limit=setTimeout(stop,maxSoundSeconds*1000)
    players.current.set(player,stop)
    player.addEventListener('ended',stop,{once:true})
    player.addEventListener('error',stop,{once:true})
    const destination=typeof player.setSinkId==='function'?player.setSinkId(output||'').catch(()=>{}):Promise.resolve()
    destination.then(()=>{
      if(players.current.has(player))player.play().catch(stop)
    })
  })
  useEffect(()=>{
    const active=players.current
    const receive=event=>play(event)
    window.addEventListener('resenhax-soundboard',receive)
    return ()=>{
      window.removeEventListener('resenhax-soundboard',receive)
      for(const stop of active.values())stop()
    }
  },[room])
  useEffect(()=>{
    for(const [player,stop] of players.current){
      if(silent)stop()
      else player.volume=volume/100
    }
  },[silent,volume])
  useEffect(()=>{
    for(const player of players.current.keys()){
      player.setSinkId?.(output||'').catch(()=>{})
    }
  },[output])
  function close(){
    setOpen(false)
    trigger.current?.focus()
  }
  useEffect(()=>{
    if(!open)return
    function outside(event){
      if(event.target.closest?.('dialog.sound-trim, dialog.sound-edit'))return
      if(!drawer.current?.contains(event.target) && !trigger.current?.contains(event.target))setOpen(false)
    }
    function escape(event){
      if(event.key!=='Escape' || document.querySelector('dialog[open]'))return
      event.preventDefault()
      close()
    }
    document.addEventListener('pointerdown',outside)
    document.addEventListener('keydown',escape)
    return ()=>{
      document.removeEventListener('pointerdown',outside)
      document.removeEventListener('keydown',escape)
    }
  },[open])

  async function reload() {
    try{setSounds(await api('soundboard'))}catch(error){report(error.message)}
  }

  async function upload(name,blob){
    const data=await new Promise((resolve,reject)=>{
      const reader=new FileReader()
      reader.addEventListener('load',()=>resolve(reader.result.split(',')[1]),{once:true})
      reader.addEventListener('error',()=>reject(Error('Não foi possível abrir o arquivo.')),{once:true})
      reader.readAsDataURL(blob)
    })
    await api('soundboard/add',{name,data})
    await reload()
  }
  async function add(event) {
    const file=event.target.files?.[0]
    event.target.value=''
    if(!file)return
    if(file.size>32*1024*1024 || !/\.(mp3|wav|webm)$/i.test(file.name)){
      report('Use um áudio MP3, WAV ou WebM de até 32 MB para recortar.')
      return
    }
    setPending(true)
    try {
      const name=file.name.replace(/\.[^.]+$/,'').trim().slice(0,40) || 'Efeito de áudio'
      const buffer=await decodeSound(file)
      if(buffer.duration>maxSoundSeconds){setClip({name,buffer});return}
      await upload(name,file.size>maxSoundBytes?await soundExcerpt(buffer,0,buffer.duration):file)
    }catch(error){report(error.message)}
    finally{setPending(false)}
  }
  async function act(path,id) {
    try{
      await api('soundboard/'+path,{id})
      if(path==='remove')await reload()
    }catch(error){report(error.message)}
  }

  return <>
    <button type="button" ref={trigger} className={'icon'+(open?' lit':'')} aria-label="Mesa de sons" title="Mesa de sons"
      aria-expanded={open} aria-controls={open?titleId+'-drawer':undefined} onClick={()=>{
        setOpen(!open)
        if(!open)reload()
      }}><Music2/></button>
    {open && <section ref={drawer} id={titleId+'-drawer'} className="soundboard soundboard-drawer" role="dialog"
      aria-labelledby={titleId}>
      <header><h2 id={titleId}>Mesa de sons</h2><Icon label="Fechar" onClick={close}><X/></Icon></header>
      <div className="soundboard-volume">
        <label>Meu volume da mesa <output>{volume}%</output>
          <input aria-label="Meu volume da mesa" type="range" min="0" max="100" value={volume} onChange={e=>setVolume(Number(e.target.value))}/>
        </label>
        <Icon label="Redefinir volume da mesa para 100%" onClick={()=>setVolume(100)} disabled={volume===100}><RotateCcw/></Icon>
      </div>
      <input ref={input} hidden type="file" accept=".mp3,.wav,.webm" onChange={add}/>
      <button type="button" className="btn primary" disabled={pending || sounds.length>=20} onClick={()=>input.current?.click()}>
        {pending?'Enviando…':'Adicionar efeito'}
      </button>
      <ul>{sounds.map(sound=><li key={sound.id}>
        <button type="button" className="btn secondary" onClick={()=>act('play',sound.id)}><Play/>{sound.name}</button>
        {(user.id===sound.owner || !!user.owner || canManageSounds) && <>
          <Icon label={'Renomear '+sound.name} onClick={()=>setEditing(sound)}><Pencil/></Icon>
          <Icon label={'Excluir '+sound.name} onClick={()=>act('remove',sound.id)}><Trash2/></Icon>
        </>}
      </li>)}</ul>
    </section>}
    {clip && <SoundTrim clip={clip} close={()=>setClip(null)} save={upload} volume={silent?0:volume} output={output}/>}
    {editing && <RenameSound sound={editing} close={()=>setEditing(null)} save={async name=>{
      const next=await api('soundboard/rename',{id:editing.id,name})
      setSounds(current=>current.map(sound=>sound.id===next.id?{...sound,name:next.name}:sound))
    }}/>}
  </>
}

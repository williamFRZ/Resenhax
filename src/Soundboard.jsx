import React,{lazy,Suspense,useEffect,useEffectEvent,useId,useRef,useState} from 'react'
import {ImagePlus,Music2,Pencil,RotateCcw,Smile,Sticker,Trash2,Volume2,X} from 'lucide-react'
import {api,Icon,Modal} from './common'
import {maxSoundCount} from '../server/soundboard-limits.mjs'
import {usePlaybackVolume} from './playback-volume'
import {SoundTrim,decodeSound,maxSoundBytes,maxSoundSeconds,soundExcerpt} from './SoundTrim'
const soundUrl=id=>'/api/soundboard/audio/'+id
const coverUrl=sound=>'/api/soundboard/cover/'+sound.id+'?v='+sound.coverVersion
const EmojiPicker=lazy(()=>import('./EmojiPicker'))

export function SoundCue({cue}) {
  if(!cue)return null
  const label=cue.byName+' tocou “'+cue.name+'”'
  return <span key={cue.sequence} className="sound-cue" role="img" aria-label={label} title={label}><Volume2 aria-hidden="true"/></span>
}

function SoundArtwork({image,emoji}) {
  if(image)return <img src={image} alt="" draggable="false" loading="lazy"/>
  if(emoji)return <span className="sound-emoji" aria-hidden="true">{emoji}</span>
  return <Music2 aria-hidden="true"/>
}

function SoundStickerPicker({choose,close}) {
  const [items,setItems]=useState(null)
  const [error,setError]=useState('')
  useEffect(()=>{
    let active=true
    api('stickers').then(rows=>{if(active)setItems(rows)}).catch(error=>{if(active)setError(error.message)})
    return ()=>{active=false}
  },[])
  return <Modal title="Escolher figurinha" close={close} cls="sticker-dialog sound-sticker-picker">
    {error?<p role="alert">{error}</p>:items===null?<p>Carregando figurinhas…</p>:
      items.length===0?<p>Salve uma figurinha no chat para usá-la como capa.</p>:
        <div className="sticker-grid">{items.map(item=><button key={item.id} className="sticker-slot" type="button"
          aria-label={'Usar figurinha '+(item.slot+1)} onClick={()=>choose(item.id)}>
          <img src={'/api/stickers/'+item.id} alt=""/>
        </button>)}</div>}
  </Modal>
}

function EditSound({sound,save,remove,close}){
  const [name,setName]=useState(sound.name)
  const [cover,setCover]=useState(null)
  const [picker,setPicker]=useState('')
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  const input=useRef()
  const image=cover ? (cover.kind==='image'?cover.value:cover.kind==='sticker'?'/api/stickers/'+cover.value:null)
    : sound.coverVersion && coverUrl(sound)
  const emoji=cover ? cover.kind==='emoji' && cover.value : sound.emoji
  function choose(kind,value){
    setError('')
    setCover({kind,value})
    setPicker('')
  }
  async function pickImage(event){
    const file=event.target.files?.[0]
    event.target.value=''
    if(!file)return
    if(file.size>8*1024*1024 || !['image/png','image/jpeg','image/webp','image/gif'].includes(file.type)){
      setError('Use uma imagem PNG, JPG, WebP ou GIF de até 8 MB.')
      return
    }
    setError('')
    setBusy(true)
    let bitmap
    try{
      bitmap=await createImageBitmap(file)
      const ratio=Math.min(160/bitmap.width,160/bitmap.height,1)
      const canvas=document.createElement('canvas')
      canvas.width=Math.max(1,Math.round(bitmap.width*ratio))
      canvas.height=Math.max(1,Math.round(bitmap.height*ratio))
      canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height)
      choose('image',canvas.toDataURL('image/webp',.88))
    }catch{setError('Não foi possível abrir a imagem.')}
    finally{bitmap?.close();setBusy(false)}
  }
  return <><Modal title="Editar efeito sonoro" close={close} cls="sound-edit">
    <form className="stack" onSubmit={async event=>{
      event.preventDefault()
      if(busy || !name.trim())return
      setBusy(true)
      setError('')
      try{await save(name.trim(),cover ?? undefined);close()}
      catch(error){setError(error.message);setBusy(false)}
    }}>
      <label>Nome do áudio<input value={name} onChange={event=>setName(event.target.value)} required maxLength={40} disabled={busy}/></label>
      <fieldset className="sound-cover-options" disabled={busy}>
        <legend>Capa do efeito</legend>
        <div className="sound-art sound-cover-preview" aria-label="Prévia da capa" role="img"><SoundArtwork image={image} emoji={emoji}/></div>
        <input ref={input} type="file" hidden accept="image/png,image/jpeg,image/webp,image/gif" onChange={pickImage}/>
        <button type="button" className="btn secondary" onClick={()=>input.current?.click()}><ImagePlus/>Enviar imagem</button>
        <button type="button" className="btn secondary" onClick={()=>setPicker('emoji')}><Smile/>Usar emoji</button>
        <button type="button" className="btn secondary" onClick={()=>setPicker('sticker')}><Sticker/>Usar figurinha</button>
        {(image || emoji) && <button type="button" className="btn secondary" onClick={()=>choose('default')}>Restaurar capa padrão</button>}
      </fieldset>
      {error && <p className="error" role="alert">{error}</p>}
      <button className="btn primary" disabled={busy || !name.trim() || (!cover && name.trim()===sound.name)}>
        {busy?'Processando…':'Salvar efeito'}
      </button>
      <button type="button" className="btn secondary danger" disabled={busy} onClick={async()=>{
        setBusy(true)
        setError('')
        try{await remove();close()}
        catch(error){setError(error.message);setBusy(false)}
      }}><Trash2/>Excluir efeito</button>
    </form>
  </Modal>
    {picker==='emoji' && <Suspense fallback={null}>
      <EmojiPicker title="Escolher emoji" close={()=>setPicker('')} choose={emoji=>choose('emoji',emoji)}/>
    </Suspense>}
    {picker==='sticker' && <SoundStickerPicker close={()=>setPicker('')} choose={id=>choose('sticker',id)}/>}
  </>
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
    const {room:roomId,id}=event.detail
    if(roomId!==room || silent || !volume)return
    const player=new Audio(soundUrl(id))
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
      if(document.querySelector('dialog[open]'))return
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
  return <>
    <button type="button" ref={trigger} className={'icon'+(open?' lit':'')} aria-label="Mesa de sons" title="Mesa de sons"
      aria-expanded={open} aria-controls={open?titleId+'-drawer':undefined} onClick={()=>{
        setOpen(!open)
        if(!open)reload()
      }}><Music2/></button>
    {open && <section ref={drawer} id={titleId+'-drawer'} className="soundboard soundboard-drawer" role="dialog"
      aria-labelledby={titleId}>
      <header><h2 id={titleId}>Mesa de sons</h2><span className="soundboard-count">{sounds.length}/{maxSoundCount}</span><Icon label="Fechar" onClick={close}><X/></Icon></header>
      <div className="soundboard-volume">
        <label>Meu volume da mesa <output>{volume}%</output>
          <input aria-label="Meu volume da mesa" type="range" min="0" max="100" value={volume} onChange={e=>setVolume(Number(e.target.value))}/>
        </label>
        <Icon label="Redefinir volume da mesa para 100%" onClick={()=>setVolume(100)} disabled={volume===100}><RotateCcw/></Icon>
      </div>
      <input ref={input} hidden type="file" accept=".mp3,.wav,.webm" onChange={add}/>
      <button type="button" className="btn primary" disabled={pending || sounds.length>=maxSoundCount} onClick={()=>input.current?.click()}>
        {pending?'Enviando…':'Adicionar efeito'}
      </button>
      <ul className="sound-grid">{sounds.map(sound=><li key={sound.id}>
        <button type="button" className="sound-art" title={sound.name} aria-label={sound.name}
          onClick={()=>api('soundboard/play',{id:sound.id}).catch(error=>report(error.message))}>
          <SoundArtwork image={sound.coverVersion && coverUrl(sound)} emoji={sound.emoji}/>
        </button>
        {(user.id===sound.owner || !!user.owner || canManageSounds) &&
          <Icon className="sound-grid-edit" label={'Editar '+sound.name} onClick={()=>setEditing(sound)}><Pencil/></Icon>}
      </li>)}</ul>
    </section>}
    {clip && <SoundTrim clip={clip} close={()=>setClip(null)} save={upload} volume={silent?0:volume} output={output}/>}
    {editing && <EditSound sound={editing} close={()=>setEditing(null)} save={async (name,cover)=>{
      const next=await api('soundboard/rename',{id:editing.id,name,cover})
      setSounds(current=>current.map(sound=>sound.id===next.id?next:sound))
    }} remove={async()=>{
      await api('soundboard/remove',{id:editing.id})
      setSounds(current=>current.filter(sound=>sound.id!==editing.id))
    }}/>}
  </>
}

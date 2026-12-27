import React,{useEffect,useRef,useState} from 'react'
import {Music2,Play,Trash2} from 'lucide-react'
import {api,Icon,Modal} from './common'

const preference='resenhax-mesa-volume'
const soundUrl=id=>'/api/soundboard/audio/'+id

export function Soundboard({room,user,silent,output,report}) {
  const [open,setOpen]=useState(false)
  const [sounds,setSounds]=useState([])
  const [volume,setVolume]=useState(()=>Math.min(100,Math.max(0,Number(localStorage.getItem(preference)??50)||0)))
  const [pending,setPending]=useState(false)
  const input=useRef(), audio=useRef(), timer=useRef()
  useEffect(()=>{
    function play(event){
      if(event.detail.room!==room || silent || !volume)return
      clearTimeout(timer.current)
      audio.current?.pause()
      const player=new Audio(soundUrl(event.detail.id))
      audio.current=player
      player.volume=volume/100
      const destination=typeof player.setSinkId==='function'?player.setSinkId(output||'').catch(()=>{}):Promise.resolve()
      destination.then(()=>{if(audio.current===player)player.play().catch(()=>{})})
      timer.current=setTimeout(()=>player.pause(),12000)
    }
    window.addEventListener('resenhax-soundboard',play)
    return ()=>{
      window.removeEventListener('resenhax-soundboard',play)
      clearTimeout(timer.current)
      audio.current?.pause()
      audio.current=null
    }
  },[room,silent,output,volume])

  async function reload() {
    try{setSounds(await api('soundboard'))}catch(error){report(error.message)}
  }

  async function add(event) {
    const file=event.target.files?.[0]
    event.target.value=''
    if(!file)return
    if(file.size>512*1024 || !/\.(mp3|wav|webm)$/i.test(file.name)){
      report('Use um efeito MP3, WAV ou WebM de até 512 KB.')
      return
    }
    setPending(true)
    try {
      const data=await new Promise((resolve,reject)=>{
        const reader=new FileReader()
        reader.addEventListener('load',()=>resolve(reader.result.split(',')[1]),{once:true})
        reader.addEventListener('error',()=>reject(Error('Não foi possível abrir o arquivo.')),{once:true})
        reader.readAsDataURL(file)
      })
      await api('soundboard/add',{name:file.name.replace(/\.[^.]+$/,'').trim().slice(0,40),data})
      await reload()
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
    <Icon label="Mesa de sons" onClick={()=>{setOpen(true);reload()}}><Music2/></Icon>
    {open && <Modal title="Mesa de sons" close={()=>setOpen(false)} cls="soundboard">
      <p>Adicione efeitos ou bordões gravados pelo grupo. Cada disparo toca para a sala por até 12 segundos.</p>
      <label>Meu volume da mesa <output>{volume}%</output>
        <input aria-label="Meu volume da mesa" type="range" min="0" max="100" value={volume} onChange={e=>{
          const value=Number(e.target.value)
          setVolume(value);localStorage.setItem(preference,String(value))
        }}/>
      </label>
      <ul>{sounds.map(sound=><li key={sound.id}>
        <button type="button" className="btn secondary" onClick={()=>act('play',sound.id)}><Play/>{sound.name}</button>
        {(user.id===sound.owner || !!user.owner) && <Icon label={'Excluir '+sound.name} onClick={()=>act('remove',sound.id)}><Trash2/></Icon>}
      </li>)}</ul>
      <input ref={input} hidden type="file" accept=".mp3,.wav,.webm" onChange={add}/>
      <button type="button" className="btn primary" disabled={pending || sounds.length>=20} onClick={()=>input.current?.click()}>
        {pending?'Enviando…':'Adicionar efeito'}
      </button>
    </Modal>}
  </>
}

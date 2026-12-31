import React,{useEffect,useMemo,useRef,useState} from 'react'
import {Modal} from './common'

export const maxSoundSeconds=12
export const maxSoundBytes=512*1024
const sampleRate=20000

export async function decodeSound(file){
  const context=new OfflineAudioContext(1,1,sampleRate)
  try{return await context.decodeAudioData(await file.arrayBuffer())}
  catch{throw Error('Não foi possível ler o áudio. Use MP3, WAV ou WebM Opus.')}
}

export async function soundExcerpt(buffer,start,duration){
  const output=new OfflineAudioContext(1,Math.max(1,Math.floor(duration*sampleRate)),sampleRate)
  const source=output.createBufferSource()
  source.buffer=buffer
  source.connect(output.destination)
  source.start(0,start,duration)
  const pcm=(await output.startRendering()).getChannelData(0)
  const bytes=new DataView(new ArrayBuffer(44+pcm.length*2))
  bytes.setUint32(0,0x52494646)
  bytes.setUint32(4,bytes.byteLength-8,true)
  bytes.setUint32(8,0x57415645)
  bytes.setUint32(12,0x666d7420)
  bytes.setUint32(16,16,true)
  bytes.setUint16(20,1,true)
  bytes.setUint16(22,1,true)
  bytes.setUint32(24,sampleRate,true)
  bytes.setUint32(28,sampleRate*2,true)
  bytes.setUint16(32,2,true)
  bytes.setUint16(34,16,true)
  bytes.setUint32(36,0x64617461)
  bytes.setUint32(40,pcm.length*2,true)
  pcm.forEach((value,index)=>bytes.setInt16(44+index*2,Math.round(Math.max(-1,Math.min(1,value))*32767),true))
  return new Blob([bytes],{type:'audio/wav'})
}

const seconds=new Intl.NumberFormat('pt-BR',{minimumFractionDigits:1,maximumFractionDigits:2})
const clockSeconds=new Intl.NumberFormat('pt-BR',{minimumIntegerDigits:2,minimumFractionDigits:1,maximumFractionDigits:2})
function timeLabel(value){
  const rounded=Math.round(value*100)/100
  return Math.floor(rounded/60)+':'+clockSeconds.format(rounded%60)
}

export function SoundTrim({clip,close,save,volume,output}){
  const {buffer,name}=clip
  const duration=buffer.duration
  const [start,setStart]=useState(0)
  const [length,setLength]=useState(maxSoundSeconds)
  const [title,setTitle]=useState(name)
  const [playing,setPlaying]=useState(false)
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  const playback=useRef(null)
  const selected=Math.min(length,duration-start)
  const bars=useMemo(()=>{
    const samples=buffer.getChannelData(0)
    return Array.from({length:96},(_,index)=>{
      const left=Math.floor(samples.length*index/96)
      const right=Math.floor(samples.length*(index+1)/96)
      let peak=0
      for(let i=left;i<right;i++)peak=Math.max(peak,Math.abs(samples[i]))
      return Math.max(7,peak*100)
    })
  },[buffer])
  function stop(){
    const active=playback.current
    playback.current=null
    active?.context.close().catch(()=>{})
  }
  useEffect(()=>stop,[])
  function adjust(setter,value){
    stop()
    setPlaying(false)
    setter(value)
  }
  async function preview(){
    if(playing){stop();setPlaying(false);return}
    setError('')
    const context=new AudioContext()
    const active={context}
    playback.current=active
    setPlaying(true)
    try{
      if(output && context.setSinkId)await context.setSinkId(output)
      await context.resume()
      if(playback.current!==active)return
      const source=context.createBufferSource()
      const gain=context.createGain()
      gain.gain.value=volume/100
      source.buffer=buffer
      source.connect(gain).connect(context.destination)
      source.onended=()=>{
        if(playback.current!==active)return
        stop()
        setPlaying(false)
      }
      source.start(0,start,selected)
    }catch{
      if(playback.current!==active)return
      stop()
      setPlaying(false)
      setError('Não foi possível ouvir a prévia.')
    }
  }
  return <Modal title="Cortar áudio" close={close} cls="sound-trim">
    <form className="stack" onSubmit={async event=>{
      event.preventDefault()
      if(busy || !title.trim())return
      stop()
      setPlaying(false)
      setBusy(true)
      setError('')
      try{await save(title.trim(),await soundExcerpt(buffer,start,selected));close()}
      catch(error){setError(error.message);setBusy(false)}
    }}>
      <label>Nome do áudio<input value={title} maxLength={40} required disabled={busy}
        onChange={event=>setTitle(event.target.value)}/></label>
      <p>Selecione até {maxSoundSeconds} segundos.</p>
      <label className="sound-trim-wave">
        <span>Início do trecho</span>
        <span className="sound-trim-bars" aria-hidden="true">
          {bars.map((height,index)=><i key={index} style={{height:height+'%'}}/>)}
          <b style={{left:(100*start/duration)+'%',width:(100*selected/duration)+'%'}}/>
        </span>
        <input type="range" min="0" max={Math.floor((duration-.1)*100)/100} step=".01" value={start}
          aria-valuetext={timeLabel(start)} disabled={busy} onChange={event=>adjust(setStart,Number(event.target.value))}/>
      </label>
      <div className="sound-trim-times"><span>{timeLabel(start)} – {timeLabel(start+selected)}</span><strong>{seconds.format(selected)} s</strong></div>
      <label>Duração do trecho
        <input type="range" min=".1" max={maxSoundSeconds} step=".1" value={length} aria-valuetext={seconds.format(selected)+' segundos'}
          disabled={busy} onChange={event=>adjust(setLength,Number(event.target.value))}/>
      </label>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="row">
        <button type="button" className="btn secondary" disabled={busy} onClick={preview}>{playing?'Parar prévia':'Ouvir trecho'}</button>
        <button className="btn primary" disabled={busy || !title.trim()}>{busy?'Enviando…':'Enviar trecho'}</button>
      </div>
    </form>
  </Modal>
}

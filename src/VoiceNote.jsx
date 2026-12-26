import React,{useEffect,useRef,useState} from 'react'
import {Mic, Square} from 'lucide-react'
import {Modal} from './common'
import {maxVoiceBytes} from '../server/attachments.mjs'

export function VoiceNote({close,send}) {
  const [active,setActive]=useState(false)
  const [pending,setPending]=useState(false)
  const [elapsed,setElapsed]=useState(0)
  const [recording,setRecording]=useState(null)
  const [preview,setPreview]=useState('')
  const [error,setError]=useState('')
  const recorder=useRef(null), stream=useRef(null), timer=useRef(null), mounted=useRef(false)
  useEffect(()=>{
    mounted.current=true
    return ()=>{
      mounted.current=false
      clearInterval(timer.current)
      if(recorder.current?.state==='recording')recorder.current.stop()
      stream.current?.getTracks().forEach(track=>track.stop())
    }
  },[])
  useEffect(()=>{
    if(!recording){setPreview('');return}
    const url=URL.createObjectURL(recording)
    setPreview(url)
    return ()=>URL.revokeObjectURL(url)
  },[recording])
  async function start() {
    const mimeType='audio/webm;codecs=opus'
    if(!window.MediaRecorder?.isTypeSupported(mimeType) || !navigator.mediaDevices?.getUserMedia){
      setError('A gravação de voz está indisponível neste navegador.')
      return
    }
    setError('');setPending(true)
    setRecording(null);setElapsed(0)
    try {
      const source=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true},video:false})
      if(!mounted.current){source.getTracks().forEach(track=>track.stop());return}
      stream.current=source
      const record=new MediaRecorder(source,{mimeType,audioBitsPerSecond:48000})
      const parts=[]
      let failed=false
      const clear=()=>{
        clearInterval(timer.current)
        stream.current?.getTracks().forEach(track=>track.stop())
        stream.current=null
      }
      recorder.current=record
      record.ondataavailable=event=>{if(event.data.size)parts.push(event.data)}
      record.onerror=()=>{
        failed=true
        clear()
        if(mounted.current){setActive(false);setError('Não foi possível gravar o áudio.')}
      }
      record.onstop=()=>{
        clear()
        if(!mounted.current || failed)return
        setActive(false)
        const blob=new Blob(parts,{type:mimeType})
        if(blob.size<65 || blob.size>maxVoiceBytes)setError('A gravação está vazia ou excede o limite.')
        else setRecording(blob)
      }
      record.start()
      setActive(true)
      const started=Date.now()
      timer.current=setInterval(()=>{
        const seconds=Math.min(60,Math.floor((Date.now()-started)/1000))
        setElapsed(seconds)
        if(seconds===60 && record.state==='recording')record.stop()
      },250)
    } catch {
      stream.current?.getTracks().forEach(track=>track.stop())
      if(mounted.current)setError('Confira a permissão e a conexão do microfone.')
    } finally{if(mounted.current)setPending(false)}
  }
  async function submit() {
    setPending(true);setError('')
    try{await send(recording);close()}
    catch(err){if(mounted.current){setError(err.message);setPending(false)}}
  }
  return <Modal title="Mensagem de voz" close={close} cls="voice-note-modal">
    <p>Grave até 60 segundos com o microfone padrão do sistema.</p>
    <div className="voice-note-controls">
      {active?<button type="button" className="btn remove" onClick={()=>{
        if(recorder.current?.state==='recording')recorder.current.stop()
      }}><Square/>Parar · {elapsed}s</button>:<button type="button" className="btn secondary" disabled={pending} onClick={start}>
        <Mic/>{recording?'Gravar novamente':'Gravar'}</button>}
      {preview && <audio src={preview} controls aria-label="Prévia da mensagem de voz"/>}
      {recording && <button type="button" className="btn primary" disabled={pending} onClick={submit}>Enviar áudio</button>}
    </div>
    {error && <p className="error" role="alert">{error}</p>}
  </Modal>
}

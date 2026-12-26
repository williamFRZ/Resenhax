import React,{useEffect,useState} from 'react'

const key='resenhax-audio-devices'
const kinds=['audioinput','audiooutput']
function readPreferences() {
  try{return JSON.parse(localStorage.getItem(key)) || {}}catch{return {}}
}
function deviceId(devices,kind,preferred) {
  const options=devices.filter(device=>device.kind===kind)
  return options.find(device=>device.deviceId===preferred?.id)?.deviceId ||
    options.find(device=>preferred?.label && device.label===preferred.label)?.deviceId || 'default'
}

export function useAudioDevices(room,settings,report) {
  const [preferences,setPreferences]=useState(readPreferences)
  const [devices,setDevices]=useState([])
  const [loading,setLoading]=useState(false)
  const media=navigator.mediaDevices
  const supportsOutput=typeof HTMLMediaElement.prototype.setSinkId==='function'
  async function refresh() {
    const list=await media?.enumerateDevices?.().catch(()=>[]) || []
    const usable=list.filter(item=>kinds.includes(item.kind) && item.deviceId && !['default','communications'].includes(item.deviceId))
    setDevices(usable)
    return usable
  }
  useEffect(()=>{
    let active=true
    window.brasa?.audioDevices?.().then(value=>{if(active && value)setPreferences(value)}).catch(()=>{})
    return ()=>{active=false}
  },[])
  useEffect(()=>{
    if(!settings && !room)return
    refresh()
    media?.addEventListener('devicechange',refresh)
    return ()=>media?.removeEventListener('devicechange',refresh)
  },[settings,room])
  const output=deviceId(devices,'audiooutput',preferences.audiooutput)
  useEffect(()=>{
    if(!room || !supportsOutput)return
    let active=true
    room.switchActiveDevice('audiooutput',output).catch(()=>{
      if(!active || output==='default')return
      room.switchActiveDevice('audiooutput','default').catch(()=>{})
      report('Não foi possível usar essa saída. A chamada está usando a saída padrão.')
    })
    return ()=>{active=false}
  },[room,output,supportsOutput,report])
  async function select(kind,id) {
    setLoading(true)
    const selected=devices.find(item=>item.kind===kind && item.deviceId===id)
    try {
      if(kind==='audioinput' && room?.localParticipant.getTrackPublication('microphone')?.track){
        if(!await room.switchActiveDevice(kind,id))throw Error('Microfone indisponível')
      }
      const next={...preferences,[kind]:selected?{id:selected.deviceId,label:selected.label}:{id:'default',label:''}}
      setPreferences(next)
      try{localStorage.setItem(key,JSON.stringify(next))}catch{}
      window.brasa?.audioDevices?.(next).catch(()=>{})
    }catch{report('Não foi possível trocar o microfone.')}
    finally{setLoading(false)}
  }
  async function allowLabels() {
    setLoading(true)
    try {
      const stream=await media.getUserMedia({audio:true})
      try{await refresh()}finally{stream.getTracks().forEach(track=>track.stop())}
    }catch{report('Permita o acesso ao microfone para ver a lista de dispositivos.')}
    finally{setLoading(false)}
  }
  const microphone=(list=devices)=>deviceId(list,'audioinput',preferences.audioinput)
  return {devices,loading,output,microphone,select,allowLabels,refresh,supportsOutput,available:!!media}
}

export function AudioDeviceSettings({audio,pending}) {
  if(!audio.available)return <small>Os dispositivos de áudio não estão disponíveis nesta conexão.</small>
  return <div className="audio-devices">
    {kinds.map(kind=>{
      const input=kind==='audioinput'
      const options=audio.devices.filter(device=>device.kind===kind)
      const label=input?'Microfone':'Saída de áudio'
      return <label key={kind}>{label}
        <select aria-label={label} value={input?audio.microphone():audio.output} disabled={pending || audio.loading || (!input && !audio.supportsOutput)}
          onChange={event=>audio.select(kind,event.target.value)}>
          <option value="default">Padrão do sistema</option>
          {options.map((device,index)=><option key={device.deviceId} value={device.deviceId}>
            {device.label || (input?'Microfone ':'Saída ')+(index+1)}
          </option>)}
        </select>
      </label>
    })}
    {!audio.devices.some(device=>device.label) && <button type="button" className="btn secondary"
      disabled={pending || audio.loading} onClick={audio.allowLabels}>Listar dispositivos</button>}
    {!audio.supportsOutput && <small>A troca de saída está disponível no aplicativo Windows e nos navegadores compatíveis.</small>}
  </div>
}

import {useEffect,useState} from 'react'

const empty=new Set()
export function useVoiceActivity(room) {
  const [speaking,setSpeaking]=useState(empty)
  useEffect(()=>{
    if(!room)return
    let context, sink
    try{
      context=new AudioContext()
      sink=context.createGain()
      sink.gain.value=0
      sink.connect(context.destination)
    }catch{}
    const meters=new Map()
    const samples=new Float32Array(512)
    let active=empty
    const unlock=()=>{if(context?.state==='suspended')context.resume().catch(()=>{})}
    unlock()
    window.addEventListener('pointerdown',unlock,{passive:true})
    window.addEventListener('keydown',unlock)
    function remove(id) {
      const meter=meters.get(id)
      meter?.source?.disconnect()
      meter?.analyser?.disconnect()
      meters.delete(id)
    }
    function sample() {
      const next=new Set(), seen=new Set()
      const now=performance.now()
      for(const peer of [room.localParticipant,...room.remoteParticipants.values()]){
        const {identity}=peer
        const track=peer.getTrackPublication('microphone')?.track?.mediaStreamTrack
        if(!peer.isMicrophoneEnabled || !track || track.readyState!=='live')continue
        seen.add(identity)
        let meter=meters.get(identity)
        if(meter?.track!==track){
          remove(identity)
          meter={track,until:0}
          if(context && sink)try{
            meter.analyser=context.createAnalyser()
            meter.analyser.fftSize=samples.length
            meter.source=context.createMediaStreamSource(new MediaStream([track]))
            meter.source.connect(meter.analyser)
            meter.analyser.connect(sink)
          }catch{}
          meters.set(identity,meter)
        }
        if(context?.state==='running' && meter.source && meter.analyser){
          meter.analyser.getFloatTimeDomainData(samples)
          let energy=0
          for(const value of samples)energy+=value*value
          // A short release bridges pauses between syllables while attack follows the next sample.
          if(energy/samples.length>(active.has(identity)?0.00010:0.00018))meter.until=now+160
          if(meter.until>now)next.add(identity)
        }else if(peer.isSpeaking)next.add(identity)
      }
      for(const id of meters.keys())if(!seen.has(id))remove(id)
      if(active.size!==next.size || [...next].some(id=>!active.has(id))){
        active=next
        setSpeaking(active)
      }
    }
    const timer=setInterval(sample,40)
    return ()=>{
      clearInterval(timer)
      window.removeEventListener('pointerdown',unlock)
      window.removeEventListener('keydown',unlock)
      for(const id of meters.keys())remove(id)
      context?.close().catch(()=>{})
      setSpeaking(empty)
    }
  },[room])
  return room?speaking:empty
}

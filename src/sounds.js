import joinUrl from './assets/sounds/join.wav?url'
import leaveUrl from './assets/sounds/leave.wav?url'
import shareStartUrl from './assets/sounds/share-start.wav?url'
import shareStopUrl from './assets/sounds/share-stop.wav?url'
import micMuteUrl from './assets/sounds/mic-mute.wav?url'
import micUnmuteUrl from './assets/sounds/mic-unmute.wav?url'

const key='resenhax-sounds'
const defaults={enabled:true,calls:true,volume:.35}
const urls={join:joinUrl,leave:leaveUrl,shareStart:shareStartUrl,shareStop:shareStopUrl,
  micMute:micMuteUrl,micUnmute:micUnmuteUrl}
const listeners=new Set(), buffers=new Map(), playing=new Set()
let context, master, mutedCall=false, nextCall=0, revision=0, callGeneration=0
function normalize(value) {
  return {enabled:typeof value?.enabled==='boolean'?value.enabled:defaults.enabled,
    calls:typeof value?.calls==='boolean'?value.calls:defaults.calls,
    volume:Number.isFinite(value?.volume)?Math.max(0,Math.min(1,value.volume)):defaults.volume}
}
function stored() {try{return normalize(JSON.parse(localStorage.getItem(key)))}catch{return {...defaults}}}
let settings=stored()
export const soundSettings=()=>settings
export function subscribeSounds(listener) {listeners.add(listener);return ()=>listeners.delete(listener)}
function stopSounds() {
  for(const source of playing){
    try{source.stop()}catch{}
  }
  nextCall=context?.currentTime || 0
}
function applySettings(value) {
  settings=normalize(value)
  if(!allowed(false))resetCallSounds()
  try{localStorage.setItem(key,JSON.stringify(settings))}catch{}
  if(master)master.gain.setTargetAtTime(settings.enabled?settings.volume:0,context.currentTime,.01)
  for(const listener of listeners)listener()
}
export function updateSounds(patch) {
  revision++
  applySettings({...settings,...patch})
  window.brasa?.soundSettings?.(settings).catch(()=>{})
}
export function muteCallSounds(value) {
  mutedCall=value
  if(value)resetCallSounds()
}
export function resetCallSounds() {
  callGeneration++
  stopSounds()
}
function load(kind) {
  if(!buffers.has(kind))buffers.set(kind,fetch(urls[kind]).then(response=>{
    if(!response.ok)throw Error('Som indisponível')
    return response.arrayBuffer()
  }).then(bytes=>context.decodeAudioData(bytes)).catch(()=>null))
  return buffers.get(kind)
}
function unlock() {
  try {
    if(!context) {
      const AudioContext=window.AudioContext || window.webkitAudioContext
      if(!AudioContext)return
      context=new AudioContext()
      master=context.createGain();master.gain.value=settings.enabled?settings.volume:0
      master.connect(context.destination)
      for(const kind of Object.keys(urls))load(kind)
    }
    if(context.state==='suspended')context.resume().catch(()=>{})
  }catch{}
}
function allowed(preview) {
  return settings.enabled && settings.volume>0 && (preview || settings.calls && !mutedCall)
}
export async function playSound(kind,{preview=false}={}) {
  if(!urls[kind] || !allowed(preview))return false
  unlock()
  if(!context || context.state!=='running')return false
  const generation=callGeneration
  try {
    const buffer=await load(kind)
    if(!buffer || !allowed(preview) || context.state!=='running')return false
    if(!preview && generation!==callGeneration)return false
    if(nextCall-context.currentTime>2)return false
    const when=Math.max(context.currentTime,nextCall)
    nextCall=when+buffer.duration+.06
    const source=context.createBufferSource()
    source.buffer=buffer
    source.connect(master)
    playing.add(source)
    source.onended=()=>{playing.delete(source);source.disconnect()}
    source.start(when)
    return true
  }catch{return false}
}
export function installUiSounds() {
  window.brasa?.soundSettings?.().then(value=>{if(!revision && value)applySettings(value)}).catch(()=>{})
  const gesture=event=>{if(event.isTrusted)unlock()}
  const storage=event=>{if(event.key===key)applySettings(stored())}
  document.addEventListener('pointerdown',gesture,true)
  document.addEventListener('keydown',gesture,true)
  window.addEventListener('storage',storage)
  return ()=>{
    document.removeEventListener('pointerdown',gesture,true)
    document.removeEventListener('keydown',gesture,true)
    window.removeEventListener('storage',storage)
    stopSounds()
  }
}

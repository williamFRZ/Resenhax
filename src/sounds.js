import clickUrl from './assets/sounds/click.wav?url'
import joinUrl from './assets/sounds/join.wav?url'
import leaveUrl from './assets/sounds/leave.wav?url'

const key='resenhax-sounds'
const defaults={enabled:true,clicks:true,calls:true,volume:.35}
const urls={click:clickUrl,join:joinUrl,leave:leaveUrl}
const listeners=new Set(), buffers=new Map(), playing=new Map()
let context, master, mutedCall=false, nextCall=0, lastClick=-Infinity, revision=0, callGeneration=0
function normalize(value) {
  return {enabled:typeof value?.enabled==='boolean'?value.enabled:defaults.enabled,
    clicks:typeof value?.clicks==='boolean'?value.clicks:defaults.clicks,
    calls:typeof value?.calls==='boolean'?value.calls:defaults.calls,
    volume:Number.isFinite(value?.volume)?Math.max(0,Math.min(1,value.volume)):defaults.volume}
}
function stored() {try{return normalize(JSON.parse(localStorage.getItem(key)))}catch{return {...defaults}}}
let settings=stored()
export const soundSettings=()=>settings
export function subscribeSounds(listener) {listeners.add(listener);return ()=>listeners.delete(listener)}
function stopSounds(predicate=()=>true) {
  for(const [source,kind] of playing)if(predicate(kind)){
    try{source.stop()}catch{}
    if(kind!=='click')nextCall=context?.currentTime || 0
  }
}
function applySettings(value) {
  settings=normalize(value)
  if(!settings.enabled || !settings.calls || !settings.volume)callGeneration++
  try{localStorage.setItem(key,JSON.stringify(settings))}catch{}
  if(master)master.gain.setTargetAtTime(settings.enabled?settings.volume:0,context.currentTime,.01)
  stopSounds(kind=>!allowed(kind,false))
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
  stopSounds(kind=>kind!=='click')
  nextCall=context?.currentTime || 0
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
function allowed(kind,preview) {
  return settings.enabled && settings.volume>0 && (preview || (kind==='click'?settings.clicks:settings.calls && !mutedCall))
}
export async function playSound(kind,{preview=false}={}) {
  if(!urls[kind] || !allowed(kind,preview))return false
  unlock()
  if(!context || context.state!=='running')return false
  const requested=performance.now()
  const generation=callGeneration
  if(kind==='click' && !preview) {
    if(requested-lastClick<70)return false
    lastClick=requested
  }
  try {
    const buffer=await load(kind)
    if(!buffer || !allowed(kind,preview) || context.state!=='running')return false
    if(kind!=='click' && !preview && generation!==callGeneration)return false
    if(kind==='click' && !preview && performance.now()-requested>180)return false
    let when=context.currentTime
    if(kind!=='click') {
      if(nextCall-when>2)return false
      when=Math.max(when,nextCall);nextCall=when+buffer.duration+.06
    }
    const source=context.createBufferSource(), gain=context.createGain()
    source.buffer=buffer;gain.gain.value=kind==='click'?.55:1
    source.connect(gain).connect(master)
    playing.set(source,kind)
    source.onended=()=>{playing.delete(source);source.disconnect();gain.disconnect()}
    source.start(when)
    return true
  }catch{return false}
}
export function installUiSounds() {
  window.brasa?.soundSettings?.().then(value=>{if(!revision && value)applySettings(value)}).catch(()=>{})
  const gesture=event=>{if(event.isTrusted)unlock()}
  const click=event=>{
    const button=event.target.closest?.('button,[role="button"],input[type="checkbox"],input[type="radio"]')
    if(event.isTrusted && button && !button.matches(':disabled,[aria-disabled="true"]') && !button.closest('[data-ui-sound="off"]'))playSound('click')
  }
  const storage=event=>{if(event.key===key)applySettings(stored())}
  document.addEventListener('pointerdown',gesture,true)
  document.addEventListener('keydown',gesture,true)
  document.addEventListener('click',click,true)
  window.addEventListener('storage',storage)
  return ()=>{
    document.removeEventListener('pointerdown',gesture,true)
    document.removeEventListener('keydown',gesture,true)
    document.removeEventListener('click',click,true)
    window.removeEventListener('storage',storage)
    stopSounds()
  }
}

import {useEffect,useRef,useState} from 'react'

function readVolume(key) {
  try {
    const raw=localStorage.getItem(key)
    if(raw===null)return null
    const value=Number(raw)
    return Number.isInteger(value) && value>=0 && value<=100?value:null
  } catch {return null}
}

export function usePlaybackVolume(kind,key,defaultValue) {
  const [volume,setVolume]=useState(()=>readVolume(key)??defaultValue)
  const changed=useRef(false)
  useEffect(()=>{
    const api=window.brasa?.playbackVolume
    if(!api)return
    let active=true
    api(kind).then(value=>{
      if(!active || changed.current)return
      if(value!==null)setVolume(value)
      else {
        const before=readVolume(key)
        if(before!==null)api(kind,before).catch(()=>{})
      }
    }).catch(()=>{})
    return ()=>{active=false}
  },[kind,key])
  return [volume,value=>{
    changed.current=true
    setVolume(value)
    try{localStorage.setItem(key,String(value))}catch{}
    window.brasa?.playbackVolume?.(kind,value).catch(()=>{})
  }]
}

import {useEffect,useState} from 'react'

export const mouseShortcut=event=>event.button>=0 && event.button<5?'Mouse'+(event.button+1):''

export function useLocalShortcuts(room,toggle) {
  const [keys,setKeys]=useState(null)
  useEffect(()=>{
    if(!room || !window.brasa?.shortcuts)return
    let active=true
    const refresh=()=>window.brasa.shortcuts().then(value=>{if(active)setKeys(value)}).catch(()=>{})
    refresh()
    window.addEventListener('shortcuts-changed',refresh)
    return ()=>{active=false;window.removeEventListener('shortcuts-changed',refresh)}
  },[room])
  useEffect(()=>{
    if(!room || !keys)return
    const activeTarget=(event,mouse)=>!document.querySelector('dialog[open]') &&
      !event.target.closest?.(mouse?'input,textarea,select,[contenteditable],button,a,label,video':'input,textarea,select,[contenteditable]')
    const run=(event,key,mouse=false)=>{
      const action=key && Object.keys(keys).find(name=>keys[name]===key)
      if(!action || !activeTarget(event,mouse))return
      event.preventDefault()
      event.stopPropagation()
      toggle(action)
    }
    const keydown=event=>{
      if(event.repeat || event.isComposing || event.ctrlKey || event.altKey || event.shiftKey || event.metaKey)return
      if(/^(Key[A-Z]|Digit[0-9])$/.test(event.code))run(event,event.code.at(-1))
    }
    const mouse=event=>{if(event.pointerType==='mouse')run(event,mouseShortcut(event),true)}
    const context=event=>{if(Object.values(keys).includes('Mouse3') && activeTarget(event,true))event.preventDefault()}
    window.addEventListener('keydown',keydown,true)
    window.addEventListener('pointerdown',mouse,true)
    window.addEventListener('contextmenu',context,true)
    return ()=>{
      window.removeEventListener('keydown',keydown,true)
      window.removeEventListener('pointerdown',mouse,true)
      window.removeEventListener('contextmenu',context,true)
    }
  },[room,keys,toggle])
}

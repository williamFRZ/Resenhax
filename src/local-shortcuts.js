import {useEffect,useEffectEvent,useState} from 'react'

export const mouseShortcut=event=>event.button>=0 && event.button<5?'Mouse'+(event.button+1):''

const holdKey='resenhax-push-to-talk-shortcut'
const holdKeys={Space:['Espaço','Space'],ArrowUp:['Seta para cima','Up'],ArrowDown:['Seta para baixo','Down'],
  ArrowLeft:['Seta para a esquerda','Left'],ArrowRight:['Seta para a direita','Right'],
  Home:['Home','Home'],End:['End','End'],PageUp:['Page Up','PageUp'],PageDown:['Page Down','PageDown'],
  Insert:['Insert','Insert'],Delete:['Delete','Delete']}
const numpadKeys={NumpadDecimal:['Num Decimal','numdec'],NumpadComma:['Num Decimal','numdec'],
  NumpadAdd:['Num +','numadd'],NumpadSubtract:['Num −','numsub'],
  NumpadMultiply:['Num ×','nummult'],NumpadDivide:['Num ÷','numdiv']}
function numpadBinding(code) {
  if(/^Numpad[0-9]$/.test(code))return ['Num '+code.at(-1),'num'+code.at(-1)]
  return Object.hasOwn(numpadKeys,code)?numpadKeys[code]:null
}
export const numpadAccelerator=code=>numpadBinding(code)?.[1]
export function shortcutKeyLabel(key) {
  if(/^num[0-9]$/.test(key))return 'Num '+key.at(-1)
  return Object.values(numpadKeys).find(([,value])=>value===key)?.[0] ?? key
}
function holdBinding(code) {
  if(Object.hasOwn(holdKeys,code))return holdKeys[code]
  if(/^(Key[A-Z]|Digit[0-9])$/.test(code))return [code.at(-1),code.at(-1)]
  if(/^F(?:[1-9]|1[0-9]|2[0-4])$/.test(code))return [code,code]
  if(/^Mouse[1-5]$/.test(code))return ['Mouse '+code.at(-1),code]
  if(code==='NumpadEnter')return ['Num Enter','NumpadEnter']
  return numpadBinding(code)
}
export const holdLabel=code=>holdBinding(code)?.[0]
export const holdAccelerator=code=>holdBinding(code)?.[1]
export function keyboardHoldShortcut(event) {
  const {code,altKey,ctrlKey,metaKey,shiftKey,isComposing}=event
  return !altKey && !ctrlKey && !metaKey && !shiftKey && !isComposing && !code?.startsWith('Mouse') &&
    holdBinding(code) ? code : null
}
export function storedHoldShortcut() {
  const code=localStorage.getItem(holdKey)
  return code && holdBinding(code)?code:'Space'
}
export function saveHoldShortcut(code) {
  localStorage.setItem(holdKey,code)
  window.dispatchEvent(new Event('push-to-talk-shortcut-changed'))
}

export function useLocalShortcuts(room,toggle) {
  const [keys,setKeys]=useState(null)
  const runAction=useEffectEvent(toggle)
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
      runAction(action)
    }
    const keydown=event=>{
      if(event.repeat || event.isComposing || event.ctrlKey || event.altKey || event.shiftKey || event.metaKey)return
      if(/^(Key[A-Z]|Digit[0-9])$/.test(event.code))run(event,event.code.at(-1))
    }
    const mouse=event=>{
      if(event.pointerType==='mouse' && (!window.brasa?.globalSideButtons || event.button<3))
        run(event,mouseShortcut(event),true)
    }
    const context=event=>{if(Object.values(keys).includes('Mouse3') && activeTarget(event,true))event.preventDefault()}
    window.addEventListener('keydown',keydown,true)
    window.addEventListener('pointerdown',mouse,true)
    window.addEventListener('contextmenu',context,true)
    return ()=>{
      window.removeEventListener('keydown',keydown,true)
      window.removeEventListener('pointerdown',mouse,true)
      window.removeEventListener('contextmenu',context,true)
    }
  },[room,keys])
}

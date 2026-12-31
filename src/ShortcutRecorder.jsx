import React,{useEffect,useState} from 'react'
import {mouseShortcut,holdAccelerator,holdLabel,keyboardHoldShortcut,numpadAccelerator,saveHoldShortcut,shortcutKeyLabel,storedHoldShortcut} from './local-shortcuts'

const defaults={mic:'Ctrl+Shift+M',deaf:'Ctrl+Shift+D'}
const names={mic:'Ativar/desativar microfone',deaf:'Ativar/desativar áudio',hold:'Pressionar para falar'}
const extraKeys={Space:'Space',ArrowUp:'Up',ArrowDown:'Down',ArrowLeft:'Left',ArrowRight:'Right',
  Home:'Home',End:'End',PageUp:'PageUp',PageDown:'PageDown',Insert:'Insert',Delete:'Delete'}

function accelerator(event) {
  const modifiers=[]
  if(event.ctrlKey)modifiers.push('Ctrl')
  if(event.altKey)modifiers.push('Alt')
  if(event.shiftKey)modifiers.push('Shift')
  if(event.metaKey)modifiers.push('Super')
  const {code}=event
  const functionKey=/^F(?:[1-9]|1[0-9]|2[0-4])$/.test(code)
  const numpad=numpadAccelerator(code)
  const key=numpad || extraKeys[code] || (/^Key[A-Z]$/.test(code)?code.slice(3) : /^Digit[0-9]$/.test(code)?code.slice(5) : functionKey?code:null)
  if(!key || (!modifiers.length && !functionKey && !numpad && !/^[A-Z0-9]$/.test(key)))return null
  return [...modifiers,key].join('+')
}

export function ShortcutRecorder() {
  const native=window.brasa
  const [keys,setKeys]=useState(()=>({...defaults,hold:storedHoldShortcut()}))
  const [recording,setRecording]=useState('')
  const [busy,setBusy]=useState(false)
  const [status,setStatus]=useState('')
  useEffect(()=>{
    let active=true
    native?.shortcuts?.().then(value=>{if(active)setKeys(previous=>({...previous,...value}))}).catch(()=>{})
    return ()=>{active=false}
  },[native])
  useEffect(()=>{
    if(!recording)return
    const cancel=()=>setRecording('')
    window.addEventListener('blur',cancel)
    return ()=>{
      window.removeEventListener('blur',cancel)
      native?.captureShortcuts?.(false).catch(()=>{})
    }
  },[recording,native])
  async function start(key) {
    if(recording || busy)return
    setBusy(true)
    try{
      await native?.captureShortcuts?.(true)
      setStatus('')
      setRecording(key)
    }catch{setStatus('Não foi possível iniciar a gravação.')}
    finally{setBusy(false)}
  }
  function capture(event,key) {
    if(recording!==key)return
    event.preventDefault()
    event.stopPropagation()
    if(event.repeat || ['Shift','Control','Alt','Meta'].includes(event.key))return
    if(event.key==='Escape'){setRecording('');return}
    const result=key==='hold'?keyboardHoldShortcut(event):accelerator(event)
    if(!result){setStatus(key==='hold'?'Pressione uma tecla sem modificadores ou um botão do mouse. Esc cancela.':'Pressione uma tecla ou clique com um botão do mouse. Esc cancela.');return}
    record(key,result)
  }
  function record(key,result) {
    setKeys(previous=>({...previous,[key]:result}))
    setStatus('')
    setRecording('')
  }
  async function save() {
    setBusy(true)
    try{
      const {hold,...toggles}=keys
      if(native?.shortcuts && Object.values(toggles).includes(holdAccelerator(hold)))
        throw Error('Escolha uma tecla ou botão diferente para Pressionar para falar.')
      const saved=native?.shortcuts?await native.shortcuts(toggles):toggles
      saveHoldShortcut(hold)
      setKeys({...saved,hold})
      window.dispatchEvent(new Event('shortcuts-changed'))
      setStatus('Atalhos salvos.')
    }
    catch(error){setStatus(error.message.replace(/^.*?Error: /,'').replace(/^Error: /,''))}
    finally{setBusy(false)}
  }
  return <div className="stack shortcut-recorder">
    {Object.entries(names).filter(([key])=>key==='hold' || native?.shortcuts).map(([key,label])=><div className="shortcut-row" key={key}>
      <span>{label}</span>
      <button type="button" className="btn secondary" aria-label={'Gravar atalho para '+label.toLowerCase()} aria-pressed={recording===key}
        aria-disabled={busy || (!!recording && recording!==key)} onClick={e=>{
          if(recording===key && e.detail){record(key,'Mouse1');return}
          e.currentTarget.focus();start(key)
        }}
        onPointerDown={e=>{
          if(recording!==key || e.pointerType!=='mouse' || e.button===0)return
          const button=mouseShortcut(e)
          if(button){e.preventDefault();record(key,button)}
        }}
        onAuxClick={e=>e.preventDefault()} onContextMenu={e=>e.preventDefault()}
        onBlur={()=>{if(recording===key)setRecording('')}} onKeyDown={e=>capture(e,key)}>
        {recording===key?'Pressione uma tecla ou botão…':key==='hold'?holdLabel(keys.hold):keys[key].replace(/^Mouse([1-5])$/,'Mouse $1').replace('CommandOrControl','Ctrl').split('+').map(shortcutKeyLabel).join(' + ')}
      </button>
    </div>)}
    <button type="button" className="btn secondary" disabled={busy || !!recording} onClick={save}>Salvar atalhos</button>
    <small>Mantenha o atalho de fala pressionado com o Resenhax em foco, fora de campos e controles.</small>
    {native?.globalSideButtons && <small>Mouse 4 e Mouse 5 também funcionam com o Resenhax em segundo plano.</small>}
    {status && <output role="status">{status}</output>}
  </div>
}

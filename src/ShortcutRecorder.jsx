import React,{useEffect,useState} from 'react'

const defaults={mic:'Ctrl+Shift+M',deaf:'Ctrl+Shift+D'}
const names={mic:'Ativar/desativar microfone',deaf:'Ativar/desativar áudio'}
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
  const key=extraKeys[code] || (/^Key[A-Z]$/.test(code)?code.slice(3) : /^Digit[0-9]$/.test(code)?code.slice(5) : functionKey?code:null)
  if(!key || (!modifiers.length && !functionKey))return null
  return [...modifiers,key].join('+')
}

export function ShortcutRecorder() {
  const [keys,setKeys]=useState(defaults)
  const [recording,setRecording]=useState('')
  const [busy,setBusy]=useState(false)
  const [status,setStatus]=useState('')
  useEffect(()=>{
    let active=true
    window.brasa.shortcuts().then(value=>{if(active)setKeys(value)}).catch(()=>{})
    return ()=>{active=false}
  },[])
  useEffect(()=>{
    if(!recording)return
    const cancel=()=>setRecording('')
    window.addEventListener('blur',cancel)
    return ()=>{
      window.removeEventListener('blur',cancel)
      window.brasa.captureShortcuts(false).catch(()=>{})
    }
  },[recording])
  async function start(key) {
    if(recording || busy)return
    setBusy(true)
    try{
      await window.brasa.captureShortcuts(true)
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
    const result=accelerator(event)
    if(!result){setStatus('Use Ctrl, Alt, Shift ou uma tecla F. Esc cancela.');return}
    setKeys(previous=>({...previous,[key]:result}))
    setStatus('')
    setRecording('')
  }
  async function save() {
    setBusy(true)
    try{setKeys(await window.brasa.shortcuts(keys));setStatus('Atalhos salvos.')}
    catch(error){setStatus(error.message.replace(/^.*?Error: /,'').replace(/^Error: /,''))}
    finally{setBusy(false)}
  }
  return <div className="stack shortcut-recorder">
    {Object.entries(names).map(([key,label])=><div className="shortcut-row" key={key}>
      <span>{label}</span>
      <button type="button" className="btn secondary" aria-label={'Gravar atalho para '+label.toLowerCase()} aria-pressed={recording===key}
        aria-disabled={busy || (!!recording && recording!==key)} onClick={e=>{e.currentTarget.focus();start(key)}}
        onBlur={()=>{if(recording===key)setRecording('')}} onKeyDown={e=>capture(e,key)}>
        {recording===key?'Pressione as teclas…':keys[key].replace('CommandOrControl','Ctrl').replaceAll('+',' + ')}
      </button>
    </div>)}
    <button type="button" className="btn secondary" disabled={busy || !!recording} onClick={save}>Salvar atalhos</button>
    {status && <output role="status">{status}</output>}
  </div>
}

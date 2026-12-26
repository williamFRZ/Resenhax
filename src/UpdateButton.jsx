import React,{useEffect,useState} from 'react'
import {ArrowDownToLine} from 'lucide-react'
import {Icon,Modal} from './common'

export function UpdateButton() {
  const [state,setState]=useState(null)
  const [busy,setBusy]=useState(false)
  const [showProgress,setShowProgress]=useState(false)
  useEffect(()=>{
    const desktop=window.brasa
    if(!desktop?.updateStatus)return
    let active=true
    const unsubscribe=desktop.onUpdateStatus(setState)
    desktop.updateStatus().then(value=>{if(active)setState(value)}).catch(()=>{})
    return ()=>{active=false;unsubscribe()}
  },[])
  if(!state || state.phase==='disabled')return null
  const available=state.phase==='available'
  const progress=state.phase==='downloading' || state.phase==='installing'
  const labels={
    available:state.error?'Tentar atualização novamente · '+state.error:'Atualizar para '+state.available,
    current:'Resenhax atualizado',checking:'Verificando atualizações',
    unreachable:'Verificação de atualização indisponível',
    downloading:'Baixando atualização · '+state.progress+'%',installing:'Preparando nova versão'
  }
  async function install() {
    setBusy(true)
    setShowProgress(true)
    try{await window.brasa.installUpdate(document.documentElement.dataset.theme==='dark')}catch{}
    finally{setBusy(false)}
  }
  return <>
    <Icon className={available?'update-available':''} disabled={!available || busy} label={labels[state.phase]} onClick={install}>
      <ArrowDownToLine/>{available && <span>Atualizar</span>}{state.phase==='downloading' && <span>{state.progress}%</span>}
    </Icon>
    {showProgress && (progress || state.error) && <Modal title="Atualização do Resenhax" close={()=>setShowProgress(false)} cls="update-progress">
      <p>Versão {state.available}</p>
      {progress ? <>
        <p role="status">{labels[state.phase]}</p>
        <progress aria-label="Progresso da atualização" max={100} value={state.phase==='downloading'?state.progress:undefined}/>
      </> : <>
        <p role="alert">{state.error}</p>
        <button className="btn primary" disabled={busy} onClick={install}>Tentar novamente</button>
      </>}
    </Modal>}
  </>
}

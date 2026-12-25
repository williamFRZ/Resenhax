import React,{useEffect,useState} from 'react'
import {ArrowDownToLine} from 'lucide-react'
import {Icon} from './common'

export function UpdateButton() {
  const [state,setState]=useState(null)
  const [busy,setBusy]=useState(false)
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
  const labels={
    available:state.error?'Tentar atualização novamente · '+state.error:'Atualizar para '+state.available,
    current:'Resenhax atualizado',checking:'Verificando atualizações',
    unreachable:'Verificação de atualização indisponível',
    downloading:'Baixando atualização · '+state.progress+'%',installing:'Preparando nova versão'
  }
  return <Icon className={available?'lit':''} disabled={!available || busy} label={labels[state.phase]} onClick={async()=>{
    setBusy(true)
    try{await window.brasa.installUpdate()}catch{}
    finally{setBusy(false)}
  }}><ArrowDownToLine/>{state.phase==='downloading' && <span>{state.progress}%</span>}</Icon>
}

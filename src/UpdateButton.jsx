import React,{useEffect,useState} from 'react'
import {ArrowDownToLine,Sparkles} from 'lucide-react'
import {Icon,Modal} from './common'
import {messageTokens} from './message-text'
import updateHistory from './update-history.md?raw'

function NotesText({text}) {
  const blocks=[]
  for(const line of text.split(/\r?\n/).map(line=>line.trim()).filter(Boolean)){
    const heading=/^#{1,6}\s+(.+)$/.exec(line)
    const item=/^(?:[-*+]\s+|\d+\.\s+)(.+)$/.exec(line)
    if(item && blocks.at(-1)?.kind==='list')blocks.at(-1).lines.push(item[1])
    else blocks.push({kind:heading?'heading':item?'list':'text',lines:[heading?.[1] ?? item?.[1] ?? line]})
  }
  const inline=line=>messageTokens(line.replace(/!?\[([^\]]*)\]\([^)]+\)/g,'$1')).map(({kind,value},i)=>
    kind==='bold'?<strong key={i}>{value}</strong>:kind==='code'?<code key={i}>{value}</code>:
      kind==='italic'?<em key={i}>{value}</em>:kind==='mention'?'@'+value:value)
  return blocks.map(({kind,lines},i)=>kind==='heading'?<h3 key={i}>{inline(lines[0])}</h3>:
    kind==='list'?<ul key={i}>{lines.map((line,index)=><li key={index}>{inline(line)}</li>)}</ul>:<p key={i}>{inline(lines[0])}</p>)
}

export function UpdateButton() {
  const [state,setState]=useState(null)
  const [busy,setBusy]=useState(false)
  const [showProgress,setShowProgress]=useState(false)
  const [notesView,setNotesView]=useState('')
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
  const release=notesView==='next' && state.availableNotes ? state.availableNotes :
    state.installedNotes ?? {version:state.version}
  const labels={
    available:state.error?'Tentar atualização novamente · '+state.error:'Atualizar para '+state.available,
    current:'Resenhax atualizado',checking:'Verificando atualizações',
    unreachable:state.error || 'Verificação de atualização indisponível',
    downloading:'Baixando atualização · '+state.progress+'%',installing:'Preparando nova versão'
  }
  async function install() {
    setBusy(true)
    setShowProgress(true)
    try{await window.brasa.installUpdate(document.documentElement.dataset.theme==='dark')}catch{}
    finally{setBusy(false)}
  }
  return <>
    <button className={'btn secondary update-notes-button'+(available?' has-news':'')} type="button"
      onClick={()=>setNotesView(state.availableNotes?'next':'installed')}>
      <Sparkles aria-hidden="true"/>O que há de novo?
    </button>
    <Icon className={available?'update-available':''} disabled={!available || busy} label={labels[state.phase]} onClick={install}>
      <ArrowDownToLine/>{available && <span>Atualizar</span>}{state.phase==='downloading' && <span>{state.progress}%</span>}
    </Icon>
    {notesView && <Modal title="O que há de novo?" close={()=>setNotesView('')} cls="update-notes">
      <div className="update-notes-nav" role="group" aria-label="Notas por versão">
        {state.availableNotes && <button className="btn secondary" type="button" aria-pressed={notesView==='next'}
          onClick={()=>setNotesView('next')}>Disponível</button>}
        <button className="btn secondary" type="button" aria-pressed={notesView==='installed'}
          onClick={()=>setNotesView('installed')}>Instalada</button>
        <button className="btn secondary" type="button" aria-pressed={notesView==='history'}
          onClick={()=>setNotesView('history')}>Últimas 5 versões</button>
      </div>
      {notesView!=='history' && <p className="update-notes-version">Versão {release.version}</p>}
      <div className="update-notes-body" key={notesView}>
        {notesView==='history' ? <NotesText text={updateHistory}/> : release.text ? <NotesText text={release.text}/> : <p>Esta versão ainda não tem notas disponíveis.</p>}
      </div>
      {notesView!=='history' && release.url && <a className="btn secondary" href={release.url} target="_blank" rel="noopener noreferrer">Ver release no GitHub</a>}
      {available && notesView==='next' && <button className="btn primary" type="button" disabled={busy}
        onClick={()=>{setNotesView('');install()}}>Atualizar agora</button>}
    </Modal>}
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

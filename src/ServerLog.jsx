import React,{useEffect,useState} from 'react'
import {ClipboardList} from 'lucide-react'
import {api,Modal} from './common'

const date=new Intl.DateTimeFormat('pt-BR',{dateStyle:'short',timeStyle:'medium'})

export function ServerLog({close}) {
  const [revision,refresh]=useState(0)
  const [result,setResult]=useState(null)
  useEffect(()=>{
    let active=true
    api('server-log').then(rows=>{
      if(active)setResult({rows})
    },error=>{
      if(active)setResult({error:error.message})
    })
    return ()=>{active=false}
  },[revision])
  return <Modal title="Log do servidor" close={close}>
    <div className="stack">
      <button type="button" className="btn secondary" onClick={()=>{setResult(null);refresh(value=>value+1)}}>Atualizar log</button>
      {!result && <p role="status">Carregando…</p>}
      {result?.error && <p role="alert">{result.error}</p>}
      {result?.rows?.length===0 && <p>Nenhuma falha de transmissão registrada.</p>}
      {!!result?.rows?.length && <ul className="stack server-log-list">
        {result.rows.map(row=><li key={row.id}>
          <strong>{row.member}</strong> · {date.format(row.at)}<br/>
          Falha ao {row.event==='start'?'iniciar a transmissão':'trocar a tela'} · <code>{row.reason}</code>
        </li>)}
      </ul>}
    </div>
  </Modal>
}
ServerLog.Icon=ClipboardList

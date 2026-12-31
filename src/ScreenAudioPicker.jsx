import React,{useEffect,useState} from 'react'
import {Modal} from './common'

export function ScreenAudioApps({apps,selected,change}) {
  return <div className="screen-audio-apps stack">
    <label>Áudio da transmissão
      <select value={selected===null?'all':'apps'} onChange={event=>change(event.target.value==='all'?null:[])}>
        <option value="all">Som do computador</option>
        <option value="apps">Som dos aplicativos selecionados</option>
      </select>
    </label>
    {selected!==null && <fieldset className="screen-audio-app-list">
      <legend>Aplicativos abertos</legend>
      {!apps.length && <small>Nenhum aplicativo disponível. Abra o programa e reabra esta janela.</small>}
      {apps.map(({id,label})=><label key={id}>
        <input type="checkbox" checked={selected.includes(id)} disabled={selected.length>=8 && !selected.includes(id)}
          onChange={event=>change(event.target.checked?[...selected,id]:selected.filter(item=>item!==id))}/>
        <span>{label}</span>
      </label>)}
    </fieldset>}
    {selected?.length===8 && <small>Limite de oito aplicativos por transmissão.</small>}
  </div>
}

export function ScreenAudioMixer({close,apply}) {
  const [status,setStatus]=useState(null)
  const [selected,setSelected]=useState([])
  const [saving,setSaving]=useState(false)
  useEffect(()=>{
    let active=true
    window.brasa.screenAudioApps().then(result=>{
      if(!active)return
      if(!result){setStatus({error:'A transmissão foi encerrada.'});return}
      setStatus(result)
      setSelected(!result.enabled?[]:result.selected?.filter(id=>result.apps.some(app=>app.id===id)) ?? null)
    }).catch(()=>{if(active)setStatus({error:'Não foi possível listar os aplicativos.'})})
    return ()=>{active=false}
  },[])
  return <Modal title="Mixer de áudio da transmissão" close={close}>
    {!status && <p role="status">Listando aplicativos…</p>}
    {status?.error && <p role="alert">{status.error}</p>}
    {status?.apps && <form className="stack" onSubmit={async event=>{
      event.preventDefault()
      setSaving(true)
      if(await apply(selected))close()
      else setSaving(false)
    }}>
      <fieldset className="screen-audio-fields" disabled={saving}>
        <ScreenAudioApps apps={status.apps} selected={selected} change={setSelected}/>
      </fieldset>
      {selected?.length===0 && <small>Sem aplicativos marcados, a transmissão fica sem áudio.</small>}
      <button className="btn primary" disabled={saving}>{saving?'Aplicando…':'Aplicar áudio'}</button>
    </form>}
  </Modal>
}

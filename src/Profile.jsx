import React, { useState, useRef, useEffect } from 'react'
import { Camera, LogOut, Check, Server, Users } from 'lucide-react'
import { api, Avatar, Brand, Modal, ThemeToggle } from './common'
import {UpdateButton} from './UpdateButton'
import { defaultAvatar, getPreset, presets, sadAvatar } from '../server/avatar-presets.mjs'

function PhotoEditor({user,photo,save,close}) {
  const [selected,setSelected] = useState(photo)
  const [loaded,setLoaded] = useState(()=>new Set())
  const grid = useRef(null)
  const deferImages = typeof IntersectionObserver === 'function'
  const code = selected ?? user?.avatar ?? defaultAvatar.avatar

  useEffect(() => {
    if (!deferImages) return
    const root = grid.current
    const observer = new IntersectionObserver(entries => {
      const visible = entries.filter(entry => entry.isIntersecting)
      if (!visible.length) return
      for (const {target} of visible) observer.unobserve(target)
      setLoaded(previous => new Set([...previous,...visible.map(({target}) => Number(target.dataset.avatar))]))
    },{root,rootMargin:'80px 0px'})
    for (const choice of root.children) observer.observe(choice)
    return () => observer.disconnect()
  },[deferImages])

  return <Modal title="Foto de perfil" close={close} cls="picker">
    <div className="picker-head">
      <Avatar user={user} photo={selected} size={90}/>
      <b>{getPreset(code)?.label || 'Foto atual'}</b>
    </div>
    <div className="avatar-grid" ref={grid}>
      {presets.map(({avatar,label}) =>
        <button key={avatar} className="choose" data-avatar={avatar} aria-label={label} title={label}
          aria-pressed={code===avatar} onClick={()=>setSelected(avatar)}>
          <Avatar photo={avatar} size={56} placeholder={deferImages && !loaded.has(avatar)}/>
          {code===avatar && <i><Check/></i>}
          <span className="choice-name">{label}</span>
        </button>)}
    </div>
    <button className="btn primary" onClick={()=>{save(selected);close()}}>Usar esta foto</button>
  </Modal>
}

function Photo({user,photo,save,disabled=false}) {
  const [edit,setEdit] = useState(false)
  return <>
    <button type="button" className="photo-control" aria-label="Alterar foto de perfil" disabled={disabled} onClick={()=>setEdit(true)}>
      <span className="photo-sample"><Avatar user={user} size={68} photo={photo}/><span><Camera/></span></span>
      <span><b>{user?.name || 'Foto de perfil'}</b><em>{user ? 'Alterar foto' : 'Escolher foto'}</em></span>
    </button>
    {edit && <PhotoEditor user={user} photo={photo} save={save} close={()=>setEdit(false)}/>}
  </>
}

export function Profile({ user, call, close, updated, logout, report }) {
  const [photo,setPhoto] = useState(undefined)
  const [error,setError] = useState('')
  const [busy,setBusy] = useState(false)
  async function submit(e) {
    e.preventDefault()
    if (busy) return
    const form = new FormData(e.currentTarget)
    setBusy(true); setError('')
    try {
      updated(await api('profile',{ name:form.get('name'), bio:form.get('bio'), avatar:photo }))
      close()
      report('Perfil atualizado.')
    } catch(e) {setError(e.message)} finally {setBusy(false)}
  }
  async function applySadAvatar() {
    if (busy) return
    setBusy(true); setError('')
    try {
      updated(await api('profile',{avatar:sadAvatar.avatar}))
      setPhoto(undefined)
      report('Avatar atualizado.')
    } catch(e) {setError(e.message)} finally {setBusy(false)}
  }
  return <Modal title="Meu perfil" close={close}>
    <div className="profile-photo-row">
      <Photo user={user} photo={photo} save={setPhoto} disabled={busy}/>
      <button type="button" className="btn secondary sad-avatar" onClick={applySadAvatar} disabled={busy}>
        <span aria-hidden="true"><Avatar photo={sadAvatar.avatar} size={26}/></span>
        {sadAvatar.label}
      </button>
    </div>
    <form onSubmit={submit} className="stack">
      <label>Nome de exibição<input name="name" required minLength={2} maxLength={28} defaultValue={user.name}/></label>
      <label>Status<input name="bio" placeholder="O que está jogando?" maxLength={80} defaultValue={user.bio}/></label>
      <small>Seu apelido aparece para quem está na resenha.</small>
      <label className="profile-noise"><input type="checkbox" disabled={call.pending} checked={call.noise}
        onChange={event=>call.configureMic(call.effect,event.target.checked)}/> Supressão avançada de ruído</label>
      {error && <p className="error" role="alert">{error}</p>}
      <button className="btn primary" disabled={busy}>Salvar alterações</button>
      <button className="btn danger ghost" type="button" onClick={logout} disabled={busy}><LogOut/>Sair</button>
    </form>
  </Modal>
}

export function SwitchServer({local, close, discover=false, inCall=false}) {
  const [error,setError] = useState('')
  const [busy,setBusy]=useState(false)
  const [recent,setRecent]=useState('')
  const [hosts,scanning]=useDiscoveredHosts(discover)
  useEffect(()=>{
    let active=true
    window.brasa?.recentServer?.().then(value=>{if(active)setRecent(value)}).catch(()=>{})
    return ()=>{active=false}
  },[])
  async function connect(value) {
    if (busy) return
    setBusy(true); setError('')
    try { await window.brasa.change(value.trim()) }
    catch (error) {
      const message=error.message
      if(value.trim().startsWith('wecall:')){
        setError('Confira o convite, a rede do Radmin e se o anfitrião está online. Se a identidade mudou, peça um novo endereço.')
      }else if(/Endereço inválido|Invalid URL/.test(message)){
        setError('Use o endereço HTTPS do servidor ou o link completo de convite.')
      }else if(/ERR_CERT_[A-Z_]+/.test(message)){
        setError('O Resenhax não conseguiu validar o certificado HTTPS. Confira o certificado fornecido pelo administrador e reabra o aplicativo.')
      }else{
        const code=message.match(/\bERR_[A-Z_]+\b/)?.[0]
        setError('Não foi possível abrir o servidor. Confira se a VPN está ativa.'+(code?' Código '+code+'.':''))
      }
    }
    finally {setBusy(false)}
  }
  return <Modal title={discover?'Ver hosts':'Trocar servidor'} close={close}>
    {inCall && <p>A chamada será encerrada se você trocar de servidor.</p>}
    {discover && <div className="vpn-lobby"><HostList hosts={hosts.filter(server=>server.ip!==location.hostname)} scanning={scanning}
      connect={server=>connect(server.address)} busy={busy}/></div>}
    <p>No Radmin VPN, entre na rede do anfitrião. Cole abaixo o convite recebido em particular. Você também pode usar um servidor HTTPS.</p>
    <form className="stack" onSubmit={e=>{e.preventDefault();connect(e.target.elements.address.value)}}>
      <label>Servidor ou convite<input required type="url" name="address" autoFocus maxLength="400" spellCheck="false" placeholder="wecall://… ou https://…"/></label>
      {error && <p className="error">{error}</p>}
      <button className="btn primary" disabled={busy}>{busy?'Conectando…':'Conectar'}</button>
      {recent && <button type="button" className="btn secondary" disabled={busy} onClick={()=>connect(recent)}>Reconectar ao último servidor</button>}
      {!local && <button type="button" className="btn secondary" onClick={()=>connect('')}>Voltar ao servidor local</button>}
    </form></Modal>
}

function useDiscoveredHosts(enabled) {
  const [hosts,setHosts]=useState([])
  const [scanning,setScanning]=useState(true)
  useEffect(()=>{
    if(!enabled)return
    let active=true,timer
    async function check() {
      const found=await window.brasa.discoverVpn('').catch(()=>[])
      if(!active)return
      setHosts(found)
      setScanning(false)
      timer=setTimeout(check,5000)
    }
    check()
    return ()=>{active=false;clearTimeout(timer)}
  },[enabled])
  return [hosts,scanning]
}

function HostList({hosts,scanning,connect,busy}) {
  if(!hosts.length)return <small role="status">{scanning?'Buscando servidores no Radmin…':'Nenhum servidor encontrado no Radmin.'}</small>
  return <ul className="host-options" aria-label={connect?'Servidores no Radmin':'Anfitriões online no Radmin'}>
    {hosts.map(server=>{
      const title=server.title || 'Servidor Radmin'
      const label=connect?title:server.hostName || title
      const detail=connect?server.hostName:server.hostName && server.title
      const item=<><Server aria-hidden="true"/><span><b title={label}>{label}</b>
        <small>{detail && detail+' · '}{server.ip}</small></span></>
      return <li key={server.address}>{connect
        ?<button type="button" className="btn secondary host-option" disabled={busy} onClick={()=>connect(server)}>{item}</button>
        :<div className="host-option host-summary">{item}</div>}</li>
    })}
  </ul>
}

export function ChooseMode({host,title,theme,toggleTheme}) {
  const [screen,setScreen]=useState('mode')
  const [manual,setManual]=useState(false)
  const [lobby,setLobby]=useState(null)
  const [servers,scanning]=useDiscoveredHosts(screen!=='host')
  const [searched,setSearched]=useState(null)
  const [paused,setPaused]=useState(false)
  const [error,setError]=useState('')
  const [busy,setBusy]=useState(false)
  useEffect(()=>{
    let active=true
    let timer
    async function check() {
      const known=await window.brasa.vpnLobby().catch(()=>null)
      if(!active)return
      setLobby(known)
      timer=setTimeout(check,5000)
    }
    check()
    return ()=>{active=false;clearTimeout(timer)}
  },[])
  const known=lobby?.known===true
  const hosts=Array.from(new Map([searched,...servers,lobby].filter(Boolean).map(server=>[server.address,server])).values())
  const autoReturn=known && !paused && !scanning && screen==='mode' && hosts.length===1
  useEffect(()=>{
    if(!autoReturn)return
    const timer=setTimeout(()=>window.brasa.returnToVpn().then(connected=>{
      if(!connected)setPaused(true)
    }).catch(()=>setPaused(true)),5500)
    return ()=>clearTimeout(timer)
  },[autoReturn])
  function select(next) {
    setPaused(true)
    setError('')
    setSearched(null)
    setScreen(next)
  }
  async function connect(server) {
    setBusy(true);setError('')
    try{
      if(server.known){
        if(!await window.brasa.returnToVpn())setError('Confira se o anfitrião e o Radmin estão online.')
      }else await window.brasa.change(server.address)
    }
    catch{setError('Confira se o anfitrião e o Radmin estão online.')}
    finally{setBusy(false)}
  }
  async function findHost(event) {
    event.preventDefault()
    const ip=event.currentTarget.elements.ip.value.trim()
    setSearched(null)
    setBusy(true);setError('')
    try{
      const [server]=await window.brasa.discoverVpn(ip)
      if(server)setSearched(server)
      else setError('O Resenhax não respondeu nesse IP do Radmin.')
    }catch{setError('Confira o IP do anfitrião e a conexão no Radmin.')}
    finally{setBusy(false)}
  }
  async function nameHost(event) {
    event.preventDefault()
    const name=event.currentTarget.elements.serverName.value
    setBusy(true);setError('')
    try{host(await window.brasa.hostName(name))}
    catch{setError('Use de 2 a 48 caracteres válidos no nome do servidor.')}
    finally{setBusy(false)}
  }
  return <main className="login"><div className="landscape"><Brand/></div><div className="login-form">
    <div className="login-theme"><ThemeToggle theme={theme} onToggle={toggleTheme} labeled/><UpdateButton/></div>
    <section><Brand/>
      {screen==='mode' && <>
        <h1>Como você vai entrar?</h1>
        <div className="stack startup-mode">
          <button className="btn primary" onClick={()=>select('host')}><Server/>Hospedar neste PC</button>
          <button className="btn secondary" onClick={()=>select('client')}><Users/>Entrar como cliente</button>
        </div>
        <div className="vpn-lobby">
          <b>Anfitriões online</b>
          <HostList hosts={hosts} scanning={scanning}/>
        </div>
        {known && <div className="vpn-lobby" aria-label="Pessoas online no Radmin">
          <b>Online em {lobby.title || lobby.ip}</b>
          {lobby.names.length>0 ? <ul>{lobby.names.map((name,index)=><li key={index}>{name}</li>)}</ul> : <small>Ninguém online ainda.</small>}
          {autoReturn && <div className="row"><small>Reconectando ao último anfitrião…</small>
            <button type="button" className="btn ghost" onClick={()=>setPaused(true)}>Ficar nesta tela</button></div>}
        </div>}
      </>}
      {screen==='host' && <>
        <h1>Configurar servidor</h1>
        <form className="stack startup-mode" onSubmit={nameHost}>
          <label>Nome do servidor<input name="serverName" required minLength={2} maxLength={48} defaultValue={title} autoFocus/></label>
          <button className="btn primary" disabled={busy}>Continuar</button>
        </form>
      </>}
      {screen==='client' && <>
        <h1>Escolha um servidor</h1>
        <div className="vpn-lobby">
          <HostList hosts={hosts} scanning={scanning} connect={connect} busy={busy}/>
          <details>
            <summary>Buscar pelo IP do anfitrião</summary>
            <form className="row" onSubmit={findHost}>
              <input name="ip" aria-label="IP do anfitrião no Radmin" placeholder="26.x.x.x" maxLength={15} required/>
              <button className="btn secondary" disabled={busy}>Buscar</button>
            </form>
          </details>
          <button className="btn ghost" disabled={busy} onClick={()=>setManual(true)}>Usar endereço ou convite</button>
        </div>
        {manual && <SwitchServer local close={()=>setManual(false)}/>}
      </>}
      {error && <p className="error" role="alert">{error}</p>}
      {screen!=='mode' && <button className="btn ghost" disabled={busy} onClick={()=>select('mode')}>Voltar</button>}
    </section></div></main>
}
export function Login({state,refresh,theme,toggleTheme}) {
  const [switching,setSwitch]=useState(false)
  const [error,setError]=useState('')
  const [busy,setBusy]=useState(false)
  const [request,setRequest]=useState(null)
  useEffect(()=>{
    const cloudReturn=!state.local && !state.vpnAdmission && localStorage.getItem('resenhax-resume')==='yes'
    const resume=cloudReturn || state.vpnAdmission && location.hash==='#retomar' || state.local && state.vpn && location.hash==='#host-auto'
    if(!resume || !window.brasa?.deviceKey)return
    let active=true
    setBusy(true)
    window.brasa.deviceKey().then(device=>api('enter',{device,resume:true})).then(()=>{
      if(active){history.replaceState(null,'','/');refresh()}
    }).catch(()=>{}).finally(()=>{if(active)setBusy(false)})
    return ()=>{active=false}
  },[state.vpnAdmission,state.local,state.vpn])
  useEffect(()=>{
    if(!request)return
    let active=true,timer
    async function check(){
      try{
        const result=await api('enter',request)
        if(!active)return
        if(result.pending)timer=setTimeout(check,4000)
        else {
          localStorage.setItem('resenhax-nickname',request.name)
          history.replaceState(null,'','/')
          refresh()
        }
      }catch(error){
        if(active){setRequest(null);setError(error.message)}
      }
    }
    timer=setTimeout(check,3000)
    return ()=>{active=false;clearTimeout(timer)}
  },[request])
  async function enter(e) {
    e.preventDefault()
    if(busy || request)return
    setBusy(true);setError('')
    const form=new FormData(e.currentTarget)
    try {
      let device=window.brasa?.deviceKey ? await window.brasa.deviceKey() : localStorage.getItem('resenhax-device')
      if(!device){device=crypto.randomUUID().replaceAll('-','')+crypto.randomUUID().replaceAll('-','');localStorage.setItem('resenhax-device',device)}
      const entry={name:form.get('name'),device,invite:form.get('invite') || new URLSearchParams(location.hash.slice(1)).get('convite') || ''}
      if((await api('enter',entry)).pending){setRequest(entry);return}
      localStorage.setItem('resenhax-nickname',form.get('name'))
      history.replaceState(null,'','/');await refresh()
    }catch(e){setError(e.message)}finally{setBusy(false)}
  }
  return <main className="login"><div className="landscape"><Brand/></div><div className="login-form">
    <div className="login-theme"><ThemeToggle theme={theme} onToggle={toggleTheme} labeled/><UpdateButton/></div>
    <section><Brand/><div className="eyebrow">{state.title}</div><h1>Entre na resenha</h1>
      <form className="stack" onSubmit={enter}>
        <label>Apelido<input name="name" autoComplete="nickname" required minLength={2} maxLength={28} defaultValue={localStorage.getItem('resenhax-nickname') || ''}/></label>
        {!state.local && (!state.vpnAdmission || location.hash.startsWith('#convite=')) &&
          <label>Convite do grupo<input name="invite" defaultValue={new URLSearchParams(location.hash.slice(1)).get('convite') || ''}/></label>}
        {state.vpnAdmission && !request && <small>O anfitrião aprova este dispositivo no primeiro acesso.</small>}
        {error && <p className="error" role="alert">{error}</p>}
        <button className="btn primary" disabled={busy || !!request}>{request?'Aguardando aprovação…':busy?'Entrando…':'Entrar'}</button>
      </form>
      {window.brasa?.change && <button className="server-change" onClick={()=>setSwitch(true)}>Entrar via Radmin ou trocar servidor</button>}
      {switching && <SwitchServer local={state.local} close={()=>setSwitch(false)}/>}
    </section></div></main>
}

import React, { useState, useRef, useEffect } from 'react'
import { Camera, LogOut, Check, Server, Users } from 'lucide-react'
import { api, Avatar, Brand, Modal, ThemeToggle } from './common'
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

export function Profile({ user, close, updated, logout, report }) {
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
      {error && <p className="error" role="alert">{error}</p>}
      <button className="btn primary" disabled={busy}>Salvar alterações</button>
      <button className="btn danger ghost" type="button" onClick={logout} disabled={busy}><LogOut/>Sair</button>
    </form>
  </Modal>
}

function SwitchServer({local, close}) {
  const [error,setError] = useState('')
  const [busy,setBusy]=useState(false)
  const [recent,setRecent]=useState('')
  useEffect(()=>{
    let active=true
    window.brasa?.recentServer?.().then(value=>{if(active)setRecent(value)}).catch(()=>{})
    return ()=>{active=false}
  },[])
  async function connect(value) {
    if (busy) return
    setBusy(true); setError('')
    try { await window.brasa.change(value.trim()) }
    catch { setError(value.trim().startsWith('wecall:')?
      'Confira o convite, a rede do Radmin e se o anfitrião está online. Se a identidade mudou, peça um novo endereço.':
      'Use o endereço HTTPS do servidor ou cole o convite completo do Radmin.') }
    finally {setBusy(false)}
  }
  return <Modal title="Trocar servidor" close={close}>
    <p>No Radmin VPN, entre na rede do anfitrião. Cole abaixo o convite recebido em particular. Você também pode usar um servidor HTTPS.</p>
    <form className="stack" onSubmit={e=>{e.preventDefault();connect(e.target.elements.address.value)}}>
      <label>Servidor ou convite<input required type="url" name="address" autoFocus maxLength="400" spellCheck="false" placeholder="wecall://… ou https://…"/></label>
      {error && <p className="error">{error}</p>}
      <button className="btn primary" disabled={busy}>{busy?'Conectando…':'Conectar'}</button>
      {recent && <button type="button" className="btn secondary" disabled={busy} onClick={()=>connect(recent)}>Reconectar ao último servidor</button>}
      {!local && <button type="button" className="btn secondary" onClick={()=>connect('')}>Voltar ao servidor local</button>}
    </form></Modal>
}
export function ChooseMode({host,theme,toggleTheme}) {
  const [connecting,setConnecting]=useState(false)
  return <main className="login"><div className="landscape"><Brand/></div><div className="login-form">
    <div className="login-theme"><ThemeToggle theme={theme} onToggle={toggleTheme} labeled/></div>
    <section><Brand/><h1>Como você vai entrar?</h1>
      <div className="stack startup-mode">
        <button className="btn primary" onClick={host}><Server/>Hospedar neste PC</button>
        <small>Abra sua comunidade e convide a turma pelo Radmin.</small>
        <button className="btn secondary" onClick={()=>setConnecting(true)}><Users/>Entrar como cliente</button>
        <small>Use um convite Radmin ou o endereço do servidor.</small>
      </div>
      {connecting && <SwitchServer local close={()=>setConnecting(false)}/>}
    </section></div></main>
}
export function Login({state,refresh,theme,toggleTheme}) {
  const [switching,setSwitch]=useState(false)
  const [error,setError]=useState('')
  const [busy,setBusy]=useState(false)
  async function enter(e) {
    e.preventDefault()
    if(busy)return
    setBusy(true);setError('')
    const form=new FormData(e.currentTarget)
    try {
      let device=window.brasa?.deviceKey ? await window.brasa.deviceKey() : localStorage.getItem('resenhax-device')
      if(!device){device=crypto.randomUUID().replaceAll('-','')+crypto.randomUUID().replaceAll('-','');localStorage.setItem('resenhax-device',device)}
      await api('enter',{name:form.get('name'),device,invite:form.get('invite') || new URLSearchParams(location.hash.slice(1)).get('convite') || ''})
      localStorage.setItem('resenhax-nickname',form.get('name'))
      history.replaceState(null,'','/');await refresh()
    }catch(e){setError(e.message)}finally{setBusy(false)}
  }
  return <main className="login"><div className="landscape"><Brand/></div><div className="login-form">
    <div className="login-theme"><ThemeToggle theme={theme} onToggle={toggleTheme} labeled/></div>
    <section><Brand/><div className="eyebrow">{state.title}</div><h1>Entre na resenha</h1>
      <form className="stack" onSubmit={enter}>
        <label>Apelido<input name="name" autoComplete="nickname" required minLength={2} maxLength={28} defaultValue={localStorage.getItem('resenhax-nickname') || ''}/></label>
        {!state.local && <label>Convite do grupo<input name="invite" defaultValue={new URLSearchParams(location.hash.slice(1)).get('convite') || ''}/></label>}
        {error && <p className="error" role="alert">{error}</p>}
        <button className="btn primary" disabled={busy}>{busy?'Entrando…':'Entrar'}</button>
      </form>
      {window.brasa?.change && <button className="server-change" onClick={()=>setSwitch(true)}>Entrar via Radmin ou trocar servidor</button>}
      {switching && <SwitchServer local={state.local} close={()=>setSwitch(false)}/>}
    </section></div></main>
}

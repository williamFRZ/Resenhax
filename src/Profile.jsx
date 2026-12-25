import React, { useState, useRef, useEffect } from 'react'
import { AtSign, LockKeyhole, Eye, EyeOff, Camera, ArrowRight, Monitor, Globe, LogOut, KeyRound, Check } from 'lucide-react'
import { api, Avatar, Brand, Icon, Modal, ThemeToggle } from './common'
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
      updated(await api('profile',{ name:form.get('name'), bio:form.get('bio'), color:form.get('color'), avatar:photo }))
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
      <label>Cor do perfil<select name="color" defaultValue={user.color || 'azul'}>{[['azul','Azul'],['verde','Verde'],['roxo','Roxo'],['rosa','Rosa'],['laranja','Laranja']].map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>
      <small>Seu login continua sendo @{user.username}.</small>
      {error && <p className="error" role="alert">{error}</p>}
      <button className="btn primary" disabled={busy}>Salvar alterações</button>
      <button className="btn danger ghost" type="button" onClick={logout} disabled={busy}><LogOut/>Sair da conta</button>
    </form>
  </Modal>
}

function SwitchServer({local, close}) {
  const [error,setError] = useState('')
  const [busy,setBusy]=useState(false)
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
      {!local && <button type="button" className="btn secondary" onClick={()=>connect('')}>Voltar ao servidor local</button>}
    </form></Modal>
}
export function Login({state,refresh,theme,toggleTheme}) {
  const [switching,setSwitch] = useState(false)
  const code = new URLSearchParams(location.hash.slice(1)).get('convite') || ''
  const [register,setRegister] = useState(state.first || !!code)
  const [visible,show] = useState(false)
  const [photo,setPhoto] = useState(0)
  const [error,setError] = useState('')
  const [busy,setBusy] = useState(false)
  const needsCode = register && (!state.first || !state.local)
  async function submit(e) {
    e.preventDefault()
    if (busy) return
    setBusy(true); setError('')
    const form = Object.fromEntries(new FormData(e.target))
    try {
      await api(register?'register':'login', { ...form, avatar:photo })
      history.replaceState(null,'','/')
      await refresh()
    } catch(e) {setError(e.message)} finally {setBusy(false)}
  }
  return <main className="login">
    <div className="landscape"><Brand/></div>
    <div className="login-form">
      <div className="login-theme"><ThemeToggle theme={theme} onToggle={toggleTheme} labeled/></div>
      <section>
        <Brand/>
        <div className="eyebrow"><LockKeyhole/>{state.title}</div>
        <h1>{register?'Crie sua conta':'Boas-vindas de volta'}</h1>
        <p>{register ? state.first ? 'A primeira conta administra este servidor.' : 'Use o convite que você recebeu para entrar.' : 'Entre para conversar com a galera.'}</p>
        {register && <Photo photo={photo} save={setPhoto}/>}
        <form className="stack" onSubmit={submit}>
          <label>Usuário<span className="field"><AtSign/>
            <input name="username" required placeholder="seu.apelido" autoComplete="username" minLength="3" maxLength="24" spellCheck="false"/>
          </span></label>
          <label>Senha<span className="field"><LockKeyhole/>
            <input name="password" required type={visible?'text':'password'} placeholder={register?'No mínimo 10 caracteres':'Digite sua senha'} autoComplete={register?'new-password':'current-password'} minLength="10" maxLength="128"/>
            <Icon className="eye" label={visible?'Ocultar senha':'Mostrar senha'} onClick={()=>show(!visible)}>{visible?<EyeOff/>:<Eye/>}</Icon>
          </span></label>
          {needsCode && <label>{state.first?'Código de configuração':'Código do convite'}<span className="field"><KeyRound/>
            <input name="invite" required placeholder={state.first?'Código do administrador':'Cole seu código'} defaultValue={code} autoComplete="off"/>
          </span></label>}
          {error && <p className="error" role="alert">{error}</p>}
          <button className="btn primary" disabled={busy}>{busy?'Aguarde…':register?'Criar conta':'Entrar'}<ArrowRight/></button>
        </form>
        {!state.first && <div className="switch">{register?'Já tem conta?':'Recebeu um convite?'} <button type="button" onClick={()=>{setRegister(!register); setError(''); show(false)}}>{register?'Entrar':'Criar conta'}</button></div>}
        <div className="server-hint">{state.local?<Monitor/>:<Globe/>}{state.vpn?'Radmin VPN · '+location.hostname:state.local?'Servidor local · neste computador':location.hostname}
        {window.brasa?.change && <button className="server-change" onClick={()=>setSwitch(true)} title="Trocar servidor" aria-label="Trocar servidor">{state.local?'Entrar via Radmin ou trocar servidor':'Trocar servidor'}</button>}</div>
        {switching && <SwitchServer local={state.local} close={()=>setSwitch(false)}/>} 
      </section>
    </div>
  </main>
}

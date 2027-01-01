import React, { useState, useRef, useEffect } from 'react'
import {createPortal} from 'react-dom'
import { Camera, LogOut, Check, UserRound, SlidersHorizontal, Server, Monitor, Sun, Moon } from 'lucide-react'
import { api, Avatar, Brand, Modal, ThemeToggle } from './common'
import {UpdateButton} from './UpdateButton'
import {GeneralSettings} from './Call'
import { defaultAvatar, getPreset, presets, sadAvatar } from '../server/avatar-presets.mjs'

function PhotoEditor({user,save,close}) {
  const [selected,setSelected] = useState(undefined)
  const [pending,setPending] = useState(false)
  const [error,setError] = useState('')
  async function confirmPhoto() {
    if(pending)return
    if(selected===undefined || selected===user.avatar){close();return}
    setPending(true)
    setError('')
    try {
      await save(selected)
      close()
    } catch(error) {
      setError(error.message)
    } finally {
      setPending(false)
    }
  }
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
          aria-pressed={code===avatar} disabled={pending} onClick={()=>setSelected(avatar)}>
          <Avatar photo={avatar} size={56} placeholder={deferImages && !loaded.has(avatar)}/>
          {code===avatar && <i><Check/></i>}
          <span className="choice-name">{label}</span>
        </button>)}
    </div>
    {error && <p className="error" role="alert">{error}</p>}
    <button type="button" className="btn primary" disabled={pending} onClick={confirmPhoto}>{pending?'Salvando…':'Usar esta foto'}</button>
  </Modal>
}

function Photo({user,save,disabled=false}) {
  const [edit,setEdit] = useState(false)
  const trigger=useRef(null)
  return <>
    <button ref={trigger} type="button" className="photo-control" aria-label="Alterar foto de perfil" disabled={disabled} onClick={()=>setEdit(true)}>
      <span className="photo-sample"><Avatar user={user} size={68}/><span><Camera/></span></span>
      <span><b>{user?.name || 'Foto de perfil'}</b><em>{user ? 'Alterar foto' : 'Escolher foto'}</em></span>
    </button>
    {edit && createPortal(<PhotoEditor user={user} save={save} close={()=>{
      setEdit(false)
      requestAnimationFrame(()=>trigger.current?.focus({preventScroll:true}))
    }}/>,document.body)}
  </>
}

export function Profile({ user, call, close, updated, logout, report, serverSettings, theme, selectTheme }) {
  const [section,setSection]=useState('profile')
  const [error,setError] = useState('')
  const [busy,setBusy] = useState(false)
  async function submit(e) {
    e.preventDefault()
    if (busy) return
    const form = new FormData(e.currentTarget)
    setBusy(true); setError('')
    try {
      updated(await api('profile',{ name:form.get('name'), bio:form.get('bio') }))
      close()
      report('Perfil atualizado.')
    } catch(e) {setError(e.message)} finally {setBusy(false)}
  }
  async function saveAvatar(avatar) {
    setBusy(true); setError('')
    try {
      updated(await api('profile',{avatar}))
      report('Avatar atualizado.')
    } finally {
      setBusy(false)
    }
  }
  async function applySadAvatar() {
    if(busy)return
    try{await saveAvatar(sadAvatar.avatar)}
    catch(error){setError(error.message)}
  }
  return <Modal title="Configurações" close={close} cls="profile-settings">
    <div className="profile-settings-layout">
      <nav className="profile-settings-nav" aria-label="Seções das configurações">
        {[['profile','Perfil',UserRound],['general','Geral',SlidersHorizontal],['screen','Tela',Monitor],...(serverSettings?[['server','Servidor',Server]]:[])].map(([id,label,Symbol])=>
          <button key={id} type="button" className="btn secondary" aria-pressed={section===id} onClick={()=>setSection(id)}><Symbol aria-hidden="true"/>{label}</button>)}
      </nav>
      <div className="profile-settings-content">
        <section hidden={section!=='profile'} aria-label="Meu perfil">
    <div className="profile-photo-row">
      <Photo user={user} save={saveAvatar} disabled={busy}/>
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
        </section>
        {section==='general' && <GeneralSettings call={call}/>}
        {section==='screen' && <section aria-label="Tela" className="stack">
          <h3>Aparência</h3>
          <div className="theme-options" role="group" aria-label="Tema do Resenhax">
            {[['light','Modo claro',Sun],['dark','Modo escuro',Moon]].map(([value,label,Symbol])=>
              <button type="button" key={value} className={'btn '+(theme===value?'primary':'secondary')}
                aria-pressed={theme===value} onClick={()=>selectTheme(value)}><Symbol aria-hidden="true"/>{label}</button>)}
          </div>
        </section>}
        {section==='server' && serverSettings}
      </div>
    </div>
  </Modal>
}

export function Login({state,refresh,theme,toggleTheme}) {
  const [error,setError]=useState('')
  const [busy,setBusy]=useState(false)
  useEffect(()=>{
    if(!window.brasa?.deviceKey || localStorage.getItem('resenhax-resume')==='no')return
    let active=true
    setBusy(true)
    window.brasa.deviceKey().then(device=>api('enter',{device,resume:true})).then(()=>{
      if(active){history.replaceState(null,'','/');refresh()}
    }).catch(()=>{}).finally(()=>{if(active)setBusy(false)})
    return ()=>{active=false}
  },[])
  async function enter(e) {
    e.preventDefault()
    if(busy)return
    setBusy(true);setError('')
    const form=new FormData(e.currentTarget)
    try {
      let device=window.brasa?.deviceKey ? await window.brasa.deviceKey() : localStorage.getItem('resenhax-device')
      if(!device){device=crypto.randomUUID().replaceAll('-','')+crypto.randomUUID().replaceAll('-','');localStorage.setItem('resenhax-device',device)}
      let invite=String(form.get('invite') || '').trim()
      if(/^https?:\/\//i.test(invite)){
        const link=new URL(invite)
        if(link.origin!==location.origin || link.pathname!=='/' || link.search)throw Error('Use um convite deste servidor.')
        invite=new URLSearchParams(link.hash.slice(1)).get('convite') || ''
        if(!invite)throw Error('Cole o código ou o link completo do convite.')
      }
      const entry={name:form.get('name'),device,invite}
      await api('enter',entry)
      localStorage.setItem('resenhax-nickname',form.get('name'))
      history.replaceState(null,'','/');await refresh()
    }catch(e){setError(e.message)}finally{setBusy(false)}
  }
  return <main className="login"><div className="landscape"><Brand/></div><div className="login-form">
    <div className="login-theme"><ThemeToggle theme={theme} onToggle={toggleTheme} labeled/><UpdateButton/></div>
    <section><Brand/><div className="eyebrow">{state.title}</div><h1>Bem-vindos ao Resenhax</h1>
      <form className="stack" onSubmit={enter}>
        <label>Apelido<input name="name" autoComplete="nickname" required minLength={2} maxLength={28} defaultValue={localStorage.getItem('resenhax-nickname') || ''}/></label>
        <label>Código de convite<input name="invite" placeholder={state.local?'Código ou link do convite':'Código de 5 dígitos'} defaultValue={new URLSearchParams(location.hash.slice(1)).get('convite') || ''}/></label>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="btn primary" disabled={busy}>{busy?'Entrando…':'Entrar'}</button>
      </form>
    </section></div></main>
}

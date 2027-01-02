import React, { useEffect, useRef } from 'react'
import { Moon, Sun, X } from 'lucide-react'
import { defaultAvatar, getPreset } from '../server/avatar-presets.mjs'

export async function api(path, data) {
  let res
  try {
    res = await fetch('/api/' + path, data === undefined ? {} : {
      method:'POST', headers:{ 'Content-Type':'application/json' }, body:JSON.stringify(data)
    })
  } catch { throw new Error('Sem conexão com o servidor. Tente novamente.') }
  const value = await res.json().catch(() => ({}))
  if (!res.ok) {
    if (res.status === 401 && path !== 'login') window.dispatchEvent(new Event('signed-out'))
    throw new Error(value.error || 'O servidor está indisponível.')
  }
  return value
}
export function Brand() {
  return <div className="brand" aria-label="Resenhax"><img className="brand-icon" src="/resenhax.png" alt=""/><img className="brand-wordmark" src="/resenhax-nome.png" alt=""/></div>
}
export function AeroBackdrop() {
  return <div className="aero-bg" aria-hidden="true">
    <span className="aero-sun"/>
    <span className="aero-orb orb-1"/>
    <span className="aero-orb orb-2"/>
    <span className="aero-orb orb-3"/>
    <svg className="aero-waves" viewBox="0 0 1440 900" preserveAspectRatio="none">
      <defs>
        <linearGradient id="aero-wave-a" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="var(--wave-a1)"/>
          <stop offset="100%" stopColor="var(--wave-a2)"/>
        </linearGradient>
        <linearGradient id="aero-wave-b" x1="0" y1="1" x2="1" y2="0">
          <stop offset="0%" stopColor="var(--wave-b1)"/>
          <stop offset="100%" stopColor="var(--wave-b2)"/>
        </linearGradient>
        <linearGradient id="aero-ribbon" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="transparent"/>
          <stop offset="35%" stopColor="var(--wave-line)"/>
          <stop offset="70%" stopColor="var(--wave-line)"/>
          <stop offset="100%" stopColor="transparent"/>
        </linearGradient>
      </defs>
      <path d="M0 560 C320 470 590 670 960 560 C1190 492 1335 450 1440 488 L1440 900 L0 900 Z" fill="url(#aero-wave-a)"/>
      <path d="M0 680 C290 605 620 770 980 665 C1205 600 1350 615 1440 650 L1440 900 L0 900 Z" fill="url(#aero-wave-b)"/>
      <path d="M-40 535 C340 435 615 655 985 535 C1210 462 1345 435 1480 475" fill="none" stroke="url(#aero-ribbon)" strokeWidth="2.5"/>
    </svg>
  </div>
}
export function ThemeToggle({theme, onToggle}) {
  const dark = theme === 'dark'
  const label = dark ? 'Ativar modo claro' : 'Ativar modo escuro'
  return <button type="button" className="theme-toggle"
    onClick={onToggle} title={label} aria-label={label} aria-pressed={dark}>
    <span className="theme-track" aria-hidden="true"><span className="theme-thumb"/><Sun/><Moon/></span>
    <span className="theme-label">{dark ? 'Modo claro' : 'Modo escuro'}</span>
  </button>
}
export function Icon({label,children,className='',...props}) {
  return <button className={'icon ' + className} title={label} aria-label={label} type="button" {...props}>{children}</button>
}
export function Modal({title, close, children, header, cls=''}) {
  const ref = useRef()
  useEffect(() => {
    const dialog = ref.current
    dialog.showModal()
    return () => dialog.close()
  },[])
  return <dialog aria-label={title} className={cls} ref={ref} onCancel={close}
    onClick={e => { if(e.target === ref.current) close() }}>
    <section>
      <div className="modal-header"><div className="modal-title"><h2>{title}</h2><Icon label="Fechar" onClick={close}><X/></Icon></div>{header}</div>
      {children}
    </section>
  </dialog>
}
export function Avatar({user, size=40, online, photo, placeholder=false}) {
  const raw = photo ?? user?.avatar ?? 0
  let src = getPreset(raw)?.src ?? defaultAvatar.src
  if (typeof raw === 'string') src=raw
  else if (raw > 8) src='/api/gallery/'+raw
  else if (raw === -1 && user) src='/api/photo/'+user.id+'?v='+user.version
  return <span className="avatar" style={{width:size,height:size}} role="img" aria-label={'Avatar de ' + (user?.name || 'perfil')}>
    {placeholder ? <span className="avatar-placeholder"/> : <img src={src} alt=""/>}
    {online != null && <i className={'status-dot ' + (online?'':'away')}/>}
  </span>
}
export function upsert(arr, item) {
  const i = arr.findIndex(x => x.id === item.id)
  return i < 0 ? [...arr,item] : arr.map(x => x.id === item.id ? item : x)
}

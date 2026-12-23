import React, { useEffect, useRef } from 'react'
import { X } from 'lucide-react'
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
  return <div className="brand"><img src="/brasa.svg" alt=""/><span>resenha<strong>x</strong></span></div>
}
export function Icon({label,children,className='',...props}) {
  return <button className={'icon ' + className} title={label} aria-label={label} type="button" {...props}>{children}</button>
}
export function Modal({title, close, children, cls=''}) {
  const ref = useRef()
  useEffect(() => {
    const dialog = ref.current
    dialog.showModal()
    return () => dialog.close()
  },[])
  return <dialog aria-label={title} className={cls} ref={ref} onCancel={close}
    onClick={e => { if(e.target === ref.current) close() }}>
    <section>
      <div className="modal-title"><h2>{title}</h2><Icon label="Fechar" onClick={close}><X/></Icon></div>
      {children}
    </section>
  </dialog>
}
export function Avatar({user, size=40, online, photo}) {
  const raw = photo ?? user?.avatar ?? 0
  let src = getPreset(raw)?.src ?? defaultAvatar.src
  if (typeof raw === 'string') src=raw
  else if (raw > 8) src='/api/gallery/'+raw
  else if (raw === -1 && user) src='/api/photo/'+user.id+'?v='+user.version
  return <span className="avatar" style={{width:size,height:size}} role="img" aria-label={'Avatar de ' + (user?.name || 'perfil')}>
    <img src={src} alt=""/>
    {online != null && <i className={'status-dot ' + (online?'':'away')}/>}
  </span>
}
export function upsert(arr, item) {
  const i = arr.findIndex(x => x.id === item.id)
  return i < 0 ? [...arr,item] : arr.map(x => x.id === item.id ? item : x)
}
export const reactions = ['🔥','😂','❤️','👍','🎮','👀','🐐','💀']

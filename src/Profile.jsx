import React, { useState, useRef, useEffect } from 'react'
import { AtSign, LockKeyhole, Eye, EyeOff, Camera, ImagePlus, ZoomIn, ZoomOut, ArrowRight, Monitor, Globe, LogOut, KeyRound } from 'lucide-react'
import { api, Avatar, Brand, Icon, Modal } from './common'

function PhotoEditor({user,photo,save,close}) {
  const [picture,setPicture] = useState(null)
  const [selected,setSelected] = useState(photo)
  const [scale,setScale] = useState(1)
  const [offset,setOffset] = useState([0,0])
  const [error,setError] = useState('')
  const canvas = useRef(), drag = useRef()
  useEffect(() => () => picture?.close(), [picture])
  const bound = (pos, zoom) => pos.map((v,i) => {
    const range = (picture[i?'height':'width'] / Math.min(picture.width,picture.height) * zoom - 1) * 128
    return Math.max(-range, Math.min(range,v))
  })
  useEffect(() => {
    if (!picture) return
    const ctx = canvas.current.getContext('2d')
    const ratio = 256 / Math.min(picture.width,picture.height) * scale
    const w = picture.width*ratio, h = picture.height*ratio
    ctx.fillStyle='#201e2c'
    ctx.fillRect(0,0,256,256)
    ctx.imageSmoothingQuality='high'
    ctx.drawImage(picture,128-w/2+offset[0],128-h/2+offset[1],w,h)
  },[picture,scale,offset])
  async function load(e) {
    setError('')
    const file = e.target.files[0]
    e.target.value = ''
    if (!file) return
    if (file.size>8*1024*1024 || !['image/jpeg','image/png','image/webp'].includes(file.type))
      return setError('Escolha JPG, PNG ou WebP de até 8 MB.')
    try {
      const img = await createImageBitmap(file, {imageOrientation:'from-image'})
      if (img.width*img.height>40000000) { img.close(); throw new Error() }
      setPicture(img); setScale(1); setOffset([0,0])
    } catch { setError('Não consegui abrir a foto. Tente uma imagem menor.') }
  }
  return <Modal title="Foto de perfil" close={close} cls="photo-dialog">
    <div className="crop">
      {picture ? <>
        <canvas ref={canvas} width="256" height="256" tabIndex="0" aria-label="Arraste a foto ou use as setas para recortar"
          onPointerDown={e=>{e.target.setPointerCapture(e.pointerId); drag.current=[e.clientX,e.clientY,...offset]}}
          onPointerMove={e=>{ if(!drag.current) return
            const [x,y,a,b] = drag.current, d=256/e.target.clientWidth
            setOffset(bound([a+(e.clientX-x)*d,b+(e.clientY-y)*d],scale))
          }} onLostPointerCapture={()=>drag.current=null}
          onKeyDown={e=>{ if(e.key.startsWith('Arrow')) {
            e.preventDefault(); setOffset(bound([offset[0]+(e.key==='ArrowRight'?5:e.key==='ArrowLeft'?-5:0),
              offset[1]+(e.key==='ArrowDown'?5:e.key==='ArrowUp'?-5:0)],scale))
          }}}/>
        <div className="zoom"><ZoomOut/><input type="range" min="1" max="4" step=".02" value={scale} aria-label="Zoom"
          onChange={e=>{ const v=+e.target.value; setScale(v); setOffset(bound(offset,v)) }}/><ZoomIn/></div>
        <small>Arraste para ajustar o recorte.</small>
      </> : <Avatar user={user} photo={selected} size={118}/>}
    </div>
    <label className="btn secondary upload"><ImagePlus/>Escolher foto do computador
      <input type="file" aria-label="Enviar foto" accept="image/jpeg,image/png,image/webp" onChange={load}/>
    </label>
    <small className="hint">JPG, PNG ou WebP de até 8 MB</small>
    <div className="presets">{['Raposa','Gato','Sapo','Urso','Capivara','Pato','Lobo','Tigre','Coelho'].map((v,i)=>
      <button key={i} aria-label={v} title={v} className={!picture && selected===i?'chosen':''} onClick={()=>{setSelected(i);setPicture(null)}}>
        <Avatar photo={i} size={35}/>
      </button>)}</div>
    {error && <p className="error">{error}</p>}
    <button className="btn primary" onClick={()=>{save(picture?canvas.current.toDataURL('image/jpeg',0.9):selected); close()}}>Usar esta foto</button>
  </Modal>
}

export function Photo({user,photo,save}) {
  const [edit,setEdit] = useState(false)
  return <>
    <button type="button" className="photo-control" aria-label="Alterar foto de perfil" onClick={()=>setEdit(true)}>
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
    const form = new FormData(e.currentTarget)
    setBusy(true)
    try {
      updated(await api('profile',{ name:form.get('name'), bio:form.get('bio'), avatar:photo }))
      close()
      report('Perfil atualizado.')
    } catch(e) {setError(e.message)} finally {setBusy(false)}
  }
  return <Modal title="Meu perfil" close={close}>
    <Photo user={user} photo={photo} save={setPhoto}/>
    <form onSubmit={submit} className="stack">
      <label>Nome de exibição<input name="name" required minLength={2} maxLength={28} defaultValue={user.name}/></label>
      <label>Status<input name="bio" placeholder="O que está jogando?" maxLength={80} defaultValue={user.bio}/></label>
      <small>Seu login continua sendo @{user.username}.</small>
      {error && <p className="error">{error}</p>}
      <button className="btn primary" disabled={busy}>Salvar alterações</button>
      <button className="btn danger ghost" type="button" onClick={logout}><LogOut/>Sair da conta</button>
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
export function Login({state,refresh}) {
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

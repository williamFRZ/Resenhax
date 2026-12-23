import React, { useState, useRef, useEffect } from 'react'
import { AtSign, LockKeyhole, Eye, EyeOff, Camera, ImagePlus, ZoomIn, ZoomOut, ArrowRight, Monitor, Globe, LogOut, KeyRound, Smile, Users, Trash2, Plus, Check } from 'lucide-react'
import { api, Avatar, Brand, Icon, Modal, ThemeToggle } from './common'
import { presets } from '../server/avatar-presets.mjs'

const categories=[['preset','Coleção'],['group','Galera'],['meme','Memes']]

function PhotoEditor({user,photo,save,close,gallery=[]}) {
  const [tab,setTab] = useState(()=>gallery.find(a=>a.avatar===(photo ?? user?.avatar))?.category
    || 'preset')
  const [sharing,setSharing]=useState(false)
  const [label,setLabel]=useState('')
  const [busy,setBusy]=useState(false)
  const [removing,remove]=useState(null)
  const [notice,tell]=useState('')
  const entryList=tab==='preset' ? presets : gallery.filter(a=>a.category===tab)
  const shared=tab!=='preset'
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
  const code=selected ?? user?.avatar ?? 0
  const picked=[...presets,...gallery].find(a=>a.avatar===code)
  const missing=Number.isInteger(code) && code>8 && !picked
  function choose(value) { setSelected(value);setError('');tell('') }
  async function load(e,group=false) {
    setError('')
    const file = e.target.files[0]
    e.target.value = ''
    if (!file) return
    if (file.size>8*1024*1024 || !['image/jpeg','image/png','image/webp'].includes(file.type))
      return setError('Escolha JPG, PNG ou WebP de até 8 MB.')
    try {
      const img = await createImageBitmap(file, {imageOrientation:'from-image'})
      if (img.width*img.height>40000000) { img.close(); throw new Error() }
      setSharing(group); setLabel(''); tell('')
      setPicture(img); setScale(1); setOffset([0,0])
    } catch { setError('Não consegui abrir a foto. Tente uma imagem menor.') }
  }
  async function add() {
    if (busy || !label.trim()) return
    setBusy(true); setError('')
    try {
      const {avatar}=await api('gallery',{category:tab,label:label.trim(),image:canvas.current.toDataURL('image/jpeg',0.9)})
      setPicture(null); choose(avatar); tell('Adicionado à galeria do grupo.')
    } catch(e) {setError(e.message)} finally {setBusy(false)}
  }
  async function erase() {
    setBusy(true)
    try {
      await api('gallery/remove',{avatar:removing.avatar})
      if(code===removing.avatar) choose(undefined)
      tell('Avatar removido da galeria.')
    } catch(e) {setError(e.message)} finally {setBusy(false);remove(null)}
  }
  const upload=group=><label className={'btn secondary upload'+(group?' add-shared':'')}>
    {group?<Plus/>:<ImagePlus/>}{group?'Adicionar à galeria':'Enviar foto pessoal'}
    <input type="file" aria-label={group?'Adicionar à galeria':'Enviar foto'} accept="image/jpeg,image/png,image/webp" onChange={e=>load(e,group)}/>
  </label>
  if (picture) return <Modal title={sharing?(tab==='group'?'Adicionar à Galera':'Adicionar aos Memes'):'Ajustar foto'} close={()=>{if(!busy)setPicture(null)}} cls="photo-dialog">
    <div className="crop">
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
    </div>
    {sharing && <label className="gallery-label">Nome do avatar
      <input autoFocus value={label} maxLength={32} placeholder={tab==='group'?'Apelido da pessoa':'Nome do meme'} onChange={e=>setLabel(e.target.value)}/>
      <small>Todos os membros poderão usar esta imagem. Envie apenas com permissão.</small>
    </label>}
    {error && <p className="error">{error}</p>}
    <div className="row">
      <button className="btn secondary" disabled={busy} onClick={()=>{setPicture(null);setError('')}}>Voltar</button>
      <button className="btn primary" disabled={busy || (sharing && !label.trim())}
        onClick={sharing?add:()=>{save(canvas.current.toDataURL('image/jpeg',0.9));close()}}>
        {sharing?'Adicionar':'Usar esta foto'}</button>
    </div>
  </Modal>
  return <Modal title="Foto de perfil" close={close} cls="picker">
    <div className="picker-head">
      <Avatar user={user} photo={missing?0:selected} size={90}/>
      <div>
        <b>{picked?.label || (missing?'Avatar removido':'Foto pessoal')}</b>
        {upload(false)}
        <small>JPG, PNG ou WebP de até 8 MB</small>
      </div>
    </div>
    {user && <div className="gallery-tabs" role="group" aria-label="Coleções">
      {categories.map(([key,name])=><button key={key} aria-pressed={tab===key}
        onClick={()=>{setTab(key);tell('');setError('')}}>{name}</button>)}
    </div>}
    {entryList.length ? <div className="avatar-grid">{entryList.map(item=>
      <div key={item.avatar} className="avatar-choice">
        <button className="choose" aria-label={item.label} title={item.label} aria-pressed={code===item.avatar}
          onClick={()=>choose(item.avatar)}>
          <Avatar photo={item.avatar} size={56}/>
          {code===item.avatar && <i><Check/></i>}
          <span className="choice-name">{item.label}</span>
        </button>
        {shared && !!user?.owner && <Icon className="remove-avatar" label={'Remover '+item.label} onClick={()=>remove(item)}><Trash2/></Icon>}
      </div>)}</div> :
      <div className="gallery-empty">
        {tab==='group'?<Users/>:<Smile/>}
        <b>{tab==='group'?'Quem vai ser o primeiro?':'Qual é a piada interna da vez?'}</b>
        <small>{user?.owner?'Adicione uma imagem para a turma usar no perfil.':'O administrador ainda não adicionou avatares aqui.'}</small>
      </div>}
    {shared && !!user?.owner && upload(true)}
    {notice && <small className="gallery-notice" role="status">{notice}</small>}
    {(error || missing) && <p className="error">{error || 'Este avatar foi removido. Escolha outro.'}</p>}
    <button className="btn primary" disabled={missing} onClick={()=>{save(selected);close()}}>Usar esta foto</button>
    {removing && <Modal title="Remover da galeria?" close={()=>{if(!busy)remove(null)}}>
      <p>“{removing.label}” sairá da galeria. Quem estiver usando essa imagem voltará ao avatar padrão.</p>
      <div className="row">
        <button className="btn secondary" disabled={busy} onClick={()=>remove(null)}>Cancelar</button>
        <button className="btn secondary danger" disabled={busy} onClick={erase}>Remover</button>
      </div>
    </Modal>}
  </Modal>
}

export function Photo({user,photo,save,gallery}) {
  const [edit,setEdit] = useState(false)
  return <>
    <button type="button" className="photo-control" aria-label="Alterar foto de perfil" onClick={()=>setEdit(true)}>
      <span className="photo-sample"><Avatar user={user} size={68} photo={photo}/><span><Camera/></span></span>
      <span><b>{user?.name || 'Foto de perfil'}</b><em>{user ? 'Alterar foto' : 'Escolher foto'}</em></span>
    </button>
    {edit && <PhotoEditor gallery={gallery} user={user} photo={photo} save={save} close={()=>setEdit(false)}/>}
  </>
}

export function Profile({ user, close, updated, logout, report, gallery }) {
  const [photo,setPhoto] = useState(undefined)
  useEffect(()=>{
    if(Number.isInteger(photo) && photo>8 && !gallery.some(item=>item.avatar===photo)) setPhoto(undefined)
  },[gallery,photo])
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
    <Photo user={user} gallery={gallery} photo={photo} save={setPhoto}/>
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

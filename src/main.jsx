import React, { useEffect, useState, useRef, useCallback } from 'react'
import { createRoot } from 'react-dom/client'
import { Users, UserRoundPlus, Plus, Volume2, Hash, X, Copy, Check, MicOff, Crown, LockKeyhole,
  Search, Menu, Settings, WifiOff, Network, Power, Monitor, Trash2, Palette } from 'lucide-react'
import '@fontsource-variable/inter'
import '@fontsource-variable/plus-jakarta-sans'
import './style.css'
import { api, AeroBackdrop, Avatar, Brand, Icon, Modal, ThemeToggle, upsert } from './common'
import {WatchTogether} from './WatchTogether'
import { useTheme } from './theme'
import { Login, Profile } from './Profile'
import { Chat } from './Chat'
import { useCall, CallPanel } from './Call'

function CopyLink({value,label}) {
  const [copied,copy]=useState(false)
  const [error,fail]=useState('')
  return <>
    <div className="copy"><input value={value} readOnly aria-label={label} onFocus={e=>e.target.select()}/>
      <button className="btn secondary" onClick={async()=>{
        try {await navigator.clipboard.writeText(value);copy(true)} catch {fail('Selecione o texto e copie com Ctrl+C.')}
      }}>{copied?<Check/>:<Copy/>}{copied?'Copiado':'Copiar'}</button></div>
    {error && <p className="error">{error}</p>}
  </>
}
function Invite({close,state,inCall}) {
  const {local,vpn,canHost,address}=state
  const [text,set] = useState('')
  const [error,fail] = useState('')
  const [pending,busy] = useState(false)
  async function generate() {
    busy(true); fail('')
    try {
      const result=await api('invite',{})
      set(result.address ? result.address+'#convite='+result.code :
        local ? result.code : location.origin+'/#convite='+result.code)
    } catch(e) {fail(e.message)}
    finally {busy(false)}
  }
  async function toggle() {
    busy(true); fail('')
    try {
      await api('radmin',{enabled:!vpn})
      // Reload the exact media origin in the content security policy.
      history.replaceState(null,'','/#radmin')
      location.reload()
    } catch(e) {busy(false); fail(e.message)}
  }
  return <Modal title="Convidar amigos" close={close}>
    {canHost && <div className={'vpn-card '+(vpn?'active':'')}>
      <b><Network/>{vpn?'Hospedando pelo Radmin':'Jogar pelo Radmin VPN'}</b>
      <p>{vpn?'Mantenha este PC ligado e o app aberto. Ao parar, seus amigos serão desconectados.':'Entre na mesma rede dos amigos no Radmin VPN. Este PC vai hospedar o chat e as chamadas.'}</p>
      {inCall && <p>Saia da chamada para mudar de modo.</p>}
      <button className={'btn '+(vpn?'secondary danger':'primary')} disabled={pending || inCall} onClick={toggle}>
        <Power/>{vpn?'Parar hospedagem':'Hospedar via Radmin'}</button>
    </div>}
    {error && <p className="error">{error}</p>}
    {vpn ? <p>Envie este convite ao grupo. Cada amigo deve colá-lo em <b>Entrar via Radmin</b> no aplicativo.</p> :
      local ? <><p>Para testar só neste PC, abra este endereço numa janela anônima e use o código ao entrar com um apelido.</p><code>{location.origin}</code></> :
        <p>Envie o link em particular a quem você quer convidar.</p>}
    <p>O convite pode ser usado por vários amigos durante 30 dias.</p>
    {text && <CopyLink key={text} value={text} label="Convite"/>}
    <button className={'btn '+(text || (canHost && !vpn)?'secondary':'primary')} disabled={pending} onClick={generate}>
      <UserRoundPlus/>{text?'Gerar outro convite':vpn?'Gerar convite Radmin':local?'Gerar código':'Gerar link'}</button>
    {address && <details className="address"><summary>Endereço para voltar</summary>
      <CopyLink value={address} label="Endereço para voltar"/></details>}
  </Modal>
}
function NewChannel({kind,close,change}) {
  const [error,fail] = useState('')
  const voice = kind==='voice'
  async function submit(e) {
    e.preventDefault()
    try {const {id} = await api('channel',{kind,name:e.target.elements.label.value}); if(!voice)change(id);close()}
    catch(e) {fail(e.message)}
  }
  return <Modal title={voice?'Nova sala de voz':'Novo canal de texto'} close={close}>
    <form onSubmit={submit} className="stack">
      <label>Nome<input name="label" required autoFocus minLength="2" maxLength="26" placeholder={voice?'Ranqueada':'estratégia'}/></label>
      {error && <p className="error">{error}</p>}
      <button className="btn primary">{voice?<Volume2/>:<Hash/>}Criar {voice?'sala':'canal'}</button>
    </form>
  </Modal>
}

function Room({state,refresh,theme,toggleTheme}) {
  const [members,setMembers]=useState(state.members)
  const [channels,setChannels]=useState(state.channels)
  const [current,choose]=useState(()=>channels.find(channel=>channel.kind==='text').id)
  const [peers,presence]=useState([])
  const [connected,connect]=useState(false)
  const [search,query]=useState('')
  const [modal,open]=useState(state.canHost && location.hash==='#radmin'?'invite':'')
  const [detail,person]=useState(null)
  const [deleting,setDeleting]=useState(null)
  const [deletingBusy,setDeletingBusy]=useState(false)
  const [deleteError,setDeleteError]=useState('')
  const [notice,tell]=useState('')
  const [watch,setWatch]=useState(null)
  const [themePicker,setThemePicker]=useState(false)
  const [palette,setPalette]=useState(()=>{try{return localStorage.getItem('resenhax-palette') || 'aero'}catch{return 'aero'}})
  const [nav,showNav]=useState(false)
  const [roster,showRoster]=useState(window.innerWidth>=1060)
  const [unread,mark]=useState([])
  const socket=useRef(), receive=useRef(), selected=useRef(current), timeout=useRef(), signingOut=useRef(false)
  const report=useCallback(value=>{ tell(value); clearTimeout(timeout.current); timeout.current=setTimeout(()=>tell(''),4500) },[])
  const send=useCallback(value=>{ if(socket.current?.readyState===1)socket.current.send(JSON.stringify(value)) },[])
  const call=useCall(report,send,connected)
  const people=Object.fromEntries(members.map(p=>[p.id,p]))
  const status=Object.fromEntries(peers.map(p=>[p.id,p]))
  const me=people[state.me], channel=channels.find(c=>c.id===current && c.kind==='text') || channels.find(c=>c.kind==='text')
  const close=()=>open('')
  const onUser=user=>{ if(user.id===me.id)open('profile');else{person(user.id);open('member')} }
  const change=id=>{ choose(id); selected.current=id; query(''); showNav(false); mark(u=>u.filter(c=>c!==id)); call.expand(false) }
  useEffect(()=>{
    if (location.hash) history.replaceState(null,'','/')
    let active=true, retry, backoff=750
    const ws=()=>{
      if (!active) return
      const conn = socket.current=new WebSocket(location.origin.replace(/^http/,'ws')+'/events')
      conn.onmessage=e=>{
        if(!active)return
        const data=JSON.parse(e.data)
        if(data.type==='sync'){setMembers(data.members);setChannels(data.channels);connect(true);backoff=750}
        if(data.type==='channels')setChannels(data.channels)
        if(data.type==='member')setMembers(prev=>upsert(prev,data.user))
        if(data.type==='presence')presence(data.online)
        if(data.type==='watch')setWatch({channel:data.channel,state:data.state?{...data.state,updated:Date.now()}:null})
        if(data.type==='message' && data.fresh && data.message.channel!==selected.current)
          mark(prev=>prev.includes(data.message.channel)?prev:[...prev,data.message.channel])
        receive.current?.(data)
      }
      conn.onclose=async()=>{
        if(!active || signingOut.current)return
        connect(false); presence([])
        try { if(!(await api('state')).me) return refresh() } catch {}
        if(active) {retry=setTimeout(ws,backoff);backoff=Math.min(10000,backoff*2)}
      }
    }
    ws()
    const resized=()=>{ if(window.innerWidth<1060)showRoster(false);if(window.innerWidth>=760)showNav(false) }
    window.addEventListener('resize',resized)
    return ()=>{ active=false; clearTimeout(retry); clearTimeout(timeout.current); socket.current?.close(); window.removeEventListener('resize',resized) }
  },[])
  useEffect(()=>{
    if(!channels.some(item=>item.id===current && item.kind==='text')) {
      const next=channels.find(item=>item.kind==='text')
      if(next) {choose(next.id);selected.current=next.id;query('')}
    }
    if(call.channel && !channels.some(item=>item.id===call.channel.id && item.kind==='voice')) {
      call.leave()
      report('A sala de voz foi excluída.')
    }
  },[channels,current,call.channel])
  async function removeChannel() {
    if(deletingBusy)return
    setDeletingBusy(true);setDeleteError('')
    try {await api('channel/remove',{id:deleting.id});setDeleting(null);report('Canal excluído.')}
    catch(e){setDeleteError(e.message)} finally {setDeletingBusy(false)}
  }
  async function logout() {
    signingOut.current=true
    try { call.leave(); await api('logout',{}); await refresh() }
    catch(e) {signingOut.current=false; report(e.message)}
  }
  const invite=()=>open('invite')
  function profileButton(user,active) {
    const voice = channels.find(c=>c.id===status[user.id]?.voice)
    return <button key={user.id} className={'person ' + (active?'':'offline')} onClick={()=>onUser(user)}>
      <Avatar user={user} size={36} online={active}/>
      <span className="names"><b>{user.name}{!!user.owner && <Crown/>}</b>
        <small>{voice?'Em '+voice.name:user.bio || (active?'Online':'Offline')}</small></span>
    </button>
  }
  useEffect(()=>{document.documentElement.dataset.palette=palette;try{localStorage.setItem('resenhax-palette',palette)}catch{}},[palette])
  const details=people[detail]
  return <main className={'app ' + (roster?'has-roster ':'') + (nav?'has-nav':'')}>
    <button className="scrim" onClick={()=>{showNav(false);showRoster(false)}} aria-label="Fechar painel"/>
    <aside className="sidebar">
      <div className="side-head"><Brand/></div>
      <div className="nav-scroll">
        <div className="cover"><b><LockKeyhole/>{state.title}</b></div>
        {['text','voice'].map(kind=><div className="block" key={kind}>
          <div className="heading">{kind==='text'?'Canais de texto':'Salas de voz'}{!!me.owner && <Icon label={kind==='text'?'Novo canal de texto':'Nova sala de voz'} onClick={()=>open(kind)}><Plus/></Icon>}</div>
          {channels.filter(c=>c.kind===kind).map(c=>{
            const talking=peers.filter(p=>p.voice===c.id)
            return <React.Fragment key={c.id}>
              <div className="channel-row"><button className={'channel ' + (current===c.id?'active ':'') + (call.channel?.id===c.id?'speaking':'')}
                onClick={()=>{ if(kind==='text')change(c.id);else {call.join(c);showNav(false)} }}>
                {kind==='text'?<Hash/>:<Volume2/>}<span>{c.name}</span>{unread.includes(c.id) && <i/>}
                {!!talking.length && <small>{talking.length}</small>}
              </button>{!!me.owner && <Icon className="delete-channel" label={'Excluir '+c.name} onClick={()=>{setDeleteError('');setDeleting(c)}}><Trash2/></Icon>}</div>
              {talking.map(p=><button key={p.id} className="voice-member" onClick={()=>onUser(people[p.id])}>
                <Avatar user={people[p.id]} size={23}/>{people[p.id]?.name}{p.muted && <MicOff/>}</button>)}
            </React.Fragment>
          })}
        </div>)}
      </div>
      {!!me.owner && <button className="invite btn secondary" onClick={invite}><UserRoundPlus/>Convidar amigos</button>}
      <div className="account">
        <button className="person" onClick={()=>open('profile')}><Avatar user={me} online={connected} size={38}/>
          <span className="names"><b>{me.name}</b><small>{me.bio || 'Na resenha'}</small></span></button>
        <Icon label="Editar perfil" onClick={()=>open('profile')}><Settings/></Icon>
      </div>
    </aside>
    <div className="content">
      <header className="top">
        <Icon className="nav-toggle" label="Abrir canais" onClick={()=>{showRoster(false);showNav(true)}}><Menu/></Icon>
        <b><Hash/>{channel.name}</b>
        <div className="right">
          <label className="finder"><Search/><input value={search} maxLength={100} type="search" placeholder="Buscar" aria-label="Buscar no canal" onChange={e=>query(e.target.value)}/></label>
          <Icon label="Temas da comunidade" onClick={()=>setThemePicker(true)}><Palette/></Icon><ThemeToggle theme={theme} onToggle={toggleTheme}/>
          <Icon label="Membros" className={roster?'selected':''} onClick={()=>showRoster(!roster)}><Users/></Icon>
        </div>
      </header>
      {!connected && <div className="reconnect"><WifiOff/>Reconectando ao servidor…</div>}
      <CallPanel call={call} people={people}/>
      {call.room && <WatchTogether channel={call.channel} state={watch?.channel===call.channel.id?watch.state:null} send={send}/>}
      <Chat key={channel.id} channel={channel} people={people} me={me} search={search} reset={()=>query('')}
        online={connected} receive={receive} send={send} invite={invite} firstVoice={channels.find(c=>c.kind==='voice')}
        call={call} report={report} onUser={onUser}/>
    </div>
    {roster && <aside className="members">
      <div className="member-head"><b>Membros</b><span>{peers.length}</span><Icon label="Fechar membros" onClick={()=>showRoster(false)}><X/></Icon></div>
      <div className="inside">
        {[true].map(active=>{
          const list=members.filter(p=>!!status[p.id]===active)
          if(!list.length)return null
          return <div key={String(active)}><div className="heading">{active?'Online':'Offline'} — {list.length}</div>{list.map(p=>profileButton(p,active))}</div>
        })}
      </div>
    </aside>}
    {themePicker && <Modal title="Temas da comunidade" close={()=>setThemePicker(false)}>
      <p>Escolha as cores do seu aplicativo.</p>
      <div className="palette-options">{[['aero','Aero azul'],['floresta','Floresta'],['uva','Uva'],['por-do-sol','Pôr do sol']].map(([value,label])=>
        <button key={value} className="btn secondary" aria-pressed={palette===value} onClick={()=>setPalette(value)}>{label}</button>)}</div>
    </Modal>}
    {deleting && <Modal title={deleting.kind==='text'?'Excluir canal de texto?':'Excluir sala de voz?'} close={()=>{if(!deletingBusy)setDeleting(null)}}>
      <p>{deleting.kind==='text'?'O canal #'+deleting.name+' e todas as mensagens dele serão excluídos permanentemente.':'A sala '+deleting.name+' será excluída e os participantes serão desconectados.'}</p>
      {deleteError && <p className="error" role="alert">{deleteError}</p>}
      <div className="row"><button className="btn secondary" disabled={deletingBusy} onClick={()=>setDeleting(null)}>Cancelar</button>
        <button className="btn remove" disabled={deletingBusy} onClick={removeChannel}>Excluir</button></div>
    </Modal>}
    {modal==='profile' && <Profile user={me} updated={u=>setMembers(old=>upsert(old,u))} report={report} logout={logout} close={close}/>}
    {modal==='invite' && <Invite state={state} inCall={!!call.channel} close={close}/>}
    {modal==='member' && details && <Modal title="Perfil" close={close} cls={'detail profile-color-'+(details.color || 'azul')}>
      <Avatar user={details} size={128} online={!!status[detail]}/>
      <h2>{details.name}</h2><p>{details.bio || (status[detail]?'Online':'Offline')}</p>
    </Modal>}
    {['text','voice'].includes(modal) && <NewChannel close={close} kind={modal} change={change}/>}
    {notice && <div className="toast" role="status">{notice}<Icon label="Fechar aviso" onClick={()=>tell('')}><X/></Icon></div>}
  </main>
}

function Confirmation() {
  const [request,setRequest]=useState(null)
  useEffect(()=>window.brasa?.onConfirmation(setRequest),[])
  if(!request)return null
  function answer(accepted) {window.brasa.confirm(accepted);setRequest(null)}
  return <Modal title={request.title} close={()=>answer(false)}>
    {request.message && <p>{request.message}</p>}
    {request.detail && <p className="confirmation-detail">{request.detail}</p>}
    <div className="row">
      <button className="btn secondary" onClick={()=>answer(false)}>Cancelar</button>
      <button className="btn primary" onClick={()=>answer(true)}>{request.accept}</button>
    </div>
  </Modal>
}

function ScreenChoice() {
  const [screens,setScreens]=useState(null)
  useEffect(()=>window.brasa?.onScreenChoice(options=>setScreens(options)),[])
  if(!screens)return null
  function choose(id) {
    window.brasa.chooseScreen(id)
    setScreens(null)
  }
  return <Modal title="Compartilhar tela" close={()=>choose(null)} cls="screen-choice">
    <p>Escolha uma tela ou janela. O áudio do computador será incluído quando essa opção estiver ativada na chamada.</p>
    <div className="screen-options">
      {screens.map(screen=><button className="btn secondary" key={screen.id} onClick={()=>choose(screen.id)}><Monitor/>{screen.label}</button>)}
    </div>
    <button className="btn ghost" onClick={()=>choose(null)}>Cancelar</button>
  </Modal>
}

function App() {
  const [state,set]=useState(null)
  const [theme,toggleTheme]=useTheme()
  async function refresh() {
    try {set(await api('state'))} catch(e){set({error:e.message})}
  }
  useEffect(()=>{
    refresh()
    window.addEventListener('signed-out',refresh)
    return ()=>window.removeEventListener('signed-out',refresh)
  },[])
  if(!state || state.error)return <><AeroBackdrop/><main className="loading"><Brand/>{state?.error && <><p>{state.error}</p><button className="btn secondary" onClick={refresh}>Reconectar</button></>}</main></>
  return <><AeroBackdrop/><Confirmation/><ScreenChoice/>{state.me ? <Room state={state} refresh={refresh} theme={theme} toggleTheme={toggleTheme}/> : <Login state={state} refresh={refresh} theme={theme} toggleTheme={toggleTheme}/>}</>
}
createRoot(document.getElementById('root')).render(<App/>)

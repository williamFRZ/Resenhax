import React, { useEffect, useState, useRef, useCallback } from 'react'
import { createRoot } from 'react-dom/client'
import { Users, UserRoundPlus, Plus, Volume2, Hash, X, Copy, Check, Crown,
  Search, Menu, WifiOff, Network, Power, Monitor, AppWindow, Trash2, MessageCircle, Pencil } from 'lucide-react'
import '@fontsource-variable/inter'
import '@fontsource-variable/plus-jakarta-sans'
import './style.css'
import { api, AeroBackdrop, Avatar, Brand, Icon, Modal, ThemeToggle, upsert } from './common'
import { useTheme } from './theme'
import { ChooseMode, Login, Profile, SwitchServer } from './Profile'
import { Chat } from './Chat'
import { Friends } from './Friends'
import { mentionsUser } from './message-text'
import { useCall, CallPanel, PeerAudio } from './Call'
import {SoundSettings} from './SoundSettings'
import {installUiSounds} from './sounds'
import {UpdateButton} from './UpdateButton'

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
function Invite({close,state,inCall,requests,setRequests}) {
  const {local,vpn,canHost,address}=state
  const [text,set] = useState('')
  const [error,fail] = useState('')
  const [pending,busy] = useState(false)
  const [startup,setStartup]=useState(null)
  const [backupStatus,setBackupStatus]=useState('')
  useEffect(()=>{
    if(canHost)window.brasa?.hostStartup?.().then(setStartup).catch(()=>{})
  },[canHost])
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
  async function review(id,allow) {
    busy(true);fail('')
    try{setRequests(await api('vpn-requests',{id,allow}))}
    catch(e){fail(e.message)}
    finally{busy(false)}
  }
  return <Modal title="Convidar amigos" close={close}>
    {canHost && <div className={'vpn-card '+(vpn?'active':'')}>
      <b><Network/>{vpn?'Hospedando pelo Radmin':'Jogar pelo Radmin VPN'}</b>
      <p>{vpn?'Mantenha este PC ligado e o app aberto. Ao parar, seus amigos serão desconectados.':'Entre na mesma rede dos amigos no Radmin VPN. Este PC vai hospedar o chat e as chamadas.'}</p>
      {inCall && <p>Saia da chamada para mudar de modo.</p>}
      <button className={'btn '+(vpn?'secondary danger':'primary')} disabled={pending || inCall} onClick={toggle}>
        <Power/>{vpn?'Parar hospedagem':'Hospedar via Radmin'}</button>
      {!!window.brasa?.hostBackup && <button className="btn secondary" disabled={pending} onClick={async()=>{
        busy(true);fail('')
        try{if(await window.brasa.hostBackup())setBackupStatus('Backup salvo.')}
        catch{fail('Não foi possível salvar o backup.')}finally{busy(false)}
      }}>Salvar backup do servidor</button>}
      {backupStatus && <small role="status">{backupStatus}</small>}
      {startup?.available && <label className="profile-noise"><input type="checkbox" checked={startup.enabled} disabled={pending} onChange={async e=>{
        busy(true);fail('')
        try{setStartup(await window.brasa.hostStartup(e.target.checked))}
        catch(error){fail(error.message)}finally{busy(false)}
      }}/> Hospedar ao entrar no Windows</label>}
    </div>}
    {error && <p className="error">{error}</p>}
    {vpn && <div className="vpn-lobby">
      <b>Pedidos de entrada pelo Radmin</b>
      {requests.length===0 && <small>Nenhum pedido pendente.</small>}
      {requests.map(item=><div key={item.id} className="row">
        <span>{item.name}</span>
        <button className="btn secondary" disabled={pending} onClick={()=>review(item.id,false)}>Recusar</button>
        <button className="btn primary" disabled={pending} onClick={()=>review(item.id,true)}>Aprovar</button>
      </div>)}
    </div>}
    {vpn ? <p>A turma pode entrar pela VPN. Aprove cada dispositivo novo aqui. O convite continua disponível como alternativa.</p> :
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
function NewChannel({kind,close,change,existing}) {
  const [error,fail] = useState('')
  const voice = kind==='voice'
  async function submit(e) {
    e.preventDefault()
    try {const {id} = await api('channel',{kind,name:e.target.elements.label.value,id:existing?.id}); if(!voice && !existing)change(id);close()}
    catch(e) {fail(e.message)}
  }
  return <Modal title={existing?'Renomear '+existing.name:voice?'Nova sala de voz':'Novo canal de texto'} close={close}>
    <form onSubmit={submit} className="stack">
      <label>Nome<input name="label" defaultValue={existing?.name} required autoFocus minLength="2" maxLength="26" placeholder={voice?'Ranqueada':'estratégia'}/></label>
      {error && <p className="error">{error}</p>}
      <button className="btn primary">{voice?<Volume2/>:<Hash/>}{existing?'Salvar nome':voice?'Criar sala':'Criar canal'}</button>
    </form>
  </Modal>
}

function Room({state,refresh,theme,toggleTheme,hosting}) {
  const [members,setMembers]=useState(state.members)
  const [channels,setChannels]=useState(state.channels)
  const [current,choose]=useState(()=>channels.find(channel=>channel.kind==='text').id)
  const [peers,presence]=useState([])
  const [connected,connect]=useState(false)
  const [search,query]=useState('')
  const [modal,open]=useState(state.canHost && (hosting || location.hash==='#radmin')?'invite':'')
  const [detail,person]=useState(null)
  const [deleting,setDeleting]=useState(null)
  const [deletingBusy,setDeletingBusy]=useState(false)
  const [deleteError,setDeleteError]=useState('')
  const [notice,tell]=useState('')
  const [requests,setRequests]=useState([])
  useEffect(()=>{window.brasa?.archiveNow?.().catch(()=>{})},[state.me])
  const [nav,showNav]=useState(false)
  const [roster,showRoster]=useState(false)
  const [voiceView,showVoice]=useState(false)
  const [unread,mark]=useState([])
  const [mentions,setMentions]=useState([])
  const [social,setSocial]=useState({people:[],friends:[],blocked:[]})
  const [editingChannel,setEditingChannel]=useState(null)
  const latestName=useRef('')
  const socket=useRef(), receive=useRef(), selected=useRef(current), timeout=useRef(), signingOut=useRef(false)
  const report=useCallback(value=>{ tell(value); clearTimeout(timeout.current); timeout.current=setTimeout(()=>tell(''),4500) },[])
  const send=useCallback(value=>{ if(socket.current?.readyState===1)socket.current.send(JSON.stringify(value)) },[])
  const call=useCall(report,send,connected)
  const viewingCall=voiceView && !!call.channel
  const callName=channels.find(c=>c.id===call.channel?.id)?.name ?? call.channel?.name
  const voiceVisible=useRef(false)
  voiceVisible.current=viewingCall
  const people=Object.fromEntries(members.map(p=>[p.id,p]))
  const status=Object.fromEntries(peers.map(p=>[p.id,p]))
  const me=people[state.me], selectedChannel=channels.find(c=>c.id===current && c.kind==='text') || channels.find(c=>c.kind==='text')
  const channel=selectedChannel.direct?{...selectedChannel,name:people[selectedChannel.peer]?.name || selectedChannel.name}:selectedChannel
  latestName.current=me.name
  const incoming=social.friends.filter(friend=>friend.status==='incoming').length
  const close=()=>open('')
  const onUser=user=>{ if(user.id===me.id)open('profile');else{person(user.id);open('member')} }
  const change=id=>{ choose(id); selected.current=id; query(''); showNav(false); mark(u=>u.filter(c=>c!==id)); setMentions(list=>list.filter(c=>c!==id)); showVoice(false) }
  async function openDirect(id) {
    const next=await api('state')
    setChannels(next.channels)
    change(id)
    close()
  }
  const openCall=room=>{
    showVoice(true)
    showNav(false)
    call.join(room)
  }
  useEffect(()=>{
    if(!state.canHost || !state.vpn)return
    let active=true
    const poll=async()=>{
      try{const next=await api('vpn-requests');if(active)setRequests(next)}catch{}
    }
    poll()
    const timer=setInterval(poll,2500)
    return ()=>{active=false;clearInterval(timer)}
  },[state.canHost,state.vpn])
  useEffect(()=>{
    if (location.hash) history.replaceState(null,'','/')
    let active=true, retry, backoff=750, socialRequest=0
    const refreshSocial=async()=>{
      const request=++socialRequest
      try{const next=await api('social');if(active && request===socialRequest)setSocial(next)}catch{}
    }
    const ws=()=>{
      if (!active) return
      const conn = socket.current=new WebSocket(location.origin.replace(/^http/,'ws')+'/events')
      conn.onmessage=e=>{
        if(!active)return
        const data=JSON.parse(e.data)
        if(data.type==='sync'){setMembers(data.members);setChannels(data.channels);connect(true);backoff=750;refreshSocial()}
        if(data.type==='channels')setChannels(data.channels)
        if(data.type==='member'){setMembers(prev=>upsert(prev,data.user));refreshSocial()}
        if(data.type==='social')refreshSocial()
        if(data.type==='soundboard')window.dispatchEvent(new CustomEvent('resenhax-soundboard',{detail:data}))
        if(data.type==='call-dj')window.dispatchEvent(new CustomEvent('resenhax-dj',{detail:data}))
        if(data.type==='community')refresh()
        if(data.type==='presence')presence(data.online)
        if(data.type==='message' && data.fresh && data.message.author!==state.me && (data.message.channel!==selected.current || voiceVisible.current)) {
          const message=data.message
          mark(prev=>prev.includes(message.channel)?prev:[...prev,message.channel])
          if(!message.sticker && !message.attachment && !message.image && !message.poll && mentionsUser(message.text,latestName.current))
            setMentions(prev=>prev.includes(message.channel)?prev:[...prev,message.channel])
        }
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
    try { call.leave(); if(window.brasa?.archiveNow)await Promise.race([window.brasa.archiveNow(),new Promise(resolve=>setTimeout(resolve,3500))]); await api('logout',{}); await refresh() }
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
  const details=people[detail]
  return <main className={'app ' + (roster && !viewingCall?'has-roster ':'') + (nav?'has-nav':'')}>
    <button className="scrim" onClick={()=>{showNav(false);showRoster(false)}} aria-label="Fechar painel"/>
    <aside className="sidebar">
      <div className="side-head"><Brand/></div>
      <div className="nav-scroll">
        <div className="cover"><b title={state.title}>{state.title}</b></div>
        {['text','voice'].map(kind=><div className="block" key={kind}>
          <div className="heading">{kind==='text'?'Canais de texto':'Salas de voz'}{!!me.owner && <Icon label={kind==='text'?'Novo canal de texto':'Nova sala de voz'} onClick={()=>open(kind)}><Plus/></Icon>}</div>
          {channels.filter(c=>c.kind===kind && !c.direct).map(c=>{
            const participants=kind==='voice'?peers.filter(p=>p.voice===c.id).map(p=>people[p.id]).filter(Boolean):[]
            return <React.Fragment key={c.id}>
              <div className="channel-row"><button className={'channel ' + ((viewingCall?call.channel.id:current)===c.id?'active ':'') + (call.channel?.id===c.id?'speaking':'')}
                onClick={()=>{ if(kind==='text')change(c.id);else openCall(c) }}>
                {kind==='text'?<Hash/>:<Volume2/>}<span>{c.name}</span>{mentions.includes(c.id)?<small className="mention-mark" aria-label="Você foi mencionado">@</small>:unread.includes(c.id) && <i/>}
                {!!participants.length && <small>{participants.length}</small>}
              </button>{!!me.owner && !c.music && <>
                <Icon className="delete-channel" label={'Renomear '+c.name} onClick={()=>setEditingChannel(c)}><Pencil/></Icon>
                <Icon className="delete-channel" label={'Excluir '+c.name} onClick={()=>{setDeleteError('');setDeleting(c)}}><Trash2/></Icon>
              </>}</div>
              {!!participants.length && <ul className="voice-members" aria-label={'Participantes de '+c.name}>
                {participants.map(user=><li key={user.id}><button className={'voice-member '+(call.speaking.has(String(user.id))?'talking':'')} onClick={()=>{
                  if(user.id===me.id){call.setSettings(true);return}
                  person(user.id);open('member-audio')
                }}>
                  <Avatar user={user} size={24}/><span title={user.name}>{user.name}</span>
                  {status[user.id]?.sharing && <b className="live-badge">Ao vivo</b>}
                </button></li>)}
              </ul>}
            </React.Fragment>
          })}
        </div>)}
        <div className="block">
          <button className="channel friends-button" onClick={()=>open('friends')}><Users/><span>Amigos</span>
            {incoming>0 && <small>{incoming}</small>}</button>
          {channels.some(c=>c.direct) && <div className="heading">Conversas diretas</div>}
          {channels.filter(c=>c.direct).map(c=><button key={c.id} className={'channel direct-channel '+(!viewingCall && current===c.id?'active':'')}
            onClick={()=>change(c.id)}><Avatar user={people[c.peer]} size={22} online={!!status[c.peer]}/>
            <span>{people[c.peer]?.name || c.name}</span>
            {mentions.includes(c.id)?<small className="mention-mark" aria-label="Você foi mencionado">@</small>:unread.includes(c.id) && <i/>}
          </button>)}
        </div>
      </div>
      {!!me.owner && <button className="invite btn secondary" onClick={invite}><UserRoundPlus/>
        {requests.length?('Pedidos de entrada ('+requests.length+')'):'Convidar amigos'}</button>}
      <div className="account">
        <button className="person" aria-label="Editar perfil" onClick={()=>open('profile')}><Avatar user={me} online={connected} size={38}/>
          <span className="names"><b>{me.name}</b><small>{me.bio || 'Na resenha'}</small></span></button>
      </div>
    </aside>
    <div className="content">
      <header className="top">
        <Icon className="nav-toggle" label="Abrir canais" onClick={()=>{showRoster(false);showNav(true)}}><Menu/></Icon>
        <b>{viewingCall?<Volume2/>:channel.direct?<MessageCircle/>:<Hash/>}{viewingCall?callName:channel.name}</b>
        <div className="right">
          {!viewingCall && <label className="finder"><Search/><input value={search} maxLength={100} type="search" placeholder="Buscar" aria-label="Buscar no canal" onChange={e=>query(e.target.value)}/></label>}
          {!state.local && window.brasa?.change && <button className="btn secondary" onClick={()=>open('hosts')}><Network/>Ver hosts</button>}
          {!!window.brasa?.archiveFolder && <button className="btn secondary" type="button" onClick={()=>window.brasa.archiveFolder()}>Históricos locais</button>}
          <SoundSettings/><ThemeToggle theme={theme} onToggle={toggleTheme}/><UpdateButton/>
          {!viewingCall && <Icon label={roster?'Ocultar membros':'Mostrar membros'} aria-pressed={roster} className={roster?'selected':''} onClick={()=>showRoster(!roster)}><Users/></Icon>}
        </div>
      </header>
      {!connected && <div className="reconnect"><WifiOff/>Reconectando ao servidor…</div>}
      <div className="text-view" hidden={viewingCall}>
        <Chat key={channel.id} channel={channel} people={people} me={me} search={search} reset={()=>query('')}
          online={connected} receive={receive} send={send} invite={invite} firstVoice={channels.find(c=>c.kind==='voice')}
          call={call} openCall={openCall} report={report} onUser={onUser}/>
      </div>
      <CallPanel call={call} people={people} visible={viewingCall} onShow={()=>showVoice(true)}/>
    </div>
    {roster && !viewingCall && <aside className="members">
      <div className="member-head"><b>Membros</b><span>{peers.length}</span><Icon label="Fechar membros" onClick={()=>showRoster(false)}><X/></Icon></div>
      <div className="inside">
        {[true].map(active=>{
          const list=members.filter(p=>!!status[p.id]===active)
          if(!list.length)return null
          return <div key={String(active)}><div className="heading">{active?'Online':'Offline'} — {list.length}</div>{list.map(p=>profileButton(p,active))}</div>
        })}
      </div>
    </aside>}
    {deleting && <Modal title={deleting.kind==='text'?'Excluir canal de texto?':'Excluir sala de voz?'} close={()=>{if(!deletingBusy)setDeleting(null)}}>
      <p>{deleting.kind==='text'?'O canal #'+deleting.name+' e todas as mensagens dele serão excluídos permanentemente.':'A sala '+deleting.name+' será excluída e os participantes serão desconectados.'}</p>
      {deleteError && <p className="error" role="alert">{deleteError}</p>}
      <div className="row"><button className="btn secondary" disabled={deletingBusy} onClick={()=>setDeleting(null)}>Cancelar</button>
        <button className="btn remove" disabled={deletingBusy} onClick={removeChannel}>Excluir</button></div>
    </Modal>}
    {modal==='friends' && <Friends social={social} people={people} status={status} changed={setSocial} close={close} openDirect={openDirect}/>}
    {editingChannel && <NewChannel kind={editingChannel.kind} existing={editingChannel} close={()=>setEditingChannel(null)}/>}
    {modal==='profile' && <Profile user={me} call={call} updated={u=>setMembers(old=>upsert(old,u))} report={report} logout={logout} close={close}/>}
    {modal==='invite' && <Invite state={state} inCall={!!call.channel} close={close} requests={requests} setRequests={setRequests}/>}
    {modal==='hosts' && <SwitchServer local={false} discover={!!state.vpnAdmission} inCall={!!call.channel} close={close}/>}
    {modal==='member' && details && <Modal title="Perfil" close={close} cls="detail">
      <Avatar user={details} size={128} online={!!status[detail]}/>
      <h2>{details.name}</h2><p>{details.bio || (status[detail]?'Online':'Offline')}</p>
    </Modal>}
    {modal==='member-audio' && details && <Modal title={'Áudio de '+details.name} close={close} cls="member-audio">
      <PeerAudio call={call} id={details.id} name={details.name}/>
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
  const [withAudio,setWithAudio]=useState(false)
  const [tab,setTab]=useState('screen')
  useEffect(()=>window.brasa?.onScreenChoice(options=>{setWithAudio(false);setTab('screen');setScreens(options)}),[])
  if(!screens)return null
  function choose(id) {
    window.brasa.chooseScreen(id,withAudio)
    setScreens(null)
  }
  const tabs=<div className="source-tabs" role="tablist" aria-label="Fonte da transmissão">
      {[['screen','Monitores'],['window','Janelas']].map(([kind,label])=><button key={kind} type="button"
        className="btn secondary" role="tab" id={'source-tab-'+kind} aria-selected={tab===kind}
        aria-controls={'source-panel-'+kind} tabIndex={tab===kind?0:-1} onClick={()=>setTab(kind)}
        onKeyDown={event=>{
          const next={ArrowLeft:kind==='screen'?'window':'screen',ArrowRight:kind==='screen'?'window':'screen',Home:'screen',End:'window'}[event.key]
          if(!next)return
          event.preventDefault()
          setTab(next)
          document.getElementById('source-tab-'+next)?.focus()
        }}>{label}</button>)}
    </div>
  return <Modal title="Compartilhar tela" close={()=>choose(null)} cls="screen-choice" header={tabs}>
    {screens.some(screen=>screen.canAudio) && <label className="screen-audio-choice">
      <input type="checkbox" role="switch" aria-label="Incluir áudio do computador" checked={withAudio} onChange={event=>setWithAudio(event.target.checked)}/>
      <span><b>Incluir áudio do computador</b><small>Compartilha o som geral do PC.</small></span>
    </label>}
    {withAudio && screens.some(screen=>screen.legacyAudio!==false) && <small className="screen-monitor-hint">Neste Windows, incluir o áudio do PC pausa o som da chamada. Sem essa opção, você continua ouvindo a call.</small>}
    {['screen','window'].map(kind=>{
      const options=screens.filter(screen=>screen.id.startsWith(kind+':'))
      const SourceIcon=kind==='screen'?Monitor:AppWindow
      return <section className="source-group" role="tabpanel" id={'source-panel-'+kind}
        aria-labelledby={'source-tab-'+kind} hidden={tab!==kind} key={kind}>
        {options.length ? <div className="screen-options">
          {options.map(screen=><button className="btn secondary" key={screen.id} onClick={()=>choose(screen.id)}>{screen.thumbnail?<img className="screen-thumb" src={screen.thumbnail} alt=""/>:<SourceIcon/>}{screen.label}</button>)}
        </div> : <small>{kind==='screen'?'Nenhum monitor disponível.':'Nenhuma janela disponível.'}</small>}
      </section>
    })}
    <button className="btn ghost" onClick={()=>choose(null)}>Cancelar</button>
  </Modal>
}

function App() {
  useEffect(installUiSounds,[])
  const [state,set]=useState(null)
  const [choosingMode,setChoosingMode]=useState(()=>!!window.brasa && location.hash==='#modo')
  const [hosting,setHosting]=useState(false)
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
  if(choosingMode)return <><AeroBackdrop/><Confirmation/><ChooseMode title={state.title} theme={theme} toggleTheme={toggleTheme} host={title=>{
    set(previous=>({...previous,title}))
    history.replaceState(null,'','/')
    setHosting(true)
    setChoosingMode(false)
  }}/></>
  return <><AeroBackdrop/><Confirmation/><ScreenChoice/>{state.me ? <Room hosting={hosting} state={state} refresh={refresh} theme={theme} toggleTheme={toggleTheme}/> : <Login state={state} refresh={refresh} theme={theme} toggleTheme={toggleTheme}/>}</>
}
createRoot(document.getElementById('root')).render(<App/>)

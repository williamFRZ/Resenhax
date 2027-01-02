import React, { useEffect, useEffectEvent, useState, useRef, useCallback } from 'react'
import { createRoot } from 'react-dom/client'
import { Users, UserRoundPlus, Plus, Volume2, MicOff, Hash, X, Copy, Check, Crown,
  Search, Menu, WifiOff, Monitor, AppWindow, Trash2, MessageCircle, Pencil, ImageIcon, Settings, ChevronLeft, ChevronRight, CalendarDays, Cake, Pin, PinOff } from 'lucide-react'
import '@fontsource-variable/inter'
import '@fontsource-variable/plus-jakarta-sans'
import './style.css'
import { api, AeroBackdrop, Avatar, Brand, Icon, Modal, ThemeToggle, upsert } from './common'
import { useTheme } from './theme'
import { Login, Profile } from './Profile'
import { Chat } from './Chat'
import { Friends, FriendRequest, DirectFriendActions } from './Friends'
import { mentionsUser } from './message-text'
import { useCall, CallPanel, PeerAudio } from './Call'
import {SoundCue} from './Soundboard'
import {installUiSounds} from './sounds'
import {UpdateButton} from './UpdateButton'
import {CommunitySettings} from './CommunitySettings'
import {Events} from './Events'
import {BirthdaySetup,BirthdayBanner,BirthdayParty} from './Birthdays'
import {BirthdayConfetti} from './BirthdayConfetti'
import {NewYear} from './NewYear'
import {ServerLog} from './ServerLog'
import {ScreenAudioApps} from './ScreenAudioPicker'
import {canManage,roleName} from '../server/roles.mjs'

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
function Invite({close,local}) {
  const [text,set] = useState('')
  const [error,fail] = useState('')
  const [pending,busy] = useState(false)
  async function generate() {
    busy(true); fail('')
    try {
      const result=await api('invite',{})
      set(result.code)
    } catch(e) {fail(e.message)}
    finally {busy(false)}
  }
  return <Modal title="Convidar amigos" close={close}>
    <p>{local?'Gere um código para cada amigo e envie em particular. Cada convite vale por 30 dias.':
      'Envie um código de 5 dígitos para cada amigo. Ele vale por 1 hora e pode ser usado uma vez.'}</p>
    {error && <p className="error">{error}</p>}
    {text && <CopyLink key={text} value={text} label="Convite"/>}
    <button className={'btn '+(text?'secondary':'primary')} disabled={pending} onClick={generate}>
      <UserRoundPlus/>{text?'Gerar outro convite':'Gerar código'}</button>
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

function Room({state,refresh,theme,toggleTheme,selectTheme}) {
  const [members,setMembers]=useState(state.members)
  const [birthdays,setBirthdays]=useState(state.birthdays)
  const [confetti,setConfetti]=useState(0)
  const [eventRevision,refreshEvents]=useState(0)
  const [community,setCommunity]=useState(()=>({title:state.title,cover:state.cover,roles:state.roles ?? []}))
  const coverKey='resenhax-cover-choice:'+state.me
  const [coverChoice,setCoverChoice]=useState(()=>localStorage.getItem(coverKey) ?? 'group')
  const [channels,setChannels]=useState(state.channels)
  const [current,choose]=useState(()=>channels.find(channel=>channel.kind==='text').id)
  const [peers,presence]=useState([])
  const [connected,connect]=useState(false)
  const [search,query]=useState('')
  const [modal,open]=useState('')
  const [detail,person]=useState(null)
  const [deleting,setDeleting]=useState(null)
  const [deletingBusy,setDeletingBusy]=useState(false)
  const [deleteError,setDeleteError]=useState('')
  const [notice,tell]=useState('')
  const [soundCues,setSoundCues]=useState({})
  const [nav,showNav]=useState(false)
  const sidebarScroll=useRef(null)
  const sidebarBounce=useRef(null)
  useEffect(()=>()=>sidebarBounce.current?.cancel(),[])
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
  const call=useCall(report,send,connected,state.me)
  const updateCallReady=!!call.room
  const voiceChannelId=call.channel?.id
  useEffect(()=>{
    window.brasa?.setUpdateCall?.(updateCallReady?{member:state.me,channel:voiceChannelId,mic:call.mic,deaf:call.deaf}:null)
  },[state.me,voiceChannelId,updateCallReady,call.mic,call.deaf])
  useEffect(()=>()=>window.brasa?.setUpdateCall?.(null),[])
  const [updateResume,setUpdateResume]=useState(null)
  const resumeUpdatedCall=useEffectEvent(resume=>{
    if(!resume || call.channel)return
    const room=channels.find(item=>item.id===resume.channel && item.kind==='voice')
    if(room){
      showVoice(true)
      call.join(room,false,resume)
    }else report('A sala da chamada anterior não está mais disponível.')
  })
  useEffect(()=>{
    if(!window.brasa?.takeUpdateCall)return
    let active=true
    window.brasa.takeUpdateCall(state.me).then(resume=>{if(active)setUpdateResume(resume)}).catch(()=>{})
    return ()=>{active=false}
  },[state.me])
  useEffect(()=>{
    if(!connected || !updateResume)return
    setUpdateResume(null)
    resumeUpdatedCall(updateResume)
  },[connected,updateResume])
  const viewingCall=voiceView && !!call.channel
  const callName=channels.find(c=>c.id===call.channel?.id)?.name ?? call.channel?.name
  const voiceVisible=useRef(false)
  voiceVisible.current=viewingCall
  const people=Object.fromEntries(members.map(p=>[p.id,p]))
  const status=Object.fromEntries(peers.map(p=>[p.id,p]))
  const soundCue=(id,room)=>soundCues[id]?.room===room?soundCues[id]:undefined
  const celebrants=(birthdays?.members ?? []).map(id=>people[id]).filter(user=>user && !user.removed)
  const celebrating=new Set(celebrants.map(user=>user.id))
  const myBirthday=celebrating.has(state.me)
  const birthdayDay=birthdays?.day
  useEffect(()=>{
    if(!myBirthday || !birthdayDay)return
    const key='resenhax-birthday-seen:'+state.me
    if(localStorage.getItem(key)===birthdayDay)return
    localStorage.setItem(key,birthdayDay)
    open(view=>view || 'birthday')
  },[myBirthday,birthdayDay,state.me])
  const me=people[state.me], selectedChannel=channels.find(c=>c.id===current && c.kind==='text') || channels.find(c=>c.kind==='text')
  const channel=selectedChannel.direct?{...selectedChannel,name:people[selectedChannel.peer]?.name || selectedChannel.name}:selectedChannel
  const permit=permission=>canManage(me,community.roles,permission)
  const eras=channels.find(item=>item.eras)
  latestName.current=me.name
  const incoming=social.friends.filter(friend=>friend.status==='incoming').length
  const close=()=>open('')
  const onUser=user=>{ if(user.id===me.id)open('profile');else{person(user.id);open('member')} }
  const change=id=>{ choose(id); selected.current=id; query(''); showNav(false); mark(u=>u.filter(c=>c!==id)); setMentions(list=>list.filter(c=>c!==id)); showVoice(false) }
  const selectDirect=id=>{
    change(id)
    if(window.matchMedia('(max-width: 1059px)').matches)showRoster(false)
  }
  async function openDirect(id) {
    const next=await api('state')
    setChannels(next.channels)
    selectDirect(id)
    close()
  }
  const openCall=room=>{
    showVoice(true)
    showNav(false)
    call.join(room)
  }
  useEffect(()=>{
    if (location.hash) history.replaceState(null,'','/')
    let active=true, retry, backoff=750, socialRequest=0, birthdayRequest=0
    const soundTimers=new Map()
    let soundSequence=0
    async function refreshBirthdays(){
      const request=++birthdayRequest
      try{const next=await api('birthdays');if(active && request===birthdayRequest)setBirthdays(next)}catch{}
    }
    const birthdayTimer=setInterval(refreshBirthdays,60_000)
    window.addEventListener('focus',refreshBirthdays)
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
        if(data.type==='sync'){if(data.community)setCommunity(data.community);setMembers(data.members);setChannels(data.channels);connect(true);backoff=750;refreshSocial();refreshBirthdays();refreshEvents(value=>value+1)}
        if(data.type==='channels')setChannels(data.channels)
        if(data.type==='member'){setMembers(prev=>upsert(prev,data.user));refreshSocial()}
        if(data.type==='social')refreshSocial()
        if(data.type==='events')refreshEvents(value=>value+1)
        if(data.type==='birthdays')refreshBirthdays()
        if(data.type==='soundboard'){
          window.dispatchEvent(new CustomEvent('resenhax-soundboard',{detail:data}))
          if(data.by && data.byName && data.name){
            const {by,byName,name,room}=data
            clearTimeout(soundTimers.get(by))
            const sequence=++soundSequence
            setSoundCues(cues=>({...cues,[by]:{byName,name,room,sequence}}))
            soundTimers.set(by,setTimeout(()=>{
              soundTimers.delete(by)
              setSoundCues(cues=>{
                const next={...cues}
                delete next[by]
                return next
              })
            },2400))
          }
        }
        if(data.type==='community'){
          const {title,cover,roles}=data
          setCommunity(prev=>({...prev,title,cover,roles:roles ?? prev.roles}))
          if(data.members)setMembers(data.members)
        }
        if(data.type==='presence')presence(data.online)
        if(data.type==='direct-read')setChannels(prev=>prev.map(item=>
          item.id===data.channel && item.unread<=data.message?{...item,unread:null}:item))
        if(data.type==='message' && data.fresh && data.message.author!==state.me){
          const message=data.message
          setChannels(prev=>{
            const index=prev.findIndex(item=>item.id===message.channel && item.direct)
            if(index<0 || prev[index].unread>=message.id)return prev
            return prev.map((item,i)=>i===index?{...item,unread:message.id}:item)
          })
        }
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
    return ()=>{ active=false; clearTimeout(retry); clearTimeout(timeout.current); clearInterval(birthdayTimer); socket.current?.close();
      for(const timer of soundTimers.values())clearTimeout(timer)
      window.removeEventListener('focus',refreshBirthdays); window.removeEventListener('resize',resized) }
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
    try { call.leave(); await api('logout',{}); localStorage.setItem('resenhax-resume','no'); await refresh() }
    catch(e) {signingOut.current=false; report(e.message)}
  }
  const invite=()=>open('invite')
  function profileButton(user,active) {
    const voice = channels.find(c=>c.id===status[user.id]?.voice)
    const role=community.roles.find(item=>item.id===user.role)
    const tag=user.owner?'Gigachad':role?.name
    return <button key={user.id} className={'person ' + (active?'':'offline')} onClick={()=>onUser(user)}>
      <Avatar user={user} size={36} online={active}/>
      <span className="names"><b>{user.name}{!!user.owner && <Crown/>}{celebrating.has(user.id) && <Cake className="member-birthday" role="img" aria-label="Aniversariante"/>}</b>
        <small>{voice?'Em '+voice.name:user.bio || (active?'Online':'Offline')}</small></span>
      {tag && <span className="member-role-tag" title={tag} style={!user.owner && role?.color?{'--role-color':role.color}:undefined}>{tag}</span>}
      {voice && <SoundCue cue={soundCue(user.id,voice.id)}/>}
    </button>
  }
  const details=people[detail]
  const onlineMembers=members.filter(member=>!member.removed && status[member.id])
  const offlineMembers=members.filter(member=>!member.removed && !status[member.id])
  const visibleDirect=channels.filter(item=>item.direct && (item.pinned || item.unread))
    .sort((a,b)=>b.pinned-a.pinned || (b.unread ?? 0)-(a.unread ?? 0) || b.id-a.id)
  function directPin(thread){
    const pinned=!!thread.pinned
    const label=pinned?'Desfixar conversa direta':'Fixar conversa direta'
    return <Icon className="direct-pin" label={label} aria-pressed={pinned} onClick={async()=>{
      try {
        const saved=await api('direct/pin',{channel:thread.id,pinned:!pinned})
        setChannels(prev=>prev.map(item=>item.id===thread.id?{...item,pinned:Number(saved.pinned)}:item))
      }catch(error){report(error.message)}
    }}>{pinned?<PinOff/>:<Pin/>}</Icon>
  }
  const showGroupCover=!!community.cover && coverChoice==='group'
  return <main className={'app ' + (roster && !viewingCall?'has-roster ':'') + (nav?'has-nav':'')}>
    <button className="scrim" onClick={()=>{showNav(false);showRoster(false)}} aria-label="Fechar painel"/>
    <aside className="sidebar">
      <div className="side-head"><Brand/></div>
      <div className="sidebar-fixed">
        <div className="cover-frame">
          <button type="button" className="cover" disabled={!eras} onClick={()=>change(eras.id)}
            aria-label={eras?'Abrir ERAs de '+community.title:community.title}
            data-cover={showGroupCover?'group':'aero'}>
            <span className="cover-slide cover-slide-aero" aria-hidden="true"/>
            {community.cover && <span className="cover-slide cover-slide-group" aria-hidden="true"
              style={{'--cover-image':'url("/api/images/'+community.cover+'")'}}/>}
            <b title={community.title}>{community.title}</b>
          </button>
          {community.cover && <button type="button" className={'cover-arrow '+(showGroupCover?'cover-arrow-right':'cover-arrow-left')}
            aria-label={showGroupCover?'Mostrar os peixes':'Mostrar a capa do grupo'}
            title={showGroupCover?'Mostrar os peixes':'Mostrar a capa do grupo'}
            onClick={()=>{
              const next=showGroupCover?'aero':'group'
              localStorage.setItem(coverKey,next)
              setCoverChoice(next)
            }}><span>{showGroupCover?<ChevronRight/>:<ChevronLeft/>}</span></button>}
        </div>
        {eras && <button type="button" className={'channel '+(!viewingCall && current===eras.id?'active':'')}
          onClick={()=>change(eras.id)}><ImageIcon/><span>ERAs</span>{unread.includes(eras.id) && <i/>}</button>}
        <button type="button" className="channel" onClick={()=>{showNav(false);open('events')}}><CalendarDays/><span>Eventos</span></button>
      </div>
      <div className="nav-scroll" onWheel={event=>{
        const box=event.currentTarget
        const bottom=box.scrollHeight-box.clientHeight
        if(bottom<=1 || event.ctrlKey || !event.deltaY || window.matchMedia('(prefers-reduced-motion: reduce)').matches)return
        const direction=event.deltaY<0 && box.scrollTop<=1?1:event.deltaY>0 && box.scrollTop>=bottom-1?-1:0
        if(!direction || sidebarBounce.current?.playState==='running')return
        const stretch=direction*Math.max(4,Math.min(12,Math.abs(event.deltaY)/5))
        sidebarBounce.current=sidebarScroll.current.animate([
          {transform:'translateY(0)',easing:'ease-out'},
          {transform:'translateY('+stretch+'px)',offset:.32,easing:'ease-in-out'},
          {transform:'translateY('+(-stretch*.16)+'px)',offset:.73,easing:'ease-out'},
          {transform:'translateY(0)'}
        ],{duration:340})
      }}><div ref={sidebarScroll}>
        {['text','voice'].map(kind=><div className="block" key={kind}>
          <div className="heading">{kind==='text'?'Canais de texto':'Salas de voz'}{permit('createChannels') && <Icon label={kind==='text'?'Novo canal de texto':'Nova sala de voz'} onClick={()=>open(kind)}><Plus/></Icon>}</div>
          {channels.filter(c=>c.kind===kind && !c.direct && !c.eras).map(c=>{
            const participants=kind==='voice'?peers.filter(p=>p.voice===c.id).map(p=>people[p.id]).filter(Boolean):[]
            return <React.Fragment key={c.id}>
              <div className="channel-row"><button className={'channel ' + ((viewingCall?call.channel.id:current)===c.id?'active ':'') + (call.channel?.id===c.id?'speaking':'')}
                onClick={()=>{ if(kind==='text')change(c.id);else openCall(c) }}>
                {kind==='text'?<Hash/>:<Volume2/>}<span>{c.name}</span>{mentions.includes(c.id)?<small className="mention-mark" aria-label="Você foi mencionado">@</small>:unread.includes(c.id) && <i/>}
                {!!participants.length && <small>{participants.length}</small>}
              </button>{!c.music && <>
                {permit('renameChannels') && <Icon className="delete-channel" label={'Renomear '+c.name} onClick={()=>setEditingChannel(c)}><Pencil/></Icon>}
                {permit('deleteChannels') && <Icon className="delete-channel" label={'Excluir '+c.name} onClick={()=>{setDeleteError('');setDeleting(c)}}><Trash2/></Icon>}
              </>}</div>
              {!!participants.length && <ul className="voice-members" aria-label={'Participantes de '+c.name}>
                {participants.map(user=><li key={user.id}><button className={'voice-member '+(call.speaking.has(String(user.id))?'talking':'')} onClick={()=>{
                  if(user.id===me.id){call.setSettings(true);return}
                  person(user.id);open('member-audio')
                }}>
                  <Avatar user={user} size={24}/><span title={user.name}>{user.name}</span>
                  {(user.id===me.id?!call.mic:status[user.id]?.muted) &&
                    <MicOff className="voice-member-muted" role="img" aria-label="Microfone mutado"/>}
                  {status[user.id]?.sharing && <b className="live-badge">Ao vivo</b>}
                  <SoundCue cue={soundCue(user.id,c.id)}/>
                </button></li>)}
              </ul>}
            </React.Fragment>
          })}
        </div>)}
      </div></div>
      {permit('invites') && <button className="invite btn secondary" onClick={invite}><UserRoundPlus/>
        Convidar amigos</button>}
      <div className="account">
        <button className="person" aria-label="Editar perfil" onClick={()=>open('profile')}><Avatar user={me} online={connected} size={38}/>
          <span className="names"><b>{me.name}</b><small>{me.bio || 'Na resenha'}</small></span><Settings className="account-gear" aria-hidden="true"/></button>
      </div>
    </aside>
    <div className="content">
      <header className="top">
        <Icon className="nav-toggle" label="Abrir canais" onClick={()=>{showRoster(false);showNav(true)}}><Menu/></Icon>
        <div className="top-channel"><b>{viewingCall?<Volume2/>:channel.eras?<ImageIcon/>:channel.direct?<MessageCircle/>:<Hash/>}
          <span>{viewingCall?callName:channel.eras?'ERAs':channel.name}</span></b>
          {!viewingCall && channel.direct && directPin(channel)}
          {!viewingCall && channel.direct && people[channel.peer] &&
            <DirectFriendActions key={channel.id} user={people[channel.peer]} social={social} changed={setSocial}/>}
        </div>
        <div className="right">
          {!viewingCall && <label className="finder"><Search/><input value={search} maxLength={100} type="search" placeholder="Buscar" aria-label="Buscar no canal" onChange={e=>query(e.target.value)}/></label>}
          <ThemeToggle theme={theme} onToggle={toggleTheme}/><UpdateButton/>
          {!viewingCall && <Icon label={roster?'Ocultar membros':'Mostrar membros'} aria-pressed={roster} className={roster?'selected':''} onClick={()=>showRoster(!roster)}><Users/>{celebrants.length>0 && <Cake className="roster-birthday" role="img" aria-label="Há aniversariantes hoje"/>}</Icon>}
        </div>
      </header>
      {celebrants.length>0 && <BirthdayBanner celebrants={celebrants} open={()=>open('birthday')}/>}
      {!connected && <div className="reconnect"><WifiOff/>Reconectando ao servidor…</div>}
      <div className="text-view" hidden={viewingCall}>
        <Chat key={channel.id} channel={channel} people={people} me={me} search={search} reset={()=>query('')}
          online={connected} active={!viewingCall} receive={receive} send={send} invite={invite} firstVoice={channels.find(c=>c.kind==='voice')}
          call={call} openCall={openCall} report={report} onUser={onUser} permit={permit}/>
      </div>
      <CallPanel call={call} people={people} celebrating={celebrating} soundCues={soundCues}
        canManageSounds={permit('soundboard')} visible={viewingCall} onShow={()=>showVoice(true)}/>
    </div>
    {roster && !viewingCall && <aside className="members">
      <div className="member-head"><b>Membros</b><span>{onlineMembers.length}</span>
        <button type="button" className="btn secondary show-member-directory" onClick={()=>open('member-directory')}>Mostrar membros</button>
        <Icon label="Fechar membros" onClick={()=>showRoster(false)}><X/></Icon></div>
      <div className="inside">
        {onlineMembers.length>0 && <div><div className="heading">Online — {onlineMembers.length}</div>
          {onlineMembers.map(user=>profileButton(user,true))}</div>}
      </div>
      <div className="member-social">
        <button type="button" className="channel friends-button" onClick={()=>open('friends')}><Users/><span>Amigos</span>
          {incoming>0 && <small aria-label={incoming+' solicitações recebidas'}>{incoming}</small>}</button>
        {visibleDirect.length>0 && <section className="member-conversations" aria-label="Conversas diretas">
          <div className="heading">Conversas diretas</div>
          {visibleDirect.map(c=><div className="channel-row" key={c.id}>
            <button type="button" className={'channel direct-channel '+(current===c.id?'active':'')}
            onClick={()=>selectDirect(c.id)}><Avatar user={people[c.peer]} size={22} online={!!status[c.peer]}/>
            <span>{people[c.peer]?.name || c.name}</span>
            {mentions.includes(c.id)?<small className="mention-mark" aria-label="Você foi mencionado">@</small>:!!c.unread && <i role="img" aria-label="Mensagem não lida"/>}
            </button>
            {directPin(c)}
          </div>)}
        </section>}
      </div>
      {permit('viewServerLog') && <div className="member-footer">
        <button type="button" className="channel" onClick={()=>open('server-log')}>
          <ServerLog.Icon/><span>Log do servidor</span>
        </button>
      </div>}
    </aside>}
    {deleting && <Modal title={deleting.kind==='text'?'Excluir canal de texto?':'Excluir sala de voz?'} close={()=>{if(!deletingBusy)setDeleting(null)}}>
      <p>{deleting.kind==='text'?'O canal #'+deleting.name+' e todas as mensagens dele serão excluídos permanentemente.':'A sala '+deleting.name+' será excluída e os participantes serão desconectados.'}</p>
      {deleteError && <p className="error" role="alert">{deleteError}</p>}
      <div className="row"><button className="btn secondary" disabled={deletingBusy} onClick={()=>setDeleting(null)}>Cancelar</button>
        <button className="btn remove" disabled={deletingBusy} onClick={removeChannel}>Excluir</button></div>
    </Modal>}
    {modal==='events' && <Events today={birthdayDay} revision={eventRevision} people={people} member={me.id} close={close} report={report}/>}
    {modal==='server-log' && permit('viewServerLog') && <ServerLog close={close}/>}
    {modal==='birthday' && celebrants.length>0 && <BirthdayParty celebrants={celebrants} close={close}
      celebrate={()=>{
        close()
        if(!window.matchMedia('(prefers-reduced-motion: reduce)').matches)setConfetti(value=>value+1)
      }}/>}
    {confetti>0 && <BirthdayConfetti key={confetti} finish={setConfetti}/>}
    {modal==='friends' && <Friends social={social} people={people} status={status} changed={setSocial} close={close} openDirect={openDirect}/>}
    {modal==='member-directory' && <Modal title="Membros da comunidade" close={close} cls="member-directory">
      <div className="stack">
        {[[onlineMembers,'Online',true],[offlineMembers,'Offline',false]].map(([list,label,active])=>list.length>0 &&
          <section key={label} aria-label={label}>
            <div className="heading">{label} — {list.length}</div>
            {list.map(user=>profileButton(user,active))}
          </section>)}
      </div>
    </Modal>}
    {editingChannel && <NewChannel kind={editingChannel.kind} existing={editingChannel} close={()=>setEditingChannel(null)}/>}
    {modal==='profile' && <Profile user={me} call={call} updated={u=>setMembers(old=>upsert(old,u))} report={report} logout={logout} close={close}
      theme={theme} selectTheme={selectTheme}
      serverSettings={(me.owner || permit('renameServer')) && <CommunitySettings title={community.title} roles={community.roles}
        members={members} updateMember={updated=>setMembers(old=>upsert(old,updated))} owner={!!me.owner} canRename={permit('renameServer')}/>}/>}
    {modal==='invite' && <Invite close={close} local={state.local}/>}
    {modal==='member' && details && <Modal title="Perfil" close={close} cls="detail">
      <Avatar user={details} size={128} online={!!status[detail]}/>
      <h2>{details.name}</h2><small>{roleName(details,community.roles)}</small><p>{details.bio || (status[detail]?'Online':'Offline')}</p>
      <FriendRequest key={details.id} user={details} social={social} changed={setSocial}/>
    </Modal>}
    {modal==='member-audio' && details && <Modal title={'Áudio de '+details.name} close={close} cls="member-audio">
      <PeerAudio call={call} id={details.id} name={details.name}/>
      <FriendRequest key={details.id} user={details} social={social} changed={setSocial}/>
    </Modal>}
    {['text','voice'].includes(modal) && <NewChannel close={close} kind={modal} change={change}/>}
    <NewYear member={state.me}/>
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
  const [audioApps,setAudioApps]=useState(null)
  const [selectedApps,setSelectedApps]=useState(null)
  const [tab,setTab]=useState('screen')
  const [switching,setSwitching]=useState(false)
  useEffect(()=>window.brasa?.onScreenChoice((options,current)=>{
    setWithAudio(!!current?.withAudio);setSwitching(!!current?.switching);setTab('screen');setScreens(options)
    setAudioApps(current?.audioApps?.map(({pid,label})=>({id:pid,label})) ?? null)
    setSelectedApps(current?.audioPids?.filter(pid=>current.audioApps?.some(app=>app.pid===pid)) ?? null)
  }),[])
  if(!screens)return null
  function choose(id) {
    window.brasa.chooseScreen(id,withAudio,selectedApps)
    setScreens(null)
  }
  const audioReady=!withAudio || selectedApps===null || selectedApps.length>0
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
  return <Modal title={switching?'Trocar tela transmitida':'Compartilhar tela'} close={()=>choose(null)} cls="screen-choice" header={tabs}>
    {screens.some(screen=>screen.canAudio) && <label className="screen-audio-choice">
      <input type="checkbox" aria-label="Incluir áudio do computador" checked={withAudio} onChange={event=>setWithAudio(event.target.checked)}/>
      <span><b>Incluir áudio do computador</b><small>Você continua ouvindo a call. O som do Resenhax fica fora da live.</small></span>
    </label>}
    {withAudio && audioApps && <ScreenAudioApps apps={audioApps} selected={selectedApps} change={setSelectedApps}/>}
    {!audioReady && <small>Marque pelo menos um aplicativo ou desative o áudio para continuar.</small>}
    {['screen','window'].map(kind=>{
      const options=screens.filter(screen=>screen.id.startsWith(kind+':'))
      const SourceIcon=kind==='screen'?Monitor:AppWindow
      return <section className="source-group" role="tabpanel" id={'source-panel-'+kind}
        aria-labelledby={'source-tab-'+kind} hidden={tab!==kind} key={kind}>
        {options.length ? <div className="screen-options">
          {options.map(screen=><button className="btn secondary" key={screen.id} disabled={!audioReady} onClick={()=>choose(screen.id)}>{screen.thumbnail?<img className="screen-thumb" src={screen.thumbnail} alt=""/>:<SourceIcon/>}{screen.label}</button>)}
        </div> : <small>{kind==='screen'?'Nenhum monitor disponível.':'Nenhuma janela disponível.'}</small>}
      </section>
    })}
    <button className="btn ghost" onClick={()=>choose(null)}>Cancelar</button>
  </Modal>
}

function App() {
  useEffect(installUiSounds,[])
  const [state,set]=useState(null)
  const [theme,toggleTheme,selectTheme]=useTheme()
  async function refresh() {
    try {
      const next=await api('state')
      if(next.me && !next.local && !next.vpnAdmission)localStorage.setItem('resenhax-resume','yes')
      set(next)
    } catch(e){set({error:e.message})}
  }
  useEffect(()=>{
    refresh()
    window.addEventListener('signed-out',refresh)
    return ()=>window.removeEventListener('signed-out',refresh)
  },[])
  if(!state || state.error)return <><AeroBackdrop/><main className="loading"><Brand/>{state?.error && <><p>{state.error}</p><button className="btn secondary" onClick={refresh}>Reconectar</button></>}</main></>
  if(state.me && state.birthdays?.required)return <><AeroBackdrop/><BirthdaySetup saved={birthdays=>set(current=>({...current,birthdays}))}/></>
  return <><AeroBackdrop/><Confirmation/><ScreenChoice/>{state.me ? <Room key={state.me} state={state} refresh={refresh} theme={theme} toggleTheme={toggleTheme} selectTheme={selectTheme}/> : <Login state={state} refresh={refresh} theme={theme} toggleTheme={toggleTheme}/>}</>
}
createRoot(document.getElementById('root')).render(<App/>)

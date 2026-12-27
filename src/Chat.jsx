import React, { useEffect, useState, useRef, useLayoutEffect, useMemo, lazy, Suspense } from 'react'
import { X, SendHorizontal, SmilePlus, Reply, Pencil, Trash2, UserRoundPlus, Volume2, Check, Smile, Sticker, ChevronDown, ImagePlus, ChartColumn, Copy, Plus, FileText, Download, Music2, ExternalLink, Pin, Mic } from 'lucide-react'
import { Avatar, api, Icon, Modal, upsert } from './common'
import { Stickers } from './Stickers'
import { VoiceNote } from './VoiceNote'
import {messageTokens} from './message-text'
import { attachmentExtensions,maxAttachmentBytes,validAttachmentName } from '../server/attachments.mjs'

const EmojiPicker=lazy(()=>import('./EmojiPicker'))
const fileSize=new Intl.NumberFormat('pt-BR',{maximumFractionDigits:1})
const imageTypes='image/png,image/jpeg,image/webp,image/gif'
const documentTypes=attachmentExtensions.map(extension=>'.'+extension).join(',')

const dateTime = new Intl.DateTimeFormat('pt-BR',{year:'numeric',month:'numeric',day:'numeric',hour:'numeric',minute:'numeric',second:'numeric'})
const time = new Intl.DateTimeFormat('pt-BR',{hour:'2-digit',minute:'2-digit'})
const day = new Intl.DateTimeFormat('pt-BR')
const longDate = new Intl.DateTimeFormat('pt-BR',{day:'numeric',month:'long',year:'numeric'})

function Clock({ts}) {
  return <time dateTime={new Date(ts).toISOString()} title={dateTime.format(ts)}>
    {time.format(ts)}
  </time>
}
function Spoiler({children}) {
  const [shown,setShown]=useState(false)
  return <button type="button" className="spoiler" aria-expanded={shown} onClick={()=>setShown(!shown)}>
    {shown?children:'Mostrar spoiler'}
  </button>
}
function textParts(text) {
  return messageTokens(text).map(({kind,value},key)=>{
    switch(kind) {
      case 'link': return <a href={value} target="_blank" rel="noopener noreferrer" key={key}>{value}</a>
      case 'code': return <code key={key}>{value}</code>
      case 'bold': return <strong key={key}>{value}</strong>
      case 'strike': return <s key={key}>{value}</s>
      case 'italic': return <em key={key}>{value}</em>
      case 'spoiler': return <Spoiler key={key}>{value}</Spoiler>
      case 'mention': return <span className="chat-mention" key={key}>@{value}</span>
      default: return value
    }
  })
}
async function clipboardPng(id) {
  const response=await fetch('/api/images/'+id)
  if(!response.ok)throw Error('Imagem indisponível')
  const bitmap=await createImageBitmap(await response.blob())
  try {
    const canvas=document.createElement('canvas')
    canvas.width=bitmap.width
    canvas.height=bitmap.height
    canvas.getContext('2d').drawImage(bitmap,0,0)
    return await new Promise((resolve,reject)=>canvas.toBlob(blob=>{
      if(blob)resolve(blob)
      else reject(Error('Imagem inválida'))
    },'image/png'))
  } finally {bitmap.close()}
}
function Message({msg,me,person,people,answer,short,reply,report,onUser,channel}) {
  const [mode,setMode] = useState(null)
  const [draft,write] = useState(msg.text)
  const mine = me.id === msg.author
  const close = ()=>setMode(null)
  async function change(path,opts={}) {
    try { await api(path,{id:msg.id,...opts}); close() } catch(e) { report(e.message) }
  }
  async function copyImage() {
    try {
      if(!navigator.clipboard?.write || !window.ClipboardItem)throw Error('Área de transferência indisponível')
      await navigator.clipboard.write([new ClipboardItem({'image/png':clipboardPng(msg.id)})])
      report('Imagem copiada.')
    } catch {report('Não foi possível copiar a imagem.')}
  }
  const groups = Object.groupBy(msg.reacts, r=>r.emoji)
  return <article className={'message ' + (short?'short ':'') + (mode?'selected':'')}>
    {answer && <div className="quote"><Reply/><b>@{people[answer.author]?.name}</b><span>{answer.text}</span></div>}
    <div className="line">
      {short ? <Clock ts={msg.sent}/> : <button className="face" onClick={()=>person && onUser(person)}>
        {person?.username==='resenhax-music-bot'?<span className="music-avatar"><Music2/></span>:<Avatar user={person}/>}
      </button>}
      <div className="bubble">
        {!short && <div className="meta"><button onClick={()=>person && onUser(person)}>{person?.name}</button><Clock ts={msg.sent}/></div>}
        {!!msg.pinned && <small className="chat-pinned-label"><Pin/> Fixada</small>}
        {msg.voiceNote ? <audio className="voice-note-player" controls preload="metadata" src={'/api/voice-notes/'+msg.id} aria-label="Mensagem de voz"/> : msg.attachment ? <a className="chat-attachment" href={'/api/attachments/'+msg.id} download={msg.attachment.name}>
          <FileText/><span><b>{msg.attachment.name}</b><small>{msg.attachment.size<1024
            ?msg.attachment.size+' B':msg.attachment.size<1024*1024
              ?fileSize.format(msg.attachment.size/1024)+' KB':fileSize.format(msg.attachment.size/1024/1024)+' MB'}</small></span>
          <Download aria-hidden="true"/>
        </a> : msg.image ? <img className="chat-image" src={'/api/images/'+msg.id} alt="Imagem enviada" loading="lazy"/> : msg.poll ? <div className="poll">
          <b>{msg.text}</b>
          {msg.poll.map(option=><button key={option.id} className={option.voters.includes(me.id)?'voted':''} onClick={()=>change('poll/vote',{option:option.id})}>
            <span>{option.label}</span><small>{option.voters.length} {option.voters.length===1?'voto':'votos'}</small>
          </button>)}
        </div> : msg.sticker ? <img className="chat-sticker" src={'/api/stickers/'+msg.sticker} alt="Figurinha"/> : mode==='edit' ? <form className="editing" onSubmit={e=>{e.preventDefault();change('edit',{text:draft})}}>
          <input autoFocus aria-label="Editar mensagem" required maxLength="2000" value={draft} onChange={e=>write(e.target.value)} onKeyDown={e=>{if(e.key==='Escape')close()}}/>
          <Icon label="Cancelar edição" onClick={close}><X/></Icon><Icon label="Salvar edição" type="submit"><Check/></Icon>
        </form> : <div className="msg-text">{textParts(msg.text)}{!!msg.edited && <small> (editada)</small>}</div>}
        {!!msg.reacts.length && <div className="reacts">{Object.entries(groups).map(([emoji,rows])=>
          <button key={emoji} className={rows.some(r=>r.user===me.id)?'on':''} title={rows.map(r=>people[r.user]?.name).join(', ')}
            onClick={()=>change('react',{emoji})}>{emoji} <small>{rows.length}</small></button>)}</div>}
      </div>
    </div>
    {mode!=='edit' && (!channel.direct || !!channel.writable || mine) && <div className="tools">
      {msg.image && <Icon label="Copiar imagem" onClick={copyImage}><Copy/></Icon>}
      <>{msg.sticker && <Icon label="Salvar figurinha" onClick={async()=>{try{await api('stickers/copy',{id:msg.sticker});report('Figurinha salva.')}catch(e){report(e.message)}}}><Sticker/></Icon>}</>{(!channel.direct || !!channel.writable) && <>
        <Icon label="Reagir" onClick={()=>setMode('react')}><SmilePlus/></Icon>
        <Icon label="Responder" onClick={()=>reply(msg)}><Reply/></Icon>
        {(channel.direct || me.owner) && <Icon label={msg.pinned?'Desafixar':'Fixar mensagem'} onClick={()=>change('pins',{pinned:!msg.pinned})}><Pin/></Icon>}
      </>}
      {(!channel.direct || !!channel.writable) && mine && !msg.sticker && !msg.image && !msg.poll && !msg.attachment && !msg.voiceNote && <Icon label="Editar" onClick={()=>{write(msg.text);setMode('edit')}}><Pencil/></Icon>}
      {(mine || (!channel.direct && !!me.owner)) && <Icon label="Excluir" className="danger" onClick={()=>setMode('delete')}><Trash2/></Icon>}
    </div>}
    {mode==='react' && <Suspense fallback={null}><EmojiPicker title="Reagir à mensagem" close={close} choose={emoji=>change('react',{emoji})}/></Suspense>}
    {mode==='delete' && <Modal title="Excluir mensagem?" close={close}>
      <p className="sample">{msg.text}</p>
      <div className="row"><button className="btn secondary" onClick={close}>Cancelar</button>
        <button className="btn remove" onClick={()=>change('delete')}>Excluir mensagem</button></div>
    </Modal>}
  </article>
}

function Welcome({channel, me, invite, firstVoice, call, openCall}) {
  return <div className="welcome">
    <h2>{channel.direct?'Conversa com '+channel.name:'Boas-vindas ao #'+channel.name+'!'}</h2>
    <p>{channel.direct?'Aqui começa a conversa privada.':'Escreva a primeira mensagem ou entre em uma sala de voz.'}</p>
    {!channel.direct && <div className="welcome-actions">
      {!!me.owner && <button className="btn primary" onClick={invite}><UserRoundPlus/>Convidar amigos</button>}
      {!call.channel && firstVoice && <button className="btn secondary" onClick={()=>openCall(firstVoice)}><Volume2/>Entrar na {firstVoice.name}</button>}
    </div>}
  </div>
}
const dateKey = ts => day.format(ts)
function dateLabel(ts) {
  if (dateKey(ts)===dateKey(Date.now())) return 'Hoje'
  const yesterday = new Date(); yesterday.setDate(yesterday.getDate()-1)
  if (dateKey(ts)===dateKey(yesterday)) return 'Ontem'
  return longDate.format(ts)
}

function ComposerDrawer({actions}) {
  const [hover,setHover]=useState(false)
  const [pinned,setPinned]=useState(false)
  const root=useRef(null), trigger=useRef(null)
  const visible=hover || pinned
  function close(){
    setHover(false)
    setPinned(false)
  }
  useEffect(()=>{
    if(!visible)return
    const outside=event=>{if(!root.current?.contains(event.target))close()}
    document.addEventListener('pointerdown',outside)
    return ()=>document.removeEventListener('pointerdown',outside)
  },[visible])
  return <div ref={root} className="composer-drawer"
    onPointerEnter={event=>{if(event.pointerType==='mouse')setHover(true)}}
    onPointerLeave={()=>setHover(false)}
    onBlur={event=>{if(!event.currentTarget.contains(event.relatedTarget))close()}}
    onKeyDown={event=>{
      if(event.key==='Escape' && visible){event.stopPropagation();close();trigger.current?.focus()}
    }}>
    <button ref={trigger} type="button" className="icon" aria-label="Opções da mensagem" title="Opções da mensagem"
      aria-expanded={visible} onClick={()=>{if(pinned)close();else setPinned(true)}}><Plus/></button>
    {visible && <div className="composer-options" aria-label="Opções da mensagem">
      {actions.map(({label,icon:Option,action,disabled})=><button key={label} type="button" className="btn secondary"
        disabled={disabled} onClick={()=>{close();action()}}><Option/><span>{label}</span></button>)}
    </div>}
  </div>
}

function MusicQueue({queue,report,room}) {
  return <section className="music-queue" aria-label="Fila do DJ Resenhax">
    <span className="music-avatar" aria-hidden="true"><Music2/></span>
    <div>
      <b>DJ Resenhax</b>
      <small>Cole um link do YouTube neste canal. Use <strong>@DJ próxima</strong> para avançar.</small>
      {queue.length>0 && <details>
        <summary>Fila · {queue.length} {queue.length===1?'item':'itens'}</summary>
        <ol>{queue.map(item=><li key={item.id}>
          <a href={item.url} target="_blank" rel="noopener noreferrer">{item.kind} · Abrir no YouTube <ExternalLink size={13}/></a>
          {item.kind==='Vídeo' && window.brasa?.youtubePlayer && <button type="button" className="btn secondary youtube-open" onClick={async()=>{
            try{await window.brasa.youtubePlayer(item.url)}catch{report('Não foi possível abrir o player do YouTube.')}
          }}>Ver no Resenhax</button>}
          {room && item.kind==='Vídeo' && window.brasa?.youtubeRoom && <button type="button" className="btn secondary"
            onClick={()=>window.dispatchEvent(new CustomEvent('resenhax-dj-panel',{detail:{room,panel:'youtube',url:item.url}}))}>
            Adicionar ao DJ da call
          </button>}
        </li>)}</ol>
      </details>}
    </div>
  </section>
}

export function Chat({channel, me, people, search, reset, online, send, receive, report, onUser, ...opts}) {
  const [messages,show] = useState([])
  const [loading,wait] = useState(true)
  const [more,loadMore] = useState(false)
  const [draft,write] = useState('')
  const [target,reply] = useState(null)
  const [picker,pick] = useState(false)
  const [stickers,showStickers] = useState(false)
  const [poll,showPoll] = useState(false)
  const [voiceNote,showVoiceNote]=useState(false)
  const [pollError,setPollError] = useState('')
  const [typing,setTyping] = useState(null)
  const [below,newBelow] = useState(false)
  const [busy,setBusy] = useState(false)
  const [attachment,setAttachment] = useState(null)
  const [preview,setPreview] = useState('')
  const [music,setMusic]=useState([])
  const [pinList,showPins]=useState(false)
  const [pins,setPins]=useState([])
  const [pinVersion,refreshPins]=useState(0)
  const [dragging,setDragging]=useState(false)
  const dragDepth=useRef(0)
  const [mention,setMention]=useState(null)
  const canWrite=!channel.direct || !!channel.writable
  const mentionChoices=mention && Object.values(people)
    .filter(person=>person.id!==me.id && person.username!=='resenhax-music-bot' &&
      (!channel.direct || person.id===channel.peer) &&
      person.name.toLocaleLowerCase().includes(mention.query.toLocaleLowerCase()))
    .slice(0,6)
  const upload = useRef(), uploadKind=useRef('image')
  const scroller = useRef(), area = useRef(), lastType = useRef(0), scroll = useRef('end')
  const q = search.trim()
  const path = 'messages?channel=' + channel.id + '&q=' + encodeURIComponent(q)
  const last = () => {
    if (scroller.current) scroller.current.scrollTop = scroller.current.scrollHeight
    newBelow(false)
  }
  useEffect(()=>{
    if(!pinList)return
    let active=true
    api('pins?channel='+channel.id).then(rows=>{if(active)setPins(rows)}).catch(e=>{if(active)report(e.message)})
    return ()=>{active=false}
  },[pinList,pinVersion,channel.id,online,report])
  useEffect(() => {
    let active = true, timer
    wait(true)
    const changes = []
    let ready = false
    let musicChanged=false
    const update = action => {
      if (!ready) changes.push(action)
      else show(action)
    }
    const start = setTimeout(async()=>{
      try {
        const rows = await api(path)
        if (!active) return
        loadMore(rows.length===60)
        scroll.current='end'
        show(changes.reduce((list,change)=>change(list),rows))
      } catch(e) { if(active) report(e.message) }
      finally { ready=true; if(active) wait(false) }
    },q?220:0)
    if(channel.music)api('music').then(queue=>{if(active && !musicChanged)setMusic(queue)}).catch(()=>{})
    receive.current = event => {
      if(channel.music && event.type==='music'){musicChanged=true;setMusic(event.queue)}
      const m = event.message
      if (event.type==='message' && m.channel===channel.id) {
        const node = scroller.current
        if (event.fresh && (m.author===me.id || !node || node.scrollHeight-node.scrollTop-node.clientHeight<80)) scroll.current='end'
        else if (event.fresh && !q) newBelow(true)
        if (q && !m.text.toLowerCase().includes(q.toLowerCase())) update(list=>list.filter(x=>x.id!==m.id))
        else update(list=>upsert(list,m).sort((a,b)=>a.id-b.id))
        if(event.fresh)setTyping(t=>t===m.author?null:t)
        else refreshPins(v=>v+1)
      }
      if (event.type==='remove' && event.channel===channel.id) {
        update(list=>list.filter(x=>x.id!==event.id)); reply(r=>r?.id===event.id?null:r)
        refreshPins(v=>v+1)
      }
      if (event.type==='typing' && event.channel===channel.id && event.user!==me.id) {
        setTyping(event.user)
        clearTimeout(timer)
        timer=setTimeout(()=>setTyping(null),3000)
      }
    }
    return ()=>{ active=false; receive.current=null; clearTimeout(timer); clearTimeout(start); setTyping(null) }
  },[path,online,channel.music])
  useLayoutEffect(()=>{
    if (loading) return
    if (scroll.current==='end') last()
    else if (scroll.current) scroller.current.scrollTop=scroller.current.scrollHeight-scroll.current
    scroll.current=null
  },[messages,loading])
  async function older() {
    try {
      const result=await api(path+'&before='+messages[0].id)
      scroll.current=scroller.current.scrollHeight-scroller.current.scrollTop
      show(old=>[...result,...old]); loadMore(result.length===60)
    } catch(e){report(e.message)}
  }
  async function submit(e) {
    e?.preventDefault()
    if (busy || !online || !canWrite) return
    if (attachment) return sendFile(attachment.file,attachment.kind)
    if (!draft.trim()) return
    setBusy(true)
    try {
      if(/^\/dj(?:\s|$)/iu.test(draft.trim())) {
        const room=opts.call?.channel?.id
        if(!room || !opts.call.room)throw Error('Entre em uma sala de voz para usar o DJ.')
        const word=draft.trim().toLocaleLowerCase()
        if(word==='/dj' || word==='/dj ajuda' || word==='/dj fila') {
          window.dispatchEvent(new CustomEvent('resenhax-dj-panel',{detail:{room,panel:word==='/dj fila'?'queue':'help'}}))
        } else await api('call-dj?room='+room,{command:draft.trim()})
        write('');pick(false);setMention(null)
        return
      }
      const message=await api('message',{channel:channel.id,text:draft,reply:target?.id})
      scroll.current='end'
      show(prev=>upsert(prev,message))
      write(''); reply(null); pick(false); setMention(null)
      area.current?.focus()
    } catch(e) {report(e.message)} finally {setBusy(false)}
  }
  function validImage(file) {
    if(!imageTypes.split(',').includes(file.type) || file.size>4*1024*1024) {
      report('Escolha uma imagem ou GIF de até 4 MB.')
      return false
    }
    return true
  }
  useEffect(()=>{
    if(attachment?.kind!=='image'){setPreview('');return}
    const url=URL.createObjectURL(attachment.file)
    setPreview(url)
    return ()=>URL.revokeObjectURL(url)
  },[attachment])
  function pasteImage(event) {
    const file=Array.from(event.clipboardData.files).find(item=>item.type.startsWith('image/'))
    if(!file)return
    event.preventDefault()
    stageFile(file,'image')
  }
  function updateMention(input) {
    const until=input.value.slice(0,input.selectionStart)
    const match=until.match(/(?:^|\s)@([\p{L}\p{N}\p{M}_.-]*)$/u)
    setMention(match?{start:until.length-match[1].length-1,end:until.length,query:match[1]}:null)
  }
  function insertMention(person) {
    const name=person.name.replaceAll('"','')
    const value=/^[\p{L}\p{N}\p{M}_.-]+$/u.test(name)?'@'+name:'@"'+name+'"'
    if(draft.length-(mention.end-mention.start)+value.length+1>2000)return
    write(draft.slice(0,mention.start)+value+' '+draft.slice(mention.end))
    const cursor=mention.start+value.length+1
    setMention(null)
    requestAnimationFrame(()=>{
      area.current?.focus()
      area.current?.setSelectionRange(cursor,cursor)
    })
  }
  function chooseFile(kind) {
    uploadKind.current=kind
    upload.current.accept=kind==='image'?imageTypes:documentTypes
    upload.current.click()
  }
  function stageFile(file,kind) {
    if(!file || busy || !online || !canWrite)return
    const image=kind==='image'
    if(image && !validImage(file))return
    if(!image && (!file.size || file.size>maxAttachmentBytes || !validAttachmentName(file.name))){
      report('Escolha um documento ou arquivo compactado de até 10 MB.')
      return
    }
    setAttachment({file,kind})
    area.current?.focus()
  }
  async function sendFile(file,kind) {
    if(busy || !online || !canWrite)return
    const image=kind==='image'
    setBusy(true)
    try {
      const data=await new Promise((resolve,reject)=>{
        const reader=new FileReader()
        reader.onload=()=>resolve(reader.result)
        reader.onerror=()=>reject(new Error('Não foi possível ler o arquivo.'))
        reader.readAsDataURL(file)
      })
      const message=await api(image?'image/send':'attachment/send',image
        ?{channel:channel.id,image:data}
        :{channel:channel.id,name:file.name,data:data.slice(data.indexOf(',')+1)})
      scroll.current='end'
      show(previous=>upsert(previous,message))
      setAttachment(null)
      area.current?.focus()
    } catch(e) {report(e.message)} finally {setBusy(false)}
  }
  async function sendVoiceNote(blob) {
    const data=await new Promise((resolve,reject)=>{
      const reader=new FileReader()
      reader.onload=()=>resolve(reader.result.slice(reader.result.indexOf(',')+1))
      reader.onerror=()=>reject(Error('Não foi possível ler a gravação.'))
      reader.readAsDataURL(blob)
    })
    const message=await api('voice-notes/send',{channel:channel.id,data})
    scroll.current='end'
    show(old=>upsert(old,message))
  }
  async function createPoll(event) {
    event.preventDefault()
    if(busy || !online)return
    const form=new FormData(event.currentTarget)
    setBusy(true);setPollError('')
    try {
      const message=await api('poll/create',{channel:channel.id,title:form.get('title'),options:form.getAll('option').map(value=>value.trim()).filter(Boolean)})
      scroll.current='end';show(previous=>upsert(previous,message));showPoll(false)
    } catch(e) {setPollError(e.message)} finally {setBusy(false)}
  }
  async function sendSticker(sticker) {
    const message=await api('message',{channel:channel.id,sticker,reply:target?.id})
    scroll.current='end'
    show(prev=>upsert(prev,message))
    reply(null)
  }
  useLayoutEffect(()=>{
    if (area.current) {
      area.current.style.height='24px'
      area.current.style.height=Math.min(area.current.scrollHeight,120)+'px'
    }
  },[draft,q])
  const byId = useMemo(()=>Object.fromEntries(messages.map(m=>[m.id,m])),[messages])
  return <div className="chat"
    onDragEnter={event=>{
      if(!event.dataTransfer.types.includes('Files'))return
      event.preventDefault()
      if(canWrite && online && !q && ++dragDepth.current===1)setDragging(true)
    }}
    onDragOver={event=>{
      if(event.dataTransfer.types.includes('Files')){event.preventDefault();event.dataTransfer.dropEffect=canWrite && online && !q?'copy':'none'}
    }}
    onDragLeave={()=>{if(dragDepth.current>0 && --dragDepth.current===0)setDragging(false)}}
    onDrop={event=>{
      event.preventDefault()
      dragDepth.current=0;setDragging(false)
      if(q || !event.dataTransfer.files.length)return
      if(event.dataTransfer.files.length>1){report('Arraste um arquivo por vez.');return}
      const file=event.dataTransfer.files[0]
      stageFile(file,file.type.startsWith('image/')?'image':'document')
    }}>
    {dragging && <div className="chat-drop" role="status">Solte a imagem ou documento para revisar</div>}
    <div className="chat-actions"><button type="button" className="btn secondary" onClick={()=>showPins(true)}><Pin/>Fixadas</button></div>
    {pinList && <Modal title="Mensagens fixadas" close={()=>showPins(false)} cls="friends-dialog">
      {pins.length===0 && <p className="quiet">Nenhuma mensagem fixada.</p>}
      <ul className="pin-list">{pins.map(message=><li key={message.id}>
        <b>{people[message.author]?.name}</b> <Clock ts={message.sent}/>
        {message.voiceNote?<audio className="voice-note-player" controls preload="none" src={'/api/voice-notes/'+message.id} aria-label="Mensagem de voz fixada"/>:
          message.image?<img className="chat-image" src={'/api/images/'+message.id} alt="Imagem fixada"/>:
          message.sticker?<img className="chat-sticker" src={'/api/stickers/'+message.sticker} alt="Figurinha fixada"/>:
          message.attachment?<a href={'/api/attachments/'+message.id} download={message.attachment.name}>{message.attachment.name}</a>:
          <div className="msg-text">{textParts(message.text)}</div>}
        {canWrite && (channel.direct || me.owner) && <button className="btn secondary" onClick={async()=>{
          try{await api('pins',{id:message.id,pinned:false});refreshPins(v=>v+1)}catch(e){report(e.message)}
        }}>Desafixar</button>}
      </li>)}</ul>
    </Modal>}
    {channel.music && !q && <MusicQueue queue={music} report={report} room={opts.call?.room && opts.call.channel?.id}/>}
    {q && <div className="filter">Busca em {channel.direct?channel.name:'#'+channel.name}<button onClick={reset}>Limpar busca <X/></button></div>}
    <div className="scroller" ref={scroller} onScroll={e=>{const n=e.target;if(n.scrollHeight-n.scrollTop-n.clientHeight<60)newBelow(false)}}>
      {loading ? <p className="quiet">Carregando…</p> : !messages.length ?
        (q?<p className="quiet">Nenhuma mensagem encontrada.</p>:<Welcome channel={channel} me={me} {...opts}/>) :
        <div className="history">
          {more && <button className="older" onClick={older}>Carregar anteriores</button>}
          {messages.map((m,i)=>{
            const prev=messages[i-1]
            const date=!prev || dateKey(prev.sent)!==dateKey(m.sent)
            return <React.Fragment key={m.id}>
              {date && <div className="date">{dateLabel(m.sent)}</div>}
              <Message msg={m} me={me} channel={channel} people={people} person={people[m.author]} answer={byId[m.reply]} report={report}
                short={!q && !date && !m.reply && prev.author===m.author && m.sent-prev.sent<180000}
                reply={m=>{reply(m);reset();area.current?.focus()}} onUser={onUser}/>
            </React.Fragment>
          })}
        </div>}
    </div>
    {below && <button className="jump" onClick={last}>Novas mensagens <ChevronDown/></button>}
    {!q && !canWrite && <p className="quiet">Conversa disponível para leitura. Uma amizade ativa permite enviar novas mensagens.</p>}
    {!q && canWrite && <div className="write">
      {attachment && <div className="paste-preview" role="group" aria-label="Confirmar anexo">
        {preview?<img src={preview} alt="Prévia da imagem"/>:attachment.kind==='document' && <FileText aria-hidden="true"/>}
        <div><b title={attachment.file.name}>{attachment.file.name}</b> <small>Enter para confirmar</small><div className="row">
          <button className="btn secondary" disabled={busy} onClick={()=>setAttachment(null)}>Remover anexo</button>
          <button className="btn primary" disabled={busy || !online} onClick={()=>submit()}>Confirmar envio</button>
        </div></div>
      </div>}
      {target && <div className="replying">Respondendo a {people[target.author]?.name}<span>{target.text}</span><Icon label="Cancelar resposta" onClick={()=>reply(null)}><X/></Icon></div>}
      {!!mentionChoices?.length && <div className="mention-options" aria-label="Sugestões de menção">
        {mentionChoices.map(person=><button type="button" key={person.id} className="btn secondary" aria-label={'Mencionar '+person.name}
          onMouseDown={e=>e.preventDefault()} onClick={()=>insertMention(person)}><Avatar user={person} size={22}/>{person.name}</button>)}
      </div>}
      <form className="composer" onSubmit={submit}>
        <ComposerDrawer actions={[
          {label:'Inserir emoji',icon:Smile,action:()=>pick(true)},
          {label:'Enviar imagem ou GIF',icon:ImagePlus,action:()=>chooseFile('image'),disabled:!online || busy},
          {label:'Criar enquete',icon:ChartColumn,action:()=>{setPollError('');showPoll(true)},disabled:!online || busy},
          {label:'Gravar áudio',icon:Mic,action:()=>showVoiceNote(true),disabled:!online || busy},
          {label:'Enviar documento',icon:FileText,action:()=>chooseFile('document'),disabled:!online || busy},
          {label:'Figurinhas',icon:Sticker,action:()=>showStickers(true)}
        ]}/>
        <input ref={upload} className="sticker-file" type="file" aria-label="Arquivo da mensagem" tabIndex={-1} onChange={e=>{
          const file=e.target.files?.[0]
          e.target.value=''
          stageFile(file,uploadKind.current)
        }}/>
        <textarea name="mensagem" aria-label="Enviar mensagem" ref={area} rows={1} maxLength={2000} placeholder={channel.direct?'Conversar com '+channel.name:'Conversar em #'+channel.name}
          value={draft} readOnly={busy}
          onPaste={pasteImage}
          onChange={e=>{write(e.target.value);updateMention(e.target);if(Date.now()-lastType.current>1500){send({type:'typing',channel:channel.id});lastType.current=Date.now()}}}
          onClick={e=>updateMention(e.currentTarget)}
          onKeyDown={e=>{
            if(e.key==='Tab' && !e.shiftKey && mentionChoices?.length){e.preventDefault();insertMention(mentionChoices[0]);return}
            if(e.key==='Enter' && !e.shiftKey && !e.nativeEvent.isComposing)submit(e)
            if(e.key==='Escape'){reply(null);pick(false);setMention(null)}
          }}/>
        <Icon type="submit" className="send" disabled={(!draft.trim() && !attachment) || !online || busy} label="Enviar"><SendHorizontal/></Icon>
      </form>
      <small>{typing?people[typing]?.name+' está digitando…':draft.length>1800?draft.length+'/2000':''}</small>
      {poll && <Modal title="Criar enquete" close={()=>{if(!busy)showPoll(false)}}>
        <form className="stack" onSubmit={createPoll}>
          <label>Pergunta<input name="title" required maxLength={200}/></label>
          {[1,2,3,4,5,6].map(i=><label key={i}>Opção {i}<input name="option" required={i<=2} maxLength={80}/></label>)}
          {pollError && <p className="error" role="alert">{pollError}</p>}
          <button className="btn primary" disabled={busy}>Publicar enquete</button>
        </form>
      </Modal>}
      {voiceNote && <VoiceNote send={sendVoiceNote} close={()=>showVoiceNote(false)}/>}
      {stickers && <Stickers close={()=>showStickers(false)} send={sendSticker} online={online}/>}
      {picker && <Suspense fallback={null}><EmojiPicker title="Escolha um emoji" close={()=>pick(false)} choose={emoji=>{
        if(draft.length+emoji.length<=2000)write(draft+emoji)
        pick(false);area.current?.focus()
      }}/></Suspense>}
    </div>}
  </div>
}

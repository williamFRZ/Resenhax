import React, { useEffect, useState, useRef, useLayoutEffect, useMemo } from 'react'
import { X, SendHorizontal, SmilePlus, Reply, Pencil, Trash2, UserRoundPlus, Volume2, Check, Smile, Sticker, ChevronDown, ImagePlus, ChartColumn, Copy, Plus, FileText, Download } from 'lucide-react'
import { Avatar, api, Icon, Modal, reactions, upsert } from './common'
import { Stickers } from './Stickers'
import { attachmentExtensions,maxAttachmentBytes,validAttachmentName } from '../server/attachments.mjs'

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
function textParts(text) {
  return text.split(/(https?:\/\/[^\s<>]+)/ig).map((piece,i)=>i%2?
    <a href={piece} target="_blank" rel="noopener noreferrer" key={i}>{piece}</a> : piece)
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
function Message({msg,me,person,people,answer,short,reply,report,onUser}) {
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
      {short ? <Clock ts={msg.sent}/> : <button className="face" onClick={()=>onUser(person)}><Avatar user={person}/></button>}
      <div className="bubble">
        {!short && <div className="meta"><button onClick={()=>onUser(person)}>{person?.name}</button><Clock ts={msg.sent}/></div>}
        {msg.attachment ? <a className="chat-attachment" href={'/api/attachments/'+msg.id} download={msg.attachment.name}>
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
    {mode!=='edit' && <div className="tools">
      {msg.image && <Icon label="Copiar imagem" onClick={copyImage}><Copy/></Icon>}
      <>{msg.sticker && <Icon label="Salvar figurinha" onClick={async()=>{try{await api('stickers/copy',{id:msg.sticker});report('Figurinha salva.')}catch(e){report(e.message)}}}><Sticker/></Icon>}</><Icon label="Reagir" onClick={()=>setMode('react')}><SmilePlus/></Icon>
      <Icon label="Responder" onClick={()=>reply(msg)}><Reply/></Icon>
      {mine && !msg.sticker && !msg.image && !msg.poll && !msg.attachment && <Icon label="Editar" onClick={()=>{write(msg.text);setMode('edit')}}><Pencil/></Icon>}
      {(mine || !!me.owner) && <Icon label="Excluir" className="danger" onClick={()=>setMode('delete')}><Trash2/></Icon>}
    </div>}
    {mode==='react' && <Modal title="Reagir à mensagem" close={close}>
      <div className="emojis">{reactions.map(e=><button key={e} onClick={()=>change('react',{emoji:e})}>{e}</button>)}</div>
    </Modal>}
    {mode==='delete' && <Modal title="Excluir mensagem?" close={close}>
      <p className="sample">{msg.text}</p>
      <div className="row"><button className="btn secondary" onClick={close}>Cancelar</button>
        <button className="btn remove" onClick={()=>change('delete')}>Excluir mensagem</button></div>
    </Modal>}
  </article>
}

function Welcome({channel, me, invite, firstVoice, call, openCall}) {
  return <div className="welcome">
    <h2>Boas-vindas ao #{channel.name}!</h2>
    <p>Escreva a primeira mensagem ou entre em uma sala de voz.</p>
    <div className="welcome-actions">
      {!!me.owner && <button className="btn primary" onClick={invite}><UserRoundPlus/>Convidar amigos</button>}
      {!call.channel && firstVoice && <button className="btn secondary" onClick={()=>openCall(firstVoice)}><Volume2/>Entrar na {firstVoice.name}</button>}
    </div>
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

export function Chat({channel, me, people, search, reset, online, send, receive, report, onUser, ...opts}) {
  const [messages,show] = useState([])
  const [loading,wait] = useState(true)
  const [more,loadMore] = useState(false)
  const [draft,write] = useState('')
  const [target,reply] = useState(null)
  const [picker,pick] = useState(false)
  const [stickers,showStickers] = useState(false)
  const [poll,showPoll] = useState(false)
  const [pollError,setPollError] = useState('')
  const [typing,setTyping] = useState(null)
  const [below,newBelow] = useState(false)
  const [busy,setBusy] = useState(false)
  const [pasted,setPasted] = useState(null)
  const [preview,setPreview] = useState('')
  const upload = useRef(), uploadKind=useRef('image')
  const scroller = useRef(), area = useRef(), lastType = useRef(0), scroll = useRef('end')
  const q = search.trim()
  const path = 'messages?channel=' + channel.id + '&q=' + encodeURIComponent(q)
  const last = () => {
    if (scroller.current) scroller.current.scrollTop = scroller.current.scrollHeight
    newBelow(false)
  }
  useEffect(() => {
    let active = true, timer
    wait(true)
    const changes = []
    let ready = false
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
    receive.current = event => {
      const m = event.message
      if (event.type==='message' && m.channel===channel.id) {
        const node = scroller.current
        if (event.fresh && (m.author===me.id || !node || node.scrollHeight-node.scrollTop-node.clientHeight<80)) scroll.current='end'
        else if (event.fresh && !q) newBelow(true)
        if (q && !m.text.toLowerCase().includes(q.toLowerCase())) update(list=>list.filter(x=>x.id!==m.id))
        else update(list=>upsert(list,m).sort((a,b)=>a.id-b.id))
        if (event.fresh) setTyping(t=>t===m.author?null:t)
      }
      if (event.type==='remove' && event.channel===channel.id) {
        update(list=>list.filter(x=>x.id!==event.id)); reply(r=>r?.id===event.id?null:r)
      }
      if (event.type==='typing' && event.channel===channel.id && event.user!==me.id) {
        setTyping(event.user)
        clearTimeout(timer)
        timer=setTimeout(()=>setTyping(null),3000)
      }
    }
    return ()=>{ active=false; receive.current=null; clearTimeout(timer); clearTimeout(start); setTyping(null) }
  },[path,online])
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
    if (busy || !online) return
    if (pasted) return sendFile(pasted,'image')
    if (!draft.trim()) return
    setBusy(true)
    try {
      const message=await api('message',{channel:channel.id,text:draft,reply:target?.id})
      scroll.current='end'
      show(prev=>upsert(prev,message))
      write(''); reply(null); pick(false)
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
    if(!pasted){setPreview('');return}
    const url=URL.createObjectURL(pasted)
    setPreview(url)
    return ()=>URL.revokeObjectURL(url)
  },[pasted])
  function pasteImage(event) {
    const file=Array.from(event.clipboardData.files).find(item=>item.type.startsWith('image/'))
    if(!file)return
    event.preventDefault()
    if(!busy && validImage(file))setPasted(file)
  }
  function chooseFile(kind) {
    uploadKind.current=kind
    upload.current.accept=kind==='image'?imageTypes:documentTypes
    upload.current.click()
  }
  async function sendFile(file,kind) {
    if(!file || busy || !online)return
    const image=kind==='image'
    if(image && !validImage(file))return
    if(!image && (!file.size || file.size>maxAttachmentBytes || !validAttachmentName(file.name))){
      report('Escolha um documento ou arquivo compactado de até 10 MB.')
      return
    }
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
      if(file===pasted)setPasted(null)
      area.current?.focus()
    } catch(e) {report(e.message)} finally {setBusy(false)}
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
  return <div className="chat">
    {q && <div className="filter">Busca em #{channel.name}<button onClick={reset}>Limpar busca <X/></button></div>}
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
              <Message msg={m} me={me} people={people} person={people[m.author]} answer={byId[m.reply]} report={report}
                short={!q && !date && !m.reply && prev.author===m.author && m.sent-prev.sent<180000}
                reply={m=>{reply(m);reset();area.current?.focus()}} onUser={onUser}/>
            </React.Fragment>
          })}
        </div>}
    </div>
    {below && <button className="jump" onClick={last}>Novas mensagens <ChevronDown/></button>}
    {!q && <div className="write">
      {pasted && <div className="paste-preview">
        {preview && <img src={preview} alt="Imagem colada"/>}
        <div><b>Imagem colada</b> <small>Enter para enviar</small><div className="row">
          <button className="btn secondary" disabled={busy} onClick={()=>setPasted(null)}>Remover anexo</button>
        </div></div>
      </div>}
      {target && <div className="replying">Respondendo a {people[target.author]?.name}<span>{target.text}</span><Icon label="Cancelar resposta" onClick={()=>reply(null)}><X/></Icon></div>}
      <form className="composer" onSubmit={submit}>
        <ComposerDrawer actions={[
          {label:'Inserir emoji',icon:Smile,action:()=>pick(true)},
          {label:'Enviar imagem ou GIF',icon:ImagePlus,action:()=>chooseFile('image'),disabled:!online || busy},
          {label:'Criar enquete',icon:ChartColumn,action:()=>{setPollError('');showPoll(true)},disabled:!online || busy},
          {label:'Enviar documento',icon:FileText,action:()=>chooseFile('document'),disabled:!online || busy},
          {label:'Figurinhas',icon:Sticker,action:()=>showStickers(true)}
        ]}/>
        <input ref={upload} className="sticker-file" type="file" aria-label="Arquivo da mensagem" tabIndex={-1} onChange={e=>{
          const file=e.target.files?.[0]
          e.target.value=''
          sendFile(file,uploadKind.current)
        }}/>
        <textarea name="mensagem" aria-label="Enviar mensagem" ref={area} rows={1} maxLength={2000} placeholder={'Conversar em #' + channel.name}
          value={draft} readOnly={busy}
          onPaste={pasteImage}
          onChange={e=>{write(e.target.value);if(Date.now()-lastType.current>1500){send({type:'typing',channel:channel.id});lastType.current=Date.now()}}}
          onKeyDown={e=>{if(e.key==='Enter' && !e.shiftKey && !e.nativeEvent.isComposing) submit(e)
            if(e.key==='Escape'){reply(null);pick(false)}}}/>
        <Icon type="submit" className="send" disabled={(!draft.trim() && !pasted) || !online || busy} label="Enviar"><SendHorizontal/></Icon>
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
      {stickers && <Stickers close={()=>showStickers(false)} send={sendSticker} online={online}/>}
      {picker && <Modal title="Escolha um emoji" close={()=>pick(false)}>
        <div className="emojis">{[...reactions,'😎','🥳','🤝','🫡','🙂','🤣','😅','🤔','👋','🙌','💜','🧡','🗡️','🏆','✅','🎯'].map(e=>
          <button key={e} onClick={()=>{write((draft+e).slice(0,2000));pick(false);area.current?.focus()}}>{e}</button>)}</div>
      </Modal>}
    </div>}
  </div>
}

import React,{useEffect,useId,useRef,useState} from 'react'
import {CalendarDays,CalendarPlus,Clock,ImagePlus} from 'lucide-react'
import {api,Modal} from './common'

const dateFormat=new Intl.DateTimeFormat('pt-BR',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'})
const wholePrice=new Intl.NumberFormat('pt-BR')
const fractionalPrice=new Intl.NumberFormat('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2})
const eventDate=day=>dateFormat.format(new Date(day+'T12:00:00Z'))
const imageTypes='image/png,image/jpeg,image/webp'

function dataUrl(file) {
  return new Promise((resolve,reject)=>{
    const reader=new FileReader()
    reader.onload=()=>resolve(reader.result)
    reader.onerror=()=>reject(new Error('Não foi possível abrir a foto.'))
    reader.readAsDataURL(file)
  })
}

function EventForm({today,created}) {
  const photoInput=useRef(null)
  const [start,setStart]=useState('')
  const [file,setFile]=useState(null)
  const [preview,setPreview]=useState('')
  const [error,setError]=useState('')
  const [busy,setBusy]=useState(false)
  useEffect(()=>{
    if(!file){setPreview('');return}
    const url=URL.createObjectURL(file)
    setPreview(url)
    return ()=>URL.revokeObjectURL(url)
  },[file])
  function pickPhoto(event){
    const [selected]=event.target.files
    if(!selected){setFile(null);return}
    if(!imageTypes.split(',').includes(selected.type) || selected.size>4*1024*1024){
      event.target.value=''
      setFile(null)
      setError('Escolha uma foto PNG, JPG ou WebP de até 4 MB.')
      return
    }
    setFile(selected)
    setError('')
  }
  async function submit(event){
    event.preventDefault()
    if(busy)return
    const form=Object.fromEntries(new FormData(event.currentTarget))
    setBusy(true)
    setError('')
    try{
      const image=file?await dataUrl(file):null
      created(await api('events/create',{...form,image}))
    }catch(error){setError(error.message)}
    finally{setBusy(false)}
  }
  return <form className="stack event-form" onSubmit={submit}>
    <label>Título<input name="title" maxLength={80} required/></label>
    <div className="event-dates">
      <label>Dia de início<input type="date" name="startDay" min={today} value={start} onChange={event=>setStart(event.target.value)} required/></label>
      <label>Dia de fim <small>(opcional)</small><input type="date" name="endDay" min={start || today}/></label>
      <label>Horário <small>(Brasília)</small><input type="time" name="startsAt" required/></label>
    </div>
    <label>Descrição<textarea name="description" maxLength={1600} rows={3}/></label>
    <label>Valor por pessoa <small>(opcional, em reais)</small><input name="cost" inputMode="decimal" placeholder="Ex.: 25,50" maxLength={9}/></label>
    <label className="event-photo-picker">
      <ImagePlus aria-hidden="true"/> Foto do evento <small>(opcional)</small>
      <input ref={photoInput} type="file" accept={imageTypes} onChange={pickPhoto}/>
    </label>
    {preview && <div className="event-photo-preview">
      <img src={preview} alt="Prévia da foto do evento"/>
      <button className="btn secondary" type="button" onClick={()=>{
        setFile(null)
        if(photoInput.current)photoInput.current.value=''
      }}>Remover foto</button>
    </div>}
    {error && <p className="error" role="alert">{error}</p>}
    <button className="btn primary" disabled={busy}>{busy?'Publicando…':'Publicar evento'}</button>
  </form>
}

function EventAttendance({event,member,voted,report}) {
  const tooltip=useId()
  const [busy,setBusy]=useState(false)
  const votes=event.votes ?? []
  const current=votes.find(vote=>vote.member===member)?.choice
  async function vote(choice){
    if(busy || choice===current)return
    setBusy(true)
    try{voted(event.id,await api('events/vote',{event:event.id,choice}))}
    catch(error){report(error.message)}
    finally{setBusy(false)}
  }
  return <div className="event-attendance" role="group" aria-label="Confirmação de presença">
    {[['going','Vou'],['not-going','Não vou']].map(([choice,label])=>{
      const names=votes.filter(vote=>vote.choice===choice).map(vote=>vote.name)
      const id=tooltip+'-'+choice
      return <div className="event-attendance-option" key={choice}>
        <button type="button" className={'btn '+(current===choice?'primary':'secondary')}
          aria-pressed={current===choice} aria-describedby={id} aria-disabled={busy}
          onClick={()=>vote(choice)}>{label} <span>{names.length}</span></button>
        <span className="event-voters" role="tooltip" id={id}>{names.length?names.join(', '):'Nenhum voto'}</span>
      </div>
    })}
  </div>
}

function EventCard({event,author,member,voted,report}) {
  return <li className="event-card">
    {!!event.hasImage && <img className="event-cover" src={'/api/events/photo/'+event.id} alt="" loading="lazy"/>}
    <div className="event-summary">
      <h3>{event.title}</h3>
      <div className="event-schedule">
        <span><CalendarDays aria-hidden="true"/>{eventDate(event.startDay)}{event.endDay!==event.startDay?' a '+eventDate(event.endDay):''}</span>
        <span><Clock aria-hidden="true"/>{event.startsAt} <small>(Brasília)</small></span>
      </div>
      {event.description && <p>{event.description}</p>}
      {event.costCents!==null && <strong className="event-cost">Reserve seus {(event.costCents%100?fractionalPrice:wholePrice).format(event.costCents/100)} pila</strong>}
      {author && <small className="event-creator">Organizado por {author.name}</small>}
      <EventAttendance event={event} member={member} voted={voted} report={report}/>
    </div>
  </li>
}

export function Events({today,people,member,revision,close,report}) {
  const [section,setSection]=useState('upcoming')
  const [data,setData]=useState(null)
  const [error,setError]=useState('')
  useEffect(()=>{
    let active=true
    api('events').then(result=>{if(active){setData(result);setError('')}})
      .catch(error=>{if(active)setError(error.message)})
    return ()=>{active=false}
  },[revision])
  const events=data?.[section] ?? []
  function voted(id,votes){
    const update=event=>event.id===id?{...event,votes}:event
    setData(previous=>previous && {upcoming:previous.upcoming.map(update),past:previous.past.map(update)})
  }
  return <Modal title="Eventos" close={close} cls="profile-settings event-settings">
    <div className="profile-settings-layout">
      <nav className="profile-settings-nav" aria-label="Seções de eventos">
        {[['upcoming','Próximos',CalendarDays],['past','Anteriores',Clock],['create','Criar',CalendarPlus]].map(([id,label,Symbol])=>
          <button key={id} type="button" className="btn secondary" aria-pressed={section===id} onClick={()=>setSection(id)}>
            <Symbol aria-hidden="true"/>{label}
          </button>)}
      </nav>
      <div className="profile-settings-content">
        <section key={section} aria-label={section==='create'?'Criar evento':'Lista de eventos'}>
          {section==='create' ? <EventForm today={today} created={event=>{
            setData(prev=>{
              const upcoming=[...(prev?.upcoming ?? []).filter(item=>item.id!==event.id),event]
              upcoming.sort((a,b)=>(a.startDay+' '+a.startsAt).localeCompare(b.startDay+' '+b.startsAt) || a.id-b.id)
              return {upcoming,past:prev?.past ?? []}
            })
            setSection('upcoming')
            report('Evento publicado.')
          }}/> : <>
            {error && <p className="error" role="alert">{error}</p>}
            {!data && !error && <p role="status">Carregando eventos…</p>}
            {data && events.length===0 && <p className="quiet">{section==='past'?'Nenhum evento anterior.':'Nenhum evento marcado.'}</p>}
            <ul className="events-list">
              {events.map(event=><EventCard key={event.id} event={event} author={people[event.creator]}
                member={member} voted={voted} report={report}/>)}
            </ul>
          </>}
        </section>
      </div>
    </div>
  </Modal>
}

import sharp from 'sharp'
import {ensure,field} from './db.mjs'

export const maxEventImage=4*1024*1024
const zone=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'})
const today=()=>{
  const parts=Object.fromEntries(zone.formatToParts(Date.now()).map(({type,value})=>[type,value]))
  return parts.year+'-'+parts.month+'-'+parts.day
}

function validDate(value) {
  if(typeof value!=='string' || !/^\d{4}-\d{2}-\d{2}$/.test(value))return false
  const date=new Date(value+'T00:00:00Z')
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0,10)===value
}

async function eventImage(value) {
  ensure(typeof value==='string' && /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(value),'Use uma imagem PNG, JPG ou WebP.')
  const bytes=Buffer.from(value.slice(value.indexOf(',')+1),'base64')
  ensure(bytes.length && bytes.length<=maxEventImage,'A foto deve ter no máximo 4 MB.')
  try {
    const image=sharp(bytes,{limitInputPixels:32000000,failOn:'error'})
    const info=await image.metadata()
    ensure(['png','jpeg','webp'].includes(info.format),'Formato de imagem inválido.')
    return await image.rotate().resize({width:1280,height:960,fit:'inside',withoutEnlargement:true}).webp({quality:84}).toBuffer()
  } catch(error) {
    if(error.status)throw error
    ensure(false,'Não foi possível ler a foto.')
  }
}

export function occasions(db) {
  const eventFields='id,creator,title,start_day AS startDay,end_day AS endDay,starts_at AS startsAt,description,cost_cents AS costCents,image IS NOT NULL AS hasImage'
  function birthdays(user) {
    const day=today()
    return {day,required:!db.get('SELECT member FROM birthdays WHERE member=?',user),
      members:db.all(`SELECT b.member FROM birthdays b JOIN users u ON u.id=b.member
        WHERE b.month_day=? AND u.removed=0 ORDER BY b.member`,day.slice(5)).map(({member})=>member)}
  }
  function saveBirthday(user,{month,day}) {
    ensure(Number.isInteger(month) && Number.isInteger(day),'Escolha o dia e o mês do aniversário.')
    const monthDay=String(month).padStart(2,'0')+'-'+String(day).padStart(2,'0')
    ensure(validDate('2000-'+monthDay),'Escolha uma data de aniversário válida.')
    db.run('INSERT OR IGNORE INTO birthdays(member,month_day) VALUES(?,?)',user,monthDay)
    return birthdays(user)
  }
  function events() {
    const day=today()
    const upcoming=db.all('SELECT '+eventFields+' FROM community_events WHERE end_day>=? ORDER BY start_day,starts_at,id LIMIT 100',day)
    const past=db.all('SELECT '+eventFields+' FROM community_events WHERE end_day<? ORDER BY end_day DESC,starts_at DESC,id DESC LIMIT 50',day)
    const listed=[...upcoming,...past]
    if(listed.length){
      const indexed=new Map(listed.map(event=>{
        event.votes=[]
        return [event.id,event]
      }))
      for(const {event,...vote} of eventVotes([...indexed.keys()]))indexed.get(event).votes.push(vote)
    }
    return {upcoming,past}
  }
  function eventVotes(ids) {
    return db.all(`SELECT v.event,v.member,v.choice,u.name FROM community_event_votes v
      JOIN users u ON u.id=v.member
      WHERE v.event IN (${ids.map(()=>'?').join(',')}) AND u.removed=0 ORDER BY u.name COLLATE NOCASE,v.member`,...ids)
  }
  function voteEvent(member,{event,choice}){
    ensure(Number.isSafeInteger(event) && (choice==='going' || choice==='not-going'),'Voto inválido.')
    ensure(db.get('SELECT id FROM community_events WHERE id=?',event),'Evento não encontrado.',404)
    db.run(`INSERT INTO community_event_votes(event,member,choice) VALUES(?,?,?)
      ON CONFLICT(event,member) DO UPDATE SET choice=excluded.choice`,event,member,choice)
    return eventVotes([event]).map(({event:_,...vote})=>vote)
  }
  async function createEvent(user,body,stillSignedIn) {
    const title=field(body.title,1,80,'O título')
    const description=field(body.description ?? '',0,1600,'A descrição')
    const {startDay,startsAt}=body
    const endDay=body.endDay || startDay
    ensure(validDate(startDay) && validDate(endDay) && startDay>=today() && endDay>=startDay,
      'Escolha um período válido a partir de hoje.')
    ensure(typeof startsAt==='string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(startsAt),'Informe o horário do evento.')
    const cost=field(body.cost ?? '',0,9,'O valor').replace(',','.')
    ensure(!cost || /^\d{1,6}(?:\.\d{1,2})?$/.test(cost),'Informe um valor válido, como 25 ou 25,50.')
    const costCents=cost?Math.round(Number(cost)*100):null
    const image=body.image==null?null:await eventImage(body.image)
    ensure(stillSignedIn(),'Entre de novo para continuar.',401)
    const {lastInsertRowid:id}=db.run(`INSERT INTO community_events(creator,title,start_day,end_day,starts_at,description,cost_cents,image)
      VALUES(?,?,?,?,?,?,?,?)`,user,title,startDay,endDay,startsAt,description,costCents,image)
    return {...db.get('SELECT '+eventFields+' FROM community_events WHERE id=?',id),votes:[]}
  }
  return {birthdays,saveBirthday,events,createEvent,voteEvent,eventPhoto:id=>db.get('SELECT image FROM community_events WHERE id=?',id)?.image}
}

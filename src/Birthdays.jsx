import React,{useState} from 'react'
import {Cake,CakeSlice,PartyPopper} from 'lucide-react'
import {api,Avatar,Brand,Modal} from './common'

const monthFormat=new Intl.DateTimeFormat('pt-BR',{month:'long',timeZone:'UTC'})
const names=new Intl.ListFormat('pt-BR')

export function BirthdaySetup({saved}) {
  const [month,setMonth]=useState('')
  const [day,setDay]=useState('')
  const [error,setError]=useState('')
  const [saving,setSaving]=useState(false)
  const maxDay=month?new Date(Date.UTC(2000,Number(month),0)).getUTCDate():31
  async function submit(event){
    event.preventDefault()
    if(saving)return
    setSaving(true)
    setError('')
    try {
      saved(await api('birthdays',{month:Number(month),day:Number(day)}))
    }catch(error){setError(error.message)}
    finally{setSaving(false)}
  }
  return <main className="birthday-setup">
    <section>
      <Brand/>
      <div className="birthday-emblem"><Cake aria-hidden="true"/></div>
      <h1>Quando é seu aniversário?</h1>
      <p>Informe o dia e o mês para a turma comemorar com você. Só mostramos o aviso no dia da festa.</p>
      <form className="stack" onSubmit={submit}>
        <div className="birthday-date">
          <label>Dia<select aria-label="Dia" value={day} onChange={event=>setDay(event.target.value)} required>
            <option value="">Dia</option>
            {Array.from({length:maxDay},(_,i)=><option key={i+1} value={i+1}>{i+1}</option>)}
          </select></label>
          <label>Mês<select aria-label="Mês" value={month} onChange={event=>{
            const value=event.target.value
            setMonth(value)
            if(value && Number(day)>new Date(Date.UTC(2000,Number(value),0)).getUTCDate())setDay('')
          }} required>
            <option value="">Mês</option>
            {Array.from({length:12},(_,i)=><option key={i+1} value={i+1}>{monthFormat.format(new Date(Date.UTC(2000,i,1)))}</option>)}
          </select></label>
        </div>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="btn primary" disabled={saving}>{saving?'Salvando…':'Salvar e entrar'}</button>
      </form>
    </section>
  </main>
}

export function PartyAvatar({user,size,celebration=false,birthday=false}) {
  if(!celebration)return <Avatar user={user} size={size}/>
  const hat=birthday?'happy-birthday':Number(user?.id)%2?'listrado':'palhacos'
  return <span className={'party-avatar'+(birthday?' birthday-person':'')} style={{'--party-avatar-size':typeof size==='number'?size+'px':size}}>
    <span className="party-portrait">
      <Avatar user={user} size={size}/>
      <img className="party-hat" src={'/cone-aniversario-'+hat+'.webp'} alt="" draggable="false"/>
    </span>
    {birthday?<img className="party-cake party-cake-toon" src="/bolo-aniversario-aero.webp" alt="Bolo do aniversariante" draggable="false"/>:
      <CakeSlice className="party-cake party-cake-slice" aria-hidden="true"/>}
  </span>
}

export function BirthdayBanner({celebrants,open}) {
  return <button type="button" className="birthday-banner" onClick={open}>
    <Cake aria-hidden="true"/><strong>Parabéns, {names.format(celebrants.map(user=>user.name))}!</strong>
    <PartyPopper aria-hidden="true"/>
  </button>
}

export function BirthdayParty({celebrants,close}) {
  const people=names.format(celebrants.map(user=>user.name))
  return <Modal title="Festa na resenha" cls="birthday-party" close={close}>
    <div className="birthday-portraits">
      {celebrants.map(user=><PartyAvatar key={user.id} user={user} size={90} celebration birthday/>)}
    </div>
    <h2>Feliz aniversário, {people}!</h2>
    <p>Que seu dia tenha bolo, boas risadas e muita resenha. Parabéns da turma!</p>
    <button type="button" className="btn primary" onClick={close}>Bora comemorar!</button>
  </Modal>
}

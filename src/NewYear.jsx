import React,{useEffect,useRef,useState} from 'react'

const midnight=Date.parse('2027-01-01T00:00:00-03:00')
const greetingDeadline=Date.parse('2027-01-11T00:00:00-03:00')
const rehearsalTime=Date.parse('2026-12-31T23:50:00-03:00')
const bursts=[
  {x:21,y:27,delay:.35,color:'#87f5ff'},
  {x:77,y:22,delay:.57,color:'#ffca76'},
  {x:11,y:58,delay:.98,color:'#f19dff'},
  {x:89,y:55,delay:1.14,color:'#7bffd1'},
  {x:39,y:14,delay:1.55,color:'#d2f5ff'},
  {x:63,y:63,delay:1.79,color:'#ffc37c'}
]

function Fireworks() {
  return <div className="new-year-fireworks" aria-hidden="true">
    {bursts.map(({x,y,delay,color},index)=><span key={index} className="new-year-burst"
      style={{left:x+'%',top:y+'%','--burst-delay':delay+'s','--firework-color':color}}>
      <i className="new-year-launch"/>
      {Array.from({length:21},(_,ray)=>{
        const angle=ray/21*Math.PI*2+index*.37
        const distance=.52+((ray*7+index)%11)*.045
        return <i key={ray} className="new-year-spark"
          style={{'--spark-x':Math.cos(angle)*distance,'--spark-y':Math.sin(angle)*distance}}/>
      })}
    </span>)}
  </div>
}

function NewYearDialog({remaining,close,rehearsal}) {
  const dialog=useRef(null)
  const [replay,setReplay]=useState(0)
  const countdown=remaining>0
  useEffect(()=>{
    const panel=dialog.current
    panel.showModal()
    return ()=>panel.close()
  },[])
  return <dialog ref={dialog} className="new-year-dialog" aria-label={rehearsal?'Simulacro da virada':countdown?'Contagem para 2027':'Feliz 2027'}
    onCancel={event=>{event.preventDefault();if(!countdown)close()}}>
    {!countdown && <Fireworks key={replay}/>}
    {countdown ? <div className="new-year-countdown">
      <p>{rehearsal?'Simulacro da virada para 2027':'A virada para 2027'}</p>
      <strong role="timer" aria-live={remaining===1?'polite':'off'}>{remaining}</strong>
    </div> : <div className="new-year-greeting">
      <h2>Feliz 2027!</h2>
      <div className="new-year-message">
        <p>{rehearsal?'Simulacro da virada. A comemoração oficial começa à meia-noite, no horário de Brasília.':
          'A turma do Resenhax deseja um feliz 2027, cheio de resenha e sucesso, a todos os membros do grupo!'}</p>
        <div className="new-year-actions">
          <button type="button" className="btn primary" onClick={()=>setReplay(value=>value+1)}>Vamos comemorar!</button>
          <button type="button" className="btn secondary" onClick={close}>Voltar ao servidor</button>
        </div>
      </div>
    </div>}
  </dialog>
}

function NewYearMoment({member,at,rehearsal=false}) {
  const [remaining,setRemaining]=useState(null)
  const seenKey=(rehearsal?'resenhax-new-year-rehearsal-2027:':'resenhax-new-year-2027:')+member

  useEffect(()=>{
    let timer
    const countdownStart=at-10_000
    const lastEntry=rehearsal?at+5*60_000:greetingDeadline
    function update(){
      clearTimeout(timer)
      if(localStorage.getItem(seenKey))return
      const now=Date.now()
      if(now>=lastEntry){
        setRemaining(value=>rehearsal || value>0?null:value)
        return
      }
      if(now<countdownStart){
        timer=setTimeout(update,Math.min(60_000,countdownStart-now))
        return
      }
      const seconds=Math.max(0,Math.ceil((at-now)/1000))
      setRemaining(seconds)
      if(seconds>0)timer=setTimeout(update,at-now-(seconds-1)*1000)
      else if(rehearsal)timer=setTimeout(update,lastEntry-now)
    }
    update()
    window.addEventListener('focus',update)
    document.addEventListener('visibilitychange',update)
    return ()=>{
      clearTimeout(timer)
      window.removeEventListener('focus',update)
      document.removeEventListener('visibilitychange',update)
    }
  },[seenKey,at,rehearsal])
  useEffect(()=>{
    if(remaining===0 && !rehearsal)localStorage.setItem(seenKey,'yes')
  },[remaining,rehearsal,seenKey])

  if(remaining===null)return null
  return <NewYearDialog remaining={remaining} rehearsal={rehearsal} close={()=>{
    localStorage.setItem(seenKey,'yes')
    setRemaining(null)
  }}/>
}

export function NewYear({member}) {
  return <>
    <NewYearMoment member={member} at={rehearsalTime} rehearsal/>
    <NewYearMoment member={member} at={midnight}/>
  </>
}

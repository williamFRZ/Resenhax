import React, {useState} from 'react'
import {Users, Inbox, Send, UserRoundPlus, ShieldBan} from 'lucide-react'
import {Avatar, api, Modal} from './common'

const tabs=[
  ['accepted','Amigos',Users],['incoming','Recebidos',Inbox],['outgoing','Enviados',Send],
  ['add','Adicionar',UserRoundPlus],['blocked','Bloqueados',ShieldBan]
]

export function Friends({social,people,status,close,changed,openDirect}) {
  const [tab,setTab]=useState('accepted')
  const [query,setQuery]=useState('')
  const [pending,setPending]=useState(false)
  const [error,setError]=useState('')
  const friends=new Map(social.friends.map(friend=>[friend.id,friend.status]))
  const rows=(tab==='blocked'?social.blocked:tab==='add'
    ?social.people.filter(id=>!friends.has(id) && !social.blocked.includes(id))
    :social.friends.filter(friend=>friend.status===tab).map(friend=>friend.id))
    .map(id=>people[id]).filter(user=>user && !user.removed && user.name.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()))

  async function act(peer,action) {
    setPending(true)
    setError('')
    try {
      const result=await api('social',{peer,action})
      changed(result)
      if(result.channel)await openDirect(result.channel)
    } catch(err){setError(err.message)}
    finally{setPending(false)}
  }
  const actions={
    accepted:[['direct','Conversar'],['remove','Remover'],['block','Bloquear']],
    incoming:[['accept','Aceitar'],['remove','Recusar'],['block','Bloquear']],
    outgoing:[['remove','Cancelar pedido'],['block','Bloquear']],
    add:[['request','Adicionar'],['block','Bloquear']],
    blocked:[['unblock','Desbloquear']]
  }
  const incoming=social.friends.filter(friend=>friend.status==='incoming').length
  return <Modal title="Amigos" close={close} cls="profile-settings friends-manager">
    <div className="profile-settings-layout">
    <nav className="profile-settings-nav" aria-label="Lista de amizades">
      {tabs.map(([id,label,Symbol])=><button key={id} type="button" className="btn secondary"
        aria-pressed={tab===id} onClick={()=>{setTab(id);setError('')}}>
        <Symbol aria-hidden="true"/>{label}{id==='incoming' && incoming>0?' ('+incoming+')':''}
      </button>)}
    </nav>
    <div className="profile-settings-content">
    <section key={tab}>
    <input className="social-search" type="search" placeholder="Buscar por apelido" aria-label="Buscar pessoa"
      value={query} onChange={e=>setQuery(e.target.value)}/>
    {error && <p role="alert" className="error">{error}</p>}
    {rows.length===0 && <p className="quiet">{query?'Nenhum resultado.':'Nenhuma pessoa nesta lista.'}</p>}
    <ul className="social-list">
      {rows.map(user=><li key={user.id}>
        <Avatar user={user} size={32} online={!!status[user.id]}/><b>{user.name}</b>
        <div className="social-actions">
          {actions[tab].map(([action,label])=><button key={action} className={'btn '+(action==='direct' || action==='accept'?'primary':'secondary')}
            type="button" disabled={pending} onClick={()=>act(user.id,action)}>{label}</button>)}
        </div>
      </li>)}
    </ul>
    </section>
    </div>
    </div>
  </Modal>
}

export function FriendRequest({user,social,changed}) {
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  if(user.removed || social.blocked.includes(user.id))return null
  const relation=social.friends.find(friend=>friend.id===user.id)?.status
  if(relation==='accepted' || relation==='outgoing')
    return <p className="friend-request-status" role="status">{relation==='accepted'?'Já é seu amigo':'Solicitação enviada'}</p>
  if(!social.people.includes(user.id))return null
  const accepting=relation==='incoming'
  async function submit() {
    if(busy)return
    setBusy(true)
    setError('')
    try{changed(await api('social',{peer:user.id,action:accepting?'accept':'request'}))}
    catch(error){setError(error.message)}
    finally{setBusy(false)}
  }
  return <div className="friend-request">
    <button type="button" className="btn secondary" onClick={submit} disabled={busy}>
      <UserRoundPlus aria-hidden="true"/>{busy?'Enviando…':accepting?'Aceitar solicitação':'Enviar solicitação de amizade'}
    </button>
    {error && <p className="error" role="alert">{error}</p>}
  </div>
}

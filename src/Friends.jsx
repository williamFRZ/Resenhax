import React, {useState} from 'react'
import {Avatar, api, Modal} from './common'

const tabs=[
  ['accepted','Amigos'],['incoming','Recebidos'],['outgoing','Enviados'],
  ['add','Adicionar'],['blocked','Bloqueados']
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
    .map(id=>people[id]).filter(user=>user?.name.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()))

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
  return <Modal title="Amigos" close={close} cls="friends-dialog">
    <div className="social-tabs" role="group" aria-label="Lista de amizades">
      {tabs.map(([id,label])=><button key={id} type="button" className={'btn '+(tab===id?'primary':'secondary')}
        aria-pressed={tab===id} onClick={()=>{setTab(id);setError('')}}>
        {label}{id==='incoming' && incoming>0?' ('+incoming+')':''}
      </button>)}
    </div>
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
  </Modal>
}

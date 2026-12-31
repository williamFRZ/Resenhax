import React,{useState} from 'react'
import {Pencil,Shield,Users} from 'lucide-react'
import {api,Avatar} from './common'
import {ownerRole,permissions} from '../server/roles.mjs'

function RoleEditor({role,save,busy}) {
  return <form className="stack" onSubmit={event=>{
    event.preventDefault()
    const form=new FormData(event.currentTarget)
    save('roles/configure',{role:role.id,name:form.get('name'),permissions:form.getAll('permission')},'Cargo salvo.')
  }}>
    <label>Nome do cargo<input name="name" required minLength={2} maxLength={32} defaultValue={role.name}/></label>
    <fieldset className="role-permissions">
      <legend>Permissões</legend>
      {Object.entries(permissions).map(([id,label])=><label key={id}>
        <input type="checkbox" name="permission" value={id} defaultChecked={role.permissions.includes(id)}/>{label}
      </label>)}
    </fieldset>
    <button className="btn primary" disabled={busy}>Salvar cargo</button>
  </form>
}

export function CommunitySettings({title,roles,members,owner,canRename,updateMember}) {
  const [tab,setTab]=useState(owner?'members':'name')
  const [selected,setSelected]=useState(roles[0]?.id)
  const [creating,setCreating]=useState(false)
  const [removing,setRemoving]=useState(false)
  const [busy,setBusy]=useState(false)
  const [result,setResult]=useState(null)
  const tiers=roles.slice().reverse()
  const roster=members.filter(member=>member.username!=='resenhax-music-bot')
  const role=roles.find(item=>item.id===selected) ?? roles[0]
  async function save(path,data,message) {
    setBusy(true)
    setResult(null)
    try {
      const updated=await api(path,data)
      setResult({message})
      return updated
    } catch(error){
      setResult({message:error.message,error:true})
      return null
    } finally{
      setBusy(false)
    }
  }
  function changeTab(next){
    setTab(next)
    setCreating(false)
    setRemoving(false)
    setResult(null)
  }
  return <div className={owner?'community-settings-layout':''}>
      {owner && <nav className="community-settings-nav" aria-label="Seções do servidor">
        {[['name','Nome',Pencil],['roles','Cargos',Shield],['members','Membros',Users]].map(([id,label,Symbol])=><button type="button"
          key={id} className="btn secondary" disabled={busy} aria-pressed={tab===id} onClick={()=>changeTab(id)}><Symbol aria-hidden="true"/>{label}</button>)}
      </nav>}
      <div className="community-settings-content" key={tab}>
        {tab==='name' && canRename && <form className="stack" onSubmit={event=>{
          event.preventDefault()
          save('community/name',{name:new FormData(event.currentTarget).get('name')},'Nome atualizado.')
        }}>
          <label>Nome do servidor<input key={title} name="name" defaultValue={title} required minLength={2} maxLength={48}/></label>
          <button className="btn primary" disabled={busy}>Salvar nome</button>
        </form>}
        {owner && tab==='roles' && <div className="stack">
          {creating ? <form className="stack" onSubmit={async event=>{
            event.preventDefault()
            const added=await save('roles/create',{name:new FormData(event.currentTarget).get('name')},'Cargo criado.')
            if(added){setSelected(added.id);setCreating(false)}
          }}>
            <label>Nome do novo cargo<input name="name" required minLength={2} maxLength={32}/></label>
            <div className="row community-role-actions">
              <button type="button" className="btn secondary" disabled={busy} onClick={()=>setCreating(false)}>Cancelar</button>
              <button className="btn primary" disabled={busy}>Criar cargo</button>
            </div>
          </form>:<>
            <div className="row community-role-actions">
              <button type="button" className="btn secondary" disabled={busy} onClick={()=>{setCreating(true);setRemoving(false);setResult(null)}}>Adicionar cargo</button>
              {role && !removing && <button type="button" className="btn remove" disabled={busy} onClick={()=>{setRemoving(true);setResult(null)}}>Remover cargo</button>}
            </div>
            {role ? <>
              <label>Cargo<select value={role.id} disabled={busy} onChange={event=>{setSelected(event.target.value);setRemoving(false);setResult(null)}}>
                {tiers.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
              </select></label>
              {removing ? <div className="stack">
                <p>Remover {role.name}? Os membros com esse cargo ficarão sem cargo.</p>
                <div className="row community-role-actions">
                  <button type="button" className="btn secondary" disabled={busy} onClick={()=>setRemoving(false)}>Cancelar</button>
                  <button type="button" className="btn remove" disabled={busy} onClick={async ()=>{
                    if(await save('roles/remove',{role:role.id},'Cargo removido.'))setRemoving(false)
                  }}>Confirmar remoção</button>
                </div>
              </div>:<RoleEditor key={role.id} role={role} save={save} busy={busy}/>}
            </>:<p className="quiet">Ainda não há cargos personalizáveis.</p>}
          </>}
        </div>}
        {owner && tab==='members' && <ul className="community-roster">
          {roster.map(member=><li key={member.id}>
            <span className="community-roster-user"><Avatar user={member} size={32}/><b title={member.name}>{member.name}</b></span>
            {member.owner ? <span className="member-role-tag" title={ownerRole}>{ownerRole}</span> :
              <select aria-label={'Cargo de '+member.name} value={roles.some(item=>item.id===member.role)?member.role:''} disabled={busy}
                onChange={async event=>{
                  const updated=await save('roles/assign',{member:member.id,role:event.target.value},'Cargo atualizado.')
                  if(updated)updateMember(updated)
                }}>
                <option value="">Sem cargo</option>
                {tiers.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
              </select>}
          </li>)}
        </ul>}
        {result && <p className={result.error?'error':'quiet'} role="status">{result.message}</p>}
      </div>
    </div>
}

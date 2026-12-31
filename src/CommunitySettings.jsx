import React,{useState} from 'react'
import {Pencil,Shield,Users,UserRoundMinus} from 'lucide-react'
import {api,Avatar,Icon} from './common'
import {ownerRole,permissions} from '../server/roles.mjs'

function RoleEditor({role,save,busy}) {
  const [color,setColor]=useState(role.color ?? '')
  return <form className="stack" onSubmit={event=>{
    event.preventDefault()
    const form=new FormData(event.currentTarget)
    save('roles/configure',{role:role.id,name:form.get('name'),color,permissions:form.getAll('permission')},'Cargo salvo.')
  }}>
    <label>Nome do cargo<input name="name" required minLength={2} maxLength={32} defaultValue={role.name}/></label>
    <div className="role-color-control">
      <label>Cor da tag <input type="color" value={color || '#1685b8'} disabled={busy}
        onChange={event=>setColor(event.target.value)}/></label>
      <span className="member-role-tag" style={color?{'--role-color':color}:undefined}>{role.name}</span>
      {color && <button type="button" className="btn secondary" disabled={busy} onClick={()=>setColor('')}>Usar cor padrão</button>}
    </div>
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
  const [removeMember,setRemoveMember]=useState(null)
  const [busy,setBusy]=useState(false)
  const [result,setResult]=useState(null)
  const tiers=roles.slice().reverse()
  const roster=members.filter(member=>!member.removed && member.username!=='resenhax-music-bot')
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
    setRemoveMember(null)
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
        {owner && tab==='members' && removeMember && <div className="member-remove-confirm">
          <p>Remover <strong>{removeMember.name}</strong>? O acesso atual será encerrado. A pessoa poderá voltar com um novo convite.</p>
          <div className="row community-role-actions">
            <button type="button" className="btn secondary" disabled={busy} onClick={()=>setRemoveMember(null)}>Cancelar</button>
            <button type="button" className="btn remove" disabled={busy} onClick={async()=>{
              const result=await save('members/remove',{member:removeMember.id},'Membro removido.')
              if(!result)return
              updateMember(result.member)
              setRemoveMember(null)
              if(result.voicePending)setResult({message:'Acesso encerrado. O servidor de voz não confirmou a desconexão.'})
            }}>Confirmar remoção</button>
          </div>
        </div>}
        {owner && tab==='members' && <ul className="community-roster">
          {roster.map(member=><li key={member.id}>
            <span className="community-roster-user"><Avatar user={member} size={32}/><b title={member.name}>{member.name}</b></span>
            {member.owner ? <span className="member-role-tag" title={ownerRole}>{ownerRole}</span> :
              <div className="community-roster-actions"><select aria-label={'Cargo de '+member.name} value={roles.some(item=>item.id===member.role)?member.role:''} disabled={busy}
                onChange={async event=>{
                  const updated=await save('roles/assign',{member:member.id,role:event.target.value},'Cargo atualizado.')
                  if(updated)updateMember(updated)
                }}>
                <option value="">Sem cargo</option>
                {tiers.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
              </select>
              <Icon label={'Remover '+member.name+' do servidor'} disabled={busy} onClick={()=>{setRemoveMember(member);setResult(null)}}>
                <UserRoundMinus/>
              </Icon></div>}
          </li>)}
        </ul>}
        {result && <p className={result.error?'error':'quiet'} role="status">{result.message}</p>}
      </div>
    </div>
}

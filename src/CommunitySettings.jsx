import React,{useState} from 'react'
import {api,Modal} from './common'
import {ownerRole,permissions,roleName} from '../server/roles.mjs'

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

export function CommunitySettings({title,roles,members,owner,canRename,close}) {
  const [tab,setTab]=useState('name')
  const [selected,setSelected]=useState(roles[0]?.id)
  const [busy,setBusy]=useState(false)
  const [result,setResult]=useState(null)
  const tiers=roles.slice().reverse()
  const assignable=members.filter(member=>!member.owner && member.username!=='resenhax-music-bot')
  const [selectedMember,selectMember]=useState(assignable[0]?.id)
  const member=assignable.find(item=>item.id===selectedMember) ?? assignable[0]
  const role=roles.find(item=>item.id===selected) ?? roles[0]
  async function save(path,data,message) {
    setBusy(true);setResult(null)
    try { await api(path,data); setResult({message}) }
    catch(error){setResult({message:error.message,error:true})}
    finally{setBusy(false)}
  }
  function changeTab(next){setTab(next);setResult(null)}
  return <Modal title="Configurações do servidor" close={close} cls="community-settings">
    {owner && <div className="row community-settings-tabs" role="group" aria-label="Seções do servidor">
      {[['name','Nome'],['roles','Cargos'],['members','Membros']].map(([id,label])=><button type="button"
        key={id} className="btn secondary" aria-pressed={tab===id} onClick={()=>changeTab(id)}>{label}</button>)}
    </div>}
    {tab==='name' && canRename && <form className="stack" onSubmit={event=>{
      event.preventDefault()
      save('community/name',{name:new FormData(event.currentTarget).get('name')},'Nome atualizado.')
    }}>
      <label>Nome do servidor<input key={title} name="name" defaultValue={title} required minLength={2} maxLength={48}/></label>
      <button className="btn primary" disabled={busy}>Salvar nome</button>
    </form>}
    {owner && tab==='roles' && <div className="stack">
      <p className="quiet"><strong>{ownerRole}</strong> · proprietário</p>
      <label>Cargo<select aria-label="Cargo" value={role?.id ?? ''} onChange={event=>{setSelected(event.target.value);setResult(null)}}>
        {tiers.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
      </select></label>
      {role && <RoleEditor key={role.id} role={role} save={save} busy={busy}/>}
    </div>}
    {owner && tab==='members' && (member ? <form className="stack" onSubmit={event=>{
      event.preventDefault()
      save('roles/assign',{member:member.id,role:new FormData(event.currentTarget).get('role')},'Cargo atribuído.')
    }}>
      <label>Membro<select aria-label="Membro" value={member.id} onChange={event=>{selectMember(Number(event.target.value));setResult(null)}}>
        {assignable.map(item=><option key={item.id} value={item.id}>{item.name} · {roleName(item,roles)}</option>)}
      </select></label>
      <label>Cargo<select aria-label="Cargo" key={member.id+':'+member.role} name="role" defaultValue={member.role ?? 'ltn'}>
        {tiers.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
      </select></label>
      <button className="btn primary" disabled={busy}>Atribuir cargo</button>
    </form>:<p className="quiet">Ainda não há membros para receber cargos.</p>)}
    {result && <p className={result.error?'error':'quiet'} role="status">{result.message}</p>}
  </Modal>
}

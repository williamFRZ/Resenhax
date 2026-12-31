export const roleTiers = [
  {id:'ltn', name:'LTN / LTB'},
  {id:'mtn', name:'MTN / MTB'},
  {id:'htn', name:'HTN / HTB'},
  {id:'chadlite', name:'Chadlite / Stacylite'},
  {id:'chad', name:'Chad / Stacy'}
]

export const permissions = {
  createChannels:'Criar canais e salas de voz',
  renameChannels:'Renomear canais e salas de voz',
  deleteChannels:'Excluir canais e salas de voz',
  invites:'Gerar convites',
  gallery:'Editar a galeria de avatares',
  pinMessages:'Fixar mensagens',
  moderateMessages:'Excluir mensagens nos canais públicos',
  soundboard:'Renomear e excluir sons de outros membros',
  renameServer:'Mudar o nome do servidor',
  viewServerLog:'Ver log do servidor'
}

export const ownerRole = 'Gigachad / True Adam'
export const screenErrorReasons = ['NotReadableError','NotAllowedError','NotFoundError','OverconstrainedError','AbortError','InvalidStateError','Other']

export function canManage(member, roles, permission) {
  return !!member?.owner || !!roles?.find(role=>role.id===member?.role)?.permissions?.includes(permission)
}

export function roleName(member, roles) {
  if(member?.owner)return ownerRole
  return roles?.find(role=>role.id===member?.role)?.name ?? ''
}

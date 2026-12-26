import React,{useState} from 'react'
import {Modal} from './common'
import {emojis} from '../server/emoji.mjs'

const pageSize=144
const normalize=value=>value.toLocaleLowerCase('pt-BR').normalize('NFD').replace(/\p{M}/gu,'')
const entries=emojis.map(entry=>({...entry,search:normalize([entry.unicode,entry.label,...(entry.tags ?? [])].join(' '))}))

export default function EmojiPicker({title,close,choose}) {
  const [query,setQuery]=useState('')
  const [page,setPage]=useState(0)
  const terms=normalize(query).trim().split(/\s+/)
  const found=query.trim()?entries.filter(entry=>terms.every(term=>entry.search.includes(term))):entries
  const start=page*pageSize
  return <Modal title={title} close={close} cls="emoji-catalog">
    <input type="search" aria-label="Buscar emoji" placeholder="Buscar emoji" autoFocus value={query}
      onChange={e=>{setQuery(e.target.value);setPage(0)}}/>
    <div className="emojis">{found.slice(start,start+pageSize).map(entry=><button type="button"
      key={entry.hexcode} title={entry.label} aria-label={entry.label} onClick={()=>choose(entry.unicode)}>{entry.unicode}</button>)}</div>
    {found.length===0 && <p>Nenhum emoji encontrado.</p>}
    {found.length>pageSize && <div className="row">
      <button className="btn secondary" disabled={page===0} onClick={()=>setPage(page-1)}>Anteriores</button>
      <output>{page+1} de {Math.ceil(found.length/pageSize)}</output>
      <button className="btn secondary" disabled={start+pageSize>=found.length} onClick={()=>setPage(page+1)}>Próximos</button>
    </div>}
  </Modal>
}

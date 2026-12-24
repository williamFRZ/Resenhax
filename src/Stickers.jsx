import React, { useEffect, useRef, useState } from 'react'
import { ImagePlus, Trash2 } from 'lucide-react'
import { api, Modal } from './common'

export function Stickers({close,send,online}) {
  const [items,setItems]=useState([])
  const [selected,setSelected]=useState(null)
  const [error,setError]=useState('')
  const [busy,setBusy]=useState(false)
  const upload=useRef()
  useEffect(()=>{
    let active=true
    api('stickers').then(rows=>{if(active)setItems(rows)}).catch(e=>{if(active)setError(e.message)})
    return ()=>{active=false}
  },[])
  async function add(event) {
    const file=event.target.files?.[0]
    event.target.value=''
    if(!file)return
    if(file.size>8*1024*1024 || !['image/png','image/jpeg','image/webp','image/gif'].includes(file.type)) {
      setError('Escolha uma imagem de até 8 MB em PNG, JPG, WebP ou GIF.')
      return
    }
    setBusy(true); setError('')
    let bitmap
    try {
      bitmap=await createImageBitmap(file)
      if(bitmap.width*bitmap.height>40000000)throw new Error('Escolha uma imagem menor.')
      const canvas=document.createElement('canvas')
      canvas.width=192; canvas.height=192
      const ctx=canvas.getContext('2d')
      const ratio=Math.min(192/bitmap.width,192/bitmap.height)
      const width=bitmap.width*ratio, height=bitmap.height*ratio
      ctx.imageSmoothingQuality='high'
      ctx.drawImage(bitmap,(192-width)/2,(192-height)/2,width,height)
      const item=await api('stickers/save',{slot:selected,image:canvas.toDataURL('image/png')})
      setItems(current=>[...current,item])
      setSelected(null)
    } catch(e) {setError(e.message || 'Não foi possível abrir a imagem.')}
    finally {bitmap?.close();setBusy(false)}
  }
  async function remove(item) {
    setBusy(true); setError('')
    try {
      await api('stickers/remove',{id:item.id})
      setItems(current=>current.filter(row=>row.id!==item.id))
      setSelected(null)
    } catch(e) {setError(e.message)} finally {setBusy(false)}
  }
  async function choose(item) {
    if(!online || busy)return
    setBusy(true);setError('')
    try {await send(item.id);close()} catch(e){setError(e.message)} finally {setBusy(false)}
  }
  const item=items.find(row=>row.slot===selected)
  return <Modal title="Minhas figurinhas" close={close} cls="sticker-dialog">
    <p>Escolha uma figurinha para enviar ou use um espaço vazio para adicionar uma imagem.</p>
    <div className="sticker-grid">
      {Array.from({length:24},(_,slot)=>{
        const saved=items.find(row=>row.slot===slot)
        return <button type="button" key={slot} className="sticker-slot" disabled={busy}
          aria-label={saved?'Figurinha '+(slot+1):'Adicionar figurinha no espaço '+(slot+1)}
          onClick={()=>{setSelected(slot);setError('');if(!saved)upload.current?.click()}}>
          {saved?<img src={'/api/stickers/'+saved.id} alt=""/>:<ImagePlus/>}
        </button>
      })}
    </div>
    <input ref={upload} className="sticker-file" type="file" accept="image/png,image/jpeg,image/webp,image/gif" onChange={add}/>
    {item && <div className="sticker-actions">
      <button type="button" className="btn primary" disabled={busy || !online} onClick={()=>choose(item)}>Enviar figurinha</button>
      <button type="button" className="btn secondary" disabled={busy} onClick={()=>remove(item)}><Trash2/>Remover</button>
    </div>}
    {error && <p className="error" role="alert">{error}</p>}
  </Modal>
}

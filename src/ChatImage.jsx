import React,{useLayoutEffect,useRef,useState} from 'react'
import {X} from 'lucide-react'
import {Icon} from './common'

function ImageFocus({src,alt,close}){
  const dialog=useRef(null)
  const [closing,setClosing]=useState(false)
  useLayoutEffect(()=>{
    const panel=dialog.current
    panel.showModal()
    return ()=>panel.close()
  },[])
  function dismiss(){
    if(window.matchMedia('(prefers-reduced-motion: reduce)').matches)close()
    else setClosing(true)
  }
  return <dialog ref={dialog} className="chat-image-focus" aria-label="Imagem ampliada" data-closing={closing}
    onCancel={event=>{event.preventDefault();dismiss()}} onClick={event=>{if(event.target===dialog.current)dismiss()}}>
    <img src={src} alt={alt} onAnimationEnd={event=>{
      if(event.animationName==='chat-image-zoom-out')close()
    }}/>
    <Icon label="Fechar imagem ampliada" onClick={dismiss}><X/></Icon>
  </dialog>
}

export function ChatImage({id,alt='Imagem enviada'}){
  const [focused,setFocused]=useState(false)
  const src='/api/images/'+id
  return <>
    <button type="button" className="chat-image-trigger" aria-label={'Ampliar '+alt.toLowerCase()}
      aria-haspopup="dialog" onClick={()=>setFocused(true)}>
      <img className="chat-image" src={src} alt={alt} loading="lazy"/>
    </button>
    {focused && <ImageFocus src={src} alt={alt} close={()=>setFocused(false)}/>}
  </>
}

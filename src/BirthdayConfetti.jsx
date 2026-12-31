import React,{useEffect,useRef} from 'react'
import {createPortal} from 'react-dom'

const colors=['#ff6795','#ffce58','#62e4fa','#72e8a6','#b99bff','#ff8966','#fff5cc']
const between=(min,max)=>min+Math.random()*(max-min)

export function BirthdayConfetti({finish}) {
  const canvas=useRef(null)
  useEffect(()=>{
    if(window.matchMedia('(prefers-reduced-motion: reduce)').matches){finish(0);return}
    const surface=canvas.current
    const ctx=surface.getContext('2d')
    if(!ctx){finish(0);return}
    let frame,width,height
    function resize(){
      width=window.innerWidth
      height=window.innerHeight
      const scale=Math.min(window.devicePixelRatio || 1,2)
      surface.width=Math.round(width*scale)
      surface.height=Math.round(height*scale)
      ctx.setTransform(scale,0,0,scale,0,0)
    }
    resize()
    window.addEventListener('resize',resize)
    const particles=Array.from({length:86},(_,i)=>{
      const origin=[.2,.5,.8][i%3]
      return {
        origin:origin+between(-.04,.04),
        xSpeed:(origin-.5)*.45+between(-.35,.35),
        ySpeed:between(1.05,1.68),
        tilt:between(0,Math.PI*2),spin:between(-6,6),flip:between(4,11),
        size:between(5,10),delay:between(0,.21),color:colors[i%colors.length]
      }
    })
    const begin=performance.now()
    function paint(now){
      const elapsed=(now-begin)/1000
      ctx.clearRect(0,0,width,height)
      for(const piece of particles){
        const t=elapsed-piece.delay
        if(t<0)continue
        const x=(piece.origin+piece.xSpeed*t)*width
        const y=(1.02-piece.ySpeed*t+.73*t*t)*height
        ctx.save()
        ctx.translate(x,y)
        ctx.rotate(piece.tilt+piece.spin*t)
        ctx.scale(.32+.68*Math.abs(Math.cos(piece.flip*t)),1)
        ctx.globalAlpha=Math.min(1,Math.max(0,(2.48-elapsed)/.48))
        ctx.fillStyle=piece.color
        ctx.fillRect(-piece.size/2,-piece.size/3,piece.size,piece.size*.66)
        ctx.restore()
      }
      if(elapsed<2.48)frame=requestAnimationFrame(paint)
      else finish(0)
    }
    frame=requestAnimationFrame(paint)
    return ()=>{cancelAnimationFrame(frame);window.removeEventListener('resize',resize)}
  },[finish])
  return createPortal(<canvas ref={canvas} className="birthday-confetti" aria-hidden="true"/>,document.body)
}

import test from 'node:test'
import assert from 'node:assert/strict'
import {once,EventEmitter} from 'node:events'
import {Readable} from 'node:stream'
import {callDj} from '../server/call-dj.mjs'

function request(){
  const bytes=Buffer.alloc(50)
  bytes.write('RIFF')
  bytes.write('WAVE',8)
  const source=Readable.from([bytes])
  source.headers={'content-length':String(bytes.length)}
  return source
}

test('O DJ mantém fila por sala e rejeita comandos de uma sessão anterior da mesma faixa',async t=>{
  const dj=callDj()
  t.after(()=>dj.close())
  const upload=(name,room=1)=>dj.upload(room,request(),name,()=>{},30)
  const first=await upload('Primeiro.wav')
  const second=await upload('Segundo.wav')
  await upload('Terceiro.wav')
  await upload('Isolado.wav',2)
  assert.equal(second.track.id,first.track.id)
  assert.equal(second.upcoming.length,1)
  assert.equal(dj.snapshot(2).track.name,'Isolado.wav')
  dj.control(1,{command:'/dj pausa'})
  const seek=dj.control(1,{command:'/dj tempo 0:15'})
  assert.equal(seek.track.position,15)
  assert.equal(seek.track.paused,true)
  assert.throws(()=>dj.control(1,{command:'/dj tocar https://youtu.be/abcdefghijk'}),{status:404})
  const skipped=dj.control(1,{command:'/dj tocar 2'})
  assert.equal(skipped.track.name,'Terceiro.wav')
  assert.equal(skipped.history.length,2)
  dj.control(1,{command:'/dj repetir fila'})
  const loop=dj.control(1,{command:'/dj próxima'})
  assert.equal(loop.track.id,first.track.id)
  assert.throws(()=>dj.control(1,{id:first.track.id,generation:first.track.generation,action:'stop'}),{status:409})
  assert.equal(dj.control(1,{command:'/dj parar'}).track,null)
  assert.equal(dj.snapshot(2).track.name,'Isolado.wav')
})

test('O relógio do servidor inicia a próxima faixa e repete quando solicitado',async t=>{
  const events=new EventEmitter()
  const dj=callDj((_room,state)=>events.emit('state',state))
  const keepAlive=setInterval(()=>{},1000)
  t.after(()=>{clearInterval(keepAlive);dj.close()})
  await dj.upload(1,request(),'Primeiro.wav',()=>{},20)
  await dj.upload(1,request(),'Segundo.wav',()=>{},20)
  dj.control(1,{command:'/dj tempo 20'})
  const [next]=await once(events,'state',{signal:AbortSignal.timeout(1000)})
  assert.equal(next.track.name,'Segundo.wav')
  assert.equal(next.track.paused,false)
  dj.control(1,{command:'/dj repetir faixa'})
  dj.control(1,{command:'/dj tempo 20'})
  const [repeated]=await once(events,'state',{signal:AbortSignal.timeout(1000)})
  assert.equal(repeated.track.id,next.track.id)
  assert.ok(repeated.track.generation>next.track.generation)
})

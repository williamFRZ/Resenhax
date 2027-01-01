import { test } from 'node:test'
import assert from 'node:assert/strict'
import { request } from 'node:http'
import { randomBytes } from 'node:crypto'
import { createServer } from 'node:net'
import { serve } from '../server/app.mjs'

test('Origem da nuvem exige código inicial e emite cookie seguro com escopo da origem',async t=>{
  const temp=createServer()
  await new Promise(resolve=>temp.listen(0,'127.0.0.1',resolve))
  const port=temp.address().port
  await new Promise(resolve=>temp.close(resolve))
  const origin='https://chat.example.org'
  const bootstrap=randomBytes(24).toString('hex')
  const server=await serve({origin,port,bootstrap,file:':memory:',dist:'dist'})
  t.after(()=>server.close())
  const post=(path,body,cookie)=>new Promise((resolve,reject)=>{
    const req=request({host:'127.0.0.1',port,path,method:'POST',
      headers:{Host:'chat.example.org',Origin:origin,'Content-Type':'application/json',...(cookie?{Cookie:cookie}:{})}},res=>{
        let content=''
        res.on('data',chunk=>{content+=chunk})
        res.on('end',()=>resolve({statusCode:res.statusCode,headers:res.headers,body:JSON.parse(content)}))
      })
    req.on('error',reject)
    req.end(JSON.stringify(body))
  })
  const enter=body=>post('/api/enter',body)
  const owner={name:'owner',device:randomBytes(32).toString('hex')}
  assert.equal((await enter({...owner,invite:''})).statusCode,403)
  assert.equal((await enter({device:owner.device,resume:true})).statusCode,403)
  const res=await enter({...owner,invite:bootstrap})
  assert.equal(res.statusCode,200)
  assert.match(res.headers['set-cookie'][0],/^__Host-brasa=.+; HttpOnly; SameSite=Strict; Path=\/; Max-Age=31536000; Secure$/)
  const stranger={device:randomBytes(32).toString('hex')}
  assert.equal((await enter({...stranger,name:'intruso',invite:bootstrap})).statusCode,403)
  assert.equal((await enter({...stranger,resume:true})).statusCode,403)
  const resumed=await enter({device:owner.device,resume:true})
  assert.equal(resumed.statusCode,200)
  assert.match(resumed.headers['set-cookie'][0],/^__Host-brasa=/)
  const cookie=resumed.headers['set-cookie'][0].split(';')[0]
  const invite=await post('/api/invite',{},cookie)
  assert.equal(invite.statusCode,200)
  assert.match(invite.body.code,/^\d{5}$/)
  assert.ok(invite.body.expires>Date.now() && invite.body.expires<=Date.now()+3600000)
  const second=await post('/api/invite',{},cookie)
  assert.match(second.body.code,/^\d{5}$/)
  assert.notEqual(second.body.code,invite.body.code)
  const guest={name:'amigo',device:randomBytes(32).toString('hex'),invite:invite.body.code}
  const competitor={name:'outro dispositivo',device:randomBytes(32).toString('hex'),invite:invite.body.code}
  const attempts=await Promise.all([enter(guest),enter(competitor)])
  assert.deepEqual(attempts.map(attempt=>attempt.statusCode).sort(),[200,403])
  const registeredDevice=attempts[0].statusCode===200?guest.device:competitor.device
  assert.equal((await enter({device:registeredDevice,resume:true})).statusCode,200)
  const wrong=['00000','00001','00002'].find(code=>code!==invite.body.code && code!==second.body.code)
  for(let attempt=0;attempt<8;attempt++)
    assert.equal((await enter({...stranger,name:'Convidado',invite:wrong})).statusCode,403)
  assert.equal((await enter({...stranger,name:'Convidado',invite:second.body.code})).statusCode,429)
  assert.equal((await enter({device:registeredDevice,resume:true})).statusCode,200)
})

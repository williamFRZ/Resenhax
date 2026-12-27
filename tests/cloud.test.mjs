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
  const enter=body=>new Promise((resolve,reject)=>{
    const req=request({host:'127.0.0.1',port,path:'/api/enter',method:'POST',
      headers:{Host:'chat.example.org',Origin:origin,'Content-Type':'application/json'}},res=>{
        res.resume()
        res.on('end',()=>resolve(res))
      })
    req.on('error',reject)
    req.end(JSON.stringify(body))
  })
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
})

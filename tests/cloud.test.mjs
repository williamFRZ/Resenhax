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
  const register=invite=>new Promise((resolve,reject)=>{
    const req=request({host:'127.0.0.1',port,path:'/api/enter',method:'POST',
      headers:{Host:'chat.example.org',Origin:origin,'Content-Type':'application/json'}},res=>{
        res.resume()
        res.on('end',()=>resolve(res))
      })
    req.on('error',reject)
    req.end(JSON.stringify({name:'owner',device:randomBytes(32).toString('hex'),invite}))
  })
  assert.equal((await register('')).statusCode,403)
  const res=await register(bootstrap)
  assert.equal(res.statusCode,200)
  assert.match(res.headers['set-cookie'][0],/^__Host-brasa=.+; HttpOnly; SameSite=Strict; Path=\/; Max-Age=31536000; Secure$/)
  assert.equal((await register(bootstrap)).statusCode,403)
})

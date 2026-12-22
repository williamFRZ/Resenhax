import { test } from 'node:test'
import assert from 'node:assert/strict'
import { generate } from 'selfsigned'
import { X509Certificate } from 'node:crypto'
import { vpnAddress, parseInvite, matchesCertificate } from '../server/radmin.mjs'
const ip='26.1.2.3'
const pin='b'.repeat(64)
const address='wecall://'+ip+':4391/'+pin

test('A hospedagem exige uma interface Radmin com um IPv4 válido',()=>{
  const adapter=[{internal:false,address:ip}]
  assert.equal(vpnAddress({'Radmin VPN':adapter}),ip)
  assert.throws(()=>vpnAddress({Ethernet:adapter}))
  assert.throws(()=>vpnAddress({'Radmin VPN':[{address:'192.168.5.1'}]}))
  assert.throws(()=>vpnAddress({'Radmin VPN':[]}))
})
test('Convite fixado ao IP da VPN e código não incluído no endereço salvo',()=>{
  assert.equal(parseInvite(address+'#convite='+'a'.repeat(24)).address,address)
  assert.equal(parseInvite(address).origin,'https://'+ip+':4391')
  for (const bad of [address+'?x',address+'/extra',address.substring(0,address.length-1),
    address.replace(':4391',':80'),address.replace(ip,'127.0.0.1'),address.replace(ip,'26.0.0.256'),
    address.replace(ip,ip+'@example.org'),address+'#convite=curto']) assert.throws(()=>parseInvite(bad))
})
test('O certificado precisa corresponder ao IP, à impressão digital e à validade',async()=>{
  const {cert}=await generate([{name:'commonName',value:ip}],{
    extensions:[{name:'subjectAltName',altNames:[{type:7,ip}]}]
  })
  const id=fingerprint(cert)
  function fingerprint(pem) { return new X509Certificate(pem).fingerprint256.replaceAll(':','').toLowerCase() }
  assert.equal(matchesCertificate(cert,ip,id),true)
  assert.equal(matchesCertificate(cert,ip,pin),false)
  assert.equal(matchesCertificate(cert,'26.1.2.4',id),false)
  assert.equal(matchesCertificate(cert,ip,id,0),false)
  assert.equal(matchesCertificate(cert,ip,id,Date.now()+2*365*86400000),false)
  assert.equal(matchesCertificate('invalid',ip,id),false)
})

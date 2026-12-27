import {mkdtempSync, rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import assert from 'node:assert/strict'
import test from 'node:test'
import startup from '../desktop/host-startup.cjs'

function fixture(t) {
  const data=mkdtempSync(join(tmpdir(),'resenhax-startup-'))
  t.after(()=>rmSync(data,{force:true,recursive:true}))
  let registration
  const app={
    setLoginItemSettings(options) {
      registration=options.openAtLogin ? {...options,scope:'user'} : undefined
    },
    getLoginItemSettings({path}) {
      return {openAtLogin:false,launchItems:registration?.path===path ? [registration] : []}
    }
  }
  const first=join(data,'old','Resenhax.exe')
  const latest=join(data,'new','Resenhax.exe')
  return {app,first,latest,old:startup.hostStartup(app,data,first),current:startup.hostStartup(app,data,latest)}
}

test('reads the named startup entry and moves it to the new executable',t=>{
  const {old,current}=fixture(t)
  old.set(true)
  assert.equal(old.enabled(),true)
  current.migrate()
  assert.equal(old.enabled(),false)
  assert.equal(current.enabled(),true)
  current.set(false)
  assert.equal(current.enabled(),false)
})

test('preserves the Windows startup toggle when moving a disabled entry',t=>{
  const {app,first,latest,old,current}=fixture(t)
  old.set(true)
  app.setLoginItemSettings({name:'ResenhaxRadmin',path:first,openAtLogin:true,enabled:false})
  current.migrate()
  assert.equal(current.enabled(),false)
  assert.equal(app.getLoginItemSettings({path:latest}).launchItems[0].enabled,false)
})

test('does not report success when Windows rejects registration',t=>{
  const {app,current}=fixture(t)
  app.setLoginItemSettings=()=>{}
  assert.throws(()=>current.set(true),/Windows não confirmou/)
})

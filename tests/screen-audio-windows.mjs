import assert from 'node:assert/strict'
import {execFileSync,spawn} from 'node:child_process'
import {once} from 'node:events'
import {mkdtemp} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join,resolve} from 'node:path'

const fixture=join(await mkdtemp(join(tmpdir(),'resenhax-audio-teste-')),'Tone.exe')
const compiler=join(process.env.SystemRoot,'Microsoft.NET','Framework64','v4.0.30319','csc.exe')
execFileSync(compiler,['/nologo','/out:'+fixture,'/r:System.Windows.Forms.dll',resolve('tests/fixtures/ScreenAudioTone.cs')],{stdio:'inherit'})
const children=[]
function launch(exe,args){
  const child=spawn(exe,args,{windowsHide:exe!==fixture,stdio:['ignore','pipe','inherit']})
  children.push(child)
  return child
}
async function tone(...args){
  const child=launch(fixture,args)
  const [bytes]=await once(child.stdout,'data',{signal:AbortSignal.timeout(8000)})
  assert.equal(String(bytes).trim(),'ready')
  return child
}
const capture=resolve('bin/screen-audio.exe')
async function sample(owner,...selection){
  const child=launch(capture,[String(owner.pid),...selection])
  let audio=Buffer.alloc(0)
  let limit
  try{
    return await new Promise((done,fail)=>{
      child.once('error',fail)
      child.once('exit',code=>fail(Error('Captura encerrou: '+code)))
      limit=setTimeout(()=>fail(Error('A captura não entregou áudio.')),9000)
      child.stdout.on('data',bytes=>{
        audio=Buffer.concat([audio,bytes])
        assert.equal(audio[0],1)
        if(audio.length>=44100*4+1)done(audio.subarray(1))
      })
    })
  }finally{clearTimeout(limit);child.kill()}
}
function level(bytes,hz){
  let re=0,im=0
  const frames=Math.floor(bytes.length/4)
  for(let i=0;i<frames;i++){
    const value=bytes.readInt16LE(i*4)
    const angle=2*Math.PI*hz*i/44100
    re+=value*Math.cos(angle)
    im+=value*Math.sin(angle)
  }
  return Math.round(Math.hypot(re,im)*2/frames)
}
try{
  const owner=await tone('0')
  const hidden=await tone('440','minimized')
  const visible=await tone('880')
  const list=execFileSync(capture,[String(owner.pid),'--list'],{encoding:'utf8'})
  const start=child=>{
    const row=list.match(new RegExp('^'+child.pid+' (\\d+) ','m'))
    assert.ok(row,'Aplicativo deve aparecer na lista de áudio: '+child.pid)
    return [String(child.pid),row[1]]
  }
  const all=await sample(owner)
  const justHidden=await sample(owner,...start(hidden))
  const justVisible=await sample(owner,...start(visible))
  const measured=[all,justHidden,justVisible].map(pcm=>[level(pcm,440),level(pcm,880)])
  console.log('Níveis dos tons 440/880 Hz no áudio do PC, só no app em segundo plano e só no outro app:',measured)
  assert.ok(measured[0].every(value=>value>100))
  assert.ok(measured[1][0]>100 && measured[1][1]<measured[1][0]/12)
  assert.ok(measured[2][1]>100 && measured[2][0]<measured[2][1]/12)
  if(process.argv.includes('--desktop')){
    const desktop=spawn(process.execPath,['tests/desktop-community.mjs'],{
      stdio:'inherit',env:{...process.env,RESENHAX_TEST_AUDIO_TONES:'1'}
    })
    assert.equal((await once(desktop,'exit'))[0],0)
  }
}finally{
  for(const child of children)child.kill()
}

import assert from 'node:assert/strict'
import {test} from 'node:test'
import {createHash} from 'node:crypto'
import {cp,mkdir,mkdtemp,readFile,writeFile,rm} from 'node:fs/promises'
import {dirname,join,resolve} from 'node:path'
import {execFileSync} from 'node:child_process'
import updater from '../desktop/updater.cjs'

const {createUpdater,findUpdate,installUpdate,newerInstalled,pruneOldVersions,stableInstallation,stableExe}=updater
const version='0.4.0-beta.12'
const name='Resenhax-'+version+'-Windows-x64.zip'
const url='https://github.com/williamFRZ/Resenhax/releases/download/v'+version+'/'+name
const digest='sha256:'+'a'.repeat(64)
const release={tag_name:'v'+version,published_at:'2026-01-01',prerelease:true,
  assets:[{name,browser_download_url:url,state:'uploaded',size:20,digest}]}

test('O limite do GitHub suspende consultas sem descartar o pacote já encontrado',async t=>{
  const now=1_800_000_000_000
  t.mock.timers.enable({apis:['Date'],now})
  let requests=0
  const instance=createUpdater({version:'0.4.0-beta.9',enabled:true,onChange:()=>{},
    fetcher:async()=>{
      requests++
      if(requests===2)return new Response(null,{status:403,headers:{
        'x-ratelimit-remaining':'0','x-ratelimit-reset':String(now/1000+120)
      }})
      return Response.json([release])
    }})
  assert.equal(await instance.check(),true)
  assert.equal(await instance.check({fresh:true}),true)
  assert.equal(instance.state().available,version)
  t.mock.timers.tick(60_000)
  assert.equal(await instance.check({fresh:true}),true)
  assert.equal(requests,2)
  t.mock.timers.tick(60_000)
  assert.equal(await instance.check(),true)
  assert.equal(requests,3)
})

test('O limite sem pacote conhecido informa a pausa até a próxima consulta',async()=>{
  let requests=0
  const instance=createUpdater({version,enabled:true,onChange:()=>{},
    fetcher:async()=>{
      requests++
      return new Response(null,{status:429,headers:{'retry-after':'120'}})
    }})
  assert.equal(await instance.check({fresh:true}),false)
  assert.equal(instance.state().phase,'unreachable')
  assert.match(instance.state().error,/retomada automaticamente/)
  assert.equal(await instance.check(),false)
  assert.equal(requests,1)
})

test('Notas do GitHub acompanham o ZIP selecionado e as notas locais funcionam offline',async()=>{
  const versionAtual='0.4.0-beta.9'
  let online=true
  const instance=createUpdater({version:versionAtual,enabled:true,bundledNotes:'Resumo local',onChange:()=>{},
    fetcher:async()=>{
      if(!online)throw Error('Sem conexão')
      return Response.json([{...release,body:'## Correções'}, {...release,tag_name:'v'+versionAtual,body:''}])
    }})
  assert.equal(instance.state().installedNotes.text,'Resumo local')
  await instance.check()
  assert.equal(instance.state().installedNotes.version,versionAtual)
  assert.equal(instance.state().availableNotes.version,version)
  assert.equal(instance.state().availableNotes.text,'## Correções')
  online=false
  await instance.check()
  assert.equal(instance.state().installedNotes.text,'Resumo local')
  assert.equal(instance.state().availableNotes.text,'## Correções')
})

test('Ao iniciar a atualização, a consulta atualizada ignora a versão anterior em cache',async()=>{
  let newest=release
  let fail=false
  const instance=createUpdater({version:'0.4.0-beta.9',enabled:true,onChange:()=>{},
    fetcher:async(_url,{headers})=>{
      if(fail)throw Error('Sem conexão')
      if(headers['If-None-Match'])return new Response(null,{status:304})
      return Response.json([release,newest],{headers:{etag:'release-list'}})
    }})
  await instance.check()
  assert.equal(instance.state().available,version)
  const old='0.4.0-beta.12', next='0.4.0-beta.13'
  newest={...release,tag_name:'v'+next,assets:[{...release.assets[0],
    name:name.replace(old,next),browser_download_url:url.replaceAll(old,next)}]}
  await instance.check()
  assert.equal(instance.state().available,old)
  assert.equal(await instance.check({fresh:true}),true)
  assert.equal(instance.state().available,next)
  fail=true
  assert.equal(await instance.check({fresh:true}),false)
  assert.match(instance.state().error,/versão mais recente/)
})

test('Seleção de atualização reconhece betas e exige um ZIP verificado do repositório',()=>{
  assert.equal(findUpdate([release],'0.4.0-beta.9')?.version,version)
  const unprefixedUrl=url.replace('/download/v','/download/')
  const unprefixed={...release,tag_name:version,assets:[{...release.assets[0],browser_download_url:unprefixedUrl}]}
  assert.equal(findUpdate([unprefixed],'0.4.0-beta.9')?.url,unprefixedUrl)
  assert.equal(findUpdate([release],'0.4.0'),null)
  assert.equal(findUpdate([{...release,draft:true}],'0.4.0-beta.9'),null)
  assert.equal(findUpdate([{...release,assets:[{...release.assets[0],digest:null}]}],'0.4.0-beta.9'),null)
})

test('Atualizador baixa, verifica e prepara o executável em pasta de versão', {skip:process.platform!=='win32'}, async()=>{
  await mkdir('test-results',{recursive:true})
  const data=await mkdtemp(resolve('test-results','update-fixture-'))
  const source=join(data,'origem')
  await mkdir(join(source,'resources','app'),{recursive:true})
  await writeFile(join(source,'Resenhax.exe'),'executável de teste, sem código')
  await writeFile(join(source,'resources.pak'),'recursos')
  const appFiles=join(source,'resources','app')
  await mkdir(join(appFiles,'desktop'))
  await mkdir(join(appFiles,'bin'))
  await writeFile(join(appFiles,'desktop','main.cjs'),'app')
  await writeFile(join(appFiles,'desktop','preload.cjs'),'preload')
  await writeFile(join(appFiles,'bin','screen-audio.exe'),'captura')
  await writeFile(join(source,'resources','app','package.json'),JSON.stringify({name:'resenhax',version}))
  const zip=join(data,'fixture.zip')
  execFileSync('tar.exe',['-a','-cf',zip,'-C',source,'.'],{windowsHide:true})
  const bytes=await readFile(zip)
  const asset={version,url,size:bytes.length,digest:'sha256:'+createHash('sha256').update(bytes).digest('hex')}
  const fetcher=async()=>new Response(bytes)
  await assert.rejects(installUpdate({...asset,digest},data,()=>{},fetcher),/verificação do ZIP/)
  assert.equal(await newerInstalled(data,'0.4.0-beta.9'),undefined)
  const exe=await installUpdate(asset,data,()=>{},fetcher)
  assert.equal(await readFile(exe,'utf8'),'executável de teste, sem código')
  assert.equal(await newerInstalled(data,'0.4.0-beta.9'),exe)
  await writeFile(join(dirname(exe),'arquivo-do-usuario.txt'),'fora do pacote')
  assert.equal(await stableInstallation(data,exe,version),stableExe(data))
  await assert.rejects(readFile(join(dirname(stableExe(data)),'arquivo-do-usuario.txt')),{code:'ENOENT'})
  assert.equal(await readFile(stableExe(data),'utf8'),'executável de teste, sem código')
  await pruneOldVersions(data,'1.0.0',stableExe(data))
  assert.equal(await readFile(exe,'utf8'),'executável de teste, sem código','instalações antigas precisam encontrar a versão de transição')
  const next=join(data,'versoes','1.0.1-test')
  await cp(source,next,{recursive:true})
  await writeFile(join(next,'resources','app','package.json'),JSON.stringify({name:'resenhax',version:'1.0.1'}))
  await writeFile(join(next,'Resenhax.exe'),'nova versão')
  await writeFile(join(next,'.resenhax-version'),'1.0.1')
  assert.equal(await stableInstallation(data,join(next,'Resenhax.exe'),'1.0.1'),stableExe(data))
  assert.equal(await readFile(stableExe(data),'utf8'),'nova versão')
  assert.equal(await readFile(join(data,'Aplicativo.previous','Resenhax.exe'),'utf8'),'executável de teste, sem código')
  await rm(join(dirname(exe),'resources','app','bin','screen-audio.exe'))
  await rm(join(next,'resources','app','bin','screen-audio.exe'))
  assert.equal(await newerInstalled(data,'0.4.0-beta.9'),undefined,'não deve abrir uma cópia incompleta mesmo com marcador')
})

test('A limpeza mantém o executável ativo, versões mais novas e pastas não gerenciadas',async()=>{
  await mkdir('test-results',{recursive:true})
  const data=await mkdtemp(resolve('test-results','test-clean-'))
  const base=join(data,'versoes')
  async function fixture(name,version){
    const target=join(base,name)
    await mkdir(target,{recursive:true})
    await writeFile(join(target,'Resenhax.exe'),'fixture')
    if(version)await writeFile(join(target,'.resenhax-version'),version)
    return join(target,'Resenhax.exe')
  }
  const old=await fixture('0.4.5-A','0.4.5')
  const unknown=await fixture('0.4.4-B')
  const active=await fixture('0.4.7-A','0.4.7')
  const duplicate=await fixture('0.4.7-B','0.4.7')
  const next=await fixture('0.4.8-A','0.4.8')
  await pruneOldVersions(data,'0.4.7',active)
  for(const path of [old,duplicate])await assert.rejects(readFile(path),{code:'ENOENT'})
  for(const path of [unknown,active,next])assert.equal(await readFile(path,'utf8'),'fixture')
})

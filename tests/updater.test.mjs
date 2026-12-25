import assert from 'node:assert/strict'
import {test} from 'node:test'
import {createHash} from 'node:crypto'
import {mkdir,mkdtemp,readFile,writeFile} from 'node:fs/promises'
import {join,resolve} from 'node:path'
import {execFileSync} from 'node:child_process'
import updater from '../desktop/updater.cjs'

const {findUpdate,installUpdate,newerInstalled}=updater
const version='0.4.0-beta.12'
const name='Resenhax-'+version+'-Windows-x64.zip'
const url='https://github.com/williamFRZ/Resenhax/releases/download/v'+version+'/'+name
const digest='sha256:'+'a'.repeat(64)
const release={tag_name:'v'+version,published_at:'2026-01-01',prerelease:true,
  assets:[{name,browser_download_url:url,state:'uploaded',size:20,digest}]}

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
})

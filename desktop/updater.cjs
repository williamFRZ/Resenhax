const {createHash}=require('node:crypto')
const {createWriteStream}=require('node:fs')
const {cp,mkdir,mkdtemp,readFile,rename,rm,writeFile,lstat,realpath,readdir}=require('node:fs/promises')
const {join,resolve,relative,sep,dirname,isAbsolute}=require('node:path')
const {Readable,Transform}=require('node:stream')
const {pipeline}=require('node:stream/promises')
const {setTimeout:wait}=require('node:timers/promises')
const yauzl=require('yauzl')

const repo='williamFRZ/Resenhax'
const endpoint='https://api.github.com/repos/'+repo+'/releases?per_page=24'
const limit=512*1024*1024
const archiveHosts=new Set(['github.com','release-assets.githubusercontent.com','objects.githubusercontent.com'])
const versionPattern=/^(\d{1,6})\.(\d{1,6})\.(\d{1,6})(?:-(alpha|beta|rc)\.(\d{1,6}))?$/

function parts(version) {
  const match=versionPattern.exec(version)
  return match && [...match.slice(1,4).map(Number),['alpha','beta','rc',undefined].indexOf(match[4]),Number(match[5] || 0)]
}
function compare(a,b) {
  const first=parts(a),second=parts(b)
  if(!first || !second)return 0
  for(let i=0;i<first.length;i++)if(first[i]!==second[i])return first[i]-second[i]
  return 0
}
function releaseNotes(release,version) {
  return {
    version,
    text:typeof release.body==='string' ? release.body.trim().slice(0,16000) : '',
    url:'https://github.com/'+repo+'/releases/tag/'+release.tag_name
  }
}

function findUpdate(releases,current) {
  if(!Array.isArray(releases))return null
  const choices=[]
  for(const release of releases) {
    if(release.draft || !release.published_at || typeof release.tag_name!=='string')continue
    const version=release.tag_name.replace(/^v/,'')
    if(!parts(version) || compare(version,current)<=0)continue
    const name='Resenhax-'+version+'-Windows-x64.zip'
    const url='https://github.com/'+repo+'/releases/download/'+release.tag_name+'/'+name
    const asset=release.assets?.find(asset=>asset.name===name && asset.browser_download_url===url && asset.state==='uploaded' &&
      Number.isSafeInteger(asset.size) && asset.size>0 && asset.size<=limit && /^sha256:[a-f0-9]{64}$/i.test(asset.digest))
    if(asset)choices.push({version,url,size:asset.size,digest:asset.digest.toLowerCase(),notes:releaseNotes(release,version)})
  }
  return choices.sort((a,b)=>compare(b.version,a.version))[0] || null
}

async function downloadArchive(asset,file,progress,fetcher=fetch) {
  let address=new URL(asset.url)
  const signal=AbortSignal.timeout(10*60*1000)
  for(let hop=0;hop<5;hop++){
    if(address.protocol!=='https:' || !archiveHosts.has(address.hostname) || address.port || address.username || address.password)
      throw new Error('O GitHub retornou um endereço de download inválido.')
    const response=await fetcher(address,{redirect:'manual',signal})
    if([301,302,303,307,308].includes(response.status)) {
      const next=response.headers.get('location')
      await response.body?.cancel()
      if(!next)break
      address=new URL(next,address)
      continue
    }
    if(!response.ok || !response.body)break
    const hash=createHash('sha256')
    let bytes=0
    const meter=new Transform({transform(chunk,_encoding,done){
      bytes+=chunk.length
      if(bytes>asset.size)return done(new Error('O tamanho do ZIP não confere.'))
      hash.update(chunk)
      progress(Math.floor(bytes*100/asset.size))
      done(null,chunk)
    }})
    await pipeline(Readable.fromWeb(response.body),meter,createWriteStream(file,{flags:'wx'}),{signal})
    if(bytes!==asset.size || 'sha256:'+hash.digest('hex')!==asset.digest)throw new Error('A verificação do ZIP falhou.')
    return
  }
  throw new Error('Não foi possível baixar o pacote no GitHub.')
}

async function unpack(zipPath,folder,version) {
  const archive=await yauzl.openPromise(zipPath,{lazyEntries:true,strictFileNames:true})
  let size=0,count=0
  try{
    for await(const entry of archive.eachEntry()) {
      if(++count>20000 || (size+=entry.uncompressedSize)>1024*1024*1024)throw new Error('O pacote ocupa mais espaço que o esperado.')
      const name=entry.fileName.replace(/^\.\//,'').replace(/\/$/,'')
      if(!name || name==='.')continue
      if(name.split('/').some(part=>!part || /[<>:"\\|?*\x00-\x1f]|[. ]$/.test(part) ||
        /^(con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(?:\.|$)/i.test(part)))throw new Error('Caminho inválido no pacote.')
      const mode=(entry.externalFileAttributes>>>16)&0xf000
      if(mode!==0 && mode!==0x4000 && mode!==0x8000)throw new Error('Tipo de arquivo inválido no pacote.')
      const target=resolve(folder,name)
      const rel=relative(folder,target)
      if(!rel || rel==='..' || rel.startsWith('..'+sep))throw new Error('Caminho fora da pasta de atualização.')
      if(entry.fileName.endsWith('/'))await mkdir(target,{recursive:true})
      else {
        await mkdir(resolve(target,'..'),{recursive:true})
        await pipeline(await archive.openReadStreamPromise(entry),createWriteStream(target,{flags:'wx'}))
      }
    }
  }finally{archive.close()}
  return validateInstallation(folder,version)
}

async function validateInstallation(folder,version) {
  const appFolder=join(folder,'resources','app')
  const manifest=JSON.parse(await readFile(join(appFolder,'package.json'),'utf8'))
  if(manifest.name!=='resenhax' || manifest.version!==version)
    throw new Error('A versão dentro do pacote não confere.')
  const exe=join(folder,'Resenhax.exe')
  const files=[exe,join(folder,'resources.pak'),join(appFolder,'desktop','main.cjs'),
    join(appFolder,'desktop','preload.cjs'),join(appFolder,'bin','screen-audio.exe')]
  const installed=await Promise.all(files.map(file=>lstat(file).catch(()=>null)))
  if(installed.some(file=>!file?.isFile() || file.size===0))
    throw new Error('A instalação do Resenhax está incompleta.')
  return exe
}

async function installUpdate(asset,data,progress,fetcher=fetch) {
  const versions=join(data,'versoes')
  await mkdir(versions,{recursive:true})
  const folder=await mkdtemp(join(versions,asset.version+'-'))
  const zip=join(folder,'download.zip')
  try{
    await downloadArchive(asset,zip,progress,fetcher)
    progress(null)
    const exe=await unpack(zip,folder,asset.version)
    await rm(zip)
    // This marker is only created after verification and extraction.
    await writeFile(join(folder,'.resenhax-version'),asset.version,{flag:'wx'})
    return exe
  }catch(error){
    const child=relative(versions,folder)
    if(child && !child.startsWith('..') && !child.includes(sep))
      await rm(folder,{recursive:true,force:true}).catch(()=>{})
    throw error
  }
}

async function newerInstalled(data,current) {
  const base=join(data,'versoes')
  const dirs=await readdir(base,{withFileTypes:true}).catch(()=>[])
  let next
  for(const dir of dirs) {
    if(!dir.isDirectory() || !/^[a-z0-9.-]+$/i.test(dir.name))continue
    const folder=join(base,dir.name)
    const version=await readFile(join(folder,'.resenhax-version'),'utf8').catch(()=>'')
    if(compare(version,next?.version || current)<=0 || !dir.name.startsWith(version+'-'))continue
    const exe=await validateInstallation(folder,version).catch(()=>null)
    if(exe)next={version,exe}
  }
  return next?.exe
}

const stableExe=data=>join(data,'Aplicativo','Resenhax.exe')
const packagedFiles=new Set([
  'Resenhax.exe','resources','locales','Licencas','LICENSE','LICENSES.chromium.html',
  'ATUALIZACOES.md','SONS.md','LEIA-ME.txt','version','resources.pak',
  'chrome_100_percent.pak','chrome_200_percent.pak','icudtl.dat','snapshot_blob.bin','v8_context_snapshot.bin',
  'd3dcompiler_47.dll','dxcompiler.dll','electron_wer.dll','ffmpeg.dll',
  'vk_swiftshader.dll','vk_swiftshader_icd.json','vulkan-1.dll'
])

async function stableInstallation(data,sourceExe,version){
  const exe=stableExe(data)
  const folder=dirname(exe)
  const backup=folder+'.previous'
  const backupVersion=await readFile(join(backup,'.resenhax-version'),'utf8').catch(()=>'')
  if(parts(backupVersion) && !await lstat(folder).catch(()=>null)){
    await validateInstallation(backup,backupVersion)
    await rename(backup,folder)
  }
  const existing=(await readFile(join(folder,'.resenhax-version'),'utf8').catch(()=>'')).trim()
  const installed=parts(existing) && await validateInstallation(folder,existing).catch(()=>null)
  if(installed && compare(existing,version)>=0)return installed
  await mkdir(data,{recursive:true})
  const source=dirname(sourceExe)
  const relativeData=relative(source,data)
  if(!relativeData || (!relativeData.startsWith('..'+sep) && relativeData!=='..' && !isAbsolute(relativeData)))return null
  const pending=await mkdtemp(join(data,'prepara-app-'))
  try{
    await cp(source,pending,{recursive:true,force:true,verbatimSymlinks:true,
      filter:async entry=>{
        const top=relative(source,entry).split(sep)[0]
        return (!top || packagedFiles.has(top)) && !(await lstat(entry)).isSymbolicLink()
      }})
    await validateInstallation(pending,version)
    await writeFile(join(pending,'.resenhax-version'),version)
    if(installed){
      await clearStableBackup(data)
      for(let attempt=0;;attempt++){
        try {await rename(folder,backup);break}
        catch(error){
          if(attempt>=12 || !['EPERM','EACCES','EBUSY'].includes(error.code))throw error
          await wait(250)
        }
      }
    }
    try{await rename(pending,folder)}
    catch(error){
      if(installed)await rename(backup,folder)
      throw error
    }
    const versions=join(data,'versoes')
    if(!installed && relative(versions,dirname(source))==='' && parts(version))
      await writeFile(join(source,'.resenhax-bridge'),version).catch(()=>{})
    return exe
  }finally{await rm(pending,{recursive:true,force:true}).catch(()=>{})}
}

async function clearStableBackup(data){
  const backup=dirname(stableExe(data))+'.previous'
  const info=await lstat(backup).catch(()=>null)
  if(!info?.isDirectory() || info.isSymbolicLink())return
  const version=await readFile(join(backup,'.resenhax-version'),'utf8').catch(()=>'')
  if(parts(version) && await validateInstallation(backup,version).catch(()=>null))
    await rm(backup,{recursive:true,force:true,maxRetries:2,retryDelay:300})
}

async function pruneOldVersions(data,current,execPath) {
  if(!parts(current))return
  const dataPath=await realpath(data).catch(()=>null)
  if(!dataPath)return
  const base=await realpath(join(data,'versoes')).catch(()=>null)
  if(!base || relative(dataPath,base).toLowerCase()!=='versoes')return
  const active=dirname(await realpath(execPath).catch(()=>resolve(execPath)))
  const managedActive=dirname(active).toLowerCase()===base.toLowerCase() ||
    active.toLowerCase()===dirname(stableExe(dataPath)).toLowerCase()
  for(const item of await readdir(base,{withFileTypes:true})){
    if(!item.isDirectory() || !/^[a-z0-9.-]+$/i.test(item.name))continue
    const folder=await realpath(join(base,item.name)).catch(()=>null)
    if(!folder || relative(base,folder).toLowerCase()!==item.name.toLowerCase() || folder.toLowerCase()===active.toLowerCase())continue
    const version=await readFile(join(folder,'.resenhax-version'),'utf8').catch(()=>'')
    if(!parts(version) || !item.name.startsWith(version+'-'))continue
    if(await readFile(join(folder,'.resenhax-bridge'),'utf8').catch(()=>'')===version)continue
    const order=compare(version,current)
    if(order<0 || (order===0 && managedActive))
      await rm(folder,{recursive:true,force:true,maxRetries:2,retryDelay:300}).catch(()=>{})
  }
}

function createUpdater({version,enabled,data,onChange,fetcher=fetch, bundledNotes=''}) {
  let asset=null,etag,checking,busy=false
  let retryAt=0
  const rateLimitMessage='O GitHub limitou temporariamente as consultas. A verificação será retomada automaticamente.'
  let installedNotes={version,text:bundledNotes}
  let state={phase:enabled?'checking':'disabled',version,installedNotes}
  const publish=(phase,extra={})=>{
    state={phase,version,available:asset?.version,availableNotes:asset?.notes,installedNotes,...extra}
    onChange(state)
  }
  async function refresh(fresh) {
    if(Date.now()<retryAt){
      if(!asset && fresh)publish('unreachable',{error:rateLimitMessage})
      return Boolean(asset)
    }
    try {
      const response=await fetcher(endpoint,{
        redirect:'error',headers:{Accept:'application/vnd.github+json','User-Agent':'Resenhax-Desktop',
          ...(fresh?{'Cache-Control':'no-cache'}:etag?{'If-None-Match':etag}:{})},signal:AbortSignal.timeout(8000)
      })
      const limited=response.status===429 || (response.status===403 &&
        (response.headers.has('retry-after') || response.headers.get('x-ratelimit-remaining')==='0'))
      if(limited){
        const now=Date.now()
        const retryAfter=response.headers.get('retry-after')
        const delay=Number(retryAfter)
        const retryHeader=retryAfter && (Number.isFinite(delay)?now+delay*1000:Date.parse(retryAfter))
        const reset=response.headers.get('x-ratelimit-remaining')==='0' &&
          Number(response.headers.get('x-ratelimit-reset'))*1000
        retryAt=Math.max(retryHeader || 0,reset || 0,now+60_000)
        await response.body?.cancel()
        publish(asset?'available':'unreachable',asset?{}:{error:rateLimitMessage})
        return Boolean(asset)
      }
      if(response.status!==304){
        if(!response.ok)throw new Error('O GitHub não respondeu.')
        const releases=await response.json()
        if(!Array.isArray(releases))throw new Error('Resposta de atualizações inválida.')
        asset=findUpdate(releases,version)
        const installed=releases.find(release=>!release.draft && release.published_at &&
          (release.tag_name===version || release.tag_name==='v'+version))
        if(installed){
          const notes=releaseNotes(installed,version)
          installedNotes={...notes,text:notes.text || bundledNotes}
        }
        etag=response.headers.get('etag')
      }
      publish(asset?'available':'current')
      return true
    }catch{
      publish(asset?'available':'unreachable',fresh?{error:'Não foi possível conferir a versão mais recente no GitHub. Tente novamente.'}:{})
      return false
    }
  }
  async function check({fresh=false}={}) {
    if(!enabled || busy)return false
    if(checking){
      if(!fresh)return checking
      await checking
      return check({fresh:true})
    }
    checking=refresh(fresh)
    try{return await checking}
    finally{checking=null}
  }
  async function install() {
    if(!asset || busy || !enabled)return null
    busy=true
    try{
      publish('downloading',{progress:0})
      let previous=0
      return await installUpdate(asset,data,value=>{
        if(value===null)publish('installing')
        else if(value!==previous){previous=value;publish('downloading',{progress:value})}
      },fetcher)
    }catch(error){
      publish('available',{error:error.message})
      throw error
    }finally{busy=false}
  }
  return {state:()=>state,check,install}
}

module.exports={createUpdater,newerInstalled,findUpdate,installUpdate,pruneOldVersions,stableInstallation,stableExe,clearStableBackup}

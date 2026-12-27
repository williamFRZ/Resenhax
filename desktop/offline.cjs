const {createHash,randomBytes}=require('node:crypto')
const {createWriteStream}=require('node:fs')
const {mkdir,rename,rm}=require('node:fs/promises')
const {join}=require('node:path')
const {Readable}=require('node:stream')
const {pipeline}=require('node:stream/promises')
const {StringDecoder}=require('node:string_decoder')

const allowed=new Set(['image/png','image/jpeg','image/gif','image/webp','audio/webm','audio/wav','audio/mpeg','application/octet-stream'])
const escape=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[char])
const head='<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; img-src data:; media-src data:"><title>Histórico do Resenhax</title><style>body{max-width:1000px;margin:20px auto;padding:0 14px;background:#e9faff;color:#162c40;font:15px system-ui}article{padding:8px 12px;background:white;margin:6px 0;border-radius:10px}p{white-space:pre-wrap;overflow-wrap:anywhere}img{display:block;max-width:min(500px,100%);max-height:360px}time{color:#3b5f77;font-size:12px}</style>'

function media(item) {
  if(item?.omitted)return '<p>Mídia omitida pelo limite da cópia local.</p>'
  if(!item || !allowed.has(item.mime) || typeof item.data!=='string' ||
    !/^[A-Za-z0-9+/]+={0,2}$/.test(item.data))return ''
  const url='data:'+item.mime+';base64,'+item.data
  if(item.mime.startsWith('image/'))return '<img loading="lazy" alt="'+escape(item.name)+'" src="'+url+'">'
  if(item.mime.startsWith('audio/'))return '<audio controls preload="none" src="'+url+'"></audio>'
  return '<a href="'+url+'" download="'+escape(item.name)+'">'+escape(item.name)+'</a>'
}

async function* document(lines) {
  yield head
  for await(const line of lines){
    const row=JSON.parse(line)
    if(row.type==='server')yield '<h1>'+escape(row.title)+'</h1><p>Cópia local salva em '+new Date().toLocaleString('pt-BR')+'.</p>'
    if(row.type==='channel')yield '<h2>'+escape(row.title)+'</h2>'
    if(row.type==='message'){
      const sent=Number.isFinite(row.sent)?new Date(row.sent).toLocaleString('pt-BR'):''
      yield '<article><b>'+escape(row.author)+'</b> <time>'+escape(sent)+'</time><p>'+escape(row.text)+'</p>'
      if(Array.isArray(row.poll))yield '<ul>'+row.poll.map(option=>'<li>'+escape(option)+'</li>').join('')+'</ul>'
      yield media(row.asset)+'</article>'
    }
  }
  yield '</html>'
}

async function* readLines(input) {
  const decoder=new StringDecoder('utf8')
  let pending=[],total=0
  for await(const chunk of input){
    total+=chunk.length
    if(total>170*1024*1024)throw Error('O histórico excedeu o limite da cópia local.')
    const pieces=decoder.write(chunk).split('\n')
    pending.push(pieces[0])
    if(pieces.length===1)continue
    yield pending.join('')
    for(let i=1;i<pieces.length-1;i++)yield pieces[i]
    pending=[pieces.at(-1)]
  }
  const last=pending.join('')+decoder.end()
  if(last)yield last
}

async function saveOffline(folder,{session,site,key},previous,signal) {
  const headers=previous?.tag?{'If-None-Match':previous.tag}:{}
  const response=await session.fetch(site+'/api/archive',{credentials:'include',redirect:'error',headers,signal})
  if(response.status===304)return previous
  const id=response.headers.get('x-resenhax-archive')
  if(!response.ok || !/^[\w-]{16}-\d+$/.test(id??'') || !response.body)return previous
  const token=createHash('sha256').update(key+'|'+id).digest('hex').slice(0,20)
  const file=join(folder,'Resenhax-'+token+'.html')
  const temp=join(folder,'resenhax-temporario-'+randomBytes(10).toString('hex'))
  await mkdir(folder,{recursive:true})
  const input=Readable.fromWeb(response.body)
  try{
    await pipeline(Readable.from(document(readLines(input))),createWriteStream(temp,{flags:'wx'}),{signal})
    await rename(temp,file)
    return {file,tag:response.headers.get('etag')}
  }finally{
    input.destroy()
    await rm(temp,{force:true}).catch(()=>{})
  }
}

module.exports={saveOffline}

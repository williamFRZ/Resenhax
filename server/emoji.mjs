import catalog from 'emojibase-data/pt/compact.json' with {type:'json'}

export const emojis=catalog.flatMap(entry=>[
  entry,...(entry.skins ?? []).map(skin=>({...skin,tags:entry.tags}))
]).sort((a,b)=>(a.order ?? Infinity)-(b.order ?? Infinity))

const supported=new Set(emojis.map(entry=>entry.unicode))
export const validEmoji=value=>supported.has(value)

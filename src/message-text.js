const tokenPattern=/(https?:\/\/[^\s<>\x60]+)|(\x60[^\x60\n]+\x60)|(\*\*[^*\n]+\*\*)|(~~[^~\n]+~~)|(\|\|[^|\n]+\|\|)|(\*[^*\n]+\*|_[^_\n]+_)|(?<![\p{L}\p{N}_.@])(@"[^"\n]{1,28}"|@[\p{L}\p{N}\p{M}_.-]{1,28}(?![\p{L}\p{N}\p{M}_-]))/giu

export function messageTokens(text) {
  const tokens=[]
  let offset=0
  for(const match of text.matchAll(tokenPattern)) {
    if(match.index>offset)tokens.push({kind:'text',value:text.slice(offset,match.index)})
    const [whole,url,code,bold,strike,spoiler,italic,mention]=match
    if(url) {
      const value=url.replace(/[.,!?;:)]+$/,'')
      tokens.push({kind:'link',value})
      if(value!==url)tokens.push({kind:'text',value:url.slice(value.length)})
    } else if(code)tokens.push({kind:'code',value:code.slice(1,-1)})
    else if(bold)tokens.push({kind:'bold',value:bold.slice(2,-2)})
    else if(strike)tokens.push({kind:'strike',value:strike.slice(2,-2)})
    else if(spoiler)tokens.push({kind:'spoiler',value:spoiler.slice(2,-2)})
    else if(italic)tokens.push({kind:'italic',value:italic.slice(1,-1)})
    else if(mention)tokens.push({kind:'mention',value:mention.startsWith('@"')?mention.slice(2,-1):mention.slice(1).replace(/\.+$/,'')})
    if(mention && !mention.startsWith('@"') && /\.$/.test(mention))
      tokens.push({kind:'text',value:mention.match(/\.+$/)[0]})
    offset=match.index+whole.length
  }
  if(offset<text.length)tokens.push({kind:'text',value:text.slice(offset)})
  return tokens
}

export function mentionsUser(text,name) {
  return messageTokens(text).some(token=>token.kind==='mention' && token.value.toLowerCase()===name.toLowerCase())
}

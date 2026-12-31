import workletUrl from './screen-audio-worklet.js?url&no-inline'

export async function openScreenAudio(desktop, onFailure) {
  const context=new AudioContext({sampleRate:44100})
  const destination=context.createMediaStreamDestination()
  const [track]=destination.stream.getAudioTracks()
  const nodes=new Map()
  let unsubscribe, closed=false
  const remove=source=>{
    const node=nodes.get(source)
    if(!node)return
    node.port.close()
    node.disconnect()
    nodes.delete(source)
  }
  const close=()=>{
    if(closed)return
    closed=true
    unsubscribe?.()
    for(const source of nodes.keys())remove(source)
    track.stop()
    context.close().catch(()=>{})
  }
  try {
    await context.audioWorklet.addModule(workletUrl)
    const fail=()=>{close();onFailure()}
    unsubscribe=desktop.onScreenPcm((bytes,source)=>{
      if(bytes===null)return source?remove(source):fail()
      let node=nodes.get(source)
      if(!node){
        node=new AudioWorkletNode(context,'screen-audio',{numberOfInputs:0,outputChannelCount:[2]})
        node.connect(destination)
        node.onprocessorerror=fail
        nodes.set(source,node)
      }
      node.port.postMessage(bytes.buffer,[bytes.buffer])
    })
    await context.resume()
    if(!await desktop.screenAudio(true) || closed)throw Error('Captura indisponível')
    return {track,close}
  } catch(error) {
    close()
    throw error
  }
}

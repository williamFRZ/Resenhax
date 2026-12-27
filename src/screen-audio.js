import workletUrl from './screen-audio-worklet.js?url&no-inline'

export async function openScreenAudio(desktop, onFailure) {
  const context=new AudioContext({sampleRate:44100})
  const destination=context.createMediaStreamDestination()
  const [track]=destination.stream.getAudioTracks()
  let node, unsubscribe, closed=false
  const close=()=>{
    if(closed)return
    closed=true
    unsubscribe?.()
    node?.port.close()
    node?.disconnect()
    track.stop()
    context.close().catch(()=>{})
  }
  try {
    await context.audioWorklet.addModule(workletUrl)
    node=new AudioWorkletNode(context,'screen-audio',{numberOfInputs:0,outputChannelCount:[2]})
    node.connect(destination)
    const fail=()=>{close();onFailure()}
    node.onprocessorerror=fail
    unsubscribe=desktop.onScreenPcm(bytes=>{
      if(bytes===null)return fail()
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

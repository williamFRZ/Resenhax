import workletUrl from '@sapphi-red/web-noise-suppressor/rnnoiseWorklet.js?url'
import wasmUrl from '@sapphi-red/web-noise-suppressor/rnnoise.wasm?url'
import simdUrl from '@sapphi-red/web-noise-suppressor/rnnoise_simd.wasm?url'

const modules=new WeakMap()
let engine
async function denoiser(context) {
  if(!engine)engine=import('@sapphi-red/web-noise-suppressor').then(async api=>({
    Node:api.RnnoiseWorkletNode,
    wasmBinary:await api.loadRnnoise({url:wasmUrl,simdUrl})
  })).catch(error=>{engine=null;throw error})
  if(!modules.has(context))modules.set(context,context.audioWorklet.addModule(workletUrl).catch(error=>{
    modules.delete(context)
    throw error
  }))
  const [{Node,wasmBinary}]=await Promise.all([engine,modules.get(context)])
  return new Node(context,{wasmBinary,maxChannels:1})
}

export function voiceEffect(mode,noise,onFallback) {
  const nodes=[]
  let oscillator, filterNode, ownContext
  const processor={
    name:'resenhax-'+mode+(noise?'-noise':''),
    async init({track,audioContext}) {
      let ctx=audioContext
      if(noise && ctx.sampleRate!==48000) {
        try{ownContext=new AudioContext({sampleRate:48000});ctx=ownContext}catch{}
      }
      if(ctx.state==='suspended')ctx.resume().catch(()=>{})
      const input=ctx.createMediaStreamSource(new MediaStream([track]))
      const output=ctx.createMediaStreamDestination()
      nodes.push(input,output)
      let source=input
      if(noise) {
        try {
          if(ctx.sampleRate!==48000)throw Error('Taxa de amostragem incompatível')
          filterNode=await denoiser(ctx)
          input.connect(filterNode)
          source=filterNode
        }catch{
          await track.applyConstraints({noiseSuppression:true}).catch(()=>{})
          onFallback()
        }
      }
      if(mode==='radio') {
        const filter=ctx.createBiquadFilter()
        filter.type='bandpass';filter.frequency.value=1300;filter.Q.value=.7
        source.connect(filter).connect(output);nodes.push(filter)
      } else if(mode==='robot') {
        const gain=ctx.createGain();gain.gain.value=.5
        oscillator=ctx.createOscillator();oscillator.frequency.value=35
        const depth=ctx.createGain();depth.gain.value=.5
        oscillator.connect(depth).connect(gain.gain)
        source.connect(gain).connect(output);oscillator.start()
        nodes.push(gain,depth)
      } else source.connect(output)
      processor.processedTrack=output.stream.getAudioTracks()[0]
    },
    async destroy(){
      try{oscillator?.stop()}catch{}
      filterNode?.disconnect()
      filterNode?.destroy()
      filterNode=null
      oscillator=null
      nodes.splice(0).forEach(node=>node.disconnect())
      processor.processedTrack?.stop()
      const ctx=ownContext
      ownContext=null
      if(ctx && ctx.state!=='closed')await ctx.close().catch(()=>{})
    },
    async restart(options){await processor.destroy();await processor.init(options)}
  }
  return processor
}

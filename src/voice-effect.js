export function voiceEffect(mode) {
  const nodes=[]
  let oscillator
  const processor={
    name:'resenhax-'+mode,
    async init({track,audioContext:ctx}) {
      const source=ctx.createMediaStreamSource(new MediaStream([track]))
      const output=ctx.createMediaStreamDestination()
      nodes.push(source,output)
      if(mode==='radio') {
        const filter=ctx.createBiquadFilter()
        filter.type='bandpass';filter.frequency.value=1300;filter.Q.value=.7
        source.connect(filter).connect(output);nodes.push(filter)
      } else {
        const gain=ctx.createGain();gain.gain.value=.5
        oscillator=ctx.createOscillator();oscillator.frequency.value=35
        const depth=ctx.createGain();depth.gain.value=.5
        oscillator.connect(depth).connect(gain.gain)
        source.connect(gain).connect(output);oscillator.start()
        nodes.push(gain,depth)
      }
      processor.processedTrack=output.stream.getAudioTracks()[0]
    },
    async destroy(){try{oscillator?.stop()}catch{};nodes.splice(0).forEach(node=>node.disconnect());processor.processedTrack?.stop()},
    async restart(options){await processor.destroy();await processor.init(options)}
  }
  return processor
}

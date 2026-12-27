class ScreenAudioProcessor extends AudioWorkletProcessor {
  constructor() {
    super()
    this.buffer=new Int16Array(2*Math.ceil(sampleRate*.2))
    this.read=0
    this.queued=0
    this.primed=false
    this.port.onmessage=({data})=>{
      const incoming=new Int16Array(data)
      const samples=incoming.subarray(Math.max(0,incoming.length-this.buffer.length))
      const discard=Math.max(0,this.queued+samples.length-this.buffer.length)
      this.read=(this.read+discard)%this.buffer.length
      this.queued-=discard
      const start=(this.read+this.queued)%this.buffer.length
      const first=Math.min(samples.length,this.buffer.length-start)
      this.buffer.set(samples.subarray(0,first),start)
      this.buffer.set(samples.subarray(first),0)
      this.queued+=samples.length
    }
  }

  process(_inputs,[[left,right]]) {
    if(this.queued<left.length*2)this.primed=false
    if(!this.primed && this.queued<sampleRate*.12)return true
    this.primed=true
    for(let i=0;i<left.length;i++){
      left[i]=this.buffer[this.read]/32768
      right[i]=this.buffer[this.read+1]/32768
      this.read=(this.read+2)%this.buffer.length
    }
    this.queued-=left.length*2
    return true
  }
}

registerProcessor('screen-audio',ScreenAudioProcessor)

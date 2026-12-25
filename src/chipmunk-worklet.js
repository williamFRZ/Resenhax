/* global AudioWorkletProcessor, registerProcessor, sampleRate */

class ChipmunkProcessor extends AudioWorkletProcessor {
  constructor() {
    super()
    this.window = Math.round(sampleRate * .046)
    this.minDelay = Math.round(sampleRate * .006)
    const ringSize = 2 ** Math.ceil(Math.log2(this.window + this.minDelay + 2))
    this.ring = new Float32Array(ringSize)
    this.mask = ringSize - 1
    this.write = 0
    this.phase = 0
    this.stopped = false
    this.port.onmessage = ({data}) => { if (data === 'stop') this.stopped = true }
    // Raise the voice by nine semitones without changing the pace of speech.
    this.phaseStep = (2 ** (9 / 12) - 1) / this.window
  }

  read(phase) {
    const index = this.write - this.minDelay - (1 - phase) * this.window
    const previous = Math.floor(index)
    const fraction = index - previous
    const a = this.ring[previous & this.mask]
    const b = this.ring[(previous + 1) & this.mask]
    return a + (b - a) * fraction
  }

  process(inputs, outputs) {
    if (this.stopped) return false
    const input = inputs[0]?.[0]
    const output = outputs[0]?.[0]
    if (!output) return true

    for (let i = 0; i < output.length; i++) {
      this.ring[this.write] = input?.[i] ?? 0
      // Crossfade between two readers so a reader can reset while silent.
      const phase = this.phase
      const otherPhase = (phase + .5) % 1
      const weight = .5 - .5 * Math.cos(2 * Math.PI * phase)
      output[i] = this.read(phase) * weight + this.read(otherPhase) * (1 - weight)
      this.write = (this.write + 1) & this.mask
      this.phase = (phase + this.phaseStep) % 1
    }
    return true
  }
}

registerProcessor('resenhax-chipmunk', ChipmunkProcessor)

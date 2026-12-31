// No input is routed to the speakers. Only synthesized notes reach the monitor.
class Capture extends AudioWorkletProcessor {
  constructor() {
    super()
    this.block = new Float32Array(Math.round(sampleRate / 100))
    this.pos = 0
  }
  process(inputs) {
    const buf = inputs[0][0]
    if (buf)
      for (const x of buf) {
        this.block[this.pos++] = x
        if (this.pos === this.block.length) {
          this.port.postMessage(this.block)
          this.pos = 0
        }
      }
    return true
  }
}
registerProcessor('capture', Capture)

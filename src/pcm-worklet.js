class CompanionPcmProcessor extends AudioWorkletProcessor {
  constructor() {
    super()
    this.buffer = new Float32Array(1024)
    this.used = 0
  }

  process(inputs) {
    const input = inputs[0]?.[0]
    if (!input) return true
    for (const sample of input) {
      this.buffer[this.used++] = sample
      if (this.used === this.buffer.length) {
        this.port.postMessage(this.buffer, [this.buffer.buffer])
        this.buffer = new Float32Array(1024)
        this.used = 0
      }
    }
    return true
  }
}

registerProcessor('companion-pcm', CompanionPcmProcessor)

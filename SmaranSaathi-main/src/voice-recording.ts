import processorUrl from './pcm-worklet.js?url&no-inline'

const sampleRate = 16000
const maxFrames = 15 * sampleRate
const minimumFrames = sampleRate / 4

function wav(frames: Float32Array[], count: number) {
  const buffer = new ArrayBuffer(44 + count * 2)
  const data = new DataView(buffer)
  const text = (offset: number, value: string) => {
    for (let i = 0; i < value.length; i++) data.setUint8(offset + i, value.charCodeAt(i))
  }
  text(0, 'RIFF')
  data.setUint32(4, buffer.byteLength - 8, true)
  text(8, 'WAVEfmt ')
  data.setUint32(16, 16, true)
  data.setUint16(20, 1, true)
  data.setUint16(22, 1, true)
  data.setUint32(24, sampleRate, true)
  data.setUint32(28, sampleRate * 2, true)
  data.setUint16(32, 2, true)
  data.setUint16(34, 16, true)
  text(36, 'data')
  data.setUint32(40, count * 2, true)
  let index = 0
  for (const frame of frames) {
    for (const value of frame) {
      const clipped = Math.max(-1, Math.min(1, value))
      data.setInt16(44 + index++ * 2, clipped * (clipped < 0 ? 32768 : 32767), true)
    }
  }
  return new Blob([buffer], { type: 'audio/wav' })
}

export type VoiceRecording = { finish: () => Blob | null }

export async function startRecording(signal: AbortSignal, onLimit: () => void, options?: { endOnSilence?: boolean }): Promise<VoiceRecording> {
  if (!navigator.mediaDevices?.getUserMedia || !window.AudioContext || !window.AudioWorkletNode) {
    throw new DOMException('Microphone capture is unavailable.', 'NotSupportedError')
  }
  const context = new AudioContext({ sampleRate })
  let stream: MediaStream | undefined
  let node: AudioWorkletNode | undefined
  let source: MediaStreamAudioSourceNode | undefined
  let timer: number | undefined
  let closed = false
  const frames: Float32Array[] = []
  let count = 0
  let lastSound = 0
  function close() {
    if (closed) return
    closed = true
    window.clearTimeout(timer)
    if (node) {
      node.port.onmessage = null
      node.port.close()
      node.disconnect()
    }
    source?.disconnect()
    stream?.getTracks().forEach(track => track.stop())
    void context.close().catch(() => {})
    frames.length = 0
    signal.removeEventListener('abort', close)
  }
  signal.addEventListener('abort', close, { once: true })
  try {
    const resume = context.resume()
    const capture = navigator.mediaDevices.getUserMedia({ audio: {
      channelCount: { ideal: 1 }, echoCancellation: true, noiseSuppression: true, autoGainControl: true,
    } })
      .then(result => {
        if (closed) result.getTracks().forEach(track => track.stop())
        else stream = result
        return result
      })
    const [input] = await Promise.all([capture, resume, context.audioWorklet.addModule(processorUrl)])
    signal.throwIfAborted()
    if (context.sampleRate !== sampleRate) throw new DOMException('Unsupported recording sample rate.', 'NotSupportedError')
    node = new AudioWorkletNode(context, 'companion-pcm', { channelCount: 1, channelCountMode: 'explicit' })
    node.port.onmessage = ({ data }: MessageEvent<Float32Array>) => {
      const frame = data.subarray(0, maxFrames - count)
      frames.push(frame)
      count += frame.length
      if (options?.endOnSilence) {
        let energy = 0
        for (const value of frame) energy += value * value
        if (frame.length && Math.sqrt(energy / frame.length) > 0.012) lastSound = count
        if (lastSound ? count - lastSound >= sampleRate * 2.2 : count >= sampleRate * 6) {
          onLimit()
          return
        }
      }
      if (count >= maxFrames) onLimit()
    }
    source = context.createMediaStreamSource(input)
    source.connect(node).connect(context.destination)
    timer = window.setTimeout(onLimit, 15000)
    return {
      finish() {
        const clip = count >= minimumFrames && (!options?.endOnSilence || lastSound > 0) ? wav(frames, count) : null
        close()
        return clip
      },
    }
  } catch (error) {
    close()
    throw error
  }
}

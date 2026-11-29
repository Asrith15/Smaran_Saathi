import { useRef } from 'react'
import { RequestError } from './api-data'

export type AudioData = { mimeType: 'audio/wav'; base64: string }
export type Turn = { transcript: string; reply: string; audio: AudioData | null; replay: string }

export async function sendRecording<T = Turn>(path: string, clip: Blob, signal: AbortSignal) {
  const response = await fetch(`/api${path}`, {
    method: 'POST', headers: { 'Content-Type': 'audio/wav' },
    body: clip, signal: AbortSignal.any([signal, AbortSignal.timeout(30000)]),
  })
  if (!response.ok) throw new RequestError(response.status, 'Voice request failed.')
  return (await response.json()).data as T
}

function playbackUrl(audio: AudioData) {
  const decoded = atob(audio.base64)
  const bytes = Uint8Array.from(decoded, character => character.charCodeAt(0))
  return URL.createObjectURL(new Blob([bytes], { type: audio.mimeType }))
}


export function useVoicePlayback() {
  const current = useRef<{ media: HTMLAudioElement; url: string } | null>(null)

  function stop() {
    const item = current.current
    if (!item) return
    current.current = null
    item.media.pause()
    item.media.removeAttribute('src')
    item.media.load()
    URL.revokeObjectURL(item.url)
  }

  async function play(data: AudioData, started: () => void, ended: () => void, failed: () => void) {
    stop()
    const url = playbackUrl(data)
    const media = new Audio(url)
    current.current = { media, url }
    started()
    function finish(callback: () => void) {
      if (current.current?.media !== media) return
      stop()
      callback()
    }
    media.onended = () => finish(ended)
    media.onerror = () => finish(failed)
    try { await media.play() } catch { finish(failed) }
  }

  return { play, stop, isPlaying: () => current.current !== null }
}

import { useEffect, useRef, useState } from 'react'
import { RequestError, request } from './api-data'

export type AudioData = { mimeType: 'audio/wav' | 'audio/mpeg'; base64: string }
export type Turn = { transcript: string; reply: string; audio: AudioData | null; replay: string; audioIssue?: string; navigationEvent?: { kind: string; target: string } }

export async function sendRecording<T = Turn>(path: string, clip: Blob, signal: AbortSignal) {
  const response = await fetch(`/api${path}`, {
    method: 'POST', headers: { 'Content-Type': 'audio/wav' },
    body: clip, signal: AbortSignal.any([signal, AbortSignal.timeout(30000)]),
  })
  if (!response.ok) {
    const payload = response.headers.get('content-type')?.includes('application/json') ? await response.json().catch(() => undefined) : undefined
    const message = typeof payload?.error?.message === 'string' ? payload.error.message : 'Voice request failed.'
    throw new RequestError(response.status, message)
  }
  return (await response.json()).data as T
}

function playbackUrl(audio: AudioData) {
  const decoded = atob(audio.base64)
  const bytes = Uint8Array.from(decoded, character => character.charCodeAt(0))
  return URL.createObjectURL(new Blob([bytes], { type: audio.mimeType }))
}


const activeAudio = new Set<HTMLAudioElement>()

export function voicePlaybackActive() {
  return [...activeAudio].some(media => !media.paused)
}

export function useVoicePlayback() {
  const current = useRef<{ media: HTMLAudioElement; url: string } | null>(null)

  function stop() {
    const item = current.current
    if (!item) return
    current.current = null
    activeAudio.delete(item.media)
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
    activeAudio.add(media)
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

  return {
    play, stop, isPlaying: () => current.current !== null,
    pause: () => current.current?.media.pause(),
    resume: () => current.current?.media.play(),
    setRate: (rate: number) => { if (current.current) current.current.media.playbackRate = rate },
  }
}

export function usePatientVoice(patientId?: string) {
  const [available, setAvailable] = useState<boolean | null>(null)
  useEffect(() => {
    if (!patientId) return
    const controller = new AbortController()
    request<{ available: boolean }>(`/patients/${patientId}/voice`, undefined,
      AbortSignal.any([controller.signal, AbortSignal.timeout(5000)]))
      .then(result => { if (!controller.signal.aborted) setAvailable(result.available) })
      .catch(() => { if (!controller.signal.aborted) setAvailable(false) })
    return () => controller.abort()
  }, [patientId])
  return patientId ? available : false
}

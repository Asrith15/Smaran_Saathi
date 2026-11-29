import { useEffect, useRef, useState } from 'react'
import type { DemoPatient } from './demo'
import { RequestError, request } from './api-data'
import { usePatientLanguage } from './patient-language'
import { Badge, ButtonLink } from './ui'
import { startRecording, type VoiceRecording } from './voice-recording'
import { DemoVoiceCompanion } from './voice-companion'

type Phase = 'Ready' | 'Allow microphone' | 'Listening' | 'Thinking' | 'Speaking' | 'Error'
type Pace = 'normal' | 'gentle' | 'slow'
type AudioData = { mimeType: 'audio/wav'; base64: string }
type Turn = { transcript: string; reply: string; audio: AudioData | null; replay: string }

const tags = { Tamil: 'ta', English: 'en', Hindi: 'hi', Telugu: 'te', Kannada: 'kn', Malayalam: 'ml' }

async function sendRecording(path: string, clip: Blob, signal: AbortSignal) {
  const response = await fetch(`/api${path}`, {
    method: 'POST', headers: { 'Content-Type': 'audio/wav' },
    body: clip, signal: AbortSignal.any([signal, AbortSignal.timeout(30000)]),
  })
  if (!response.ok) throw new RequestError(response.status, 'Voice request failed.')
  return (await response.json()).data as Turn
}

function playbackUrl(audio: AudioData) {
  const decoded = atob(audio.base64)
  const bytes = Uint8Array.from(decoded, character => character.charCodeAt(0))
  return URL.createObjectURL(new Blob([bytes], { type: audio.mimeType }))
}

function LiveCompanion({ patient, useDemo }: { patient: DemoPatient; useDemo: () => void }) {
  const { language, t } = usePatientLanguage()
  const [phase, setPhase] = useState<Phase>('Ready')
  const [pace, setPace] = useState<Pace>(patient.profile?.voiceSpeed === 'Slow' ? 'gentle' : 'normal')
  const [feedback, setFeedback] = useState('')
  const [turn, setTurn] = useState<Turn>()
  const path = `/patients/${patient.id}/voice`
  const recording = useRef<VoiceRecording | null>(null)
  const operation = useRef<AbortController | null>(null)
  const playing = useRef<{ media: HTMLAudioElement; url: string } | null>(null)

  function releasePlayback() {
    const current = playing.current
    if (!current) return
    playing.current = null
    current.media.pause()
    current.media.removeAttribute('src')
    current.media.load()
    URL.revokeObjectURL(current.url)
  }

  useEffect(() => () => {
    operation.current?.abort()
    releasePlayback()
    recording.current = null
  }, [])

  function cancel() {
    operation.current?.abort()
    operation.current = null
    recording.current = null
    setPhase('Ready')
    setFeedback('Cancelled. You can try again whenever you’re ready.')
  }

  async function play(audio: AudioData) {
    releasePlayback()
    const url = playbackUrl(audio)
    const media = new Audio(url)
    playing.current = { media, url }
    setPhase('Speaking')
    media.onended = () => {
      if (playing.current?.media !== media) return
      releasePlayback()
      setPhase('Ready')
    }
    const failed = () => {
      if (playing.current?.media !== media) return
      releasePlayback()
      setPhase('Ready')
      setFeedback('Audio could not play. Tap Repeat response to try again.')
    }
    media.onerror = failed
    try { await media.play() } catch { failed() }
  }

  async function finishRecording() {
    const recorder = recording.current
    const current = operation.current
    if (!recorder || !current) return
    recording.current = null
    const clip = recorder.finish()
    if (!clip) {
      setPhase('Error')
      setFeedback('That was a short recording. Try speaking for a little longer.')
      operation.current = null
      return
    }
    setPhase('Thinking')
    try {
      const result = await sendRecording(`${path}/turn?language=${encodeURIComponent(language)}&pace=${pace}`, clip, current.signal)
      if (current.signal.aborted) return
      setTurn(result)
      if (result.audio) await play(result.audio)
      else {
        setPhase('Ready')
        setFeedback('Voice output is unavailable right now. You can read the reply or try Repeat response.')
      }
    } catch (error) {
      if (current.signal.aborted) return
      setPhase('Error')
      setFeedback(error instanceof RequestError && error.status === 422 ? 'I couldn’t hear that clearly. You can try again.'
        : error instanceof RequestError && [401, 403, 404].includes(error.status) ? 'Voice access is no longer available. You can return home or try the demo.'
        : error instanceof RequestError && error.status === 429 ? 'Let’s take a short break before trying voice again.'
        : 'Voice is taking a little longer today. You can try again or use the demo.')
    } finally {
      if (operation.current === current) operation.current = null
    }
  }

  async function listen() {
    if (operation.current || playing.current) return
    const current = new AbortController()
    operation.current = current
    setFeedback('')
    setPhase('Allow microphone')
    try {
      const recorder = await startRecording(current.signal, () => { void finishRecording() })
      if (current.signal.aborted) return
      recording.current = recorder
      setPhase('Listening')
    } catch (error) {
      if (current.signal.aborted) return
      operation.current = null
      setPhase('Error')
      setFeedback(error instanceof DOMException && (error.name === 'NotAllowedError' || error.name === 'SecurityError')
        ? 'Microphone access was blocked. Allow it in your browser, then tap Try again.'
        : 'The microphone could not start. Check your browser or try the voice demo.')
    }
  }

  async function repeat(slower = false) {
    if (!turn || operation.current || playing.current) return
    setFeedback('')
    if (turn.audio && !slower) {
      await play(turn.audio)
      return
    }
    const current = new AbortController()
    operation.current = current
    setPhase('Thinking')
    try {
      const { audio } = await request<{ audio: AudioData }>(`${path}/replay`, {
        method: 'POST', body: { replay: turn.replay, pace: slower ? 'slow' : pace },
      }, AbortSignal.any([current.signal, AbortSignal.timeout(12000)]))
      if (current.signal.aborted) return
      if (slower) {
        setPace('slow')
        setFeedback('Slower pace selected.')
      }
      setTurn({ ...turn, audio })
      await play(audio)
    } catch {
      if (current.signal.aborted) return
      setPhase('Ready')
      setFeedback('That reply couldn’t play again. You can try a new conversation.')
    } finally {
      if (operation.current === current) operation.current = null
    }
  }

  const idle = phase === 'Ready' || phase === 'Error'
  const cancellable = ['Allow microphone', 'Listening', 'Thinking'].includes(phase)

  return <main className="voice-companion">
    <div className="voice-header">
      <Badge>{t('Voice Companion')}</Badge>
      <ButtonLink to="/patient" secondary>{t('Exit to Patient Home')}</ButtonLink>
    </div>
    <header className="voice-heading">
      <h1>{t('Voice Companion')}</h1>
      <p>{t('Language')} <strong>{language}</strong></p>
      <p>Your recording and reply are processed by Sarvam for this turn. Use fictional details in this preview.</p>
    </header>
    <section className="voice-interaction" aria-label="Voice controls">
      <div className={`voice-orb voice-${phase.toLowerCase()}`} aria-hidden="true"><span /><span /><span /><span /><span /></div>
      <p className="voice-state" role="status">{t(phase)}</p>
      <p>{phase === 'Listening' ? 'Speak when you’re ready. Tap again to send.'
        : phase === 'Allow microphone' ? 'Allow microphone access when your browser asks.'
        : phase === 'Thinking' ? 'One moment while I prepare a reply.'
        : phase === 'Speaking' ? 'You can stop the reply whenever you like.'
        : 'Tap to speak for up to 15 seconds.'}</p>
      <button type="button" className="button voice-talk" disabled={!idle && phase !== 'Listening'}
        onClick={() => { if (phase === 'Listening') void finishRecording(); else void listen() }}>
        {t(phase === 'Listening' ? 'Stop and send' : phase === 'Error' ? 'Try again' : 'Tap to talk')}
      </button>
      <div className="action-row voice-actions">
        {cancellable && <button type="button" className="button button-secondary" onClick={cancel}>{t('Cancel')}</button>}
        <button type="button" className="button button-secondary" disabled={!turn || !idle} onClick={() => void repeat()}>{t('Repeat response')}</button>
        <button type="button" className="button button-secondary" disabled={!turn || !idle || pace === 'slow'} onClick={() => void repeat(true)}>{t('Speak slower')}</button>
        <button type="button" className="button button-secondary" disabled={phase !== 'Speaking'} onClick={() => {
          releasePlayback()
          setPhase('Ready')
          setFeedback('Reply stopped.')
        }}>{t('Stop speaking')}</button>
      </div>
      {feedback && <p role={phase === 'Error' ? 'alert' : 'status'}>{feedback}</p>}
    </section>
    <section className="card voice-transcript" aria-label={t('Conversation')}>
      <details open={!!turn}>
        <summary>{t('Conversation')}</summary>
        <div role="log" aria-label="Conversation transcript">
          {turn && <div className="voice-turn">
            <div className="voice-prompt"><strong>You</strong><p lang={tags[language]}>{turn.transcript}</p></div>
            <div className="voice-reply"><strong>{t('Companion')}</strong><p lang={tags[language]}>{turn.reply}</p></div>
          </div>}
        </div>
      </details>
    </section>
    <button className="button button-secondary" type="button" onClick={useDemo}>Use voice demo</button>
  </main>
}

export function VoiceCompanion({ patient, connectedPatient }: { patient?: DemoPatient; connectedPatient?: DemoPatient }) {
  const [mode, setMode] = useState<'checking' | 'live' | 'demo'>(connectedPatient ? 'checking' : 'demo')
  const { language, t } = usePatientLanguage()
  const id = connectedPatient?.id
  useEffect(() => {
    if (!id) return
    const controller = new AbortController()
    request<{ available: boolean }>(`/patients/${id}/voice`, undefined,
      AbortSignal.any([controller.signal, AbortSignal.timeout(5000)]))
      .then(value => { if (!controller.signal.aborted) setMode(value.available ? 'live' : 'demo') })
      .catch(() => { if (!controller.signal.aborted) setMode('demo') })
    return () => controller.abort()
  }, [id])

  if (mode === 'checking') return <main className="voice-companion">
    <ButtonLink to="/patient" secondary>{t('Exit to Patient Home')}</ButtonLink>
    <p role="status">Getting the companion ready…</p>
  </main>
  if (mode === 'live' && connectedPatient) {
    return <LiveCompanion key={language} patient={connectedPatient} useDemo={() => setMode('demo')} />
  }
  return <DemoVoiceCompanion key={language} patient={patient} />
}

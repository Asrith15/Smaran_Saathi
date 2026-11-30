import { useVoicePlayback, sendRecording, type AudioData, type Turn } from './voice-client'
import { useEffect, useRef, useState } from 'react'
import type { DemoPatient } from './demo'
import { RequestError, request } from './api-data'
import { usePatientLanguage } from './patient-language'
import { Badge, ButtonLink } from './ui'
import { startRecording, type VoiceRecording } from './voice-recording'
import { DemoVoiceCompanion } from './voice-companion'

type Phase = 'Ready' | 'Allow microphone' | 'Listening' | 'Thinking' | 'Speaking' | 'Error'
type Pace = 'normal' | 'gentle' | 'slow'
const tags = { Tamil: 'ta', English: 'en', Hindi: 'hi', Telugu: 'te', Kannada: 'kn', Malayalam: 'ml', Bengali: 'bn' }

function LiveCompanion({ patient, useDemo }: { patient: DemoPatient; useDemo: () => void }) {
  const { language, t } = usePatientLanguage()
  const [phase, setPhase] = useState<Phase>('Ready')
  const [pace, setPace] = useState<Pace>(patient.profile?.voiceSpeed === 'Slow' ? 'gentle' : 'normal')
  const [feedback, setFeedback] = useState('')
  const [turn, setTurn] = useState<Turn>()
  const path = `/patients/${patient.id}/agent/patient`
  const recording = useRef<VoiceRecording | null>(null)
  const operation = useRef<AbortController | null>(null)
  const playback = useVoicePlayback()

  useEffect(() => () => {
    operation.current?.abort()
    playback.stop()
    recording.current = null
  }, [])

  function cancel() {
    operation.current?.abort()
    operation.current = null
    recording.current = null
    setPhase('Ready')
    setFeedback('Cancelled. You can try again whenever you’re ready.')
  }

  function play(audio: AudioData) {
    return playback.play(audio, () => setPhase('Speaking'), () => setPhase('Ready'), () => {
      setPhase('Ready')
      setFeedback(t('Audio could not play. The reply is shown below.'))
    })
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
      const result = await sendRecording(`${path}/voice?language=${encodeURIComponent(language)}&pace=${pace}`, clip, current.signal)
      if (current.signal.aborted) return
      setTurn(result)
      
      // Handle navigation events
      if (result.navigationEvent) {
        const event = result.navigationEvent as { kind: string; target: string }
        if (event.kind === 'story') {
          setTimeout(() => window.location.hash = '/patient/stories', 500)
        } else if (event.kind === 'activity') {
          setTimeout(() => window.location.hash = '/patient/activities', 500)
        } else if (event.kind === 'page') {
          if (event.target === 'family') window.location.hash = '/patient/family'
          else if (event.target === 'today') window.location.hash = '/patient/today'
          else if (event.target === 'activities') window.location.hash = '/patient/activities'
          else if (event.target === 'stories') window.location.hash = '/patient/stories'
          else if (event.target === 'home') window.location.hash = '/patient'
        }
      }
      
      if (result.audio) await play(result.audio)
      else if (result.audioIssue) {
        setPhase('Ready')
        setFeedback(result.audioIssue)
      } else {
        setPhase('Ready')
        setFeedback(t('The speech reply could not be generated. The reply is shown below.'))
      }
    } catch (error) {
      if (current.signal.aborted) return
      setPhase('Error')
      const issue = error instanceof RequestError && [
        'Set SARVAM_API_KEY in the server environment and restart the API.',
        'The configured speech key was rejected. Ask an administrator to check SARVAM_API_KEY.',
        'The speech provider quota was reached. Ask an administrator to check provider billing.',
      ].includes(error.message)
      setFeedback(issue && error instanceof RequestError ? t(error.message)
        : error instanceof RequestError && error.status === 422 ? t('I didn’t catch that. Please try saying it another way.')
        : t('The agent is temporarily unavailable.'))
    } finally {
      if (operation.current === current) operation.current = null
    }
  }

  async function listen() {
    if (operation.current || playback.isPlaying()) return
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
      const message = error instanceof DOMException ? `${error.name}: ${error.message}` : String(error)
      console.error('[VOICE] Microphone error:', message)
      setFeedback(t('Microphone test failed. Check permission and try again.') + ` (${message})`)
    }
  }

  async function repeat(slower = false) {
    if (!turn || operation.current || playback.isPlaying()) return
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
      <p>{t('Your recording and reply are processed by Sarvam for this turn. Use fictional details in this preview.')}</p>
    </header>
    <section className="voice-interaction" aria-label="Voice controls">
      <div className={`voice-orb voice-${phase.toLowerCase()}`} aria-hidden="true"><span /><span /><span /><span /><span /></div>
      <p className="voice-state" role="status">{t(phase)}</p>
      <p>{phase === 'Listening' ? 'Speak when you’re ready. Tap again to send.'
        : phase === 'Allow microphone' ? 'Allow microphone access when your browser asks.'
        : phase === 'Thinking' ? 'One moment while I prepare a reply.'
        : phase === 'Speaking' ? 'You can stop the reply whenever you like.'
        : t('Tap to speak for up to 15 seconds.')}</p>
      <button type="button" className="button voice-talk" disabled={!idle && phase !== 'Listening'}
        onClick={() => { if (phase === 'Listening') void finishRecording(); else void listen() }}>
        {t(phase === 'Listening' ? 'Stop and send' : phase === 'Error' ? 'Try again' : 'Tap to talk')}
      </button>
      <div className="action-row voice-actions">
        {cancellable && <button type="button" className="button button-secondary" onClick={cancel}>{t('Cancel')}</button>}
        <button type="button" className="button button-secondary" disabled={!turn || !idle} onClick={() => void repeat()}>{t('Repeat response')}</button>
        <button type="button" className="button button-secondary" disabled={!turn || !idle || pace === 'slow'} onClick={() => void repeat(true)}>{t('Speak slower')}</button>
        <button type="button" className="button button-secondary" disabled={phase !== 'Speaking'} onClick={() => {
          playback.stop()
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
  const [mode, setMode] = useState<'checking' | 'live' | 'demo' | 'unavailable'>(connectedPatient ? 'checking' : 'demo')
  const [issue, setIssue] = useState('')
  const { language, t } = usePatientLanguage()
  const id = connectedPatient?.id
  useEffect(() => {
    if (!id) return
    const controller = new AbortController()
    request<{ available: boolean; issue?: string }>(`/patients/${id}/agent/patient`, undefined,
      AbortSignal.any([controller.signal, AbortSignal.timeout(5000)]))
      .then(value => {
        if (controller.signal.aborted) return
        setIssue(value.issue ?? '')
        setMode(value.available ? 'live' : 'unavailable')
      })
      .catch(() => {
        if (controller.signal.aborted) return
        setIssue('The agent is temporarily unavailable.')
        setMode('unavailable')
      })
    return () => controller.abort()
  }, [id])

  if (mode === 'checking') return <main className="voice-companion">
    <ButtonLink to="/patient" secondary>{t('Exit to Patient Home')}</ButtonLink>
    <p role="status">Getting the companion ready…</p>
  </main>
  if (mode === 'live' && connectedPatient) {
    return <LiveCompanion key={language} patient={connectedPatient} useDemo={() => setMode('demo')} />
  }
  if (mode === 'unavailable') return <main className="voice-companion">
    <div className="voice-header">
      <Badge>{t('Voice Companion')}</Badge>
      <ButtonLink to="/patient" secondary>{t('Exit to Patient Home')}</ButtonLink>
    </div>
    <header className="voice-heading">
      <h1>{t('Voice Companion')}</h1>
      <p role="alert">{t(issue || 'The agent is temporarily unavailable.')}</p>
    </header>
    <button className="button button-secondary" type="button" onClick={() => setMode('demo')}>{t('Use voice demo')}</button>
  </main>
  return <DemoVoiceCompanion key={language} patient={patient} />
}

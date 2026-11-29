import { useEffect, useRef, useState } from 'react'
import { activityPrompts, type VoiceActivityId } from '../server/activity-prompts'
import { request } from './api-data'
import { usePatientLanguage } from './patient-language'
import { useVoicePlayback, sendRecording, type AudioData } from './voice-client'
import { startRecording, type VoiceRecording } from './voice-recording'

type Pace = 'normal' | 'gentle' | 'slow'
type Phase = 'Ready' | 'Allow microphone' | 'Listening' | 'Thinking' | 'Speaking'
const tags = { Tamil: 'ta', English: 'en', Hindi: 'hi', Telugu: 'te', Kannada: 'kn', Malayalam: 'ml' }
const pictures = {
  pictures: [['🥭', '🌸', '🥭'], ['☕', '🧺', '☕']],
  objects: [['☕'], ['☂️']],
}

export function useActivityVoice(patientId?: string) {
  const [available, setAvailable] = useState(false)
  useEffect(() => {
    if (!patientId) return
    const controller = new AbortController()
    request<{ available: boolean }>(`/patients/${patientId}/voice`, undefined,
      AbortSignal.any([controller.signal, AbortSignal.timeout(5000)]))
      .then(result => { if (!controller.signal.aborted) setAvailable(result.available) })
      .catch(() => {})
    return () => controller.abort()
  }, [patientId])
  return !!patientId && available
}

export function LiveActivity({ activity, patientId, gentle, onStart, onFinish, useChoices }: {
  activity: VoiceActivityId
  patientId: string
  gentle: boolean
  onStart: () => void
  onFinish: () => void
  useChoices: () => void
}) {
  const { language, t } = usePatientLanguage()
  const [round, setRound] = useState<number | null>(null)
  const [phase, setPhase] = useState<Phase>('Ready')
  const [pace, setPace] = useState<Pace>(gentle ? 'gentle' : 'normal')
  const [reply, setReply] = useState('')
  const [notice, setNotice] = useState('')
  const operation = useRef<AbortController | null>(null)
  const recorder = useRef<VoiceRecording | null>(null)
  const playback = useVoicePlayback()
  const cache = useRef<{ round: number; pace: Pace; data: AudioData } | null>(null)
  const path = `/patients/${patientId}/voice`
  const prompts = activityPrompts[language][activity]

  function stop() {
    operation.current?.abort()
    operation.current = null
    recorder.current = null
    playback.stop()
  }

  useEffect(() => () => {
    stop()
    cache.current = null
  }, [])

  function play(data: AudioData) {
    return playback.play(data, () => setPhase('Speaking'), () => setPhase('Ready'), () => {
      setNotice('Audio could not play. You can repeat the prompt or use the choices.')
      setPhase('Ready')
    })
  }

  async function speakPrompt(index: number, selectedPace = pace) {
    if (operation.current || playback.isPlaying()) return
    setNotice('')
    const cached = cache.current
    if (cached?.round === index && cached.pace === selectedPace) {
      await play(cached.data)
      return
    }
    const current = new AbortController()
    operation.current = current
    setPhase('Thinking')
    try {
      const { audio: data } = await request<{ audio: AudioData }>(`${path}/activity-prompt`, {
        method: 'POST', body: { activity, round: index, language, pace: selectedPace },
      }, AbortSignal.any([current.signal, AbortSignal.timeout(12000)]))
      if (current.signal.aborted) return
      cache.current = { round: index, pace: selectedPace, data }
      await play(data)
    } catch {
      if (!current.signal.aborted) {
        setNotice('The prompt could not play. You can continue here or use the choices.')
        setPhase('Ready')
      }
    } finally {
      if (operation.current === current) operation.current = null
    }
  }

  function enter(index: number) {
    setRound(index)
    setReply('')
    cache.current = null
    void speakPrompt(index)
  }

  async function finishRecording(index: number) {
    const recording = recorder.current
    const current = operation.current
    if (!recording || !current) return
    recorder.current = null
    const clip = recording.finish()
    if (!clip) {
      operation.current = null
      setPhase('Ready')
      setReply(activityPrompts[language].unclear)
      return
    }

    setPhase('Thinking')
    try {
      const params = new URLSearchParams({ language, pace, activity, round: String(index) })
      const result = await sendRecording<{ reply: string; audio: AudioData | null }>(`${path}/turn?${params}`, clip, current.signal)
      if (current.signal.aborted) return
      // The transcript is used by the backend for this turn only.
      setReply(result.reply)
      if (result.audio) await play(result.audio)
      else {
        setNotice('Voice playback is unavailable. You can read the reply or go on.')
        setPhase('Ready')
      }
    } catch {
      if (!current.signal.aborted) {
        setNotice('Voice is unavailable for this answer. You can hear the prompt again or go on.')
        setPhase('Ready')
      }
    } finally {
      if (operation.current === current) operation.current = null
    }
  }

  async function listen(index: number) {
    if (operation.current || playback.isPlaying()) return
    const current = new AbortController()
    operation.current = current
    setNotice('')
    setReply('')
    setPhase('Allow microphone')
    try {
      const recording = await startRecording(current.signal, () => { void finishRecording(index) })
      if (current.signal.aborted) return
      recorder.current = recording
      setPhase('Listening')
    } catch (error) {
      if (current.signal.aborted) return
      operation.current = null
      setNotice(error instanceof DOMException && ['NotAllowedError', 'SecurityError'].includes(error.name)
        ? 'Microphone access was blocked. You can allow it in your browser or use the choices.'
        : 'The microphone could not start. You can still use the choices.')
      setPhase('Ready')
    }
  }

  if (round === null) return <div className="activity-play">
    <button className="button" type="button" onClick={() => { onStart(); enter(0) }}>{t('Start activity')}</button>
    <button className="button button-secondary" type="button" onClick={useChoices}>{t('Use activity choices')}</button>
    <p>Voice sends your recording to Sarvam. You can also play with choices.</p>
  </div>

  const idle = phase === 'Ready'
  const visuals = activity === 'pictures' || activity === 'objects' ? pictures[activity][round] : []
  return <div className="activity-play voice-activity">
    <p className="voice-state" role="status">{t(phase)}</p>
    {visuals.length > 0 && <div className="activity-visuals" aria-hidden="true">{visuals.map((icon, index) => <span key={index}>{icon}</span>)}</div>}
    <p lang={tags[language]}>{prompts[round]}</p>
    <p role="status" lang={tags[language]}>{reply}</p>
    {notice && <p role="status">{notice}</p>}
    <button className="button voice-talk" type="button" disabled={!idle && phase !== 'Listening'}
      onClick={() => phase === 'Listening' ? void finishRecording(round) : void listen(round)}>
      {t(phase === 'Listening' ? 'Stop and send' : 'Tap to talk')}
    </button>
    <div className="action-row voice-actions">
      <button className="button button-secondary" type="button" disabled={!idle} onClick={() => void speakPrompt(round)}>{t('Repeat prompt')}</button>
      <button className="button button-secondary" type="button" disabled={!idle || pace === 'slow'} onClick={() => {
        setPace('slow')
        void speakPrompt(round, 'slow')
      }}>{t('Speak slower')}</button>
      {!idle && <button className="button button-secondary" type="button" onClick={() => { stop(); setPhase('Ready') }}>
        {t(phase === 'Speaking' ? 'Stop speaking' : 'Cancel')}
      </button>}
    </div>
    <div className="action-row">
      <button className="button" type="button" disabled={!idle} onClick={() => round + 1 < prompts.length ? enter(round + 1) : onFinish()}>
        {t(round + 1 < prompts.length ? 'Next prompt' : 'Finish activity')}
      </button>
      <button className="button button-secondary" type="button" onClick={useChoices}>{t('Use activity choices')}</button>
      <button className="button button-secondary" type="button" onClick={onFinish}>{t('Stop activity')}</button>
    </div>
  </div>
}

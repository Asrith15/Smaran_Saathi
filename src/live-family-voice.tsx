import { useLayoutEffect, useRef, useState } from 'react'
import { request } from './api-data'
import { usePatientLanguage } from './patient-language'
import { Badge } from './ui'
import { sendRecording, useVoicePlayback, type AudioData } from './voice-client'
import { startRecording, type VoiceRecording } from './voice-recording'

type Phase = 'Ready' | 'Allow microphone' | 'Listening' | 'Thinking' | 'Speaking' | 'Error'
type Result = { reply: string; audio: AudioData | null }
export type FamilyVoiceSelection = { type: 'member' | 'photo'; id: string }

export function LiveFamilyVoice({ entry, patientId, gentle, close }: {
  entry: FamilyVoiceSelection
  patientId: string
  gentle: boolean
  close: () => void
}) {
  const { language, t } = usePatientLanguage()
  const [phase, setPhase] = useState<Phase>('Ready')
  const [slow, setSlow] = useState(false)
  const [reply, setReply] = useState<Result>()
  const [notice, setNotice] = useState('')
  const playback = useVoicePlayback()
  const operation = useRef<AbortController | null>(null)
  const capture = useRef<VoiceRecording | null>(null)
  const path = `/patients/${patientId}/voice`
  const context = { familyType: entry.type, familyId: entry.id, language, pace: gentle ? 'gentle' : 'normal' }

  function stop() {
    operation.current?.abort()
    operation.current = null
    capture.current = null
    playback.stop()
  }

  useLayoutEffect(() => () => stop(), [])

  function play(audio: AudioData) {
    return playback.play(audio, () => {
      playback.setRate(slow ? 0.8 : 1)
      setPhase('Speaking')
    }, () => setPhase('Ready'), () => {
      setNotice('Audio could not play. You can try again or read the details.')
      setPhase('Error')
    })
  }

  async function getReply(controller: AbortController, load: () => Promise<Result>) {
    setPhase('Thinking')
    setNotice('')
    setReply(undefined)
    try {
      const result = await load()
      if (controller.signal.aborted) return
      setReply(result)
      if (result.audio) await play(result.audio)
      else {
        setNotice('Voice playback is unavailable. You can read the details below.')
        setPhase('Ready')
      }
    } catch {
      if (!controller.signal.aborted) {
        setNotice('Voice is unavailable right now. You can try again or read the details.')
        setPhase('Error')
      }
    } finally {
      if (operation.current === controller) operation.current = null
    }
  }

  function readDetails() {
    if (operation.current) return
    const controller = new AbortController()
    operation.current = controller
    void getReply(controller, () => request<Result>(`${path}/family-details`, { method: 'POST', body: context },
      AbortSignal.any([controller.signal, AbortSignal.timeout(12000)])))
  }

  function sendQuestion() {
    const current = operation.current
    const recording = capture.current
    if (!current || !recording) return
    capture.current = null
    const clip = recording.finish()
    if (!clip) {
      operation.current = null
      setPhase('Ready')
      setNotice('That was a short recording. You can ask again or hear the saved details.')
      return
    }
    void getReply(current, () => sendRecording<Result>(`${path}/turn?${new URLSearchParams(context)}`, clip, current.signal))
  }

  async function listen() {
    if (operation.current) return
    const controller = new AbortController()
    operation.current = controller
    setNotice('')
    setReply(undefined)
    setPhase('Allow microphone')
    try {
      const recording = await startRecording(controller.signal, sendQuestion)
      if (controller.signal.aborted) return
      capture.current = recording
      setPhase('Listening')
    } catch (error) {
      if (controller.signal.aborted) return
      operation.current = null
      setPhase('Error')
      setNotice(error instanceof DOMException && ['NotAllowedError', 'SecurityError'].includes(error.name)
        ? 'Microphone access was blocked. You can still hear or read the saved details.'
        : 'The microphone could not start. You can still hear or read the saved details.')
    }
  }

  const idle = phase === 'Ready' || phase === 'Error'
  return <div className="patient-voice-stack voice-activity">
    <Badge>{t('Family voice')}</Badge>
    <p role="status" className="voice-state">{t(phase)}</p>
    <p>{t('Voice requests are sent to Sarvam.')}</p>
    {notice && <p role={phase === 'Error' ? 'alert' : 'status'}>{t(notice) === notice && language !== 'English' && /^[A-Z]/.test(notice) ? t('The request could not be completed. Please try again.') : t(notice)}</p>}
    <div className="action-row voice-actions">
      <button type="button" className="button" autoFocus disabled={!idle} onClick={readDetails}>
        {t(entry.type === 'photo' ? 'Hear photo details' : 'Hear family details')}
      </button>
      <button type="button" className="button button-secondary" disabled={!idle && phase !== 'Listening'}
        onClick={() => phase === 'Listening' ? sendQuestion() : void listen()}>
        {t(phase === 'Listening' ? 'Stop and send' : entry.type === 'photo' ? 'Ask about this photo' : 'Ask about this person')}
      </button>
      <button type="button" className="button button-secondary" disabled={!idle || !reply?.audio} onClick={() => {
        if (reply?.audio) void play(reply.audio)
      }}>{t('Repeat response')}</button>
      <button type="button" className="button button-secondary" aria-pressed={slow} onClick={() => {
        playback.setRate(slow ? 1 : 0.8)
        setSlow(!slow)
      }}>{t('Speak slower')}</button>
      {!idle && <button type="button" className="button button-secondary" onClick={() => { stop(); setPhase('Ready') }}>
        {t(phase === 'Speaking' ? 'Stop speaking' : 'Cancel')}
      </button>}
    </div>
    {reply?.reply && <details open={reply.audio === null} className="family-voice-reply">
      <summary>{t('Read voice response')}</summary>
      <p>{reply.reply}</p>
    </details>}
    <button type="button" className="button button-secondary" onClick={close}>{t('Close voice details')}</button>
  </div>
}

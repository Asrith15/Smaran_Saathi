import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { storyLanguageNotice, storySections } from '../server/story-sections'
import { request } from './api-data'
import { usePatientLanguage } from './patient-language'
import type { Story } from './story-data'
import { Badge, Card } from './ui'
import { sendRecording, useVoicePlayback, type AudioData } from './voice-client'
import { startRecording, type VoiceRecording } from './voice-recording'

type Phase = 'Ready' | 'Loading story' | 'Speaking' | 'Paused' | 'Finished' | 'Allow microphone' | 'Listening' | 'Discussing' | 'Error'
const tags = { Tamil: 'ta', English: 'en', Hindi: 'hi', Kannada: 'kn', Telugu: 'te', Malayalam: 'ml', Bengali: 'bn' }

export function LiveStory({ story, patientId, gentle, onPlay, autoStart }: {
  story: Story
  patientId: string
  gentle: boolean
  autoStart: boolean
  onPlay: (story: Story) => void
}) {
  const { language, t } = usePatientLanguage()
  const sections = useMemo(() => storySections(story.content), [story.content])
  const [phase, setPhase] = useState<Phase>('Ready')
  const [section, setSection] = useState(0)
  const [slow, setSlow] = useState(false)
  const [notice, setNotice] = useState('')
  const [reply, setReply] = useState('')
  const rate = useRef(1)
  const narrationStarted = useRef(false)
  const cache = useRef(new Map<number, AudioData>())
  const operation = useRef<AbortController | null>(null)
  const recording = useRef<VoiceRecording | null>(null)
  const returnPhase = useRef<Phase>('Ready')
  const narration = useVoicePlayback()
  const discussion = useVoicePlayback()
  const path = `/patients/${patientId}/voice`
  const mismatch = story.language !== language

  function stop() {
    operation.current?.abort()
    operation.current = null
    recording.current = null
    narration.stop()
    discussion.stop()
  }

  useLayoutEffect(() => () => {
    stop()
    cache.current.clear()
  }, [])

  async function playSection(index: number) {
    if (operation.current || discussion.isPlaying()) return
    narration.stop()
    setSection(index)
    setNotice('')
    setReply('')
    const controller = new AbortController()
    operation.current = controller
    try {
      let audio = cache.current.get(index)
      let unavailable = mismatch
      if (!audio) {
        setPhase('Loading story')
        const result = await request<{ audio: AudioData; unavailable: boolean }>(`${path}/story-narration`, {
          method: 'POST', body: { storyId: story.id, edition: story.localizedEdition ? 'localized' : undefined, section: index, language, pace: gentle ? 'gentle' : 'normal' },
        }, AbortSignal.any([controller.signal, AbortSignal.timeout(12000)]))
        if (controller.signal.aborted) return
        unavailable = result.unavailable
        audio = result.audio
        if (cache.current.size >= 5) {
          const oldest = cache.current.keys().next().value
          if (oldest !== undefined) cache.current.delete(oldest)
        }
        // A language notice may result from a concurrent story edit. Avoid caching it as narration.
        if (unavailable === mismatch) cache.current.set(index, audio)
      }
      operation.current = null
      if (unavailable && !mismatch) setNotice(storyLanguageNotice[language])
      await narration.play(audio, () => {
        narration.setRate(rate.current)
        setPhase('Speaking')
      }, () => {
        if (unavailable) setPhase('Ready')
        else if (index + 1 < sections.length) void playSection(index + 1)
        else setPhase('Finished')
      }, () => {
        setPhase('Error')
        setNotice('The audio could not play. You can try again or read the story.')
      })
    } catch {
      if (!controller.signal.aborted) {
        setPhase('Error')
        setNotice('Narration is unavailable right now. You can try again or read the story.')
      }
    } finally {
      if (operation.current === controller) operation.current = null
    }
  }

  function startStory(index: number) {
    if (!mismatch && !narrationStarted.current) {
      narrationStarted.current = true
      onPlay(story)
    }
    void playSection(index)
  }

  useLayoutEffect(() => {
    if (autoStart && !mismatch) startStory(0)
  }, [])

  async function resume() {
    if (!narration.isPlaying()) {
      void playSection(section)
      return
    }
    try {
      await narration.resume()
      setPhase('Speaking')
    } catch {
      setPhase('Error')
      setNotice('The audio could not resume. Try the section again.')
    }
  }

  async function sendDiscussion() {
    const current = operation.current
    const capture = recording.current
    if (!current || !capture) return
    recording.current = null
    const clip = capture.finish()
    if (!clip) {
      operation.current = null
      setNotice('That was a short recording. You can say a little more, or skip this.')
      setPhase(returnPhase.current)
      return
    }
    setPhase('Discussing')
    try {
      const params = new URLSearchParams({ language, storyId: story.id, section: String(section), pace: slow ? 'slow' : gentle ? 'gentle' : 'normal' })
      if (story.localizedEdition) params.set('edition', 'localized')
      const result = await sendRecording<{ reply: string; audio: AudioData | null }>(`${path}/turn?${params}`, clip, current.signal)
      if (current.signal.aborted) return
      setReply(result.reply)
      if (result.audio) await discussion.play(result.audio, () => setPhase('Discussing'), () => setPhase(returnPhase.current), () => {
        setNotice('The reply is available below.')
        setPhase(returnPhase.current)
      })
      else {
        setNotice('Voice playback is unavailable. You can read the reply below.')
        setPhase(returnPhase.current)
      }
    } catch {
      if (!current.signal.aborted) {
        setPhase(returnPhase.current)
        setNotice('I couldn’t hear that clearly. You can continue listening or read the story.')
      }
    } finally {
      if (operation.current === current) operation.current = null
    }
  }

  async function discuss() {
    if (operation.current || discussion.isPlaying()) return
    returnPhase.current = phase
    const current = new AbortController()
    operation.current = current
    setNotice('')
    setReply('')
    setPhase('Allow microphone')
    try {
      const capture = await startRecording(current.signal, () => void sendDiscussion())
      if (current.signal.aborted) return
      recording.current = capture
      setPhase('Listening')
    } catch (error) {
      if (current.signal.aborted) return
      operation.current = null
      setPhase(returnPhase.current)
      setNotice(error instanceof DOMException && ['NotAllowedError', 'SecurityError'].includes(error.name)
        ? 'Microphone access was blocked. You can continue without discussing the story.'
        : 'The microphone could not start. You can continue with the story.')
    }
  }

  const discussing = phase === 'Discussing' || phase === 'Allow microphone' || phase === 'Listening'
  const busy = discussing || phase === 'Loading story'
  const canDiscuss = !mismatch && (phase === 'Paused' || phase === 'Finished')
  return <>
    <div className="patient-voice-stack voice-activity">
      <Badge>{t('Live narration')}</Badge>
      <p className="voice-state" role="status">{t(phase)}</p>
      {mismatch && <p lang={tags[language]}>{storyLanguageNotice[language]}</p>}
      {notice && <p role="status">{t(notice) === notice && language !== 'English' && /^[A-Z]/.test(notice) ? t('The request could not be completed. Please try again.') : t(notice)}</p>}
      <div className="action-row">
        {phase === 'Speaking' && <button type="button" className="button" onClick={() => { narration.pause(); setPhase('Paused') }}>{t('Pause')}</button>}
        {!busy && phase !== 'Speaking' && <button type="button" className="button" onClick={() => {
          if (phase === 'Paused') void resume()
          else startStory(phase === 'Finished' ? 0 : section)
        }}>{t(phase === 'Paused' ? 'Resume' : mismatch ? 'Hear language notice' : phase === 'Error' ? 'Try again' : 'Play')}</button>}
        {!mismatch && <button type="button" className="button button-secondary" disabled={busy || !narrationStarted.current} onClick={() => void playSection(section)}>{t('Repeat section')}</button>}
        {!mismatch && <button type="button" className="button button-secondary" disabled={busy || !narrationStarted.current} onClick={() => void playSection(0)}>{t('Repeat story')}</button>}
        <button type="button" className="button button-secondary" aria-pressed={slow} onClick={() => {
          rate.current = slow ? 1 : 0.8
          narration.setRate(rate.current)
          setSlow(!slow)
        }}>{t('Speak slower')}</button>
        {(busy || ['Speaking', 'Paused'].includes(phase)) && <button type="button" className="button button-secondary" onClick={() => {
          stop()
          setPhase('Ready')
          setSection(0)
          setReply('')
          setNotice('')
          narrationStarted.current = false
        }}>{t('Stop')}</button>}
      </div>
    </div>
    {(canDiscuss || discussing || reply) && <Card className="panel patient-voice-stack">
      <h2>{t('Talk about the story')}</h2>
      {canDiscuss && <><p>{t('Voice requests are sent to Sarvam.')}</p>
        <button type="button" className="button" onClick={() => void discuss()}>{t('Ask about this story')}</button></>}
      {phase === 'Listening' && <button type="button" className="button" onClick={() => void sendDiscussion()}>{t('Stop and send')}</button>}
      {discussing && <button type="button" className="button button-secondary" onClick={() => {
        operation.current?.abort()
        operation.current = null
        recording.current = null
        discussion.stop()
        setPhase(returnPhase.current)
      }}>{t('Cancel discussion')}</button>}
      {reply && <p role="status" lang={tags[language]}>{reply}</p>}
    </Card>}
  </>
}

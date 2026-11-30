import { demoScheduleText } from '../server/patient-module-copy'
import { schedulePhrases } from '../server/schedule-phrases'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { request, RequestError } from './api-data'
import { usePatientLanguage } from './patient-language'
import { formatTime } from './schedule-data'
import { Badge, Card } from './ui'
import { sendRecording, usePatientVoice, useVoicePlayback, type AudioData } from './voice-client'
import { startRecording, type VoiceRecording } from './voice-recording'

type ResponseState = 'done' | 'later'
type Item = {
  id: string; title: string; description: string; time: string; due: boolean; voice: boolean
  state: ResponseState | 'open'; responseOptions: (ResponseState | 'repeat')[]
}
type ReminderList = { date: string; items: Item[] }
type VoiceResult = { reply: string; audio: AudioData | null; state?: ResponseState }
type Phase = 'Ready' | 'Allow microphone' | 'Listening' | 'Thinking' | 'Speaking' | 'Error'

type RoutineItem = { id: string; title: string; description: string; time: string; state: 'done' | 'open' }
type RoutineList = { date: string; items: RoutineItem[] }

export function ConnectedRoutines({ patientId }: { patientId: string }) {
  const { t, locale, language } = usePatientLanguage()
  const [list, setList] = useState<RoutineList>()
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)
  const [saving, setSaving] = useState('')

  async function refresh(signal?: AbortSignal) {
    setLoading(true)
    setError(false)
    try {
      const result = await request<RoutineList>(`/patients/${patientId}/schedule/routines`, undefined,
        signal ? AbortSignal.any([signal, AbortSignal.timeout(12000)]) : undefined)
      if (!signal?.aborted) setList(result)
    } catch {
      if (!signal?.aborted) setError(true)
    } finally {
      if (!signal?.aborted) setLoading(false)
    }
  }

  useEffect(() => {
    const controller = new AbortController()
    void refresh(controller.signal)
    return () => controller.abort()
  }, [patientId])

  async function markDone(item: RoutineItem) {
    if (!list || item.state === 'done' || saving) return
    setSaving(item.id)
    try {
      const result = await request<{ state: 'done' }>(`/patients/${patientId}/schedule/routine-state`, {
        method: 'POST', body: { routineId: item.id, date: list.date },
      })
      setList(previous => previous ? {
        ...previous, items: previous.items.map(row => row.id === item.id ? { ...row, state: result.state } : row),
      } : previous)
    } catch {
      setError(true)
    } finally {
      setSaving('')
    }
  }

  if (loading) return <Card><p role="status">{t('Loading routines…')}</p></Card>
  if (error || !list) return <div role="alert"><Card className="panel">
    <p>{t('Routine progress could not be loaded. Try again.')}</p>
    <button className="button button-secondary" type="button" onClick={() => void refresh()}>{t('Try again')}</button>
  </Card></div>
  if (!list.items.length) return <Card><p>{t('No routines are scheduled today.')}</p></Card>
  return <ul className="today-grid">
    {list.items.map(item => <li key={item.id} className="card today-card">
      <time dateTime={item.time}>{formatTime(item.time, locale)}</time>
      <h3>{demoScheduleText(item.id, language, item.title)}</h3>
      {item.description && <p>{demoScheduleText(item.id, language, item.description)}</p>}
      {item.state === 'done'
        ? <Badge>{t('Done')}</Badge>
        : <button className="button button-secondary" type="button" disabled={!!saving}
          onClick={() => void markDone(item)}>{t(saving === item.id ? 'Saving changes…' : 'Mark as done')}</button>}
    </li>)}
  </ul>
}

export function ConnectedSchedule({ patientId, gentle }: { patientId: string; gentle: boolean }) {
  const { language, t, locale } = usePatientLanguage()
  const examples = schedulePhrases[language]
  const available = usePatientVoice(patientId)
  const [list, setList] = useState<ReminderList>()
  const [active, setActive] = useState<Item>()
  const [phase, setPhase] = useState<Phase>('Ready')
  const [notice, setNotice] = useState('')
  const [reply, setReply] = useState('')
  const [slow, setSlow] = useState(false)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(false)
  const operation = useRef<AbortController | null>(null)
  const capture = useRef<VoiceRecording | null>(null)
  const lastAudio = useRef<AudioData | undefined>(undefined)
  const reminderAudio = useRef<AudioData | undefined>(undefined)
  const playback = useVoicePlayback()
  const patientPath = `/patients/${patientId}`
  const voicePath = `${patientPath}/voice`
  const pace = gentle ? 'gentle' : 'normal'

  async function refresh(signal?: AbortSignal) {
    setLoading(true)
    setLoadError(false)
    try {
      const result = await request<ReminderList>(`${patientPath}/schedule/reminders`, undefined,
        signal ? AbortSignal.any([signal, AbortSignal.timeout(12000)]) : undefined)
      if (!signal?.aborted) setList(result)
    } catch {
      if (!signal?.aborted) setLoadError(true)
    } finally {
      if (!signal?.aborted) setLoading(false)
    }
  }

  function stop() {
    operation.current?.abort()
    operation.current = null
    capture.current = null
    playback.stop()
  }

  useEffect(() => {
    const controller = new AbortController()
    void refresh(controller.signal)
    return () => controller.abort()
  }, [patientId])

  useLayoutEffect(() => () => {
    stop()
    lastAudio.current = undefined
    reminderAudio.current = undefined
  }, [])

  function play(audio: AudioData) {
    return playback.play(audio, () => {
      playback.setRate(slow ? 0.8 : 1)
      setPhase('Speaking')
    }, () => setPhase('Ready'), () => {
      setNotice('Audio could not play. You can try again or read the details.')
      setPhase('Error')
    })
  }

  function updateItem(item: Item, state: ResponseState) {
    setList(previous => previous ? { ...previous, items: previous.items.map(entry => entry.id === item.id ? { ...entry, state } : entry) } : previous)
    setActive(undefined)
    reminderAudio.current = undefined
  }

  function report(error: unknown) {
    setPhase('Error')
    setNotice('The request could not finish. You can try again or use the text controls.')
    if (error instanceof RequestError && [404, 409].includes(error.status)) {
      setActive(undefined)
      reminderAudio.current = undefined
      void refresh()
    }
  }

  async function runVoice(controller: AbortController, load: () => Promise<VoiceResult>, item?: Item, cacheReminder = false) {
    setPhase('Thinking')
    setReply('')
    setNotice('')
    lastAudio.current = undefined
    try {
      const result = await load()
      if (controller.signal.aborted) return
      setReply(result.reply)
      if (result.state && item) updateItem(item, result.state)
      if (result.audio) {
        if (cacheReminder) reminderAudio.current = result.audio
        lastAudio.current = result.audio
        await play(result.audio)
      } else {
        setNotice('Voice playback is unavailable. You can read the reply below.')
        setPhase('Ready')
      }
    } catch (error) {
      if (!controller.signal.aborted) report(error)
    } finally {
      if (operation.current === controller) operation.current = null
    }
  }

  function read(mode: 'today' | 'next' | 'reminder', item?: Item) {
    if (operation.current) return
    const controller = new AbortController()
    operation.current = controller
    void runVoice(controller, () => request<VoiceResult>(`${voicePath}/schedule-readout`, {
      method: 'POST', body: { mode, language, pace, reminderId: item?.id, date: list?.date },
    }, AbortSignal.any([controller.signal, AbortSignal.timeout(12000)])), item, mode === 'reminder')
  }

  function finishListening(item?: Item) {
    const recording = capture.current
    const controller = operation.current
    if (!recording || !controller) return
    capture.current = null
    const clip = recording.finish()
    if (!clip) {
      operation.current = null
      setPhase('Ready')
      setNotice('That was a short recording. You can try again or use the buttons.')
      return
    }
    const params = new URLSearchParams({ language, pace, schedule: item ? 'reminder' : 'routine' })
    if (item && list) {
      params.set('reminderId', item.id)
      params.set('date', list.date)
    }
    void runVoice(controller, () => sendRecording<VoiceResult>(`${voicePath}/turn?${params}`, clip, controller.signal), item)
  }

  async function listen(item?: Item) {
    if (operation.current) return
    const controller = new AbortController()
    operation.current = controller
    setReply('')
    setNotice('')
    setPhase('Allow microphone')
    try {
      const recorder = await startRecording(controller.signal, () => void finishListening(item))
      if (controller.signal.aborted) return
      capture.current = recorder
      setPhase('Listening')
    } catch (error) {
      if (controller.signal.aborted) return
      operation.current = null
      setPhase('Error')
      setNotice(error instanceof DOMException && ['NotAllowedError', 'SecurityError'].includes(error.name)
        ? 'Microphone access was blocked. You can still use the buttons.'
        : 'The microphone could not start. You can still use the buttons.')
    }
  }

  async function respond(state: ResponseState) {
    if (!active || !list || operation.current) return
    const controller = new AbortController()
    operation.current = controller
    setPhase('Thinking')
    setNotice('')
    setReply('')
    try {
      const result = await request<{ state: ResponseState }>(`${patientPath}/schedule/reminder-state`, {
        method: 'POST', body: { reminderId: active.id, date: list.date, state },
      }, AbortSignal.any([controller.signal, AbortSignal.timeout(12000)]))
      if (controller.signal.aborted) return
      updateItem(active, result.state)
      lastAudio.current = undefined
      setNotice(result.state === 'done' ? 'All set.' : 'You can open this reminder again whenever you like.')
      setPhase('Ready')
    } catch (error) {
      if (!controller.signal.aborted) report(error)
    } finally {
      if (operation.current === controller) operation.current = null
    }
  }

  function cancel() {
    const mayHaveSaved = phase === 'Thinking' && !!active
    stop()
    setPhase('Ready')
    if (mayHaveSaved) {
      setActive(undefined)
      reminderAudio.current = undefined
      void refresh()
    }
  }

  function open(item: Item) {
    stop()
    setActive(item)
    setNotice('')
    setReply('')
    setPhase('Ready')
    lastAudio.current = undefined
    reminderAudio.current = undefined
    if (available && item.voice) read('reminder', item)
  }

  const idle = phase === 'Ready' || phase === 'Error'
  const items = list?.items ?? []
  function group(state: Item['state'], label: string) {
    const matches = items.filter(item => item.state === state)
    if (!matches.length) return null
    return <section className="patient-voice-stack" aria-label={label}>
      <h3>{label}</h3>
      <div className="action-row">{matches.map(item => state === 'done'
        ? <span key={item.id}>{demoScheduleText(item.id, language, item.title)} · {t('Done')}</span>
        : <button className="button button-secondary" key={item.id} type="button" disabled={loading} onClick={() => open(item)}>
          {demoScheduleText(item.id, language, item.title)} · {formatTime(item.time, locale)}{state === 'open' && item.due ? ` · ${t('Reminder due')}` : ''}
        </button>)}</div>
    </section>
  }

  return <>
    {available && <Card className="panel patient-voice-stack voice-activity">
      <h2>{t('Schedule voice')}</h2>
      <p>{t('Voice requests are sent to Sarvam.')} · “{examples.today[0]}” · “{examples.next[0]}”</p>
      <div className="action-row">
        <button className="button" type="button" disabled={!idle || !!active} onClick={() => read('today')}>{t('Hear today’s routine')}</button>
        <button className="button button-secondary" type="button" disabled={!idle || !!active} onClick={() => read('next')}>{t('Hear what’s next')}</button>
        {!active && <button className="button button-secondary" type="button" disabled={!idle && phase !== 'Listening'}
          onClick={() => phase === 'Listening' ? finishListening() : void listen()}>
          {t(phase === 'Listening' ? 'Stop and send' : 'Ask about my routine')}
        </button>}
        <button className="button button-secondary" type="button" disabled={!idle || !lastAudio.current}
          onClick={() => { if (lastAudio.current) void play(lastAudio.current) }}>{t('Repeat response')}</button>
        <button className="button button-secondary" type="button" aria-pressed={slow} onClick={() => {
          playback.setRate(slow ? 1 : 0.8)
          setSlow(!slow)
        }}>{t('Speak slower')}</button>
      </div>
    </Card>}
    <Card className="panel reminder-panel patient-voice-stack voice-activity">
      <h2>{t('Reminders')}</h2>
      <p>{t('Choose a reminder to try it. This demo sends no alerts.')}</p>
      {loading && <p role="status">{t('Loading reminders')}</p>}
      {loadError && <><p role="alert">{t('The request could not be completed. Please try again.')}</p>
        <button className="button button-secondary" type="button" onClick={() => void refresh()}>{t('Try again')}</button></>}
      {active ? <>
        <h3>{demoScheduleText(active.id, language, active.title)}</h3>
        {active.description && <p>{demoScheduleText(active.id, language, active.description)}</p>}
        {available && active.voice && <p>{active.responseOptions.map(action => examples[action][0]).join(' · ')}</p>}
        <div className="action-row">
          {active.responseOptions.includes('done') && <button className="button" type="button" disabled={!idle} onClick={() => void respond('done')}>{t('Done')}</button>}
          {active.responseOptions.includes('later') && <button className="button button-secondary" type="button" disabled={!idle} onClick={() => void respond('later')}>{t('Remind me later')}</button>}
          {available && active.voice && <>
            <button className="button button-secondary" type="button" disabled={!idle && phase !== 'Listening'}
              onClick={() => phase === 'Listening' ? finishListening(active) : void listen(active)}>
              {t(phase === 'Listening' ? 'Stop and send' : 'Respond by voice')}
            </button>
          </>}
          {active.responseOptions.includes('repeat') && <button className="button button-secondary" type="button" disabled={!idle} onClick={() => {
            if (available && active.voice) {
              if (reminderAudio.current) void play(reminderAudio.current)
              else read('reminder', active)
            } else {
              setReply(demoScheduleText(active.id, language, active.description || active.title))
            }
          }}>{t('Repeat')}</button>}
          <button className="button button-secondary" type="button" onClick={() => {
            cancel(); setActive(undefined); setReply(''); setNotice('')
            lastAudio.current = undefined
            reminderAudio.current = undefined
          }}>{t('Close reminder')}</button>
        </div>
      </> : <>
        {group('open', t('Today’s reminders'))}
        {group('later', t('Later'))}
        {group('done', t('Done'))}
        {list && !items.length && !loading && !loadError && <p>{t('No reminders today.')}</p>}
      </>}
      {(available || !idle) && <p className="voice-state" role="status">{t(phase)}</p>}
      {!idle && <button className="button button-secondary" type="button" onClick={cancel}>
        {t(phase === 'Speaking' ? 'Stop speaking' : 'Cancel')}
      </button>}
      {notice && <p role={phase === 'Error' ? 'alert' : 'status'}>{t(notice) === notice && language !== 'English' && /^[A-Z]/.test(notice) ? t('The request could not be completed. Please try again.') : t(notice)}</p>}
      {reply && <p role="status">{reply}</p>}
    </Card>
  </>
}

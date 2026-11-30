import { useLanguage } from './i18n'
import { saveLanguage, speakGuidance, speakPrompt } from './spoken-guidance'
import { agentDestination } from './agent-navigation'
import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { RequestError, request } from './api-data'
import { languages, type DemoPatient } from './demo'
import { usePatientLanguage } from './patient-language'
import { Card } from './ui'
import { sendRecording, useVoicePlayback, voicePlaybackActive, type AudioData } from './voice-client'
import { startRecording, type VoiceRecording } from './voice-recording'

type Role = 'caregiver' | 'patient'
type Status = 'Ready' | 'Listening' | 'Thinking' | 'Acting' | 'Needs clarification' | 'Confirmation required' | 'Success' | 'Error' | 'Cancelled' | 'Speaking'
type Result = {
  replyText: string
  interactionState: string
  outcomes: { tool: string; status: string; message: string; rows?: string[]; changed?: boolean; contacts?: { name: string; phone: string }[] }[]
  transcript?: string
  audioIssue?: string
  navigationEvent?: { kind: string; target: string }
  pendingConfirmation?: { id: string; summary: string }
  audio?: AudioData | null
}

const statusLabels: Record<string, Status> = {
  success: 'Success', needs_clarification: 'Needs clarification', confirmation_required: 'Confirmation required',
  error: 'Error', cancelled: 'Cancelled',
}
export function CaregiverAgent({ patients, refresh, expire, signOut }: {
  patients: DemoPatient[]; refresh: (id: string) => void; expire: () => void; signOut: () => Promise<boolean>
}) {
  const [selected, setSelected] = useState('')
  const location = useLocation()
  const pagePatient = new URLSearchParams(location.search).get('patient')
  const navigate = useNavigate()
  const patient = patients.find(item => item.id === (pagePatient || selected)) ?? patients.find(item => item.id === '20000000-0000-4000-8000-000000000001') ?? patients[0]
  const { language, t } = useLanguage()
  if (!patient) return null
  return <AgentPanel key={patient.id} role="caregiver" patient={patient} language={language} refresh={refresh} expire={expire} signOut={signOut} changeLanguage={saveLanguage}>
    {patients.length > 1 && <label>{t('Patient')}
      <select value={patient.id} onChange={event => {
        const next = event.target.value
        setSelected(next)
        if (pagePatient) navigate(location.pathname + '?' + new URLSearchParams({ patient: next }))
      }}>
        {patients.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
      </select>
    </label>}
  </AgentPanel>
}

export function PatientAgent({ patient, expire }: { patient: DemoPatient; expire: () => void }) {
  const { language } = usePatientLanguage()
  const location = useLocation()
  if (location.pathname === '/patient/companion') return null
  return <div className="container patient-agent" data-contrast={patient.profile?.highContrast || undefined}
    data-text-size={patient.profile?.textSize}>
    <AgentPanel key={patient.id} role="patient" patient={patient} language={language} expire={expire} changeLanguage={saveLanguage} />
  </div>
}

function AgentPanel({ role, patient, language, refresh, expire, children, signOut, changeLanguage }: {
  role: Role; patient: DemoPatient; language: typeof languages[number]; refresh?: (id: string) => void; expire: () => void; signOut?: () => Promise<boolean>; changeLanguage: (language: typeof languages[number]) => void; children?: React.ReactNode
}) {
  const [config, setConfig] = useState<{ available: boolean; voice: boolean; issue: string }>()
  const [status, setStatus] = useState<Status>('Ready')
  const [audioNotice, setAudioNotice] = useState('')
  const [input, setInput] = useState('')
  const [result, setResult] = useState<Result>()
  const [continuous, setContinuous] = useState(false)
  const [guidance, setGuidance] = useState(false)
  const [microphoneTest, setMicrophoneTest] = useState(false)
  const continuousRef = useRef(false)
  const resumeTimer = useRef<number | undefined>(undefined)
  const arrival = useRef<{ audio?: AudioData | null; status: Status } | undefined>(undefined)
  const dirtyForms = useRef(new WeakSet<HTMLFormElement>())
  const previousPath = useRef<string | undefined>(undefined)
  const lastPath = useRef<string | undefined>(undefined)
  const operation = useRef<AbortController | null>(null)
  const recorder = useRef<VoiceRecording | null>(null)
  const stopRequest = useRef<Promise<unknown> | undefined>(undefined)
  const playback = useVoicePlayback()
  const navigate = useNavigate()
  const location = useLocation()
  const path = `/patients/${patient.id}/agent/${role}`
  const patientRole = role === 'patient'
  const offHome = patientRole && location.pathname.replace(/\/+$/, '') !== '/patient'
  const { t: label } = useLanguage()
  const photo = location.pathname === '/caregiver/family' ? new URLSearchParams(location.search).get('photo') : null
  const selectedPhoto = photo?.match(/^photos:([a-f0-9-]{36})$/)?.[1]
  const active = ['Listening', 'Thinking', 'Acting', 'Speaking'].includes(status)

  useEffect(() => {
    const controller = new AbortController()
    request<NonNullable<typeof config>>(path + '?' + new URLSearchParams({ language }), undefined, AbortSignal.any([controller.signal, AbortSignal.timeout(5000)]))
      .then(data => { if (!controller.signal.aborted) setConfig(data) })
      .catch(error => {
        if (controller.signal.aborted) return
        if (error instanceof RequestError && error.status === 401) expire()
        else setConfig({ available: false, voice: false, issue: 'The agent is temporarily unavailable.' })
      })
    return () => {
      controller.abort()
      clearLocal()
    }
  }, [path, language])

  useEffect(() => {
    function track(event: Event) {
      if (!(event.target instanceof HTMLElement)) return
      const form = event.target.closest('form')
      if (form && !form.classList.contains('agent-input')) dirtyForms.current.add(form)
    }
    document.addEventListener('input', track)
    return () => document.removeEventListener('input', track)
  }, [])

  useEffect(() => {
    const keepListening = continuousRef.current && !location.state?.agentLaunch
    clearLocal()
    setMicrophoneTest(false)
    continuousRef.current = keepListening
    setContinuous(keepListening)
    const currentPath = location.pathname + location.search
    if (lastPath.current !== currentPath) {
      previousPath.current = lastPath.current
      const moved = lastPath.current !== undefined
      lastPath.current = currentPath
      if (moved && guidance && !keepListening && !arrival.current && !location.state?.agentLaunch) speakGuidance(language, 'module')
    }
    setStatus(previous => ['Listening', 'Thinking', 'Acting', 'Speaking'].includes(previous) ? 'Ready' : previous)
    const response = arrival.current
    arrival.current = undefined
    if (response) playResponse(response.audio, response.status)
    else if (keepListening) resumeTimer.current = window.setTimeout(() => void listen(true), 800)
  }, [location.key])

  function playResponse(audio: AudioData | null | undefined, next: Status) {
    function resume() {
      setStatus(next)
      if (continuousRef.current) resumeTimer.current = window.setTimeout(() => void listen(true), 650)
    }
    if (audio) void playback.play(audio, () => setStatus('Speaking'), resume, () => {
      setAudioNotice('Audio could not play. The reply is shown below.')
      resume()
    })
    else resume()
  }

  function mayLeave() {
    const changed = Array.from(document.forms).some(form => dirtyForms.current.has(form))
    return !changed || window.confirm('Leave this page and discard unsaved form changes?')
  }

  function open(destination: string, data: Result, next: Status, launch = false) {
    if (destination === location.pathname + location.search) {
      playResponse(data.audio, next)
      return
    }
    if (!mayLeave()) {
      setAudioNotice('Stayed on this page. Your form is still open.')
      return
    }
    arrival.current = launch ? undefined : { audio: data.audio, status: next }
    navigate(destination, { state: launch ? { agentLaunch: true } : undefined })
  }

  function clearLocal() {
    continuousRef.current = false
    window.clearTimeout(resumeTimer.current)
    operation.current?.abort()
    operation.current = null
    recorder.current = null
    playback.stop()
  }

  function stop() {
    clearLocal()
    setMicrophoneTest(false)
    setContinuous(false)
    setInput('')
    setResult(undefined)
    setAudioNotice('')
    setStatus('Cancelled')
    stopRequest.current = request(path + '/stop', { method: 'POST' }, AbortSignal.timeout(5000)).catch(() => undefined)
    if (offHome) navigate('/patient')
  }

  async function submit(action: (signal: AbortSignal) => Promise<Result>, controller: AbortController, confirming = false) {
    try {
      await stopRequest.current
      if (controller.signal.aborted) return
      const data = await action(AbortSignal.any([controller.signal, AbortSignal.timeout(29000)]))
      if (controller.signal.aborted) return
      setResult(data)
      if (data.audioIssue) setAudioNotice(data.audioIssue)
      const next = statusLabels[data.interactionState] ?? 'Ready'
      setStatus(next)
      if (data.outcomes.some(outcome => outcome.changed)) refresh?.(patient.id)
      const event = data.navigationEvent
      if (event?.kind === 'language') {
        const nextLanguage = languages.find(item => item === event.target)
        if (nextLanguage) {
          setContinuous(false)
          continuousRef.current = false
          changeLanguage(nextLanguage)
          if (data.audio) {
            setStatus('Speaking')
            await playback.play(data.audio, () => {}, () => setStatus(next), () => setStatus(next))
          } else speakGuidance(nextLanguage, 'languageChanged')
        }
        return
      }
      if (event?.kind === 'interface' && event.target === 'logout' && signOut) {
        setContinuous(false)
        if (!mayLeave()) return
        if (await signOut()) {
          speakGuidance(language, 'signedOut')
          navigate('/caregiver/login', { replace: true })
        } else setStatus('Error')
        return
      }
      if (event?.kind === 'interface' && event.target === 'back') {
        open(previousPath.current ?? (patientRole ? '/patient' : '/caregiver'), data, next)
        return
      }
      const destination = agentDestination(role, event, patient.id)
      if (destination) {
        open(destination, data, next, event?.kind === 'activity' || event?.kind === 'story')
      } else if (data.audio || data.audioIssue || continuousRef.current) playResponse(data.audio, next)
    } catch (failure) {
      if (controller.signal.aborted) return
      if (failure instanceof RequestError && failure.status === 401) expire()
      setContinuous(false)
      continuousRef.current = false
      setStatus('Error')
      const safeServerIssue = failure instanceof RequestError && [429, 503].includes(failure.status)
      setResult({
        replyText: label(safeServerIssue && failure instanceof RequestError ? failure.message : confirming
          ? 'The result could not be confirmed. Check the saved records before retrying.'
          : 'The request could not be completed. Check the saved records or try typing.'),
        interactionState: 'error', outcomes: [],
      })
    } finally {
      if (operation.current === controller) operation.current = null
    }
  }

  function send(confirmation?: string, utterance = input, speak = false) {
    if (active || operation.current || (!confirmation && !utterance.trim())) return
    const controller = new AbortController()
    operation.current = controller
    setAudioNotice('')
    setStatus(confirmation ? 'Acting' : 'Thinking')
    const body = confirmation ? { id: confirmation } : { utterance, language, selectedPhoto, ...(speak ? { speak: true } : {}) }
    setInput('')
    void submit(signal => request<Result>(path + (confirmation ? '/confirm' : '/turn'), { method: 'POST', body }, signal), controller, !!confirmation)
  }

  function finishRecording() {
    const recording = recorder.current
    const controller = operation.current
    if (!recording || !controller) return
    recorder.current = null
    const clip = recording.finish()
    if (!clip) {
      operation.current = null
      continuousRef.current = false
      setContinuous(false)
      setStatus('Ready')
      speakPrompt(language, 'error')
      setAudioNotice('Try speaking a little longer, or type your request.')
      return
    }
    setStatus('Thinking')
    speakPrompt(language, 'thinking')
    void submit(signal => sendRecording<Result>(`${path}/voice?` + new URLSearchParams({ language, ...(selectedPhoto ? { selectedPhoto } : {}) }), clip, signal), controller)
  }

  async function listen(automatic = continuous) {
    if (operation.current) return
    const controller = new AbortController()
    operation.current = controller
    window.speechSynthesis?.cancel()
    playback.stop()
    if (voicePlaybackActive()) {
      operation.current = null
      continuousRef.current = false
      setContinuous(false)
      setAudioNotice('Pause the current audio before starting the microphone.')
      return
    }
    setAudioNotice('')
    setStatus('Listening')
    speakPrompt(language, 'listening')
    try {
      const recording = await startRecording(controller.signal, finishRecording, { endOnSilence: automatic })
      if (!controller.signal.aborted) recorder.current = recording
    } catch {
      if (!controller.signal.aborted) {
        operation.current = null
        setStatus('Ready')
        setAudioNotice('Microphone unavailable. You can type your request.')
      }
    }
  }

  async function testMicrophone() {
    if (operation.current) return
    const controller = new AbortController()
    operation.current = controller
    setMicrophoneTest(true)
    setAudioNotice(label('Say a short phrase. Nothing is sent to the server.'))
    setStatus('Listening')
    speakPrompt(language, 'microphone_test_start')
    try {
      const recording = await startRecording(controller.signal, () => {})
      if (controller.signal.aborted) return
      recorder.current = recording
      await new Promise<void>(resolve => {
        const done = () => {
          window.clearTimeout(timer)
          controller.signal.removeEventListener('abort', done)
          resolve()
        }
        const timer = window.setTimeout(done, 2000)
        controller.signal.addEventListener('abort', done, { once: true })
      })
      if (controller.signal.aborted) return
      recorder.current = null
      const clip = recording.finish()
      if (!clip) throw new Error('Empty microphone capture.')
      const samples = new DataView(await clip.arrayBuffer())
      let energy = 0
      const count = (samples.byteLength - 44) / 2
      for (let offset = 44; offset < samples.byteLength; offset += 2) {
        const sample = samples.getInt16(offset, true) / 32768
        energy += sample * sample
      }
      if (Math.sqrt(energy / count) < 0.002) {
        setAudioNotice(label('No sound was detected. Check microphone permission and try again.'))
        speakPrompt(language, 'microphone_test_failure')
      } else {
        setAudioNotice(label('Microphone captured sound. The test recording was discarded.'))
        speakPrompt(language, 'microphone_test_success')
      }
      setStatus('Ready')
    } catch {
      if (!controller.signal.aborted) {
        setAudioNotice(label('Microphone test failed. Check permission and try again.'))
        speakPrompt(language, 'error')
        setStatus('Ready')
      }
    } finally {
      if (operation.current === controller) {
        setMicrophoneTest(false)
        operation.current = null
      }
    }
  }

  async function testSpeaker() {
    if (operation.current || !config?.voice) return
    const controller = new AbortController()
    operation.current = controller
    setAudioNotice('')
    setStatus('Thinking')
    try {
      const { audio } = await request<{ audio: AudioData }>(path + '/speaker-test', {
        method: 'POST', body: { language },
      }, controller.signal)
      if (controller.signal.aborted) return
      await playback.play(audio, () => setStatus('Speaking'), () => {
        setStatus('Ready')
        setAudioNotice(label('Test voice playback completed. Check that you can hear it.'))
      }, () => {
        setStatus('Error')
        setAudioNotice(label('Voice playback failed. Check your speakers or server speech configuration.'))
      })
    } catch (failure) {
      if (controller.signal.aborted) return
      setStatus('Error')
      const safeServerIssue = failure instanceof RequestError && [429, 503].includes(failure.status)
      setAudioNotice(label(safeServerIssue && failure instanceof RequestError
        ? failure.message : 'Voice playback failed. Check your speakers or server speech configuration.'))
    } finally {
      if (operation.current === controller) operation.current = null
    }
  }

  async function startConversation() {
    if (operation.current || !config?.voice) return
    const controller = new AbortController()
    operation.current = controller
    continuousRef.current = true
    setContinuous(true)
    setAudioNotice('')
    setStatus('Listening')
    try {
      const permissionCheck = await startRecording(controller.signal, () => {})
      if (controller.signal.aborted) return
      permissionCheck.finish()
      setStatus('Thinking')
      const { audio } = await request<{ audio: AudioData }>(path + '/speaker-test', {
        method: 'POST', body: { language },
      }, controller.signal)
      if (controller.signal.aborted) return
      await playback.play(audio, () => setStatus('Speaking'), () => {
        if (operation.current !== controller) return
        operation.current = null
        setStatus('Ready')
        if (continuousRef.current) resumeTimer.current = window.setTimeout(() => void listen(true), 350)
      }, () => {
        if (operation.current !== controller) return
        operation.current = null
        continuousRef.current = false
        setContinuous(false)
        setStatus('Error')
        setAudioNotice(label('Voice playback failed. Check your speakers or server speech configuration.'))
      })
    } catch (failure) {
      if (controller.signal.aborted) return
      operation.current = null
      continuousRef.current = false
      setContinuous(false)
      setStatus('Error')
      const safeServerIssue = failure instanceof RequestError && [429, 503].includes(failure.status)
      setAudioNotice(label(safeServerIssue && failure instanceof RequestError
        ? failure.message : failure instanceof DOMException
          ? 'Microphone test failed. Check permission and try again.'
          : 'Voice playback failed. Check your speakers or server speech configuration.'))
    }
  }

  return <Card className="agent-panel">
    <h2>{label(patientRole ? 'Ask SmaranSaathi' : 'Caregiver agent')}</h2>
    {!config ? <p role="status">{label('Checking agent availability…')}</p> : !config.available ? <p role="alert">{label(config.issue || 'The agent is temporarily unavailable.')}</p> : <>
      <div className="agent-settings">{children}</div>
      {!patientRole && <div className="agent-settings">
        <label>{label('Agent language')}
          <select value={language} onChange={event => {
            const nextLanguage = event.target.value as typeof languages[number]
            if (languages.includes(nextLanguage)) changeLanguage(nextLanguage)
          }}>
            {languages.map(lang => <option key={lang} value={lang}>{lang}</option>)}
          </select>
        </label>
      </div>}
      <div className="action-row">
        {config.voice && <button type="button" className="button button-secondary" onClick={() => void testSpeaker()} disabled={active}>{label('Test speaker')}</button>}
        {config.voice && !microphoneTest && (status === 'Listening'
          ? <button type="button" className="button" data-voice-finish onClick={finishRecording}>{label('Stop and send')}</button>
          : <button type="button" className="button" data-voice-start onClick={() => void listen()} disabled={status === 'Thinking' || status === 'Acting'}>{status === 'Speaking' ? label('Interrupt and speak') : `🎙 ${label('Tap to talk')}`}</button>)}
        <button type="button" className="button button-secondary" onClick={stop}>{offHome ? label('Stop and go to Patient home') : label('Stop')}</button>
        {config.voice && <button type="button" className="button button-secondary" aria-pressed={continuous}
          disabled={active && !continuous} onClick={() => {
            if (continuous) { clearLocal(); setContinuous(false); setStatus('Ready') }
            else void startConversation()
          }}>{label(continuous ? 'Pause conversation' : 'Start conversation')}</button>}
        {config.voice && <button type="button" className="button button-secondary" aria-pressed={guidance} disabled={active}
          onClick={() => {
            setGuidance(!guidance)
            if (!guidance && !voicePlaybackActive()) speakGuidance(language, 'module')
            else window.speechSynthesis?.cancel()
          }}>🔊 {label('Hear guidance')}</button>}
      </div>
      {!config.voice && <p>{label('Set SARVAM_API_KEY in the server environment and restart the API.')}</p>}
      {!patientRole && <div className="action-row">
        <button type="button" className="button button-secondary" onClick={() => send(undefined, label("Get today's patient update"), true)}
          disabled={active}>{label("Get today's patient update")}</button>
      </div>}
      {patientRole && <form className="agent-input" onSubmit={event => { event.preventDefault(); send() }}>
        <label>{label('Type your request')}
          <input value={input} onChange={event => setInput(event.target.value)} maxLength={1500} autoComplete="off" disabled={!!result?.pendingConfirmation} />
        </label>
        <button type="submit" className="button button-secondary" disabled={active || !input.trim() || !!result?.pendingConfirmation}>{label('Send')}</button>
      </form>}
      {result && <div aria-live="polite" className="agent-results">
        {result.transcript && <p><strong>{label('You said:')}</strong> {result.transcript}</p>}
        <p>{result.replyText}</p>
        {(result.outcomes.length > 1 || result.outcomes.some(outcome => outcome.rows?.length || outcome.contacts?.length)) && <ul>{result.outcomes.map((outcome, index) => <li key={index}>
          {(result.outcomes.length > 1 || outcome.message !== result.replyText) && <strong>{outcome.message}</strong>}
          {outcome.contacts?.filter(item => /^\+?\d{7,15}$/.test(item.phone)).map(item =>
            <a key={item.phone} className="button button-secondary" href={`tel:${item.phone}`}>{item.name}: {item.phone}</a>)}
          {outcome.rows?.length ? <ul>{outcome.rows.map((row, index) => <li key={index}>{row}</li>)}</ul> : null}
        </li>)}</ul>}
      </div>}
      {result?.pendingConfirmation && <div className="action-row">
        <button type="button" className="button" onClick={() => send(result.pendingConfirmation?.id)} disabled={active} data-voice-confirm>{label('Confirm action')}</button>
        <button type="button" className="button button-secondary" onClick={stop} disabled={active}>{label('Cancel action')}</button>
      </div>}
    </>}
    <p role="status" aria-live="polite">{label(status)}{audioNotice ? ` · ${label(audioNotice)}` : ''}</p>
    {patientRole && <>
      <div className="action-row">
        <button type="button" className="button button-secondary" onClick={() => void testMicrophone()} disabled={active || microphoneTest}>{label('Test microphone')}</button>
      </div>
      <p>{label('Say a short phrase. Nothing is sent to the server.')}</p>
      <p>{label('This test only checks microphone capture; agent voice also requires a server-side SARVAM_API_KEY.')}</p>
    </>}
  </Card>
}

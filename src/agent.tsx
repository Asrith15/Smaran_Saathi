import { agentDestination } from './agent-navigation'
import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { RequestError, request } from './api-data'
import { languages, type DemoPatient } from './demo'
import { usePatientLanguage } from './patient-language'
import { Card } from './ui'
import { sendRecording, useVoicePlayback, type AudioData } from './voice-client'
import { startRecording, type VoiceRecording } from './voice-recording'

type Role = 'caregiver' | 'patient'
type Status = 'Ready' | 'Listening' | 'Thinking' | 'Acting' | 'Needs clarification' | 'Confirmation required' | 'Success' | 'Error' | 'Cancelled' | 'Speaking'
type Result = {
  replyText: string
  interactionState: string
  outcomes: { tool: string; status: string; message: string; rows?: string[]; changed?: boolean }[]
  navigationEvent?: { kind: string; target: string }
  pendingConfirmation?: { id: string; summary: string }
  audio?: AudioData | null
}

const statusLabels: Record<string, Status> = {
  success: 'Success', needs_clarification: 'Needs clarification', confirmation_required: 'Confirmation required',
  error: 'Error', cancelled: 'Cancelled',
}
export function CaregiverAgent({ patients, refresh, expire }: {
  patients: DemoPatient[]; refresh: (id: string) => void; expire: () => void
}) {
  const [selected, setSelected] = useState('')
  const patient = patients.find(item => item.id === selected) ?? patients.find(item => item.id === '20000000-0000-4000-8000-000000000001') ?? patients[0]
  const [language, setLanguage] = useState<typeof languages[number]>('English')
  if (!patient) return null
  return <AgentPanel key={patient.id} role="caregiver" patient={patient} language={language} refresh={refresh} expire={expire}>
    {patients.length > 1 && <label>Patient
      <select value={patient.id} onChange={event => setSelected(event.target.value)}>
        {patients.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
      </select>
    </label>}
    <label>Voice language
      <select value={language} onChange={event => {
        const next = languages.find(value => value === event.target.value)
        if (next) setLanguage(next)
      }}>{languages.map(value => <option key={value}>{value}</option>)}</select>
    </label>
  </AgentPanel>
}

export function PatientAgent({ patient, expire }: { patient: DemoPatient; expire: () => void }) {
  const { language } = usePatientLanguage()
  return <div className="container patient-agent" data-contrast={patient.profile?.highContrast || undefined}
    data-text-size={patient.profile?.textSize}>
    <AgentPanel key={patient.id} role="patient" patient={patient} language={language} expire={expire} />
  </div>
}

function AgentPanel({ role, patient, language, refresh, expire, children }: {
  role: Role; patient: DemoPatient; language: typeof languages[number]; refresh?: (id: string) => void; expire: () => void; children?: React.ReactNode
}) {
  const [config, setConfig] = useState<{ available: boolean; voice: boolean; issue: string }>()
  const [status, setStatus] = useState<Status>('Ready')
  const [audioNotice, setAudioNotice] = useState('')
  const [input, setInput] = useState('')
  const [result, setResult] = useState<Result>()
  const [panelOpen, setPanelOpen] = useState(false)
  const operation = useRef<AbortController | null>(null)
  const recorder = useRef<VoiceRecording | null>(null)
  const stopRequest = useRef<Promise<unknown> | undefined>(undefined)
  const playback = useVoicePlayback()
  const navigate = useNavigate()
  const location = useLocation()
  const path = `/patients/${patient.id}/agent/${role}`
  const patientRole = role === 'patient'
  const offHome = patientRole && location.pathname.replace(/\/+$/, '') !== '/patient'
  const active = ['Listening', 'Thinking', 'Acting', 'Speaking'].includes(status)

  useEffect(() => {
    const controller = new AbortController()
    request<NonNullable<typeof config>>(path, undefined, AbortSignal.any([controller.signal, AbortSignal.timeout(5000)]))
      .then(data => { if (!controller.signal.aborted) setConfig(data) })
      .catch(error => {
        if (controller.signal.aborted) return
        if (error instanceof RequestError && error.status === 401) expire()
        else setConfig({ available: false, voice: false, issue: 'The agent is unavailable. You can use the manual controls.' })
      })
    return () => {
      controller.abort()
      clearLocal()
    }
  }, [path])

  useEffect(() => {
    clearLocal()
    setPanelOpen(false)
    setStatus(previous => ['Listening', 'Thinking', 'Acting', 'Speaking'].includes(previous) ? 'Ready' : previous)
  }, [location.key])

  function clearLocal() {
    operation.current?.abort()
    operation.current = null
    recorder.current = null
    playback.stop()
  }

  function stop() {
    clearLocal()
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
      const next = statusLabels[data.interactionState] ?? 'Ready'
      setStatus(next)
      if (data.outcomes.some(outcome => outcome.changed)) refresh?.(patient.id)
      const destination = agentDestination(role, data.navigationEvent)
      if (destination) {
        navigate(destination, { state: data.navigationEvent?.kind === 'page' ? undefined : { agentLaunch: true } })
      } else if (data.audio) {
        await playback.play(data.audio, () => setStatus('Speaking'), () => setStatus(next), () => {
          setStatus(next)
          setAudioNotice('Audio could not play. The reply is shown below.')
        })
      }
    } catch (failure) {
      if (controller.signal.aborted) return
      if (failure instanceof RequestError && failure.status === 401) expire()
      setStatus('Error')
      setResult({
        replyText: failure instanceof RequestError && failure.message !== 'Voice request failed.' ? failure.message
          : confirming ? 'The result could not be confirmed. Check the saved records before retrying.'
            : 'The request could not be completed. Check the saved records or try typing.',
        interactionState: 'error', outcomes: [],
      })
    } finally {
      if (operation.current === controller) operation.current = null
    }
  }

  function send(confirmation?: string) {
    if (active || operation.current || (!confirmation && !input.trim())) return
    const controller = new AbortController()
    operation.current = controller
    setAudioNotice('')
    setStatus(confirmation ? 'Acting' : 'Thinking')
    const body = confirmation ? { id: confirmation } : { utterance: input, language }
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
      setStatus('Ready')
      setAudioNotice('Try speaking a little longer, or type your request.')
      return
    }
    setStatus('Thinking')
    void submit(signal => sendRecording<Result>(`${path}/voice?language=${encodeURIComponent(language)}`, clip, signal), controller)
  }

  async function listen() {
    if (operation.current) return
    const controller = new AbortController()
    operation.current = controller
    setAudioNotice('')
    setStatus('Listening')
    try {
      const recording = await startRecording(controller.signal, finishRecording)
      if (!controller.signal.aborted) recorder.current = recording
    } catch {
      if (!controller.signal.aborted) {
        operation.current = null
        setStatus('Ready')
        setAudioNotice('Microphone unavailable. You can type your request.')
      }
    }
  }

  if (patientRole && !config?.available) return null
  if (offHome && !panelOpen) return <div className="action-row">
    <button type="button" className="button button-secondary" onClick={() => setPanelOpen(true)}>Ask SmaranSaathi</button>
    <button type="button" className="button button-secondary" onClick={stop}>Stop and go to Patient home</button>
  </div>

  return <Card className="agent-panel">
    <h2>{patientRole ? 'Ask SmaranSaathi' : 'Caregiver agent'}</h2>
    {!config ? <p role="status">Checking agent availability…</p> : !config.available ? <p>{config.issue}</p> : <>
      <p>Fictional demo data only.</p>
      <div className="agent-settings">{children}</div>
      <p role="status" aria-live="polite">{status}{audioNotice ? ` · ${audioNotice}` : ''}</p>
      <div className="action-row">
        {config.voice && (status === 'Listening'
          ? <button type="button" className="button" onClick={finishRecording}>Stop and send</button>
          : <button type="button" className="button" onClick={() => void listen()} disabled={active || !!result?.pendingConfirmation}>Tap to talk</button>)}
        <button type="button" className="button button-secondary" onClick={stop}>{offHome ? 'Stop and go to Patient home' : 'Stop'}</button>
        {offHome && <button type="button" className="button button-secondary" onClick={() => { clearLocal(); setStatus('Ready'); setPanelOpen(false) }}>Close agent</button>}
      </div>
      {!config.voice && <p>Microphone input needs a configured Sarvam key. You can type below.</p>}
      <form className="agent-input" onSubmit={event => { event.preventDefault(); send() }}>
        <label>{patientRole ? 'Type your request' : 'Type a request for the agent'}
          <input value={input} onChange={event => setInput(event.target.value)} maxLength={1500} autoComplete="off" disabled={!!result?.pendingConfirmation} />
        </label>
        <button type="submit" className="button button-secondary" disabled={active || !input.trim() || !!result?.pendingConfirmation}>Send</button>
      </form>
      {result && <div aria-live="polite" className="agent-results">
        <p>{result.replyText}</p>
        {(result.outcomes.length > 1 || result.outcomes.some(outcome => outcome.rows?.length)) && <ul>{result.outcomes.map((outcome, index) => <li key={index}>
          {(result.outcomes.length > 1 || outcome.message !== result.replyText) && <strong>{outcome.message}</strong>}
          {outcome.rows?.length ? <ul>{outcome.rows.map((row, index) => <li key={index}>{row}</li>)}</ul> : null}
        </li>)}</ul>}
      </div>}
      {result?.pendingConfirmation && <div className="action-row">
        <button type="button" className="button" onClick={() => send(result.pendingConfirmation?.id)} disabled={active}>Confirm action</button>
        <button type="button" className="button button-secondary" onClick={stop} disabled={active}>Cancel action</button>
      </div>}
    </>}
  </Card>
}

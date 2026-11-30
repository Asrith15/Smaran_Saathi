import { useLanguage } from './i18n'
import { voiceLabel } from './voice-labels'
import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { request, type StaffSession } from './api-data'
import { languages } from './demo'
import { languageChoices } from './spoken-guidance'
import { saveLanguage, speakGuidance, type AppLanguage } from './spoken-guidance'
import { sendRecording } from './voice-client'
import { startRecording, type VoiceRecording } from './voice-recording'

type Evaluation = { voice: boolean }
type Entry = { language?: AppLanguage; destination?: string } & Partial<StaffSession>

export function VoiceEntry({ onLogin, languageOnly = false }: { onLogin?: (profile: StaffSession) => void; languageOnly?: boolean }) {
  const [config, setConfig] = useState<Evaluation | null>(null)
  const { language, t } = useLanguage()
  const [phase, setPhase] = useState('Ready')
  const controller = useRef<AbortController | null>(null)
  const recording = useRef<VoiceRecording | null>(null)
  const navigate = useNavigate()

  useEffect(() => {
    const abort = new AbortController()
    request<Evaluation | null>('/auth/local-evaluation', { method: 'POST' }, AbortSignal.any([abort.signal, AbortSignal.timeout(5000)]))
      .then(result => { if (!abort.signal.aborted) setConfig(result) }).catch(() => {})
    return () => { abort.abort(); controller.current?.abort() }
  }, [])

  function choose(value: AppLanguage) {
    saveLanguage(value)
    speakGuidance(value, 'languageChanged')
  }

  function finish() {
    const active = controller.current
    const clip = recording.current?.finish()
    if (!active || !recording.current) return
    recording.current = null
    if (!clip) {
      controller.current = null
      setPhase('Try speaking a little longer.')
      return
    }
    setPhase('Thinking')
    void sendRecording<Entry>('/auth/local-evaluation/voice' + (languageOnly ? '?languageOnly=true' : ''), clip, active.signal).then(result => {
      if (active.signal.aborted) return
      const next = languages.find(item => item === result.language) ?? language
      if (result.language === next) saveLanguage(next)
      if (result.role === 'caregiver' && typeof result.id === 'string') {
        speakGuidance(next, 'signedIn')
        onLogin?.(result as StaffSession)
        navigate('/caregiver')
      } else if (result.destination === 'caregiver' || result.destination === 'admin') navigate('/' + result.destination + '/login')
      else if (result.destination === 'patient') navigate('/patient')
      else if (result.language === next) speakGuidance(next, 'languageChanged')
      setPhase('Ready')
    }).catch(() => {
      if (active.signal.aborted) return
      setPhase('Voice entry was unavailable. Try again or use the buttons.')
      speakGuidance(language, 'error')
    }).finally(() => { if (controller.current === active) controller.current = null })
  }

  async function listen() {
    if (controller.current) return
    window.speechSynthesis?.cancel()
    const active = new AbortController()
    controller.current = active
    setPhase('Allow microphone')
    try {
      const clip = await startRecording(active.signal, finish, { endOnSilence: true })
      if (!active.signal.aborted) { recording.current = clip; setPhase('Listening') }
    } catch {
      if (active.signal.aborted) return
      controller.current = null
      setPhase('Microphone unavailable. Use the language and role buttons.')
    }
  }

  return <section className="card agent-panel" aria-label="Spoken sign-in guidance">
    <div className="action-row">
      <button type="button" className="button button-secondary" onClick={() => speakGuidance(language, 'welcome')}>🔊 {voiceLabel(language, 'Hear guidance')}</button>
      <label>{t('Language')}
        <select value={language} onChange={event => {
          const next = languages.find(item => item === event.currentTarget.value)
          if (next) choose(next)
        }}>{languageChoices.map(item => <option value={item.language} key={item.language} lang={item.tag}>{item.native}</option>)}</select>
      </label>
      {config?.voice && (phase === 'Listening' ? <button type="button" className="button" data-voice-finish onClick={finish}>{voiceLabel(language, 'Stop and send')}</button>
        : <button type="button" className="button" onClick={() => void listen()} disabled={phase === 'Thinking' || phase === 'Allow microphone'}>🎙 {t('Speak to choose')}</button>)}
      {config?.voice && ['Listening', 'Thinking', 'Allow microphone'].includes(phase) && <button type="button" className="button button-secondary" onClick={() => {
        controller.current?.abort(); controller.current = null; recording.current = null; setPhase('Ready')
      }}>Cancel</button>}
    </div>
    {config?.voice && <p role="status">{voiceLabel(language, phase)} · {t('Never say your password.')}</p>}
  </section>
}

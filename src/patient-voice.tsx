import { useState } from 'react'
import { usePatientLanguage } from './patient-language'
import { Badge } from './ui'

export function VoicePreview({ label, text, language }: { label: string; text: string; language?: string }) {
  const [spoken, setSpoken] = useState(0)
  const { t, locale } = usePatientLanguage()
  return <div className="patient-voice-preview">
    <button type="button" className="button button-secondary" onClick={() => setSpoken(value => value + 1)}>{t(label)}</button>
    <p role="status">{spoken > 0 && <span key={spoken}><Badge>{t('Voice demo')}</Badge> <span lang={language ?? locale}>{text}</span></span>}</p>
  </div>
}

export function VoiceAnswer({ label = 'Try a voice answer', response }: {
  label?: string
  response: () => string
}) {
  const { t, locale } = usePatientLanguage()
  const [listening, setListening] = useState(false)
  const [reply, setReply] = useState('')
  return <div className="patient-voice-preview">
    <button type="button" className="button" onClick={() => {
      if (listening) setReply(response())
      else setReply('')
      setListening(!listening)
    }}>{t(listening ? 'Use sample response' : label)}</button>
    <p role="status">
      {listening ? <>{t('Listening')} · {t('Voice demo')}</> : reply && <><Badge>{t('Voice demo')}</Badge> <span lang={locale}>{reply}</span></>}
    </p>
  </div>
}

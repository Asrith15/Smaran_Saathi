import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { request, RequestError, type StaffSession } from './api-data'
import { Badge, Brand, ButtonLink, Card, PageHeader } from './ui'

export function useStaffSession() {
  const [user, setUser] = useState<StaffSession | null>(null)
  const [loading, setLoading] = useState(true)
  const [signingOut, setSigningOut] = useState(false)
  const [signOutError, setSignOutError] = useState('')

  useEffect(() => {
    const controller = new AbortController()
    request<StaffSession>('/auth/session', undefined, AbortSignal.any([controller.signal, AbortSignal.timeout(5000)]))
      .then(profile => { if (!controller.signal.aborted) setUser(profile) })
      .catch(() => {})
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [])

  async function signIn(role: StaffSession['role'], email: string, password: string) {
    const profile = await request<StaffSession>('/auth/login', { method: 'POST', body: { role, email, password } })
    setSignOutError('')
    setUser(profile)
  }

  async function signOut() {
    setSignOutError('')
    setSigningOut(true)
    try {
      await request('/auth/logout', { method: 'POST' })
      setUser(null)
    } catch {
      setSignOutError('Could not sign out. Please try again.')
    } finally {
      setSigningOut(false)
    }
  }

  return { user, loading, signIn, signOut, signingOut, signOutError, expire: () => setUser(null) }
}

export function StaffLogin({ role, session }: { role: StaffSession['role']; session: ReturnType<typeof useStaffSession> }) {
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [demo, setDemo] = useState<{ enabled: boolean; admin?: { email: string; password: string }; caregiver?: { email: string; password: string } }>({ enabled: false })
  const [voiceLanguage, setVoiceLanguage] = useState('en-IN')
  const [voiceStatus, setVoiceStatus] = useState('')
  const recognition = useRef<SpeechRecognitionLike | null>(null)
  const location = useLocation()
  const from = location.state?.from
  const destination = typeof from === 'string' && (from === `/${role}` || from.startsWith(`/${role}/`))
    && !from.startsWith(`/${role}/login`) ? from : `/${role}`
  if (session.user?.role === role) return <Navigate to={destination} replace />

  const title = role === 'admin' ? 'Admin' : 'Caregiver'
  const demoCredentials = role === 'admin' ? demo.admin : demo.caregiver

  useEffect(() => {
    const controller = new AbortController()
    request<typeof demo>('/auth/demo-credentials', undefined, controller.signal)
      .then(result => { if (!controller.signal.aborted) setDemo(result) })
      .catch(() => { if (!controller.signal.aborted) setDemo({ enabled: false }) })
    return () => {
      controller.abort()
      recognition.current?.abort()
      window.speechSynthesis?.cancel()
    }
  }, [])

  async function authenticate(nextEmail: string, nextPassword: string) {
    if (submitting || session.loading) return
    setSubmitting(true)
    setError('')
    try {
      await session.signIn(role, nextEmail, nextPassword)
    } catch (failure) {
      setError(failure instanceof RequestError && [401, 429].includes(failure.status)
        ? failure.message : 'Sign-in is unavailable. Check that the local API is running and try again.')
    } finally {
      setSubmitting(false)
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    await authenticate(email, password)
  }

  function useDemoCredentials() {
    if (!demoCredentials) return
    setEmail(demoCredentials.email)
    setPassword(demoCredentials.password)
  }

  function startVoiceLogin() {
    if (!demo.caregiver || role !== 'caregiver') return
    const recognitionWindow = window as Window & {
      SpeechRecognition?: new () => SpeechRecognitionLike
      webkitSpeechRecognition?: new () => SpeechRecognitionLike
    }
    const SpeechRecognition = recognitionWindow.SpeechRecognition ?? recognitionWindow.webkitSpeechRecognition
    if (!SpeechRecognition) {
      setVoiceStatus('Voice recognition is not available in this browser. Use the demo credentials button instead.')
      return
    }

    recognition.current?.abort()
    const recognizer = new SpeechRecognition()
    recognition.current = recognizer
    recognizer.lang = voiceLanguage
    recognizer.continuous = false
    recognizer.interimResults = false
    recognizer.maxAlternatives = 3
    let completed = false
    recognizer.onresult = event => {
      const results = (event as SpeechRecognitionResultEvent).results
      const transcript = Array.from(results, result => result[0]?.transcript ?? '').join(' ').normalize('NFKC').toLowerCase()
      const locale = caregiverVoiceLanguages.find(language => language.tag === voiceLanguage)
      if (!locale?.commands.some(command => transcript.includes(command.normalize('NFKC').toLowerCase()))) {
        setVoiceStatus('I did not recognize that request. Try saying “Open caregiver demo”.')
        return
      }
      completed = true
      recognizer.stop()
      setVoiceStatus('Opening the caregiver demo…')
      setEmail(demo.caregiver!.email)
      setPassword(demo.caregiver!.password)
      void authenticate(demo.caregiver!.email, demo.caregiver!.password)
    }
    recognizer.onerror = event => {
      completed = true
      const speechError = (event as Event & { error?: string }).error
      setVoiceStatus(speechError === 'not-allowed' || speechError === 'service-not-allowed'
        ? 'Microphone access was not allowed. Use the demo credentials button instead.'
        : 'Voice login could not start. Check microphone access and try again.')
    }
    recognizer.onend = () => {
      if (!completed) setVoiceStatus('No demo request was heard. Select the language and try again.')
    }
    setVoiceStatus('Preparing voice guidance…')
    if (!('speechSynthesis' in window) || typeof SpeechSynthesisUtterance === 'undefined') {
      setVoiceStatus('Spoken guidance is not available in this browser. Use the demo credentials button instead.')
      return
    }
    const prompt = new SpeechSynthesisUtterance(caregiverVoiceLanguages.find(language => language.tag === voiceLanguage)?.guidance
      ?? caregiverVoiceLanguages[0].guidance)
    prompt.lang = voiceLanguage
    prompt.onend = () => {
      setVoiceStatus('Listening for your caregiver demo request…')
      try {
        recognizer.start()
      } catch {
        setVoiceStatus('Voice login could not start. Check microphone access and try again.')
      }
    }
    window.speechSynthesis.cancel()
    window.speechSynthesis.speak(prompt)
  }

  return <main className="centered container">
    <Brand />
    <Card className="login-card">
      <Badge tone={role === 'admin' ? 'lavender' : 'sand'}>{title} access</Badge>
      <PageHeader title={`${title} login`} description="Sign in to open your workspace." />
      <form className="demo-form staff-login-form" onSubmit={submit}>
        <label>Email<input name="email" type="email" autoComplete="username" required maxLength={254} value={email} onChange={event => setEmail(event.target.value)} /></label>
        <label>Password<input name="password" type="password" autoComplete="current-password" required maxLength={72} value={password} onChange={event => setPassword(event.target.value)} /></label>
        {error && <p role="alert" className="form-error">{error}</p>}
        <button type="submit" className="button" disabled={submitting || session.loading}>{submitting ? 'Signing in…' : 'Sign in'}</button>
      </form>
      {demo.enabled && demoCredentials && <section className="demo-credentials" aria-labelledby="demo-credentials-title">
        <h2 id="demo-credentials-title">Demo Credentials for Evaluators</h2>
        <p>Email: <code>{demoCredentials.email}</code></p>
        <p>Password: <code>{demoCredentials.password}</code></p>
        <button type="button" className="button button-secondary" disabled={submitting} onClick={useDemoCredentials}>Use Demo Credentials</button>
        {role === 'caregiver' && <>
          <label htmlFor="caregiver-voice-language">Voice guidance language
            <select id="caregiver-voice-language" value={voiceLanguage} onChange={event => setVoiceLanguage(event.target.value)}>
              {caregiverVoiceLanguages.map(language => <option key={language.tag} value={language.tag}>{language.name}</option>)}
            </select>
          </label>
          <button type="button" className="button button-secondary" disabled={submitting} onClick={startVoiceLogin}>Open caregiver demo by voice</button>
          {voiceStatus && <p role="status">{voiceStatus}</p>}
        </>}
      </section>}
      <ButtonLink to="/" secondary>Back to home</ButtonLink>
    </Card>
  </main>
}

type SpeechRecognitionLike = {
  lang: string
  continuous: boolean
  interimResults: boolean
  maxAlternatives: number
  onresult: ((event: Event) => void) | null
  onerror: ((event: Event) => void) | null
  onend: (() => void) | null
  start(): void
  stop(): void
  abort(): void
}

type SpeechRecognitionResultEvent = Event & {
  results: ArrayLike<ArrayLike<{ transcript: string }>>
}

const caregiverVoiceLanguages = [
  { name: 'English', tag: 'en-IN', guidance: 'Say, Open caregiver demo, to sign in to the fictional caregiver account.', commands: ['open caregiver demo', 'open the caregiver demo', 'start caregiver demo', 'login as caregiver', 'caregiver demo'] },
  { name: 'தமிழ் (Tamil)', tag: 'ta-IN', guidance: 'கற்பனை பராமரிப்பாளர் கணக்கில் நுழைய, Open caregiver demo என்று சொல்லுங்கள்.', commands: ['பராமரிப்பாளர் டெமோவைத் திற', 'பராமரிப்பாளர் டெமோவை திற', 'கேர்கிவர் டெமோவைத் திற', 'open caregiver demo', 'caregiver demo'] },
  { name: 'తెలుగు (Telugu)', tag: 'te-IN', guidance: 'కల్పిత సంరక్షకుడి ఖాతాలోకి వెళ్లడానికి Open caregiver demo అని చెప్పండి.', commands: ['కేర్‌గివర్ డెమో తెరవండి', 'కేర్ గివర్ డెమో తెరవండి', 'సంరక్షకుడి డెమో తెరవండి', 'open caregiver demo', 'caregiver demo'] },
  { name: 'മലയാളം (Malayalam)', tag: 'ml-IN', guidance: 'സാങ്കൽപ്പിക പരിചാരക അക്കൗണ്ടിൽ പ്രവേശിക്കാൻ Open caregiver demo എന്ന് പറയുക.', commands: ['കെയർഗിവർ ഡെമോ തുറക്കൂ', 'പരിചാരക ഡെമോ തുറക്കൂ', 'open caregiver demo', 'caregiver demo'] },
  { name: 'ಕನ್ನಡ (Kannada)', tag: 'kn-IN', guidance: 'ಕಾಲ್ಪನಿಕ ಆರೈಕೆದಾರರ ಖಾತೆಗೆ ಪ್ರವೇಶಿಸಲು Open caregiver demo ಎಂದು ಹೇಳಿ.', commands: ['ಕೇರ್‌ಗಿವರ್ ಡೆಮೋ ತೆರೆಯಿರಿ', 'ಆರೈಕೆದಾರರ ಡೆಮೋ ತೆರೆಯಿರಿ', 'open caregiver demo', 'caregiver demo'] },
  { name: 'हिन्दी (Hindi)', tag: 'hi-IN', guidance: 'काल्पनिक केयरगिवर खाते में प्रवेश करने के लिए Open caregiver demo कहें।', commands: ['केयरगिवर डेमो खोलो', 'केयरगिवर डेमो खोलें', 'देखभालकर्ता डेमो खोलें', 'open caregiver demo', 'caregiver demo'] },
  { name: 'বাংলা (Bengali)', tag: 'bn-IN', guidance: 'কাল্পনিক কেয়ারগিভার অ্যাকাউন্টে প্রবেশ করতে Open caregiver demo বলুন।', commands: ['কেয়ারগিভার ডেমো খুলুন', 'পরিচর্যাকারী ডেমো খুলুন', 'open caregiver demo', 'caregiver demo'] },
] as const

export function StaffGate({ role, session, children }: {
  role: StaffSession['role']
  session: ReturnType<typeof useStaffSession>
  children: React.ReactNode
}) {
  const { pathname, search } = useLocation()
  if (session.loading) return <main className="centered container"><Card><p role="status">Checking your session…</p></Card></main>
  if (session.user?.role !== role) return <Navigate to={`/${role}/login`} state={{ from: pathname + search }} replace />
  return children
}

import { languages } from './demo'
import { useLanguage } from './i18n'
import { PasskeyButton } from './passkeys'
import { VoiceEntry } from './voice-entry'
import { savedLanguage, saveLanguage, speakGuidance } from './spoken-guidance'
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

  const accountId = user?.id
  const accountLanguage = user?.interfaceLanguage
  useEffect(() => {
    if (!accountId) return
    const stored = languages.find(language => language === accountLanguage)
    if (!savedLanguage() && stored) saveLanguage(stored)
    let pending = Promise.resolve()
    const controller = new AbortController()
    function synchronize() {
      const language = savedLanguage()
      if (language) pending = pending.then(async () => {
        if (controller.signal.aborted) return
        await request('/auth/language', { method: 'PUT', body: { language } },
          AbortSignal.any([controller.signal, AbortSignal.timeout(5000)]))
      }).catch(() => {})
    }
    if (savedLanguage() !== stored) synchronize()
    window.addEventListener('smaran-language', synchronize)
    return () => { controller.abort(); window.removeEventListener('smaran-language', synchronize) }
  }, [accountId, accountLanguage])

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
      return true
    } catch {
      setSignOutError('Could not sign out. Please try again.')
      return false
    } finally {
      setSigningOut(false)
    }
  }

  return { user, loading, acceptVoiceLogin: setUser, signIn, signOut, signingOut, signOutError, expire: () => setUser(null) }
}

export function StaffLogin({ role, session }: { role: StaffSession['role']; session: ReturnType<typeof useStaffSession> }) {
  const { t } = useLanguage()
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  type Credentials = { email: string; password: string }
  const [demo, setDemo] = useState<Credentials>()
  const form = useRef<HTMLFormElement>(null)
  useEffect(() => {
    const controller = new AbortController()
    request<{ enabled: boolean; admin?: Credentials; caregiver?: Credentials }>('/auth/demo-credentials', undefined,
      AbortSignal.any([controller.signal, AbortSignal.timeout(5000)]))
      .then(result => { if (!controller.signal.aborted && result.enabled) setDemo(result[role]) }).catch(() => {})
    return () => controller.abort()
  }, [role])
  const location = useLocation()
  const from = location.state?.from
  const destination = typeof from === 'string' && (from === `/${role}` || from.startsWith(`/${role}/`))
    && !from.startsWith(`/${role}/login`) ? from : `/${role}`
  if (session.user?.role === role) return <Navigate to={destination} replace />

  const title = role === 'admin' ? 'Admin' : 'Caregiver'
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (submitting || session.loading) return
    const body = new FormData(event.currentTarget)
    setSubmitting(true)
    setError('')
    try {
      await session.signIn(role, String(body.get('email') ?? ''), String(body.get('password') ?? ''))
      if (role === 'caregiver') speakGuidance(savedLanguage() ?? 'English', 'signedIn')
    } catch (failure) {
      if (role === 'caregiver') speakGuidance(savedLanguage() ?? 'English', 'error')
      setError(failure instanceof RequestError && [401, 429].includes(failure.status)
        ? failure.message : 'Sign-in is unavailable. Check that the local API is running and try again.')
    } finally {
      setSubmitting(false)
    }
  }

  return <main className="centered container">
    <Brand />
    <Card className="login-card">
      <Badge tone={role === 'admin' ? 'lavender' : 'sand'}>{title} access</Badge>
      <PageHeader title={t(`${title} login`)} description={t('Sign in to open your workspace.')} />
      {role === 'caregiver' && <VoiceEntry onLogin={session.acceptVoiceLogin} />}
      {demo && <section className="demo-credentials" aria-label="Demo credentials for evaluators">
        <p><code>{demo.email}</code> · <code>{demo.password}</code></p>
        <button type="button" className="button button-secondary" onClick={() => {
          const emailField = form.current?.elements.namedItem('email')
          const passwordField = form.current?.elements.namedItem('password')
          if (emailField instanceof HTMLInputElement) emailField.value = demo.email
          if (passwordField instanceof HTMLInputElement) passwordField.value = demo.password
        }}>Use Demo Credentials</button>
      </section>}
      {role === 'caregiver' && !session.loading && <PasskeyButton onLogin={session.acceptVoiceLogin} />}
      <form ref={form} className="demo-form staff-login-form" onSubmit={submit}>
        <label>{t('Email')}<input name="email" type="email" autoComplete="username" required maxLength={254} /></label>
        <label>{t('Password')}<input name="password" type="password" autoComplete="current-password" required maxLength={72} /></label>
        {error && <p role="alert" className="form-error">{t(error)}</p>}
        <button type="submit" className="button" disabled={submitting || session.loading}>{submitting ? 'Signing in…' : t('Sign in')}</button>
      </form>
      <ButtonLink to="/" secondary>Back to home</ButtonLink>
    </Card>
  </main>
}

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

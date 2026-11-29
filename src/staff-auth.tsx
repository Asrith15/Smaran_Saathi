import { useEffect, useState, type FormEvent } from 'react'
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
    } catch (failure) {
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
      <PageHeader title={`${title} login`} description="Sign in to open your workspace." />
      <form className="demo-form staff-login-form" onSubmit={submit}>
        <label>Email<input name="email" type="email" autoComplete="username" required maxLength={254} /></label>
        <label>Password<input name="password" type="password" autoComplete="current-password" required maxLength={72} /></label>
        {error && <p role="alert" className="form-error">{error}</p>}
        <button type="submit" className="button" disabled={submitting || session.loading}>{submitting ? 'Signing in…' : 'Sign in'}</button>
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

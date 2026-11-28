import { useEffect, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Link, Navigate, NavLink, Route, Routes, useLocation } from 'react-router-dom'
import { Badge, Brand, ButtonLink, Card, PageHeader } from './ui'
import '@fontsource-variable/nunito'
import './styles.css'

const roles = {
  admin: {
    name: 'Admin',
    tone: 'lavender',
    symbol: '▤',
    description: 'Manage caretaker accounts, patient assignments, and system settings.',
  },
  caregiver: {
    name: 'Caregiver',
    tone: 'sand',
    symbol: '♡',
    description: 'Personalize the companion around the people and routines that matter.',
  },
  patient: {
    name: 'Patient Demo',
    tone: 'sage',
    symbol: '☀',
    description: 'Try the simple companion screen with large, easy-to-read controls.',
  },
} as const

type StaffRole = 'admin' | 'caregiver'

function Landing() {
  return <>
    <header className="site-header"><div className="container header-row"><Brand /><a href="#experiences">Explore the experiences</a></div></header>
    <main className="container">
      <section className="hero">
        <div className="hero-copy">
          <Badge>A voice-first companion</Badge>
          <h1>A familiar voice.<br /><em>A little closer.</em></h1>
          <p>SmaranSaathi is designed to help older adults feel connected to the people, memories, and routines that make a day feel like home.</p>
          <ButtonLink to="/patient">Try the patient demo</ButtonLink>
        </div>
        <img className="hero-photo" src="/companion.webp" alt="An older woman enjoying a cup of tea at home" />
      </section>
      <section id="experiences" className="experiences" aria-labelledby="experiences-heading">
        <h2 id="experiences-heading">Choose your experience</h2>
        <div className="role-grid">
          {Object.entries(roles).map(([key, role]) => (
            <Card className="role-card" key={key}>
              <span className={`role-mark ${role.tone}`} aria-hidden="true">{role.symbol}</span>
              <h3>{role.name}</h3>
              <p>{role.description}</p>
              <ButtonLink to={key === 'patient' ? '/patient' : `/${key}/login`} secondary>Open {role.name}</ButtonLink>
            </Card>
          ))}
        </div>
      </section>
    </main>
    <footer className="container site-footer"><Brand /></footer>
  </>
}

function PreviewLogin({ role }: { role: StaffRole }) {
  const { name, tone } = roles[role]
  return <main className="centered container">
    <Brand />
    <Card className="login-card">
      <Badge tone={tone}>Demo access</Badge>
      <PageHeader title={`${name} login`} description={`Open the ${name.toLowerCase()} workspace preview. Demo access requires no credentials.`} />
      <ButtonLink to={`/${role}`}>Open {name} workspace</ButtonLink>
    </Card>
  </main>
}

function StaffWorkspace({ role }: { role: StaffRole }) {
  const { name, tone, description } = roles[role]
  return <div className={`workspace workspace-${role}`}>
    <aside className="sidebar">
      <Brand />
      <nav aria-label={`${name} navigation`}>
        <NavLink to={`/${role}`} end>Overview</NavLink>
        <Link to="/">Back to home</Link>
      </nav>
    </aside>
    <main className="workspace-main">
      <Badge tone={tone}>Workspace preview</Badge>
      <PageHeader title={`${name} workspace`} description={description} />
      <Card><h2>Overview</h2><p>{role === 'admin'
        ? 'Caretaker accounts, assignments, and settings will appear here in a later step.'
        : 'Patient profiles, family details, and daily routines will appear here in a later step.'}</p></Card>
    </main>
  </div>
}

function Patient() {
  return <main className="patient container">
    <Brand />
    <Card className="patient-card">
      <span className="patient-mark" aria-hidden="true">☀</span>
      <h1>Hello, friend.</h1>
      <p>This is the SmaranSaathi demo.<br />Voice conversation is coming later.</p>
      <ButtonLink to="/" secondary>Back to home</ButtonLink>
    </Card>
  </main>
}

const titles: Record<string, string> = {
  '/': 'A voice-first companion',
  '/admin/login': 'Admin login',
  '/admin': 'Admin workspace',
  '/caregiver/login': 'Caregiver login',
  '/caregiver': 'Caregiver workspace',
  '/patient': 'Patient demo',
}

function App() {
  const { pathname } = useLocation()
  const route = pathname.replace(/\/+$/, '') || '/'
  const page = useRef<HTMLDivElement>(null)

  useEffect(() => {
    document.title = titles[route] ? `${titles[route]} | SmaranSaathi` : 'SmaranSaathi'
    window.scrollTo(0, 0)
    page.current?.focus()
  }, [route])

  return <div ref={page} tabIndex={-1} className="app">
    <Routes>
      <Route path="/" element={<Landing />} />
      <Route path="/admin/login" element={<PreviewLogin role="admin" />} />
      <Route path="/admin" element={<StaffWorkspace key="admin" role="admin" />} />
      <Route path="/caregiver/login" element={<PreviewLogin role="caregiver" />} />
      <Route path="/caregiver" element={<StaffWorkspace key="caregiver" role="caregiver" />} />
      <Route path="/patient" element={<Patient />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  </div>
}

createRoot(document.getElementById('root')!).render(<BrowserRouter><App /></BrowserRouter>)

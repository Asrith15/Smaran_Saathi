import '@fontsource/noto-sans-bengali/bengali-400.css'
import '@fontsource/noto-sans-devanagari/devanagari-400.css'
import '@fontsource/noto-sans-kannada/kannada-400.css'
import '@fontsource/noto-sans-malayalam/malayalam-400.css'
import '@fontsource/noto-sans-telugu/telugu-400.css'
import '@fontsource/noto-sans-tamil/tamil-400.css'
import { useLanguage } from './i18n'
import { VoiceEntry } from './voice-entry'
import { CaregiverAgent, PatientAgent } from './agent'
import { StaffGate, StaffLogin, useStaffSession } from './staff-auth'
import { useApiData } from './api-data'
import { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { Badge, Brand, ButtonLink, Card, PageHeader } from './ui'
import { AdminOverview, CaregiverManagement, PatientManagement, SystemStatus, adminSections } from './admin'
import { CaregiverAccount, CaregiverOverview, caregiverSections } from './caregiver'
import { demoPatientId, demoPatients } from './demo'
import { CaregiverFamily, PatientFamily } from './family'
import { demoFamilies, emptyFamily } from './family-data'
import { PatientProfile } from './patient-profile'
import { CaregiverSchedule, PatientToday } from './schedule'
import { demoSchedules, emptySchedule, scheduleTimezone, todayIn } from './schedule-data'
import { CaregiverActivities, PatientActivities, PatientActivity } from './activities'
import { activities, defaultActivitySettings, type ActivityId, type ActivityPlay } from './activity-data'
import { CaregiverStories, PatientStories, PatientStory } from './stories'
import { defaultLibrary, libraryStories, type Story, type StoryLibrary } from './story-data'
import { PatientLayout, usePatientLanguage } from './patient-language'
import { VoiceCompanion } from './live-voice-companion'
import { Workspace } from './workspace'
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


function Landing({ onLogin }: { onLogin: ReturnType<typeof useStaffSession>['acceptVoiceLogin'] }) {
  const { t } = useLanguage()
  return <>
    <header className="site-header"><div className="container header-row"><Brand /><a href="#experiences">{t('Explore the experiences')}</a></div></header>
    <main className="container">
      <section className="hero">
        <div className="hero-copy">
          <Badge>{t('A voice-first companion')}</Badge>
          <h1>{t('A familiar voice.')}<br /><em>{t('A little closer.')}</em></h1>
          <p>{t('SmaranSaathi is designed to help older adults feel connected to the people, memories, and routines that make a day feel like home.')}</p>
          <ButtonLink to="/patient">Try the patient demo</ButtonLink>
        </div>
        <img className="hero-photo" src="/companion.webp" alt="An older woman enjoying a cup of tea at home" />
      </section>
      <VoiceEntry onLogin={onLogin} />
      <section id="experiences" className="experiences" aria-labelledby="experiences-heading">
        <h2 id="experiences-heading">{t('Choose your experience')}</h2>
        <div className="role-grid">
          {Object.entries(roles).map(([key, role]) => (
            <Card className="role-card" key={key}>
              <span className={`role-mark ${role.tone}`} aria-hidden="true">{role.symbol}</span>
              <h3>{t(role.name)}</h3>
              <p>{t(role.description)}</p>
              <ButtonLink to={key === 'patient' ? '/patient' : `/${key}/login`} secondary>{t(`Open ${role.name}`)}</ButtonLink>
            </Card>
          ))}
        </div>
      </section>
    </main>
    <footer className="container site-footer"><Brand /></footer>
  </>
}

function Patient() {
  const { t } = usePatientLanguage()
  return <main className="patient container">
    <Brand />
    <Card className="patient-card">
      <span className="patient-mark" aria-hidden="true">☀</span>
      <h1>{t('Hello, friend.')}</h1>
      <p>{t('This is the SmaranSaathi demo.')}</p>
      <ButtonLink to="/patient/companion">{t('Open Voice Companion')}</ButtonLink>
      <nav className="patient-home-options" aria-label={t('Activities')}>
        <ButtonLink to="/patient/today" secondary>{t('See my schedule')}</ButtonLink>
        <ButtonLink to="/patient/family" secondary>{t('See my family')}</ButtonLink>
        <ButtonLink to="/patient/activities" secondary>{t('Try an activity')}</ButtonLink>
        <ButtonLink to="/patient/stories" secondary>{t('Choose a story')}</ButtonLink>
      </nav>
      <ButtonLink to="/" secondary>{t('Back to home')}</ButtonLink>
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
  '/patient/family': 'My family',
  '/patient/companion': 'Voice Companion',
  '/patient/today': 'Today',
  '/patient/activities': 'Activities',
  '/patient/stories': 'Stories',
  ...Object.fromEntries(activities.map(activity => [`/patient/activities/${activity.id}`, activity.name])),
  ...Object.fromEntries(adminSections.map(section => [`/admin/${section.path}`, section.title])),
  ...Object.fromEntries(caregiverSections.map(section => [`/caregiver/${section.path}`, section.title])),
}

const connectedDemoPatientId = '20000000-0000-4000-8000-000000000001'

function App() {
  const session = useStaffSession()
  const { locale } = useLanguage()
  useEffect(() => { document.documentElement.lang = locale }, [locale])
  return <AppRoutes key={session.user?.id ?? 'guest'} session={session} />
}

function AppRoutes({ session }: { session: ReturnType<typeof useStaffSession> }) {
  const { t } = useLanguage()
  const api = useApiData(session.user, session.expire)
  const [activityHistory, setActivityHistory] = useState<Record<string, ActivityPlay[]>>({})
  const [storyHistory, setStoryHistory] = useState<Record<string, StoryLibrary['history']>>({})
  const data = api.state.mode === 'api' ? api.state.data : undefined
  const patients = data?.patients ?? []
  const caregivers = data?.caregivers ?? []
  const isCaregiver = session.user?.role === 'caregiver'
  const connectedPatient = isCaregiver ? patients.find(patient => patient.id === connectedDemoPatientId) ?? patients[0] : undefined
  const patientId = connectedPatient?.id ?? demoPatientId
  const demoPatient = connectedPatient ?? demoPatients.find(patient => patient.id === demoPatientId)
  const apiRecords = Object.entries(data?.records ?? {})
  const caregiverFamilies = Object.fromEntries(apiRecords.map(([id, record]) => [id, record.family]))
  const caregiverSchedules = Object.fromEntries(apiRecords.map(([id, record]) => [id, record.schedule]))
  const caregiverActivities = Object.fromEntries(apiRecords.map(([id, record]) => [id, record.activity]))
  const caregiverActivityHistory = Object.fromEntries(apiRecords.map(([id, record]) => [id, record.history]))
  const caregiverLibraries = Object.fromEntries(apiRecords.map(([id, record]) => [
    id, { ...record.library, history: storyHistory[id] ?? [] },
  ]))
  const patientLibrary = { ...(connectedPatient ? caregiverLibraries[patientId] : defaultLibrary), history: storyHistory[patientId] ?? [] }
  const patientActivities = caregiverActivities[patientId] ?? defaultActivitySettings
  const patientFamily = connectedPatient ? caregiverFamilies[patientId] : demoFamilies[demoPatientId]
  const patientSchedule = connectedPatient ? caregiverSchedules[patientId] : demoSchedules[demoPatientId]
  const blocked = api.state.mode === 'loading' || api.state.mode === 'error' ? api.state.mode : undefined
  const workspaceProps = {
    connected: !!data, pending: api.pending, error: api.error || session.signOutError, blocked, onRetry: api.retry,
    reloadRequired: api.reloadRequired, onSignOut: session.signOut, signingOut: session.signingOut,
  }
  const { pathname } = useLocation()
  const route = pathname.replace(/\/+$/, '') || '/'
  const page = useRef<HTMLDivElement>(null)

  const storyTitle = libraryStories(patientLibrary).find(story => route === `/patient/stories/${story.id}`)?.title
  const title = titles[route] ? t(titles[route]) : storyTitle

  useEffect(() => {
    document.title = title ? `${title} | SmaranSaathi` : 'SmaranSaathi'
    window.scrollTo(0, 0)
    page.current?.focus()
  }, [route, title])

  function recordPlay(activity: ActivityId) {
    const play = { id: crypto.randomUUID(), activity, date: todayIn(scheduleTimezone(demoPatient)).date }
    setActivityHistory(current => ({ ...current, [patientId]: [play, ...(current[patientId] ?? [])] }))
    if (connectedPatient) void api.recordActivity(patientId, activity)
  }

  function recordStoryPlay(story: Story) {
    const play = { id: crypto.randomUUID(), title: story.title }
    setStoryHistory(current => ({ ...current, [patientId]: [play, ...(current[patientId] ?? [])] }))
  }

  return <div ref={page} tabIndex={-1} className="app">
    <Routes>
      <Route path="/" element={<Landing onLogin={session.acceptVoiceLogin} />} />
      <Route path="/admin/login" element={<StaffLogin role="admin" session={session} />} />
      <Route path="/admin" element={<StaffGate role="admin" session={session}><Workspace role="admin" sections={adminSections} {...workspaceProps} /></StaffGate>}>
        <Route index element={<AdminOverview caregivers={caregivers} patients={patients} />} />
        <Route path="caregivers" element={<CaregiverManagement caregivers={caregivers} patients={patients} onSave={api.saveCaregiver} />} />
        <Route path="patients" element={<PatientManagement caregivers={caregivers} patients={patients} onAssign={api.assignCaregiver} />} />
        <Route path="system-status" element={<SystemStatus />} />
      </Route>
      <Route path="/caregiver/login" element={<StaffLogin role="caregiver" session={session} />} />
      <Route path="/caregiver" element={<StaffGate role="caregiver" session={session}>
        <Workspace role="caregiver" sections={caregiverSections} {...workspaceProps}
          agent={<CaregiverAgent patients={patients} refresh={api.refreshPatient} expire={session.expire} signOut={session.signOut} />} />
      </StaffGate>}>
        <Route index element={<CaregiverOverview caregiver={data?.caregiverProfile ?? session.user ?? undefined} patients={patients} />} />
        <Route path="profile" element={<PatientProfile patients={patients} connected onSave={api.saveProfile} />} />
        <Route path="family" element={<CaregiverFamily patients={patients} families={caregiverFamilies} connected onChange={api.saveFamily} />} />
        {(['routines', 'reminders'] as const).map(kind => <Route key={kind} path={kind}
          element={<CaregiverSchedule kind={kind} patients={patients} schedules={caregiverSchedules} connected onChange={api.saveSchedule} />} />)}
        <Route path="activities" element={<CaregiverActivities patients={patients} settings={caregiverActivities} catalog={data?.catalog}
          history={connectedPatient ? caregiverActivityHistory : activityHistory} onChange={(id, settings) => { void api.saveActivity(id, settings) }} />} />
        <Route path="stories" element={<CaregiverStories patients={patients} libraries={caregiverLibraries} connected onChange={api.saveLibrary} />} />
        {caregiverSections.filter(section => section.path === 'settings').map(section => <Route key={section.path} path={section.path}
          element={<CaregiverAccount profile={data?.caregiverProfile} onSave={api.saveCaregiverProfile} />} />)}
      </Route>
      <Route path="/patient" element={<PatientLayout availability={isCaregiver ? blocked : undefined} onRetry={api.retry} reducedMotion={connectedPatient?.profile?.reducedAnimation} agent={connectedPatient && <PatientAgent patient={connectedPatient} expire={session.expire} />} />}>
        <Route index element={<Patient />} />
        <Route path="companion" element={<VoiceCompanion key={connectedPatient?.id ?? 'guest'} patient={demoPatient} connectedPatient={connectedPatient} />} />
        <Route path="activities" element={<PatientActivities catalog={connectedPatient ? data?.catalog : undefined} settings={patientActivities} />} />
        <Route path="activities/:activityId" element={<PatientActivity patientId={connectedPatient?.id} gentle={connectedPatient?.profile?.voiceSpeed === 'Slow'} catalog={connectedPatient ? data?.catalog : undefined} settings={patientActivities} onPlay={recordPlay} />} />
        <Route path="stories" element={<PatientStories library={patientLibrary} />} />
        <Route path="stories/:storyId" element={<PatientStory patientId={connectedPatient?.id} gentle={connectedPatient?.profile?.voiceSpeed === 'Slow'} library={patientLibrary} onPlay={recordStoryPlay} />} />
        <Route path="today" element={<PatientToday patientId={connectedPatient?.id} gentle={connectedPatient?.profile?.voiceSpeed === 'Slow'} schedule={patientSchedule ?? emptySchedule} timeZone={scheduleTimezone(demoPatient)} />} />
        <Route path="family" element={<PatientFamily key={connectedPatient?.id ?? 'guest'} patientId={connectedPatient?.id} gentle={connectedPatient?.profile?.voiceSpeed === 'Slow'} family={patientFamily ?? emptyFamily} />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  </div>
}

createRoot(document.getElementById('root')!).render(<BrowserRouter><App /></BrowserRouter>)

import { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { Badge, Brand, ButtonLink, Card, PageHeader } from './ui'
import { AdminOverview, CaregiverManagement, PatientManagement, SystemStatus, adminSections } from './admin'
import { CaregiverOverview, CaregiverSection, caregiverSections } from './caregiver'
import { demoCaregiverId, demoCaregivers, demoPatientId, demoPatients } from './demo'
import { CaregiverFamily, PatientFamily } from './family'
import { demoFamilies, emptyFamily } from './family-data'
import { PatientProfile } from './patient-profile'
import { CaregiverSchedule, PatientToday } from './schedule'
import { demoSchedules, emptySchedule, scheduleTimezone, todayIn, type ScheduleEntry, type ScheduleKind } from './schedule-data'
import { CaregiverActivities, PatientActivities, PatientActivity } from './activities'
import { activities, defaultActivitySettings, type ActivityId, type ActivityPlay, type ActivitySettings } from './activity-data'
import { CaregiverStories, PatientStories, PatientStory } from './stories'
import { defaultLibrary, libraryStories, type Story, type StoryLibrary } from './story-data'
import { PatientLayout, usePatientLanguage } from './patient-language'
import { VoiceCompanion } from './voice-companion'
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
      <PageHeader title={`${name} login`} description={`Explore the ${name.toLowerCase()} workspace with sample data. Demo access requires no credentials.`} />
      <ButtonLink to={`/${role}`}>Open {name} workspace</ButtonLink>
    </Card>
  </main>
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

function App() {
  const [caregivers, setCaregivers] = useState(demoCaregivers)
  const [families, setFamilies] = useState(demoFamilies)
  const [schedules, setSchedules] = useState(demoSchedules)
  const [activitySettings, setActivitySettings] = useState<Record<string, ActivitySettings>>({})
  const [activityHistory, setActivityHistory] = useState<Record<string, ActivityPlay[]>>({})
  const [storyLibraries, setStoryLibraries] = useState<Record<string, StoryLibrary>>({})
  const [patients, setPatients] = useState(demoPatients)
  const demoPatient = patients.find(patient => patient.id === demoPatientId)
  const patientLibrary = storyLibraries[demoPatientId] ?? defaultLibrary
  const patientActivities = activitySettings[demoPatientId] ?? defaultActivitySettings
  const demoCaregiver = caregivers.find(person => person.id === demoCaregiverId)
  const assignedPatients = patients.filter(patient => patient.caregiverId === demoCaregiverId)
  const { pathname } = useLocation()
  const route = pathname.replace(/\/+$/, '') || '/'
  const page = useRef<HTMLDivElement>(null)

  const storyTitle = libraryStories(patientLibrary).find(story => route === `/patient/stories/${story.id}`)?.title
  const title = titles[route] ?? storyTitle

  useEffect(() => {
    document.title = title ? `${title} | SmaranSaathi` : 'SmaranSaathi'
    window.scrollTo(0, 0)
    page.current?.focus()
  }, [route, title])

  function updateSchedule(id: string, kind: ScheduleKind, entries: ScheduleEntry[]) {
    setSchedules(current => ({ ...current, [id]: { ...(current[id] ?? emptySchedule), [kind]: entries } }))
  }

  function recordPlay(activity: ActivityId) {
    const play = { id: crypto.randomUUID(), activity, date: todayIn(scheduleTimezone(demoPatient)).date }
    setActivityHistory(current => ({ ...current, [demoPatientId]: [play, ...(current[demoPatientId] ?? [])] }))
  }

  function recordStoryPlay(story: Story) {
    const play = { id: crypto.randomUUID(), title: story.title }
    setStoryLibraries(current => {
      const library = current[demoPatientId] ?? defaultLibrary
      return { ...current, [demoPatientId]: { ...library, history: [play, ...library.history] } }
    })
  }

  return <div ref={page} tabIndex={-1} className="app">
    <Routes>
      <Route path="/" element={<Landing />} />
      <Route path="/admin/login" element={<PreviewLogin role="admin" />} />
      <Route path="/admin" element={<Workspace role="admin" sections={adminSections} />}>
        <Route index element={<AdminOverview caregivers={caregivers} patients={patients} />} />
        <Route path="caregivers" element={<CaregiverManagement caregivers={caregivers} patients={patients} onChange={setCaregivers} />} />
        <Route path="patients" element={<PatientManagement caregivers={caregivers} patients={patients} onChange={setPatients} />} />
        <Route path="system-status" element={<SystemStatus />} />
      </Route>
      <Route path="/caregiver/login" element={<PreviewLogin role="caregiver" />} />
      <Route path="/caregiver" element={<Workspace role="caregiver" sections={caregiverSections} />}>
        <Route index element={<CaregiverOverview caregiver={demoCaregiver} patients={assignedPatients} />} />
        <Route path="profile" element={<PatientProfile patients={assignedPatients}
          onSave={updated => setPatients(current => current.map(patient =>
            patient.id === updated.id ? { ...updated, caregiverId: patient.caregiverId } : patient))} />} />
        <Route path="family" element={<CaregiverFamily patients={assignedPatients} families={families}
          onChange={(id, family) => setFamilies(current => ({ ...current, [id]: family }))} />} />
        {(['routines', 'reminders'] as const).map(kind => <Route key={kind} path={kind}
          element={<CaregiverSchedule kind={kind} patients={assignedPatients} schedules={schedules} onChange={updateSchedule} />} />)}
        <Route path="activities" element={<CaregiverActivities patients={assignedPatients} settings={activitySettings}
          history={activityHistory} onChange={(id, settings) => setActivitySettings(current => ({ ...current, [id]: settings }))} />} />
        <Route path="stories" element={<CaregiverStories patients={assignedPatients} libraries={storyLibraries}
          onChange={(id, library) => setStoryLibraries(current => ({ ...current, [id]: library }))} />} />
        {caregiverSections.filter(section => section.path === 'settings').map(section => <Route key={section.path} path={section.path}
          element={<CaregiverSection key={section.path} section={section} />} />)}
      </Route>
      <Route path="/patient" element={<PatientLayout />}>
        <Route index element={<Patient />} />
        <Route path="companion" element={<VoiceCompanion patient={demoPatient} />} />
        <Route path="activities" element={<PatientActivities settings={patientActivities} />} />
        <Route path="activities/:activityId" element={<PatientActivity settings={patientActivities} onPlay={recordPlay} />} />
        <Route path="stories" element={<PatientStories library={patientLibrary} />} />
        <Route path="stories/:storyId" element={<PatientStory library={patientLibrary} onPlay={recordStoryPlay} />} />
        <Route path="today" element={<PatientToday schedule={schedules[demoPatientId] ?? emptySchedule} timeZone={scheduleTimezone(demoPatient)} />} />
        <Route path="family" element={<PatientFamily family={families[demoPatientId] ?? emptyFamily} />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  </div>
}

createRoot(document.getElementById('root')!).render(<BrowserRouter><App /></BrowserRouter>)

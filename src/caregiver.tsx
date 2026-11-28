import { useState } from 'react'
import { Badge, Card, PageHeader } from './ui'
import { Metric, RecordList } from './workspace'
import type { Caregiver, DemoPatient } from './demo'

export const caregiverSections = [
  { path: 'profile', title: 'Patient Profile', description: 'Review basic details for your assigned patients.' },
  { path: 'family', title: 'Family & Photos', description: 'Family contacts and familiar photos will appear here.' },
  { path: 'routines', title: 'Routines', description: 'Daily schedules will appear here.' },
  { path: 'reminders', title: 'Reminders', description: 'Patient reminders will appear here.' },
  { path: 'activities', title: 'Activities & Games', description: 'Patient activities and games will appear here.' },
  { path: 'stories', title: 'Stories', description: 'Personal stories will appear here.' },
  { path: 'settings', title: 'Settings', description: 'Caregiver preferences will appear here.' },
]

function PatientList({ patients }: { patients: DemoPatient[] }) {
  return <RecordList empty="There are no patients to show.">
    {patients.map(patient => <li className="record" key={patient.id}>
      <div><h3>{patient.name}</h3><p>Age {patient.age} · {patient.city}</p></div>
    </li>)}
  </RecordList>
}

export function CaregiverOverview({ caregiver, patients }: { caregiver?: Caregiver; patients: DemoPatient[] }) {
  return <>
    <PageHeader title="Caregiver workspace" description={`View the patients assigned to ${caregiver?.name ?? 'the demo caregiver'}.`} />
    <div className="metric-grid"><Metric label="Assigned patients" value={patients.length} /></div>
    <Card className="panel"><h2>Assigned patients</h2><PatientList patients={patients} /></Card>
  </>
}

export function CaregiverSection({ section, patients }: { section: typeof caregiverSections[number]; patients: DemoPatient[] }) {
  const [selectedId, setSelectedId] = useState('')
  const patient = patients.find(entry => entry.id === selectedId) ?? patients[0]
  return <>
    <PageHeader title={section.title} description={section.description} />
    {section.path === 'profile' ? <>
      {patient && <div className="toolbar"><div className="field"><label htmlFor="profile-patient">Patient</label><select id="profile-patient" value={patient.id} onChange={event => setSelectedId(event.target.value)}>
        {patients.map(entry => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
      </select></div></div>}
      <Card className="panel"><h2>Patient details</h2><PatientList patients={patient ? [patient] : []} /></Card>
    </> : <Card className="panel"><Badge tone="sand">Coming in a later step</Badge><p>{section.title} controls will be added here.</p></Card>}
  </>
}

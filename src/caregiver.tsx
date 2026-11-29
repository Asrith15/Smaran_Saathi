import type { ReactNode } from 'react'
import { Badge, ButtonLink, Card, PageHeader } from './ui'
import { Metric, RecordList } from './workspace'
import type { Caregiver, DemoPatient } from './demo'

export const caregiverSections = [
  { path: 'profile', title: 'Patient Profile', description: 'View and edit profiles and preferences for your assigned patients.' },
  { path: 'family', title: 'Family & Photos', description: 'Family contacts and familiar photos will appear here.' },
  { path: 'routines', title: 'Routines', description: 'Daily schedules will appear here.' },
  { path: 'reminders', title: 'Reminders', description: 'Patient reminders will appear here.' },
  { path: 'activities', title: 'Activities & Games', description: 'Patient activities and games will appear here.' },
  { path: 'stories', title: 'Stories', description: 'Personal stories will appear here.' },
  { path: 'settings', title: 'Settings', description: 'Caregiver preferences will appear here.' },
]

export function CaregiverOverview({ caregiver, patients, agent }: { caregiver?: Caregiver; patients: DemoPatient[]; agent?: ReactNode }) {
  return <>
    <PageHeader title="Caregiver workspace" description={`View the patients assigned to ${caregiver?.name ?? 'the demo caregiver'}.`} />
    {agent}
    <div className="metric-grid"><Metric label="Assigned patients" value={patients.length} /></div>
    <Card className="panel"><h2>Assigned patients</h2><RecordList empty="There are no patients to show.">
      {patients.map(patient => <li className="record" key={patient.id}>
        <div><h3>{patient.name}</h3><p>{[patient.age === undefined ? '' : `Age ${patient.age}`, patient.city].filter(Boolean).join(' · ') || 'Details unset'}</p></div>
        <ButtonLink to={`profile?patient=${encodeURIComponent(patient.id)}`} secondary>View profile<span className="sr-only"> for {patient.name}</span></ButtonLink>
      </li>)}
    </RecordList></Card>
  </>
}

export function CaregiverSection({ section }: { section: typeof caregiverSections[number] }) {
  return <>
    <PageHeader title={section.title} description={section.description} />
    <Card className="panel"><Badge tone="sand">Coming in a later step</Badge><p>{section.title} controls will be added here.</p></Card>
  </>
}

import { useState, type FormEvent } from 'react'
import { Badge, ButtonLink, Card, PageHeader } from './ui'
import { Metric, RecordList } from './workspace'
import type { Caregiver, DemoPatient } from './demo'

export const adminSections = [
  { path: 'caregivers', title: 'Caregivers' },
  { path: 'patients', title: 'Patients' },
  { path: 'system-status', title: 'System status' },
]

export function AdminOverview({ caregivers, patients }: { caregivers: Caregiver[]; patients: DemoPatient[] }) {
  return <>
    <PageHeader title="Admin workspace" description="Manage caregiver accounts and see how patients are assigned." />
    <div className="metric-grid">
      <Metric label="Active caregivers" value={caregivers.filter(person => person.active).length} />
      <Metric label="Total patients" value={patients.length} />
      <Metric label="Unassigned patients" value={patients.filter(patient => !patient.caregiverId).length} />
    </div>
    <Card className="panel">
      <h2>Manage care assignments</h2>
      <p>Review caregiver availability and assign patients to active caregivers.</p>
      <div className="action-row">
        <ButtonLink to="caregivers">Manage caregivers</ButtonLink>
        <ButtonLink to="patients" secondary>Manage patients</ButtonLink>
      </div>
    </Card>
  </>
}

export function CaregiverManagement({ caregivers, patients, onChange }: {
  caregivers: Caregiver[]
  patients: DemoPatient[]
  onChange: (caregivers: Caregiver[]) => void
}) {
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('all')
  const [draft, setDraft] = useState<Caregiver | null>(null)
  const [status, setStatus] = useState('')
  const [error, setError] = useState('')
  const search = query.trim().toLowerCase()
  const visible = caregivers.filter(person =>
    (filter === 'all' || person.active === (filter === 'active')) &&
    `${person.name} ${person.email}`.toLowerCase().includes(search))

  function openForm(person: Caregiver) {
    setError('')
    setDraft(person)
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!draft) return
    const name = draft.name.trim()
    const email = draft.email.trim().toLowerCase()
    if (!name || caregivers.some(person => person.id !== draft.id && person.email.toLowerCase() === email)) {
      setError(name ? 'That email is already used by another caregiver.' : 'Enter the caregiver’s name.')
      return
    }
    const entry = { ...draft, id: draft.id || crypto.randomUUID(), name, email }
    onChange(draft.id ? caregivers.map(person => person.id === entry.id ? entry : person) : [...caregivers, entry])
    setStatus(draft.id ? `Updated ${entry.name}.` : `Added ${entry.name} to the demo.`)
    setDraft(null)
  }

  function toggle(person: Caregiver) {
    onChange(caregivers.map(entry => entry.id === person.id ? { ...entry, active: !entry.active } : entry))
    setStatus(`${person.name} is now ${person.active ? 'inactive' : 'active'}. Existing assignments were kept.`)
  }

  return <>
    <PageHeader title="Caregivers" description="Create, edit, and manage demo caregiver accounts." />
    <div className="toolbar">
      <label>Search caregivers<input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Name or email" /></label>
      <label>Account status<select value={filter} onChange={event => setFilter(event.target.value)}>
        <option value="all">All statuses</option><option value="active">Active</option><option value="inactive">Inactive</option>
      </select></label>
      <button type="button" className="button" onClick={() => openForm({ id: '', name: '', email: '', active: true })}>Add caregiver</button>
    </div>
    {draft && <Card className="panel">
      <h2>{draft.id ? 'Edit caregiver' : 'Add caregiver'}</h2>
      <form className="demo-form" onSubmit={save}>
        <label>Full name<input autoFocus required value={draft.name} onChange={event => setDraft({ ...draft, name: event.target.value })} /></label>
        <label>Email address<input type="email" required value={draft.email} onChange={event => setDraft({ ...draft, email: event.target.value })} /></label>
        {error && <p role="alert" className="form-error">{error}</p>}
        <div className="action-row"><button className="button">Save demo changes</button><button type="button" className="button button-secondary" onClick={() => setDraft(null)}>Cancel</button></div>
      </form>
    </Card>}
    <p role="status" className="feedback">{status}</p>
    <Card className="panel">
      <h2>Caregiver accounts</h2>
      <RecordList empty="No caregivers match your search.">
        {visible.map(person => <li className="record" key={person.id}>
          <div><h3>{person.name}</h3><p>{person.email}</p><p>{patients.filter(patient => patient.caregiverId === person.id).length} assigned</p></div>
          <Badge tone={person.active ? 'sage' : 'sand'}>{person.active ? 'Active' : 'Inactive'}</Badge>
          <div className="action-row">
            <button type="button" className="button button-secondary" aria-label={`Edit ${person.name}`} onClick={() => openForm(person)}>Edit</button>
            <button type="button" className="button button-secondary" aria-label={`${person.active ? 'Deactivate' : 'Activate'} ${person.name}`} onClick={() => toggle(person)}>{person.active ? 'Deactivate' : 'Activate'}</button>
          </div>
        </li>)}
      </RecordList>
    </Card>
  </>
}

export function PatientManagement({ caregivers, patients, onChange }: {
  caregivers: Caregiver[]
  patients: DemoPatient[]
  onChange: (patients: DemoPatient[]) => void
}) {
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState('')
  const search = query.trim().toLowerCase()
  const visible = patients.filter(patient => `${patient.name} ${patient.city}`.toLowerCase().includes(search))

  function assign(patient: DemoPatient, caregiverId: string) {
    onChange(patients.map(entry => entry.id === patient.id ? { ...entry, caregiverId } : entry))
    const caregiver = caregivers.find(person => person.id === caregiverId)
    setStatus(caregiver ? `Assigned ${patient.name} to ${caregiver.name}.` : `${patient.name} is now unassigned.`)
  }

  return <>
    <PageHeader title="Patients" description="Search demo patients and update their caregiver assignments." />
    <div className="toolbar"><label>Search patients<input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Name or city" /></label></div>
    <p role="status" className="feedback">{status}</p>
    <Card className="panel">
      <h2>Patient assignments</h2>
      <RecordList empty="No patients match your search.">
        {visible.map(patient => <li className="record" key={patient.id}>
          <div><h3>{patient.name}</h3><p>{[patient.age === undefined ? '' : `Age ${patient.age}`, patient.city].filter(Boolean).join(' · ') || 'Details unset'}</p></div>
          <label>Assigned caregiver <span className="sr-only">for {patient.name}</span>
            <select value={patient.caregiverId} onChange={event => assign(patient, event.target.value)}>
              <option value="">Unassigned</option>
              {caregivers.filter(person => person.active || person.id === patient.caregiverId).map(person =>
                <option key={person.id} value={person.id} disabled={!person.active}>{person.name}{person.active ? '' : ' (inactive)'}</option>)}
            </select>
          </label>
        </li>)}
      </RecordList>
    </Card>
  </>
}

export function SystemStatus() {
  return <>
    <PageHeader title="System status" description="See which parts of the demo are available." />
    <Card className="panel">
      <h2>Service availability</h2>
      <dl className="status-list">
        <div><dt>Workspace interface</dt><dd><Badge>Available in demo</Badge></dd></div>
        <div><dt>Account authentication</dt><dd><Badge tone="sand">Planned</Badge></dd></div>
        <div><dt>Patient data storage</dt><dd><Badge tone="sand">Planned</Badge></dd></div>
        <div><dt>Voice services</dt><dd><Badge tone="sand">Planned</Badge></dd></div>
      </dl>
    </Card>
  </>
}

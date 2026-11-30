import { useLanguage } from './i18n'
import { useEffect, useState, type FormEvent } from 'react'
import { PasskeyButton } from './passkeys'
import { ButtonLink, Card, PageHeader } from './ui'
import { Metric, RecordList } from './workspace'
import type { Caregiver, DemoPatient } from './demo'

export const caregiverSections = [
  { path: 'patients', title: 'Patients', description: 'Add and manage the patients in your care.' },
  { path: 'profile', title: 'Patient Profile', description: 'View and edit profiles and preferences for your assigned patients.' },
  { path: 'family', title: 'Family & Photos', description: 'Manage family contacts and familiar photos.' },
  { path: 'routines', title: 'Routines', description: 'Build daily routines for assigned patients.' },
  { path: 'reminders', title: 'Reminders', description: 'Manage patient reminders and their delivery preferences.' },
  { path: 'activities', title: 'Activities & Games', description: 'Choose activities and review saved activity history.' },
  { path: 'stories', title: 'Stories', description: 'Manage stories and patient story preferences.' },
  { path: 'settings', title: 'Settings', description: 'Manage your caregiver profile and sign-in security.' },
]

export function CaregiverOverview({ caregiver, patients }: { caregiver?: Caregiver; patients: DemoPatient[] }) {
  const { t: tr } = useLanguage()
  return <>
    <PageHeader title={tr("Caregiver workspace")} description={`Manage the patients in ${caregiver?.name ?? 'your'} care.`} />
    <PasskeyButton enroll />
    <div className="metric-grid"><Metric label="Assigned patients" value={patients.length} /></div>
    <Card className="panel"><h2>Your patients</h2><RecordList empty="There are no patients to show.">
      {patients.map(patient => <li className="record" key={patient.id}>
        <div><h3>{patient.name}</h3><p>{[patient.age === undefined ? '' : `Age ${patient.age}`, patient.city].filter(Boolean).join(' · ') || 'Details unset'}</p></div>
        <ButtonLink to={`profile?patient=${encodeURIComponent(patient.id)}`} secondary>View profile<span className="sr-only"> for {patient.name}</span></ButtonLink>
      </li>)}
    </RecordList></Card>
  </>
}

export function PatientManagement({ patients, onCreate }: {
  patients: DemoPatient[]
  onCreate: (patient: { name: string; age?: number; city: string }) => Promise<boolean>
}) {
  const [pending, setPending] = useState(false)
  const [status, setStatus] = useState('')
  const [error, setError] = useState('')

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    const form = event.currentTarget
    const data = new FormData(form)
    const name = String(data.get('name') ?? '').trim()
    const rawAge = String(data.get('age') ?? '').trim()
    const age = rawAge ? Number(rawAge) : undefined
    if (!name || (age !== undefined && (!Number.isInteger(age) || age < 0 || age > 130))) {
      setError('Enter a patient name and a valid age, if known.')
      return
    }

    setPending(true)
    setError('')
    setStatus('')
    try {
      if (await onCreate({ name, age, city: String(data.get('city') ?? '').trim() })) {
        form.reset()
        setStatus(`${name} was added to your patients.`)
      }
    } finally {
      setPending(false)
    }
  }

  return <>
    <PageHeader title="Patients" description="Add and manage the patients in your care. Each patient has separate profile, family, schedule, activity, and story settings." />
    <Card className="panel">
      <h2>Add a patient</h2>
      <form className="demo-form" onSubmit={create}>
        <label>Full name<input name="name" required maxLength={100} /></label>
        <label>Age (optional)<input name="age" type="number" min={0} max={130} step={1} /></label>
        <label>City (optional)<input name="city" maxLength={100} /></label>
        {error && <p role="alert" className="form-error">{error}</p>}
        <button className="button" disabled={pending}>{pending ? 'Adding patient…' : 'Add patient'}</button>
      </form>
    </Card>
    <p role="status" className="feedback">{status}</p>
    <Card className="panel">
      <h2>Your patients</h2>
      <RecordList empty="There are no patients yet. Add a patient to get started.">
        {patients.map(patient => <li className="record" key={patient.id}>
          <div><h3>{patient.name}</h3><p>{[patient.age === undefined ? '' : `Age ${patient.age}`, patient.city].filter(Boolean).join(' · ') || 'Details unset'}</p></div>
          <ButtonLink to={`/caregiver/profile?patient=${encodeURIComponent(patient.id)}`} secondary>Open profile<span className="sr-only"> for {patient.name}</span></ButtonLink>
        </li>)}
      </RecordList>
    </Card>
  </>
}

export function CaregiverAccount({ profile, onSave }: {
  profile?: Caregiver
  onSave: (profile: Caregiver, photo?: File | null) => Promise<boolean>
}) {
  const [photo, setPhoto] = useState<File | null | undefined>(undefined)
  const [preview, setPreview] = useState('')
  const [error, setError] = useState('')
  const [status, setStatus] = useState('')
  const [baseVersion, setBaseVersion] = useState(profile?.version)

  useEffect(() => {
    if (!(photo instanceof File)) {
      setPreview('')
      return
    }
    const url = URL.createObjectURL(photo)
    setPreview(url)
    return () => URL.revokeObjectURL(url)
  }, [photo])

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!profile) return
    setError('')
    setStatus('')
    if (photo instanceof File && (!['image/jpeg', 'image/png', 'image/webp'].includes(photo.type) || photo.size > 5 * 1024 * 1024)) {
      setError('Choose a JPEG, PNG, or WebP photo up to 5 MB.')
      return
    }
    const data = new FormData(event.currentTarget)
    const name = String(data.get('name') ?? '').trim()
    const email = String(data.get('email') ?? '').trim().toLowerCase()
    if (!name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setError('Enter a name and a valid email address.')
      return
    }
    if (!await onSave({
      ...profile, version: baseVersion, name, email,
      phone: String(data.get('phone') ?? '').trim(),
      address: String(data.get('address') ?? '').trim(),
    }, photo)) return
    setBaseVersion((profile.version ?? 0) + 1)
    setPhoto(undefined)
    setStatus('Caregiver profile saved.')
  }

  return <>
    <PageHeader title="Caregiver profile" description="Keep your contact details and profile photo up to date." />
    <p role="status" className="feedback">{status}</p>
    <Card className="panel">
      {profile && <form className="profile-form" onSubmit={save}>
        <div className="caregiver-avatar">
          {(preview || profile.imageUrl) ? <img src={preview || profile.imageUrl} alt="Caregiver profile preview" />
            : <span aria-hidden="true">{profile.name.split(/\s+/).slice(0, 2).map(word => word[0]).join('').toUpperCase()}</span>}
        </div>
        <div className="profile-fields">
          <label>Full name<input name="name" required maxLength={100} defaultValue={profile.name} /></label>
          <label>Email address<input name="email" type="email" required maxLength={254} defaultValue={profile.email} /></label>
          <label>Phone<input name="phone" type="tel" maxLength={32} defaultValue={profile.phone} /></label>
          <label className="profile-wide">Address<textarea name="address" maxLength={300} defaultValue={profile.address} /></label>
          <label>Choose a profile photo<input type="file" accept="image/jpeg,image/png,image/webp" onChange={event => {
            setPhoto(event.target.files?.[0] ?? undefined)
          }} /></label>
          <label>Take a photo<input type="file" accept="image/jpeg,image/png,image/webp" capture="environment" onChange={event => {
            setPhoto(event.target.files?.[0] ?? undefined)
          }} /></label>
          {profile.imageUrl && <label className="profile-check"><input type="checkbox" checked={photo === null} onChange={event => {
            setPhoto(event.target.checked ? null : undefined)
          }} /> Remove existing photo</label>}
        </div>
        {error && <p role="alert" className="form-error">{error}</p>}
        <button className="button">Save profile</button>
      </form>}
    </Card>
    <Card className="panel"><h2>Sign-in security</h2><PasskeyButton enroll /></Card>
  </>
}

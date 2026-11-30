import { useLanguage } from './i18n'
import { useEffect, useState, type FormEvent } from 'react'
import { useSearchParams } from 'react-router-dom'
import { defaultPreferences, languages, type DemoPatient, type EmergencyContact } from './demo'
import { Badge, Card, PageHeader } from './ui'

function Details({ title, rows }: { title: string; rows: [string, string | number | null | undefined][] }) {
  return <Card className="panel">
    <h2>{title}</h2>
    <dl className="profile-details">
      {rows.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value == null || value === '' ? 'Unset' : value}</dd></div>)}
    </dl>
  </Card>
}

function ProfileSummary({ patient }: { patient: DemoPatient }) {
  const prefs = patient.profile ?? defaultPreferences
  return <>
    <Details title="Personal details" rows={[
      ['Full name', patient.name], ['Preferred name', prefs.preferredName], ['Age', patient.age],
      ['Date of birth', patient.dateOfBirth], ['Gender', prefs.gender], ['City', patient.city],
      ['Phone', patient.phone], ['Email', patient.email], ['Address', patient.address], ['Timezone', prefs.timezone],
      ['Emergency contacts', patient.emergencyContacts?.map(contact =>
        [contact.name, contact.relationship, contact.phone, contact.email].filter(Boolean).join(' · ')).join('\n')],
      ['Primary language', prefs.primaryLanguage], ['Additional languages', prefs.additionalLanguages.join(', ')],
      ['Caregiver notes', prefs.notes],
    ]} />
    <Details title="Communication preferences" rows={[
      ['Speaking style', prefs.speakingStyle], ['Speaking pace', prefs.pace],
      ['Response length', prefs.responseLength === 'Short' ? 'Short, simple sentences' : prefs.responseLength],
      ['Address style', prefs.addressStyle], ['Favorite topics', prefs.favoriteTopics], ['Topics to avoid', prefs.avoidTopics],
    ]} />
    <Details title="Accessibility settings" rows={[
      ['Text size', prefs.textSize], ['Voice speed', prefs.voiceSpeed],
      ['Simple patient interface', prefs.simpleInterface ? 'On' : 'Off'],
      ['Reduced animation', prefs.reducedAnimation ? 'On' : 'Off'],
      ['High contrast', prefs.highContrast ? 'On' : 'Off'],
    ]} />
  </>
}

function SelectField({ label, name, value, options }: { label: string; name: string; value: string; options: readonly string[] }) {
  return <div className="profile-field">
    <label htmlFor={name}>{label}</label>
    <select id={name} name={name} defaultValue={value}>
      {options.map(option => <option key={option} value={option}>{option || 'Unset'}</option>)}
    </select>
  </div>
}

function ProfileForm({ patient, onSave, onCancel, onReset, connected }: {
  patient: DemoPatient
  onSave: (patient: DemoPatient) => Promise<boolean>
  connected: boolean
  onCancel: () => void
  onReset: () => void
}) {
  const { t: tr } = useLanguage()
  const { language, t } = useLanguage()
  const prefs = patient.profile ?? defaultPreferences
  const [error, setError] = useState('')
  const [primary, setPrimary] = useState(prefs.primaryLanguage)
  const [additional, setAdditional] = useState(prefs.additionalLanguages)
  const [baseVersion] = useState(patient.version)
  const [contacts, setContacts] = useState<EmergencyContact[]>(patient.emergencyContacts ?? [])
  const [photo, setPhoto] = useState<File | null>(null)
  const [photoPreview, setPhotoPreview] = useState('')
  const [removePhoto, setRemovePhoto] = useState(false)

  useEffect(() => {
    if (!photo) {
      setPhotoPreview('')
      return
    }
    const url = URL.createObjectURL(photo)
    setPhotoPreview(url)
    return () => URL.revokeObjectURL(url)
  }, [photo])

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const value = (name: string) => String(data.get(name) ?? '').trim()
    const name = value('fullName')
    if (!name) {
      setError('Enter a full name.')
      return
    }
    const timezone = value('timezone')
    if (timezone) {
      try {
        new Intl.DateTimeFormat('en', { timeZone: timezone })
      } catch {
        setError('Enter a timezone such as Asia/Kolkata.')
        return
      }
    }
    const age = value('age')
    if (photo && (!['image/jpeg', 'image/png', 'image/webp'].includes(photo.type) || photo.size > 5 * 1024 * 1024)) {
      setError('Choose a JPEG, PNG, or WebP photo up to 5 MB.')
      return
    }
    if (contacts.some(contact => !contact.name.trim() || !contact.relationship.trim() || !contact.phone.trim())) {
      setError('Complete the name, relationship, and phone for each emergency contact.')
      return
    }
    await onSave({
      ...patient, version: baseVersion, name, age: age ? Number(age) : undefined, city: value('city'),
      dateOfBirth: value('dateOfBirth') || null, phone: value('phone'), email: value('email'), address: value('address'),
      emergencyContacts: contacts, photo, removeImage: removePhoto,
      profile: {
        preferredName: value('preferredName'), gender: value('gender'), primaryLanguage: primary,
        additionalLanguages: additional, timezone, notes: value('notes'),
        speakingStyle: value('speakingStyle'), pace: value('pace'), responseLength: value('responseLength'),
        addressStyle: value('addressStyle'), favoriteTopics: value('favoriteTopics'), avoidTopics: value('avoidTopics'),
        textSize: value('textSize'), voiceSpeed: value('voiceSpeed'),
        simpleInterface: data.has('simpleInterface'), reducedAnimation: data.has('reducedAnimation'),
        highContrast: data.has('highContrast'),
      },
    })
  }

  return <form className="profile-form" onSubmit={save} onReset={event => {
    event.preventDefault()
    onReset()
  }}>
    <Card className="panel">
      <h2>Personal details</h2>
      <div className="profile-fields">
        <label>{tr('Full name')} <input name="fullName" required maxLength={100} defaultValue={patient.name} /></label>
        <label>{tr('Preferred name')} <input name="preferredName" maxLength={100} defaultValue={prefs.preferredName} /></label>
        <label>{tr('Age')} (optional) <input name="age" type="number" min={0} max={130} step={1} defaultValue={patient.age} /></label>
        <label>{tr('Date of birth')} (optional) <input name="dateOfBirth" type="date" max={new Date().toISOString().slice(0, 10)} defaultValue={patient.dateOfBirth ?? ''} /></label>
        <SelectField label={tr('Gender')} name="gender" value={prefs.gender} options={['', tr('Female'), tr('Male'), tr('Nonbinary'), tr('Other'), tr('Prefer not to say')]} />
        <label>{tr('City')} <input name="city" maxLength={100} defaultValue={patient.city} /></label>
        <label>{tr('Phone')} (optional) <input name="phone" type="tel" maxLength={32} defaultValue={patient.phone} /></label>
        <label>{tr('Email')} (optional) <input name="email" type="email" maxLength={254} defaultValue={patient.email} /></label>
        <label className="profile-wide">{tr('Address')} (optional) <textarea name="address" maxLength={300} defaultValue={patient.address} /></label>
        <label>{tr('Timezone')} <input name="timezone" placeholder="Asia/Kolkata" maxLength={80} defaultValue={prefs.timezone} /></label>
        <fieldset id="patient-editor-contacts" tabIndex={-1} className="profile-wide">
          <legend>Emergency contacts (up to 5)</legend>
          {contacts.map((contact, index) => <div className="emergency-contact" key={index}>
            <label>{tr("Name")}<input value={contact.name} maxLength={100} onChange={event => setContacts(current =>
              current.map((entry, row) => row === index ? { ...entry, name: event.target.value } : entry))} /></label>
            <label>{tr("Relationship")}<input value={contact.relationship} maxLength={100} onChange={event => setContacts(current =>
              current.map((entry, row) => row === index ? { ...entry, relationship: event.target.value } : entry))} /></label>
            <label>Phone <input type="tel" value={contact.phone} maxLength={32} onChange={event => setContacts(current =>
              current.map((entry, row) => row === index ? { ...entry, phone: event.target.value } : entry))} /></label>
            <label>Email (optional) <input type="email" value={contact.email ?? ''} maxLength={254} onChange={event => setContacts(current =>
              current.map((entry, row) => row === index ? { ...entry, email: event.target.value } : entry))} /></label>
            <button type="button" className="button button-secondary" onClick={() => setContacts(current => current.filter((_, row) => row !== index))}>
              Remove contact
            </button>
          </div>)}
          <button type="button" className="button button-secondary" disabled={contacts.length >= 5} onClick={() =>
            setContacts(current => [...current, { name: '', relationship: '', phone: '' }])}>
            Add emergency contact
          </button>
        </fieldset>
        <div className="profile-wide" id="patient-editor-photo" tabIndex={-1}>
          <strong>Patient photo</strong>
          {(photoPreview || patient.imageUrl) && <img className="profile-photo-preview" src={photoPreview || patient.imageUrl} alt="Patient profile preview" />}
          <label>Choose a photo<input type="file" accept="image/jpeg,image/png,image/webp" onChange={event => {
            setPhoto(event.target.files?.[0] ?? null)
            setRemovePhoto(false)
          }} /></label>
          <label>Take a photo<input type="file" accept="image/jpeg,image/png,image/webp" capture="environment" onChange={event => {
            setPhoto(event.target.files?.[0] ?? null)
            setRemovePhoto(false)
          }} /></label>
          {patient.imageUrl && <label className="profile-check"><input type="checkbox" checked={removePhoto} onChange={event => {
            setRemovePhoto(event.target.checked)
            if (event.target.checked) setPhoto(null)
          }} /> Remove existing photo</label>}
          <p>JPEG, PNG, or WebP up to 5 MB.</p>
        </div>
        <div className="profile-field">
          <label htmlFor="primary-language">Primary language</label>
          <select id="primary-language" value={primary} onChange={event => {
            const language = languages.find(option => option === event.target.value)
            if (!language) return
            setPrimary(language)
            setAdditional(current => current.filter(option => option !== language))
          }}>
            {languages.map(language => <option key={language}>{language}</option>)}
          </select>
        </div>
        <fieldset>
          <legend>Additional languages</legend>
          <div className="profile-checks">
            {languages.filter(language => language !== primary).map(language => <label key={language}>
              <input type="checkbox" checked={additional.includes(language)} onChange={event => {
                const checked = event.target.checked
                setAdditional(current => checked ? [...current, language] : current.filter(option => option !== language))
              }} /> {language}
            </label>)}
          </div>
        </fieldset>
        <label className="profile-wide">Caregiver notes <textarea name="notes" maxLength={1000} defaultValue={prefs.notes} /></label>
      </div>
    </Card>
    <Card className="panel">
      <h2>{tr('Communication preferences')}</h2>
      <div className="profile-fields">
        <label>{tr('Speaking style')} <input name="speakingStyle" maxLength={180} defaultValue={prefs.speakingStyle} /></label>
        <SelectField label={tr('Speaking pace')} name="pace" value={prefs.pace} options={[tr('Slow'), tr('Normal')]} />
        <SelectField label={tr('Response length')} name="responseLength" value={prefs.responseLength} options={[tr('Short'), tr('Moderate'), tr('Detailed')]} />
        <label>{tr('Address style')} <input name="addressStyle" maxLength={180} defaultValue={prefs.addressStyle} /></label>
        <label>{tr('Favorite topics')} <textarea name="favoriteTopics" maxLength={500} defaultValue={prefs.favoriteTopics} /></label>
        <label>{tr('Topics to avoid')} <textarea name="avoidTopics" maxLength={500} placeholder="Unset" defaultValue={prefs.avoidTopics} /></label>
      </div>
    </Card>
    <Card className="panel">
      <h2>{tr('Accessibility settings')}</h2>
      <div className="profile-fields">
        <SelectField label={tr('Text size')} name="textSize" value={prefs.textSize} options={[tr('Normal'), tr('Large'), tr('Extra Large')]} />
        <SelectField label={tr('Voice speed')} name="voiceSpeed" value={prefs.voiceSpeed} options={[tr('Slow'), tr('Normal')]} />
        <div className="profile-checks profile-wide">
          <label><input type="checkbox" name="simpleInterface" defaultChecked={prefs.simpleInterface} /> Simple patient interface</label>
          <label><input type="checkbox" name="reducedAnimation" defaultChecked={prefs.reducedAnimation} /> Reduced animation</label>
          <label><input type="checkbox" name="highContrast" defaultChecked={prefs.highContrast} /> High contrast</label>
        </div>
      </div>
    </Card>
    {error && <p className="form-error" role="alert">{error}</p>}
    <div className="action-row">
      <button className="button">{connected ? 'Save profile' : 'Save demo changes'}</button>
      <button type="button" className="button button-secondary" onClick={onCancel}>{tr("Cancel")}</button>
      <button type="reset" className="button button-secondary">Reset form</button>
    </div>
  </form>
}

function PatientRecord({ patient, onSave, connected, section }: { section?: string; patient: DemoPatient; connected: boolean; onSave: (patient: DemoPatient) => Promise<boolean> }) {
  const [editing, setEditing] = useState(Boolean(section))
  const [formVersion, setFormVersion] = useState(0)
  const [status, setStatus] = useState('')
  useEffect(() => {
    if (!editing || !section) return
    const frame = requestAnimationFrame(() => {
      const target = document.getElementById('patient-editor-' + section)
      target?.focus()
      target?.scrollIntoView({ block: 'nearest' })
    })
    return () => cancelAnimationFrame(frame)
  }, [editing, section])
  const initials = patient.name.split(/\s+/).slice(0, 2).map(word => word[0]).join('').toUpperCase()

  return <>
    <Card className="profile-heading">
      {patient.imageUrl ? <img className="profile-avatar" src={patient.imageUrl} alt={`${patient.name} profile`} />
        : <span className="role-mark sage" aria-hidden="true">{initials}</span>}
      <div><Badge>{connected ? 'Patient profile' : 'Sample profile'}</Badge><h2>{patient.name}</h2></div>
      {!editing && <button className="button" type="button" onClick={() => {
        setStatus('')
        setEditing(true)
      }}>Edit profile</button>}
    </Card>
    <p role="status" className="feedback">{status}</p>
    {editing ? <ProfileForm connected={connected} key={formVersion} patient={patient} onReset={() => setFormVersion(version => version + 1)} onCancel={() => {
      setEditing(false)
      setStatus('Edits discarded.')
    }} onSave={async updated => {
      if (!await onSave(updated)) return false
      setEditing(false)
      setStatus(connected ? 'Profile saved.' : 'Profile saved for this demo session.')
      return true
    }} /> : <ProfileSummary patient={patient} />}
  </>
}

export function PatientProfile({ patients, onSave, connected }: { patients: DemoPatient[]; connected: boolean; onSave: (patient: DemoPatient) => Promise<boolean> }) {
  const { t: tr } = useLanguage()
  const [params, setParams] = useSearchParams()
  const requested = params.get('edit')
  const section = ['photo', 'contacts', 'details'].find(value => value === requested)
  const patient = patients.find(entry => entry.id === params.get('patient')) ?? patients[0]

  return <>
    <PageHeader title={tr("Patient Profile")} description="Review personal details, communication preferences, and accessibility settings for your assigned patients." />
    {patient ? <>
      <div className="toolbar">
        <div className="field">
          <label htmlFor="profile-patient">Patient</label>
          <select id="profile-patient" value={patient.id} onChange={event => setParams({ patient: event.target.value })}>
            {patients.map(entry => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
          </select>
        </div>
      </div>
      <PatientRecord connected={connected} section={section} key={patient.id + (section ?? '')} patient={patient} onSave={onSave} />
    </> : <Card><p>There are no assigned patients to show.</p></Card>}
  </>
}

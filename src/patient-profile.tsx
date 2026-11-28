import { useState, type FormEvent } from 'react'
import { useSearchParams } from 'react-router-dom'
import { defaultPreferences, languages, type DemoPatient } from './demo'
import { Badge, Card, PageHeader } from './ui'

function Details({ title, rows }: { title: string; rows: [string, string | number | undefined][] }) {
  return <Card className="panel">
    <h2>{title}</h2>
    <dl className="profile-details">
      {rows.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value === '' || value === undefined ? 'Unset' : value}</dd></div>)}
    </dl>
  </Card>
}

function ProfileSummary({ patient }: { patient: DemoPatient }) {
  const prefs = patient.profile ?? defaultPreferences
  return <>
    <Details title="Personal details" rows={[
      ['Full name', patient.name], ['Preferred name', prefs.preferredName], ['Age', patient.age],
      ['Gender', prefs.gender], ['City', patient.city], ['Timezone', prefs.timezone],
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
  const prefs = patient.profile ?? defaultPreferences
  const [error, setError] = useState('')
  const [primary, setPrimary] = useState(prefs.primaryLanguage)
  const [additional, setAdditional] = useState(prefs.additionalLanguages)

  function save(event: FormEvent<HTMLFormElement>) {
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
    onSave({
      ...patient, name, age: age ? Number(age) : undefined, city: value('city'),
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
        <label>Full name <input name="fullName" required maxLength={100} defaultValue={patient.name} /></label>
        <label>Preferred name <input name="preferredName" maxLength={100} defaultValue={prefs.preferredName} /></label>
        <label>Age (optional) <input name="age" type="number" min={0} max={130} step={1} defaultValue={patient.age} /></label>
        <SelectField label="Gender (optional)" name="gender" value={prefs.gender} options={['', 'Female', 'Male', 'Nonbinary', 'Other', 'Prefer not to say']} />
        <label>City <input name="city" maxLength={100} defaultValue={patient.city} /></label>
        <label>Timezone <input name="timezone" placeholder="Asia/Kolkata" maxLength={80} defaultValue={prefs.timezone} /></label>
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
      <h2>Communication preferences</h2>
      <div className="profile-fields">
        <label>Speaking style <input name="speakingStyle" maxLength={180} defaultValue={prefs.speakingStyle} /></label>
        <SelectField label="Speaking pace" name="pace" value={prefs.pace} options={['Slow', 'Normal']} />
        <SelectField label="Response length" name="responseLength" value={prefs.responseLength} options={['Short', 'Moderate', 'Detailed']} />
        <label>Address style <input name="addressStyle" maxLength={180} defaultValue={prefs.addressStyle} /></label>
        <label>Favorite topics <textarea name="favoriteTopics" maxLength={500} defaultValue={prefs.favoriteTopics} /></label>
        <label>Topics to avoid <textarea name="avoidTopics" maxLength={500} placeholder="Unset" defaultValue={prefs.avoidTopics} /></label>
      </div>
    </Card>
    <Card className="panel">
      <h2>Accessibility settings</h2>
      <div className="profile-fields">
        <SelectField label="Text size" name="textSize" value={prefs.textSize} options={['Normal', 'Large', 'Extra Large']} />
        <SelectField label="Voice speed" name="voiceSpeed" value={prefs.voiceSpeed} options={['Slow', 'Normal']} />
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
      <button type="button" className="button button-secondary" onClick={onCancel}>Cancel</button>
      <button type="reset" className="button button-secondary">Reset form</button>
    </div>
  </form>
}

function PatientRecord({ patient, onSave, connected }: { patient: DemoPatient; connected: boolean; onSave: (patient: DemoPatient) => Promise<boolean> }) {
  const [editing, setEditing] = useState(false)
  const [formVersion, setFormVersion] = useState(0)
  const [status, setStatus] = useState('')
  const initials = patient.name.split(/\s+/).slice(0, 2).map(word => word[0]).join('').toUpperCase()

  return <>
    <Card className="profile-heading">
      <span className="role-mark sage" aria-hidden="true">{initials}</span>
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
  const [params, setParams] = useSearchParams()
  const patient = patients.find(entry => entry.id === params.get('patient')) ?? patients[0]

  return <>
    <PageHeader title="Patient Profile" description="Review personal details, communication preferences, and accessibility settings for your assigned patients." />
    {patient ? <>
      <div className="toolbar">
        <div className="field">
          <label htmlFor="profile-patient">Patient</label>
          <select id="profile-patient" value={patient.id} onChange={event => setParams({ patient: event.target.value })}>
            {patients.map(entry => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
          </select>
        </div>
      </div>
      <PatientRecord connected={connected} key={patient.id} patient={patient} onSave={onSave} />
    </> : <Card><p>There are no assigned patients to show.</p></Card>}
  </>
}

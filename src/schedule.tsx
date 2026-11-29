import { demoScheduleText } from '../server/patient-module-copy'
import { useLanguage } from './i18n'
import { ConnectedRoutines, ConnectedSchedule } from './live-schedule'
import { usePatientLanguage } from './patient-language'
import { VoicePreview } from './patient-voice'
import { useState, type FormEvent } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Badge, Brand, ButtonLink, Card, PageHeader } from './ui'
import { RecordList } from './workspace'
import type { DemoPatient } from './demo'
import {
  categories, days, emptySchedule, formatTime, occursToday, scheduleTimezone, todayIn,
  type PatientSchedule, type Recurrence, type ScheduleEntry, type ScheduleKind,
} from './schedule-data'

function EntryForm({ entry, kind, onSave, onCancel, connected }: {
  entry?: ScheduleEntry
  kind: ScheduleKind
  connected: boolean
  onSave: (entry: ScheduleEntry) => Promise<void>
  onCancel: () => void
}) {
  const { t: tr } = useLanguage()
  const [frequency, setFrequency] = useState<Recurrence['kind']>(entry?.recurrence.kind ?? 'daily')
  const [error, setError] = useState('')
  const reminder = kind === 'reminders'
  const noun = reminder ? 'reminder' : 'activity'

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const read = (name: string) => String(data.get(name) ?? '').trim()
    const title = read('title')
    const category = categories.find(item => item === read('category'))
    if (!title || !category || !read('time')) {
      setError('Enter a title, category, and time.')
      return
    }
    const selectedDays = days.filter(day => data.getAll('days').includes(day))
    if (frequency === 'weekly' && !selectedDays.length) {
      setError('Select at least one day.')
      return
    }
    const recurrence: Recurrence = frequency === 'weekly' ? { kind: 'weekly', days: selectedDays }
      : frequency === 'once' ? { kind: 'once', date: read('date') } : { kind: 'daily' }

    onSave({
      id: entry?.id ?? crypto.randomUUID(), title, description: read('description'), category,
      time: read('time'), recurrence, enabled: data.has('enabled'),
      voice: reminder && data.has('voice'), visual: !reminder || data.has('visual'),
    })
  }

  return <Card className="panel">
    <h2>{entry ? 'Edit' : 'Add'} {noun}</h2>
    <form className="demo-form schedule-form" onSubmit={save}>
      <div className="profile-fields">
        <label>Title<input name="title" required autoFocus maxLength={100} defaultValue={entry?.title} /></label>
        <div className="profile-field">
          <label htmlFor="schedule-category">Category</label>
          <select id="schedule-category" name="category" defaultValue={entry?.category ?? 'Custom'}>
            {categories.map(category => <option key={category}>{category}</option>)}
          </select>
        </div>
        <label className="profile-wide">{reminder ? 'Friendly description' : 'Description'}
          <textarea name="description" maxLength={500} defaultValue={entry?.description} />
        </label>
        <label>Time<input name="time" type="time" required defaultValue={entry?.time} /></label>
        <div className="profile-field">
          <label htmlFor="schedule-frequency">Recurrence</label>
          <select id="schedule-frequency" value={frequency} onChange={event => {
            const selected = event.target.value
            if (selected === 'daily' || selected === 'weekly' || selected === 'once') {
              setFrequency(selected)
              setError('')
            }
          }}>
            <option value="daily">Daily</option><option value="weekly">Selected days</option><option value="once">One-time</option>
          </select>
        </div>
        {frequency === 'weekly' && <fieldset className="profile-wide">
          <legend>Days of the week</legend>
          <div className="profile-checks">{days.map(day => <label key={day}>
            <input type="checkbox" name="days" value={day} defaultChecked={entry?.recurrence.kind === 'weekly' && entry.recurrence.days.includes(day)} /> {day}
          </label>)}</div>
        </fieldset>}
        {frequency === 'once' && <label>Date<input name="date" type="date" required defaultValue={entry?.recurrence.kind === 'once' ? entry.recurrence.date : undefined} /></label>}
        <div className="profile-checks profile-wide">
          <label><input type="checkbox" name="enabled" defaultChecked={entry?.enabled ?? true} /> Enabled</label>
          {reminder && <>
            <label><input type="checkbox" name="voice" defaultChecked={entry?.voice ?? false} /> Voice reminder</label>
            <label><input type="checkbox" name="visual" defaultChecked={entry?.visual ?? true} /> Visual reminder</label>
          </>}
        </div>
      </div>
      {reminder && <p>Voice and visual choices are demo settings. Enter medication reminders only from the caregiver’s existing instructions.</p>}
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="action-row">
        <button className="button">{connected ? 'Save changes' : 'Save demo changes'}</button>
        <button type="button" className="button button-secondary" onClick={onCancel}>{tr("Cancel")}</button>
      </div>
    </form>
  </Card>
}

function recurrenceLabel(recurrence: Recurrence) {
  if (recurrence.kind === 'weekly') return recurrence.days.join(', ')
  if (recurrence.kind === 'once') return `Once on ${recurrence.date}`
  return 'Daily'
}

function ScheduleManager({ entries, kind, timeZone, onChange, connected, requestedEdit }: {
  requestedEdit?: string;
  entries: ScheduleEntry[]
  kind: ScheduleKind
  timeZone: string
  connected: boolean
  onChange: (entries: ScheduleEntry[]) => Promise<boolean>
}) {
  const { t: tr } = useLanguage()
  const [editor, setEditor] = useState<{ entry?: ScheduleEntry } | null>(() => {
    const entry = requestedEdit && entries.find(item => item.id === requestedEdit)
    return entry ? { entry } : null
  })
  const [removal, setRemoval] = useState<ScheduleEntry | null>(null)
  const [filter, setFilter] = useState('all')
  const [status, setStatus] = useState('')
  const reminder = kind === 'reminders'
  const noun = reminder ? 'reminder' : 'activity'
  const locked = !!editor || !!removal
  const today = todayIn(timeZone)
  const visible = entries.filter(entry => filter !== 'today' || occursToday(entry, today)).sort((a, b) => a.time.localeCompare(b.time))

  async function save(entry: ScheduleEntry) {
    if (!await onChange(editor?.entry ? entries.map(item => item.id === entry.id ? entry : item) : [...entries, entry])) return
    setEditor(null)
    setStatus(connected ? 'Changes saved.' : 'Saved for this demo session.')
  }

  return <>
    <div className="toolbar">
      <div className="field">
        <label htmlFor="schedule-filter">Show</label>
        <select id="schedule-filter" value={filter} onChange={event => setFilter(event.target.value)}>
          <option value="all">All {kind}</option><option value="today">Today only</option>
        </select>
      </div>
      <button className="button schedule-action" type="button" disabled={locked} onClick={() => setEditor({})}>Add {noun}</button>
    </div>
    <p role="status" className="feedback">{status}</p>
    {editor && <EntryForm connected={connected} entry={editor.entry} kind={kind} onSave={save} onCancel={() => setEditor(null)} />}
    {removal && <Card className="panel">
      <h2>Remove {removal.title}?</h2>
      <div className="action-row">
        <button className="button" type="button" onClick={async () => {
          if (!await onChange(entries.filter(entry => entry.id !== removal.id))) return
          setRemoval(null)
          setStatus(connected ? 'Record removed.' : 'Removed from this demo session.')
        }}>Confirm removal</button>
        <button className="button button-secondary" type="button" onClick={() => setRemoval(null)}>Cancel removal</button>
      </div>
    </Card>}
    <Card className="panel">
      <h2>{filter === 'today' ? 'Today’s schedule' : reminder ? 'Reminder list' : 'Routine schedule'}</h2>
      <p>Times shown in {timeZone}.</p>
      <RecordList empty={`No ${kind} to show.`}>
        {visible.map(entry => <li className="record schedule-record" key={entry.id}>
          <div>
            <h3>{entry.title}</h3>
            <p>{formatTime(entry.time)} · {entry.category} · {recurrenceLabel(entry.recurrence)}</p>
            {entry.description && <p>{entry.description}</p>}
            {reminder && <p>Voice {entry.voice ? 'on' : 'off'} · Visual {entry.visual ? 'on' : 'off'}</p>}
          </div>
          <Badge tone={entry.enabled ? 'sage' : 'sand'}>{entry.enabled ? 'Enabled' : 'Disabled'}</Badge>
          <div className="action-row">
            <button className="button button-secondary schedule-action" type="button" disabled={locked} aria-label={`Edit ${entry.title}`} onClick={() => setEditor({ entry })}>{tr("Edit")}</button>
            <button className="button button-secondary schedule-action" type="button" disabled={locked} aria-label={`${entry.enabled ? 'Disable' : 'Enable'} ${entry.title}`} onClick={async () => {
              if (!await onChange(entries.map(item => item.id === entry.id ? { ...item, enabled: !item.enabled } : item))) return
              setStatus(`${entry.title} ${entry.enabled ? 'disabled' : 'enabled'}.`)
            }}>{entry.enabled ? 'Disable' : 'Enable'}</button>
            <button className="button button-secondary schedule-action" type="button" disabled={locked} aria-label={`Remove ${entry.title}`} onClick={() => setRemoval(entry)}>{tr("Remove")}</button>
          </div>
        </li>)}
      </RecordList>
    </Card>
  </>
}

export function CaregiverSchedule({ kind, patients, schedules, onChange, connected }: {
  kind: ScheduleKind
  patients: DemoPatient[]
  schedules: Record<string, PatientSchedule>
  connected: boolean
  onChange: (id: string, kind: ScheduleKind, entries: ScheduleEntry[]) => Promise<boolean>
}) {
  const [params, setParams] = useSearchParams()
  const patient = patients.find(entry => entry.id === params.get('patient')) ?? patients[0]
  return <>
    <PageHeader title={kind === 'routines' ? 'Routines' : 'Reminders'} description={kind === 'routines'
      ? 'Plan daily activities for an assigned patient.'
      : 'Set up friendly reminders. This demo sends no scheduled alerts or notifications.'} />
    {patient ? <>
      <div className="toolbar"><div className="field">
        <label htmlFor="schedule-patient">Patient</label>
        <select id="schedule-patient" value={patient.id} onChange={event => setParams({ patient: event.target.value })}>
          {patients.map(entry => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
        </select>
      </div></div>
      <ScheduleManager connected={connected} key={`${patient.id}-${kind}-${params.get('edit') ?? ''}`} requestedEdit={params.get('edit') ?? undefined} entries={(schedules[patient.id] ?? emptySchedule)[kind]}
        kind={kind} timeZone={scheduleTimezone(patient)} onChange={entries => onChange(patient.id, kind, entries)} />
    </> : <Card><p>There are no assigned patients to show.</p></Card>}
  </>
}

export function PatientToday({ schedule, timeZone, patientId, gentle = false }: { schedule: PatientSchedule; timeZone: string; patientId?: string; gentle?: boolean }) {
  const { t, locale, language } = usePatientLanguage()
  const now = new Date()
  const clock = new Intl.DateTimeFormat('en-GB', {
    timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).format(now)
  const today = todayIn(timeZone, now)
  const dateLabel = new Intl.DateTimeFormat(locale, { weekday: 'long', day: 'numeric', month: 'long', timeZone }).format(now)
  const localTime = (time: string) => formatTime(time, locale)
  const title = (entry: ScheduleEntry) => patientId ? demoScheduleText(entry.id, language, entry.title) : t(entry.title)
  const routines = schedule.routines.filter(entry => occursToday(entry, today)).sort((a, b) => a.time.localeCompare(b.time))
  const currentRoutine = routines.filter(entry => entry.time <= clock).at(-1)
  const nextRoutine = routines.find(entry => entry.time > clock)
  const routinePreview = [
    currentRoutine && `${t('Current activity')}: ${title(currentRoutine)}, ${localTime(currentRoutine.time)}.`,
    nextRoutine && `${t('Next activity')}: ${title(nextRoutine)}, ${localTime(nextRoutine.time)}.`,
  ].filter(Boolean).join(' ') || t('No routines are scheduled today.')
  const reminders = schedule.reminders.filter(entry => entry.visual && occursToday(entry, today)).sort((a, b) => a.time.localeCompare(b.time))
  const [current, setCurrent] = useState<ScheduleEntry | null>(null)
  const [feedback, setFeedback] = useState('')
  const [repeat, setRepeat] = useState(0)
  const message = t(current?.description || 'Here is your reminder.')

  return <main className="container patient-family patient-today">
    <Brand />
    <PageHeader title={t('Today')} description={dateLabel} />
    <Card className="panel patient-voice-stack">
      <h2>{t('My schedule')}</h2>
      {currentRoutine && <p><strong>{t('Current activity')}</strong> · {title(currentRoutine)} · {localTime(currentRoutine.time)}</p>}
      {nextRoutine && <p><strong>{t('Next activity')}</strong> · {title(nextRoutine)} · {localTime(nextRoutine.time)}</p>}
      {!currentRoutine && !nextRoutine && <p>{t('No routines are scheduled today.')}</p>}
      {!patientId && <VoicePreview label="Hear my schedule" text={routinePreview} />}
    </Card>
    {patientId ? <ConnectedSchedule key={patientId} patientId={patientId} gentle={gentle} /> : <Card className="panel reminder-panel">
      <h2>{t('Reminder preview')}</h2>
      <p>{t('Choose a reminder to try it. This demo sends no alerts.')}</p>
      {current ? <>
        <h3>{title(current)}</h3>
        <p role="status"><Badge>{t('Voice demo')}</Badge> <span key={repeat}>{message}</span></p>
        <div className="action-row">
          <button className="button" type="button" onClick={() => { setCurrent(null); setFeedback('All set.'); setRepeat(0) }}>{t('Done')}</button>
          <button className="button button-secondary" type="button" onClick={() => { setCurrent(null); setFeedback('You can open this reminder again whenever you like.'); setRepeat(0) }}>{t('Remind me later')}</button>
          <button className="button button-secondary" type="button" onClick={() => { setRepeat(value => value + 1) }}>{t('Repeat')}</button>
        </div>
      </> : reminders.length ? <div className="action-row">
        {reminders.map(entry => <button className="button button-secondary" key={entry.id} type="button" onClick={() => {
          setCurrent(entry)
          setFeedback('')
        }}>{title(entry)}</button>)}
      </div> : <p>{t('No reminders today.')}</p>}
      <p role="status" className="reminder-feedback">{feedback && <span>{t(feedback)}</span>}</p>
    </Card>}
    <section aria-labelledby="today-schedule">
      <h2 id="today-schedule">{t('Routine progress')}</h2>
      {patientId ? <ConnectedRoutines patientId={patientId} /> : routines.length ? <ul className="today-grid">
        {routines.map(entry => <li key={entry.id} className="card today-card">
          <time dateTime={entry.time}>{localTime(entry.time)}</time>
          <h3>{title(entry)}</h3>
          {entry.description && <p>{t(entry.description)}</p>}
        </li>)}
      </ul> : <Card><p>{t('No routines are scheduled today.')}</p></Card>}
    </section>
    <ButtonLink to="/patient" secondary>{t('Back to Patient Demo')}</ButtonLink>
  </main>
}

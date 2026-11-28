import { useEffect, useRef, useState } from 'react'
import type { ActivitySettings } from './activity-data'
import type { Caregiver, DemoPatient } from './demo'
import type { AlbumPhoto, FamilyCollection, FamilyMember } from './family-data'
import type { PatientSchedule, ScheduleEntry } from './schedule-data'
import type { Story, StoryLibrary } from './story-data'

type ApiPatient = Omit<DemoPatient, 'caregiverId' | 'age'> & { caregiverIds: string[]; age: number | null }
type ApiStory = Story & { enabled: boolean }
type StoryPreferences = Omit<StoryLibrary, 'custom' | 'samples' | 'history'>
export type CatalogEntry = { id: string; name: string; description: string; enabled: boolean }

class RequestError extends Error {
  readonly status: number

  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

async function request<T>(path: string, options?: { method: string; body?: unknown }, signal?: AbortSignal): Promise<T> {
  const response = await fetch(`/api${path}`, {
    method: options?.method, signal: signal ?? AbortSignal.timeout(12000),
    headers: options?.body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: options?.body === undefined ? undefined : JSON.stringify(options.body),
  })
  if (response.status === 204) return undefined as T
  if (!response.headers.get('content-type')?.includes('application/json')) {
    throw new RequestError(response.ok ? 502 : response.status, 'API response unavailable.')
  }
  const envelope = await response.json()
  if (!response.ok) throw new RequestError(response.status, envelope.error?.message ?? 'Request failed.')
  return envelope.data as T
}

type PatientData = { family: FamilyCollection; schedule: PatientSchedule; activity: ActivitySettings; library: StoryLibrary }
type ApiData = {
  caregiver: Caregiver
  patientId: string
  patients: DemoPatient[]
  catalog: CatalogEntry[]
  records: Record<string, PatientData>
}
type State = { mode: 'loading' | 'demo' | 'error' } | { mode: 'api'; data: ApiData }

function photosWithPlaceholders<T>(rows: T[]) {
  return rows.map(row => ({ ...row, photo: null }))
}

async function loadPatient(id: string, signal: AbortSignal): Promise<PatientData> {
  const path = `/patients/${id}`
  const [members, photos, routines, reminders, activity, stories, preferences] = await Promise.all([
    request<Omit<FamilyMember, 'photo'>[]>(`${path}/family`, undefined, signal),
    request<Omit<AlbumPhoto, 'photo'>[]>(`${path}/photos`, undefined, signal),
    request<ScheduleEntry[]>(`${path}/routines`, undefined, signal),
    request<ScheduleEntry[]>(`${path}/reminders`, undefined, signal),
    request<ActivitySettings>(`${path}/activity-preferences`, undefined, signal),
    request<ApiStory[]>(`${path}/stories`, undefined, signal),
    request<StoryPreferences>(`${path}/story-preferences`, undefined, signal),
  ])
  return {
    family: { members: photosWithPlaceholders(members), photos: photosWithPlaceholders(photos) },
    schedule: { routines, reminders }, activity,
    library: {
      ...preferences, samples: stories.filter(story => story.sample), custom: stories.filter(story => !story.sample),
      history: [],
    },
  }
}

async function load(signal: AbortSignal): Promise<State> {
  let context: { patientId: string; caregiver: Caregiver }
  try {
    context = await request('/demo-context', undefined, signal)
  } catch (error) {
    if (import.meta.env.DEV && import.meta.env.VITE_DATA_MODE !== 'api' &&
      (error instanceof TypeError || (error instanceof RequestError && error.status === 502))) {
      return { mode: 'demo' }
    }
    throw error
  }
  const [rows, catalog] = await Promise.all([
    request<ApiPatient[]>('/patients', undefined, signal), request<CatalogEntry[]>('/activities', undefined, signal),
  ])
  const patients = rows.map(({ caregiverIds, age, ...patient }) => ({
    ...patient, age: age ?? undefined, caregiverId: caregiverIds.includes(context.caregiver.id) ? context.caregiver.id : '',
  }))
  const ids = [...new Set([...patients.filter(patient => patient.caregiverId).map(patient => patient.id), context.patientId])]
  const records = Object.fromEntries(await Promise.all(ids.map(async id => [id, await loadPatient(id, signal)])))
  return { mode: 'api', data: { ...context, patients, catalog, records } }
}

type Item = { id: string }

async function saveList<T extends Item>(path: string, before: T[], after: T[], body: (entry: T) => unknown = entry => entry) {
  if (before === after) return
  const removed = before.find(item => !after.some(entry => entry.id === item.id))
  const changed = after.find(item => !before.includes(item))
  if (removed) await request(`${path}/${removed.id}`, { method: 'DELETE' })
  else if (changed) {
    const exists = before.some(item => item.id === changed.id)
    await request(exists ? `${path}/${changed.id}` : path, { method: exists ? 'PUT' : 'POST', body: body(changed) })
  }
}

export function useApiData() {
  const [state, setState] = useState<State>(() =>
    import.meta.env.VITE_DATA_MODE === 'demo' || (!import.meta.env.DEV && import.meta.env.VITE_DATA_MODE !== 'api')
      ? { mode: 'demo' } : { mode: 'loading' })
  const [attempt, setAttempt] = useState(0)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const [reloadRequired, setReloadRequired] = useState(false)
  const busy = useRef(false)

  useEffect(() => {
    if (state.mode !== 'loading') return
    const controller = new AbortController()
    load(AbortSignal.any([controller.signal, AbortSignal.timeout(12000)])).then(result => {
      if (!controller.signal.aborted) setState(result)
    }).catch(() => {
      if (!controller.signal.aborted) setState({ mode: 'error' })
    })
    return () => controller.abort()
  }, [state.mode, attempt])

  async function write(id: string, action: (path: string, record: PatientData) => Promise<void>, refreshProfile = false) {
    if (state.mode !== 'api' || reloadRequired || busy.current || !state.data.records[id]) return false
    busy.current = true
    setPending(true)
    setError('')
    let committed = false
    try {
      await action(`/patients/${id}`, state.data.records[id])
      committed = true
      const signal = AbortSignal.timeout(12000)
      const [record, profile] = await Promise.all([
        loadPatient(id, signal),
        refreshProfile ? request<Omit<ApiPatient, 'caregiverIds'>>(`/patients/${id}`, undefined, signal) : undefined,
      ])
      setState(current => current.mode === 'api' ? {
        mode: 'api',
        data: {
          ...current.data, records: { ...current.data.records, [id]: record },
          patients: profile ? current.data.patients.map(patient => patient.id === id
            ? { ...patient, ...profile, age: profile.age ?? undefined } : patient) : current.data.patients,
        },
      } : current)
      return true
    } catch (failure) {
      const uncertain = !(failure instanceof RequestError) || [502, 504].includes(failure.status)
      setReloadRequired(committed || uncertain)
      setError(committed ? 'The change was saved, but data could not be refreshed. Reload to see the latest records.'
        : uncertain ? 'The save could not be confirmed. Reload before trying again.'
          : failure instanceof RequestError && failure.status < 500 ? failure.message : 'The change could not be saved. Please try again.')
      return false
    } finally {
      busy.current = false
      setPending(false)
    }
  }

  return {
    state, pending, error, reloadRequired,
    retry: () => { setState({ mode: 'loading' }); setAttempt(current => current + 1) },
    saveProfile: (patient: DemoPatient) => write(patient.id, async path => {
      await request(path, { method: 'PUT', body: patient })
    }, true),
    saveFamily: (id: string, family: FamilyCollection) => write(id, async (path, record) => {
      // An editor changes only one collection per action.
      if (family.members !== record.family.members) {
        await saveList(`${path}/family`, record.family.members, family.members, ({ photo: _photo, ...member }) => member)
      } else {
        await saveList(`${path}/photos`, record.family.photos, family.photos, ({ photo: _photo, ...metadata }) => metadata)
      }
    }),
    saveSchedule: (id: string, kind: keyof PatientSchedule, entries: ScheduleEntry[]) => write(id, async (path, record) => {
      await saveList(`${path}/${kind}`, record.schedule[kind], entries)
    }),
    saveActivity: (id: string, settings: ActivitySettings) => write(id, async path => {
      await request(`${path}/activity-preferences`, { method: 'PUT', body: settings })
    }),
    saveLibrary: (id: string, library: StoryLibrary) => write(id, async (path, record) => {
      if (library.custom !== record.library.custom) {
        await saveList(`${path}/stories`, record.library.custom, library.custom)
      } else {
        const { categories, languages, disabled, favorites } = library
        await request(`${path}/story-preferences`, { method: 'PUT', body: { categories, languages, disabled, favorites } })
      }
    }),
  }
}

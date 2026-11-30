import { useEffect, useRef, useState } from 'react'
import type { ActivityPlay, ActivitySettings } from './activity-data'
import type { Caregiver, DemoPatient } from './demo'
import type { AlbumPhoto, FamilyCollection, FamilyMember } from './family-data'
import type { PatientSchedule, ScheduleEntry } from './schedule-data'
import type { Story, StoryLibrary } from './story-data'

type ApiPatient = Omit<DemoPatient, 'caregiverId' | 'age'> & { caregiverIds?: string[]; age: number | null }
export type StaffSession = Caregiver & { role: 'admin' | 'caregiver'; interfaceLanguage?: string | null }
type ApiStory = Story & { enabled: boolean }
type StoryPreferences = Omit<StoryLibrary, 'custom' | 'samples' | 'history'>
export type CatalogEntry = { id: string; name: string; description: string; enabled: boolean }

export class RequestError extends Error {
  readonly status: number

  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

export async function request<T>(path: string, options?: { method: string; body?: unknown; contentType?: string }, signal?: AbortSignal): Promise<T> {
  const response = await fetch(`/api${path}`, {
    method: options?.method, signal: signal ?? AbortSignal.timeout(12000),
    credentials: 'include',
    headers: options?.body === undefined ? undefined : { 'Content-Type': options.contentType ?? 'application/json' },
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

type PatientData = { family: FamilyCollection; schedule: PatientSchedule; activity: ActivitySettings; library: StoryLibrary; history: ActivityPlay[] }
type ApiData = {
  caregivers: Caregiver[]
  patients: DemoPatient[]
  caregiverProfile?: Caregiver
  catalog: CatalogEntry[]
  records: Record<string, PatientData>
}
type State = { mode: 'loading' | 'demo' | 'error' } | { mode: 'api'; data: ApiData }

function photosWithPlaceholders<T extends { id: string; imageVersion?: string | null; hasPhoto?: boolean }>(rows: T[], path: string) {
  return rows.map(row => ({ ...row, photo: null,
    imageUrl: row.hasPhoto || row.imageVersion ? `/api${path}/${row.id}/image?v=${row.imageVersion ?? 'legacy'}` : undefined,
  }))
}

function patientWithPhoto(patient: DemoPatient): DemoPatient {
  const photo = {
    ...patient,
    imageUrl: patient.imageVersion ? `/api/patients/${patient.id}/photo?v=${patient.imageVersion}` : undefined,
  }
  return photo
}

async function loadPatient(id: string, signal: AbortSignal): Promise<PatientData> {
  const path = `/patients/${id}`
  const [members, photos, routines, reminders, activity, stories, preferences, history] = await Promise.all([
    request<Omit<FamilyMember, 'photo'>[]>(`${path}/family`, undefined, signal),
    request<Omit<AlbumPhoto, 'photo'>[]>(`${path}/photos`, undefined, signal),
    request<ScheduleEntry[]>(`${path}/routines`, undefined, signal),
    request<ScheduleEntry[]>(`${path}/reminders`, undefined, signal),
    request<ActivitySettings>(`${path}/activity-preferences`, undefined, signal),
    request<ApiStory[]>(`${path}/stories`, undefined, signal),
    request<StoryPreferences>(`${path}/story-preferences`, undefined, signal),
    request<ActivityPlay[]>(`${path}/activity-history`, undefined, signal),
  ])
  return {
    family: { members: photosWithPlaceholders(members, path + '/family'), photos: photosWithPlaceholders(photos, path + '/photos') },
    schedule: { routines, reminders }, activity, history,
    library: {
      ...preferences, samples: stories.filter(story => story.sample), custom: stories.filter(story => !story.sample),
      history: [],
    },
  }
}

async function load(user: StaffSession, signal: AbortSignal): Promise<ApiData> {
  if (user.role === 'admin') {
    const [rows, caregivers] = await Promise.all([
      request<ApiPatient[]>('/admin/patients', undefined, signal),
      request<Caregiver[]>('/admin/caregivers', undefined, signal),
    ])
    return {
      patients: rows.map(({ caregiverIds, age, ...patient }) => ({ ...patient, age: age ?? undefined, caregiverId: caregiverIds?.[0] ?? '' })),
      caregivers, catalog: [], records: {},
    }
  }

  const [rows, catalog] = await Promise.all([
    request<ApiPatient[]>('/patients', undefined, signal), request<CatalogEntry[]>('/activities', undefined, signal),
  ])
  const [caregiverProfile] = await Promise.all([
    request<Caregiver>('/caregiver/profile', undefined, signal),
  ])
  const patients = rows.map(({ age, ...patient }) => patientWithPhoto({ ...patient, age: age ?? undefined, caregiverId: user.id }))
  const records = Object.fromEntries(await Promise.all(patients.map(async ({ id }) => [id, await loadPatient(id, signal)])))
  const profile = {
    ...caregiverProfile,
    imageUrl: caregiverProfile.imageVersion ? '/api/caregiver/profile/photo?v=' + caregiverProfile.imageVersion : undefined,
  }
  return { patients, catalog, records, caregivers: [], caregiverProfile: profile }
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

async function saveFamilyList<T extends FamilyMember | AlbumPhoto>(path: string, before: T[], after: T[]) {
  const changed = after.find(item => !before.includes(item))
  if (!changed?.photo && !changed?.removeImage) {
    return saveList(path, before, after, ({ photo: _photo, imageUrl: _url, ...record }) => record)
  }
  const { photo, imageUrl: _url, removeImage: _remove, ...record } = changed
  const suffix = before.some(item => item.id === changed.id) ? '/' + changed.id : ''
  let image = null
  if (photo) {
    const bytes = new Uint8Array(await photo.arrayBuffer())
    const chunks: string[] = []
    for (let index = 0; index < bytes.length; index += 8192) chunks.push(String.fromCharCode(...bytes.subarray(index, index + 8192)))
    image = { type: photo.type, base64: btoa(chunks.join('')) }
  }
  await request(path + suffix + '/with-image', {
    method: suffix ? 'PUT' : 'POST', contentType: 'application/vnd.smaransaathi.photo+json', body: { record, image },
  })
}

export function useApiData(user: StaffSession | null, onExpired: () => void) {
  const [state, setState] = useState<State>(() => ({ mode: user ? 'loading' : 'demo' }))
  const expired = useRef(onExpired)
  expired.current = onExpired
  const [attempt, setAttempt] = useState(0)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const [reloadRequired, setReloadRequired] = useState(false)
  const busy = useRef(false)

  useEffect(() => {
    if (state.mode !== 'loading' || !user) return
    const controller = new AbortController()
    load(user, AbortSignal.any([controller.signal, AbortSignal.timeout(12000)])).then(result => {
      if (!controller.signal.aborted) setState({ mode: 'api', data: result })
    }).catch(error => {
      if (controller.signal.aborted) return
      if (error instanceof RequestError && error.status === 401) expired.current()
      else setState({ mode: 'error' })
    })
    return () => controller.abort()
  }, [state.mode, attempt, user])

  async function perform(action: () => Promise<void>, refresh: () => Promise<void>) {
    if (reloadRequired || busy.current) return false
    busy.current = true
    setPending(true)
    setError('')
    let committed = false
    try {
      await action()
      committed = true
      await refresh()
      return true
    } catch (failure) {
      if (failure instanceof RequestError && failure.status === 401) {
        expired.current()
        return false
      }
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

  async function write(id: string, action: (path: string, record: PatientData) => Promise<void>, refreshProfile = false) {
    if (state.mode !== 'api' || !state.data.records[id]) return false
    return perform(() => action(`/patients/${id}`, state.data.records[id]), async () => {
      const signal = AbortSignal.timeout(12000)
      const [record, profile] = await Promise.all([
        loadPatient(id, signal),
        refreshProfile ? request<ApiPatient>(`/patients/${id}`, undefined, signal) : undefined,
      ])
      setState(current => current.mode === 'api' ? {
        mode: 'api',
        data: {
          ...current.data, records: { ...current.data.records, [id]: record },
          patients: profile ? current.data.patients.map(patient => patient.id === id
            ? patientWithPhoto({ ...patient, ...profile, age: profile.age ?? undefined }) : patient) : current.data.patients,
        },
      } : current)
    })
  }

  async function refreshPatient(id: string) {
    if (!user || user.role !== 'caregiver') return
    try {
      const signal = AbortSignal.timeout(12000)
      const [record, profile] = await Promise.all([
        loadPatient(id, signal), request<ApiPatient>(`/patients/${id}`, undefined, signal),
      ])
      setState(current => current.mode === 'api' ? {
        mode: 'api', data: {
          ...current.data, records: { ...current.data.records, [id]: record },
          patients: current.data.patients.map(patient => patient.id === id
            ? patientWithPhoto({ ...patient, ...profile, age: profile.age ?? undefined }) : patient),
        },
      } : current)
    } catch (failure) {
      if (failure instanceof RequestError && failure.status === 401) expired.current()
      else {
        setReloadRequired(true)
        setError('The agent saved changes. Reload to see the latest records.')
      }
    }
  }

  const refreshRef = useRef<(id: string) => Promise<void>>(async () => undefined)
  refreshRef.current = refreshPatient
  async function adminWrite(path: string, method: string, body: unknown) {
    if (user?.role !== 'admin' || state.mode !== 'api') return false
    return perform(async () => { await request(path, { method, body }) }, async () => {
      setState({ mode: 'api', data: await load(user, AbortSignal.timeout(12000)) })
    })
  }

  const refreshLatest = useRef<() => Promise<void>>(async () => undefined)
  refreshLatest.current = async () => {
    if (!user || busy.current) return
    try {
      const data = await load(user, AbortSignal.timeout(12000))
      setState({ mode: 'api', data })
    } catch (failure) {
      if (failure instanceof RequestError && failure.status === 401) expired.current()
      else {
        setReloadRequired(true)
        setError('Live updates are unavailable. Reload to see the latest records.')
      }
    }
  }

  useEffect(() => {
    if (state.mode !== 'api' || !user) return
    const stream = new EventSource('/api/events')
    stream.addEventListener('open', () => void refreshLatest.current())
    stream.addEventListener('change', event => {
      if (busy.current) return
      let change: { patientId?: string; userId?: string; table?: string }
      try {
        change = JSON.parse((event as MessageEvent<string>).data) as { patientId?: string; userId?: string; table?: string }
      } catch {
        return
      }
      if (user.role === 'admin' || change.userId === user.id) {
        void refreshLatest.current()
      } else if (change.table === 'caregiver_patient_assignments') {
        void refreshLatest.current()
      } else if (change.patientId) {
        void refreshRef.current(change.patientId)
      }
    })
    return () => stream.close()
  }, [state.mode, user?.id, user?.role])

  return {
    state, pending, error, reloadRequired, refreshPatient,
    retry: () => { setState({ mode: 'loading' }); setAttempt(current => current + 1) },
    saveCaregiver: (person: Caregiver, password?: string) => adminWrite(
      person.id ? `/admin/caregivers/${person.id}` : '/admin/caregivers', person.id ? 'PUT' : 'POST', { ...person, password },
    ),
    assignCaregiver: (id: string, caregiverId: string) => adminWrite(
      `/admin/patients/${id}/assignment`, 'PUT', { caregiverId: caregiverId || null },
    ),
    saveProfile: (patient: DemoPatient) => write(patient.id, async path => {
      const image = patient.photo ? await encodePhoto(patient.photo) : undefined
      const { photo: _photo, ...record } = patient
      await request(path, {
        method: 'PUT', contentType: image || patient.removeImage ? 'application/vnd.smaransaathi.profile+json' : undefined,
        body: image || patient.removeImage ? { ...record, image: image ?? null } : record,
      })
    }, true),
    saveFamily: (id: string, family: FamilyCollection) => write(id, async (path, record) => {
      // An editor changes only one collection per action.
      if (family.members !== record.family.members) {
        await saveFamilyList(`${path}/family`, record.family.members, family.members)
      } else {
        await saveFamilyList(`${path}/photos`, record.family.photos, family.photos)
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
    recordActivity: (id: string, activity: ActivityPlay['activity']) => write(id, async path => {
      await request(`${path}/activity-history`, { method: 'POST', body: { activity } })
    }),
    saveCaregiverProfile: (profile: Caregiver, photo?: File | null) => perform(async () => {
      const image = photo ? await encodePhoto(photo) : undefined
      const body = image || photo === null
        ? { ...profile, image: image ?? null } : profile
      await request('/caregiver/profile', {
        method: 'PUT', contentType: image || photo === null ? 'application/vnd.smaransaathi.profile+json' : undefined, body,
      })
    }, async () => {
      if (!user) return
      setState({ mode: 'api', data: await load(user, AbortSignal.timeout(12000)) })
    }),
  }
}

async function encodePhoto(photo: File) {
  const bytes = new Uint8Array(await photo.arrayBuffer())
  const chunks: string[] = []
  for (let index = 0; index < bytes.length; index += 8192) chunks.push(String.fromCharCode(...bytes.subarray(index, index + 8192)))
  return { type: photo.type, base64: btoa(chunks.join('')) }
}

import { navigationModules } from './navigation-registry.ts'
import { localClockLabel } from './locale-format.ts'
import { interfaceText } from './ui-messages.ts'
import { randomUUID } from 'node:crypto'
import { ApiError, activityCategories, bool, choice, choices, invalid, languages, object, text, weekdays } from './api-validation.ts'
import { activityIds, caregiverPages, listNames, patientPages, patientIdentityFields, profileFields, scheduleNames } from './agent-schema.ts'
import { database } from './database.ts'
import { deleteResource, getResource, listResource, resourceNames, saveResource, scheduleCategories, validateResource, type ResourceName } from './patient-resources.ts'
import { getPatient } from './patients-repository.ts'
import { getActivityPreferences, saveActivityPreferences, saveProfile, profileValues } from './patient-settings.ts'
import { scheduleClock } from './schedule-clock.ts'
import { remindersForToday, routinesForToday } from './schedule-voice.ts'
import { familyReadout } from './family-voice.ts'
import type { VoiceLanguage } from './sarvam-voice.ts'
import type { AgentCall } from './agent-provider.ts'

export type AgentRole = 'caregiver' | 'patient'
export type AgentContext = { role: AgentRole; patientId: string; userId: string; language: string; now: Date; localDate?: string; voice?: boolean; selectedPhoto?: string }
export type AgentConversationTurn = { user: string; assistant: string }
export type AgentEvent = { kind: 'page' | 'activity' | 'story' | 'interface' | 'language' | 'photo' | 'familyPerson' | 'profileEditor' | 'scheduleEditor'; target: string }
type Row = Record<string, unknown>
type SavedContact = { name: string; phone: string; relationship: string; email?: string }
export type Outcome = { tool: string; status: 'success' | 'clarification' | 'confirmation' | 'failed' | 'skipped'; message: string; rows?: string[]; changed?: boolean; speech?: string; contacts?: { name: string; phone: string }[] }
type Confirmation = { id: string; summary: string; expires: number; execute: () => Promise<Outcome> }
type ScheduleName = typeof scheduleNames[number]
type ScheduleDraft = { resource: ScheduleName; operation: 'create' | 'update'; title?: string; input: Row; id?: string }
export type AgentContextState = { conversation?: AgentConversationTurn[]; drafts?: ScheduleDraft[]; lastSchedule?: { resource: ScheduleName; id: string }; lastStory?: string; lastFamily?: string;
  memoryPerson?: string; suggestedActivity?: string; lastPhoto?: string; emergencyDraft?: { contactName?: string }; lastSpeech?: { text: string; language: string }; slowSpeech?: boolean;
  recordDraft?: { resource: 'family' | 'photos' | 'stories'; fields: Row }; event?: AgentEvent; confirmation?: Confirmation }

function only(input: unknown, keys: readonly string[]) {
  const fields = object(input, 'tool arguments')
  if (Object.keys(fields).some(key => !keys.includes(key))) invalid('tool arguments')
  return fields
}

const label = (name: ResourceName, row: Row) => String(row.title || row.name || row.caption || (name === 'photos' ? row.album : '') || 'Untitled')
const summarize = (name: ResourceName, row: Row) => [
  label(name, row), row.time, objectOrEmpty(row.recurrence).kind, objectOrEmpty(row.recurrence).date,
  (objectOrEmpty(row.recurrence).days as string[] | undefined)?.join(', '),
  row.relationship, row.language, row.enabled === false ? 'Disabled' : undefined,
].filter(Boolean).join(' · ')

function objectOrEmpty(input: unknown): Row {
  return input === undefined ? {} : object(input)
}

function dateFrom(value: string, today: string) {
  if (value === 'today') return today
  if (value === 'tomorrow') {
    const date = new Date(today + 'T00:00:00Z')
    date.setUTCDate(date.getUTCDate() + 1)
    return date.toISOString().slice(0, 10)
  }
  if (!/^[1-9]\d{3}-\d\d-\d\d$/.test(value) || !Number.isFinite(Date.parse(value)) ||
      new Date(value).toISOString().slice(0, 10) !== value) invalid('schedule date')
  return value
}

function success(tool: string, message: string, extra: Partial<Outcome> = {}): Outcome {
  return { tool, status: 'success', message, ...extra }
}

function clarify(tool: string, message: string): Outcome {
  return { tool, status: 'clarification', message }
}

function propose(state: AgentContextState, tool: string, now: Date, summary: string, execute: Confirmation['execute'], rows?: string[]): Outcome {
  if (state.confirmation) return clarify(tool, 'Please handle the current confirmation before requesting another change.')
  state.confirmation = { id: randomUUID(), summary, expires: now.getTime() + 90_000, execute }
  return { tool, status: 'confirmation', message: summary, rows }
}

async function matchRecord(resource: ResourceName, patientId: string, target: string) {
  const matches = (await listResource(resource, patientId)).filter(row => label(resource, row).toLowerCase() === target.toLowerCase())
  if (matches.length > 1) throw new ApiError(409, 'More than one record has that name. Open the manual section to pick the exact record.')
  if (!matches.length) throw new ApiError(404, 'I could not find that saved record. Check its name or use the manual section.')
  return matches[0]
}

function occursOn(row: Row, date: string) {
  const recurrence = object(row.recurrence)
  const weekday = weekdays[(new Date(date + 'T00:00:00Z').getUTCDay() + 6) % 7]
  return recurrence.kind === 'daily' || recurrence.date === date ||
    (recurrence.days as string[] | undefined)?.includes(weekday)
}

async function scheduleChange(input: unknown, context: AgentContext, state: AgentContextState, today: string): Promise<Outcome> {
  const tool = 'schedule_change'
  const args = only(input, ['resource', 'operation', 'title', 'time', 'matchDate', 'matchPeriod', 'recurrence', 'date', 'days', 'category', 'description', 'enabled', 'voice', 'visual'])
  const operation = choice(args, 'operation', ['create', 'update', 'correct'])
  const previous = operation === 'correct' ? state.drafts?.[0] ?? state.lastSchedule : undefined
  if (operation === 'correct' && !previous) return clarify(tool, 'Which routine or reminder would you like to change?')
  const resource = previous?.resource ?? choice(args, 'resource', scheduleNames) as ScheduleName
  if (args.resource !== undefined && choice(args, 'resource', scheduleNames) !== resource) invalid('routine or reminder type')
  const mode = previous && 'operation' in previous ? previous.operation : operation === 'create' ? 'create' : 'update'
  const priorInput = previous && 'input' in previous ? previous.input : {}
  const title = text(args, 'title', 100) || (previous && 'title' in previous ? previous.title : undefined)
  const date = args.matchDate === undefined ? undefined : dateFrom(text(args, 'matchDate', 10, true), today)
  const period = args.matchPeriod === undefined ? undefined : choice(args, 'matchPeriod', ['morning', 'afternoon', 'evening'])
  if (!title && !previous?.id && !(mode === 'update' && date)) {
    if (mode === 'create') {
      state.drafts = [{ operation: 'create', resource, input: {} }]
      if (context.voice) state.event = { kind: 'page', target: resource }
    }
    return clarify(tool, resource === 'reminders' ? 'What would you like to remind the patient about?' : 'What should I call this routine?')
  }
  let existing = previous?.id ? await getResource(resource, context.patientId, previous.id)
    : mode === 'update' && title ? await matchRecord(resource, context.patientId, title) : undefined
  if (!existing && mode === 'update' && date) {
    const matches = (await listResource(resource, context.patientId)).filter(row => {
      const hour = Number(String(row.time).split(':')[0])
      const part = hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : 'evening'
      return row.enabled && occursOn(row, date) && (!period || part === period)
    })
    if (matches.length !== 1) return clarify(tool, matches.length
      ? 'Several schedule entries match. Which one do you mean?' : 'No schedule entry matches that date and time of day.')
    existing = matches[0]
  }
  if (existing && context.voice) {
    state.lastSchedule = { resource, id: existing.id }
    state.event = { kind: 'scheduleEditor', target: `${resource}:${existing.id}` }
  }
  const start = { ...existing, ...priorInput }
  if (existing && !['time', 'recurrence', 'date', 'days', 'description', 'category', 'enabled', 'voice', 'visual']
    .some(field => args[field] !== undefined)) return clarify(tool, 'What change should I make to that schedule entry?')
  const details = { ...objectOrEmpty(start.recurrence) }
  if (args.date !== undefined) {
    details.kind = 'once'
    details.date = dateFrom(text(args, 'date', 10, true), today)
  }
  if (args.recurrence !== undefined) {
    const recurrence = choice(args, 'recurrence', ['daily', 'weekly', 'once'])
    if (args.date !== undefined && recurrence !== 'once') invalid('recurrence')
    details.kind = recurrence
  }
  if (args.days !== undefined) details.days = choices(args, 'days', weekdays)
  const time = args.time === undefined ? start.time : text(args, 'time', 5, true)
  if (time !== undefined && (typeof time !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time))) invalid('time')
  const record = {
    title: start.title ?? title,
    time,
    recurrence: details,
    description: args.description === undefined ? start.description ?? '' : text(args, 'description', 500),
    category: args.category === undefined ? start.category ?? 'Custom' : choice(args, 'category', scheduleCategories),
    enabled: args.enabled === undefined ? start.enabled ?? true : bool(args, 'enabled'),
    visual: args.visual === undefined ? start.visual ?? true : bool(args, 'visual'),
    voice: args.voice === undefined ? start.voice ?? false : bool(args, 'voice'),
  }
  const question = missingScheduleField(record, context.language)
  if (question) {
    const draft = { operation: mode, resource, title, input: record, id: existing?.id } satisfies ScheduleDraft
    const drafts = state.drafts ??= []
    if (operation === 'correct' && drafts.length) drafts[0] = draft
    else if (drafts.length < 6 && !drafts.some(item => item.resource === resource && item.title === title && item.operation === mode)) drafts.push(draft)
    if (context.voice && !existing) state.event = { kind: 'page', target: resource }
    return clarify(tool, question)
  }

  function complete(saved: Row, message: string, changed = false): Outcome {
    if (operation === 'correct') state.drafts?.shift()
    state.lastSchedule = { resource, id: String(saved.id) }
    if (changed && context.voice) state.event = { kind: 'page', target: resource }
    return success(tool, message, { rows: [summarize(resource, saved)], changed })
  }

  if (mode === 'create') {
    const saved = (await listResource(resource, context.patientId)).find(row =>
      label(resource, row).toLowerCase() === String(record.title).toLowerCase() &&
      row.time === time && row.recurrence.kind === details.kind &&
      (details.kind !== 'once' || row.recurrence.date === details.date) &&
      (details.kind !== 'weekly' || [...row.recurrence.days].sort().join() === [...details.days as string[]].sort().join()))
    if (saved) {
      return complete(saved, 'That schedule entry already exists. I kept the existing record.')
    }
  }
  if (context.voice) {
    state.event = existing ? { kind: 'scheduleEditor', target: `${resource}:${existing.id}` } : { kind: 'page', target: resource }
    return propose(state, tool, context.now, [interfaceText(context.language, 'Save these schedule details:'), summarize(resource, { ...record, time: localClockLabel(String(record.time), context.language) })].join(' '), async () => {
      if (existing) {
        const current = await getResource(resource, context.patientId, existing.id)
        if (JSON.stringify(current) !== JSON.stringify(existing)) throw new ApiError(409, 'This entry changed. Ask again.')
      } else {
        const duplicate = (await listResource(resource, context.patientId)).some(row =>
          normalized(row.title) === normalized(record.title) && row.time === time && row.recurrence.kind === details.kind &&
          (details.kind !== 'once' || row.recurrence.date === details.date) &&
          (details.kind !== 'weekly' || [...row.recurrence.days].sort().join() === [...details.days as string[]].sort().join()))
        if (duplicate) throw new ApiError(409, 'This entry is already saved.')
      }
      return complete(await saveResource(resource, context.patientId, record, existing?.id),
        existing ? 'Schedule entry updated.' : 'Schedule entry added.', true)
    })
  }
  const saved = await saveResource(resource, context.patientId, record, existing?.id)
  return complete(saved, existing ? 'Schedule entry updated.' : 'Schedule entry added.', true)
}

function missingScheduleField(record: Row, language: string) {
  const recurrence = objectOrEmpty(record.recurrence)
  const say = (key: string) => interfaceText(language, key)
  if (!record.time) return language === 'English' ? `What time should I use for ${record.title}?` : say('What time should I use? Please include morning or evening.')
  if (!recurrence.kind) return language === 'English' ? `Should ${record.title} repeat every day, on selected days, or just once?` : say('Should this happen every day, on weekdays you choose, or just once?')
  if (recurrence.kind === 'once' && !recurrence.date) return say('What date should I use?')
  if (recurrence.kind === 'weekly' && !(recurrence.days as string[] | undefined)?.length) return say('Which days of the week should I use?')
}

export function scheduleQuestion(state: AgentContextState, language = 'English') {
  const draft = state.drafts?.[0]
  return draft?.title ? missingScheduleField(draft.input, language) : undefined
}

const recordFields = {
  family: ['name', 'relationship', 'preferredName', 'description', 'details'],
  photos: ['album', 'caption', 'details', 'familyMember'],
  stories: ['title', 'content', 'category', 'language', 'minutes', 'illustration', 'enabled'],
} as const

const confirmationRows = (fields: Row) => Object.entries(fields).map(([key, value]) =>
  `${key} · ${Array.isArray(value) ? value.map(item => typeof item === 'object' ? JSON.stringify(item) : String(item)).join('; ')
    : String(value)}`)

const relationships = {
  daughter: ['daughter', 'மகள்', 'కుమార్తె', 'മകൾ', 'ಮಗಳು', 'बेटी', 'মেয়ে'],
  son: ['son', 'மகன்', 'కుమారుడు', 'മകൻ', 'ಮಗ', 'बेटा', 'ছেলে'],
  mother: ['mother', 'அம்மா', 'అమ్మ', 'അമ്മ', 'ತಾಯಿ', 'माँ', 'মা'],
  father: ['father', 'அப்பா', 'నాన్న', 'അച്ഛൻ', 'ತಂದೆ', 'पिता', 'বাবা'],
  sister: ['sister', 'சகோதரி', 'సోదరి', 'സഹോദരി', 'ಸಹೋದರಿ', 'बहन', 'বোন'],
  brother: ['brother', 'சகோதரர்', 'సోదరుడు', 'സഹോദരൻ', 'ಸಹೋದರ', 'भाई', 'ভাই'],
  spouse: ['spouse', 'husband', 'wife', 'துணை', 'జీవిత భాగస్వామి', 'ജീവിതപങ്കാളി', 'ಸಂಗಾತಿ', 'जीवनसाथी', 'জীবনসঙ্গী'],
  granddaughter: ['granddaughter', 'பேத்தி', 'మనవరాలు', 'കൊച്ചുമകൾ', 'ಮೊಮ್ಮಗಳು', 'पोती', 'নাতনি'],
  grandson: ['grandson', 'பேரன்', 'మనవడు', 'കൊച്ചുമകൻ', 'ಮೊಮ್ಮಗ', 'पोता', 'নাতি'],
}

function normalized(value: unknown) {
  return typeof value === 'string' ? value.normalize('NFC').trim().toLowerCase() : ''
}

const nextLabels: Record<string, [string, string]> = {
  English: ['Next on your schedule', 'There is nothing else on your schedule today.'],
  Tamil: ['அட்டவணையில் அடுத்து', 'இன்று அட்டவணையில் வேறு எதுவும் இல்லை.'],
  Hindi: ['आपकी सूची में अगला काम', 'आज आपकी सूची में और कुछ नहीं है।'],
  Telugu: ['మీ షెడ్యూల్‌లో తదుపరిది', 'ఈ రోజు మీ షెడ్యూల్‌లో ఇంకేమీ లేదు.'],
  Kannada: ['ನಿಮ್ಮ ವೇಳಾಪಟ್ಟಿಯಲ್ಲಿ ಮುಂದಿನದು', 'ಇಂದು ನಿಮ್ಮ ವೇಳಾಪಟ್ಟಿಯಲ್ಲಿ ಇನ್ನೇನೂ ಇಲ್ಲ.'],
  Bengali: ['আপনার সময়সূচিতে পরের কাজ', 'আজ আপনার সময়সূচিতে আর কিছু নেই।'],
  Malayalam: ['നിങ്ങളുടെ ഷെഡ്യൂളിൽ അടുത്തത്', 'ഇന്ന് നിങ്ങളുടെ ഷെഡ്യൂളിൽ മറ്റൊന്നുമില്ല.'],
}

export async function executeAgentCall(call: AgentCall, context: AgentContext, state: AgentContextState): Promise<Outcome> {
  const { name: tool, args: input } = call
  const { patientId, role, language, now } = context
  const patient = await getPatient(patientId, context.userId)
  if (!patient) throw new ApiError(404, 'Patient not found.')
  const zone = patient.profile?.timezone || 'Asia/Kolkata'
  const clock = scheduleClock(zone, now)
  switch (tool) {
    case 'family_memory': {
      if (role !== 'patient') invalid('agent tool')
      const args = only(input, ['mode', 'name', 'relationship', 'recent'])
      const mode = choice(args, 'mode', ['offer', 'show', 'describe'])
      const name = normalized(text(args, 'name', 100))
      const recent = bool(args, 'recent', false)
      const relation = args.relationship === undefined ? undefined :
        choice(args, 'relationship', Object.keys(relationships)) as keyof typeof relationships
      if (recent && (name || relation)) invalid('family selection')
      if (!recent && !name && !relation && mode === 'show') {
        state.event = { kind: 'page', target: 'family' }
        return success(tool, interfaceText(language, 'Here is the family gallery.'))
      }
      const records = await listResource('family', patientId)
      const matches = recent ? records.filter(entry => entry.id === state.memoryPerson) : records.filter(entry =>
        (name || relation) && (!name || [normalized(entry.name), normalized(entry.preferredName)].includes(name))
        && (!relation || relationships[relation].some(value => normalized(value) === normalized(entry.relationship))))
      if (matches.length !== 1) {
        state.memoryPerson = undefined
        return clarify(tool, interfaceText(language, matches.length > 1 || recent || (!name && !relation) ? 'Which family member do you mean?' : 'I couldn’t find that person in your family records.'))
      }
      const person = matches[0]
      state.memoryPerson = person.id
      if (mode === 'describe') {
        const description = familyReadout({
          name: person.name, relationship: person.relationship, preferredName: person.preferredName,
          description: person.description, details: person.details,
        }, language as VoiceLanguage)
        return success(tool, description, { speech: description })
      }
      if (mode === 'show') {
        state.event = { kind: 'familyPerson', target: person.id }
        return success(tool, interfaceText(language, 'Here is the family gallery.'))
      }
      const message = [
        interfaceText(language, 'I’m sorry you’re missing someone.'), person.name,
        interfaceText(language, 'You can ask me to show their photographs.'),
      ].join(' ')
      return success(tool, message, { speech: message })
    }
    case 'read_identity': {
      if (role !== 'patient') invalid('agent tool')
      only(input, [])
      const reply = [interfaceText(language, 'Name'), patient.name].join(': ')
      return success(tool, reply, { speech: reply })
    }
    case 'request_assistance': {
      if (role !== 'patient') invalid('agent tool')
      only(input, [])
      const contacts = (Array.isArray(patient.emergencyContacts) ? patient.emergencyContacts as SavedContact[] : []).flatMap(contact => {
        if (typeof contact.name !== 'string' || typeof contact.phone !== 'string') return []
        const phone = contact.phone.replace(/[ .()-]/g, '')
        return /^\+?\d{7,15}$/.test(phone) ? [{ name: contact.name, phone }] : []
      })
      const message = contacts.length
        ? 'You can call a saved contact below. If you need urgent help, call local emergency services now.'
        : 'If you need urgent help, call local emergency services now or ask someone nearby for help.'
      return success(tool, message, { speech: interfaceText(language, message), contacts })
    }
    case 'speech_control': {
      const action = choice(only(input, ['action']), 'action', ['repeat', 'slower', 'stop'])
      if (action === 'stop') return success(tool, 'Done')
      if (action === 'slower') state.slowSpeech = true
      if (state.lastSpeech?.language !== language) return clarify(tool, 'I didn’t catch that. Please try saying it another way.')
      return success(tool, state.lastSpeech.text, { speech: state.lastSpeech.text })
    }
    case 'change_interface_language': {
      const target = choice(only(input, ['language']), 'language', languages)
      state.event = { kind: 'language', target }
      return success(tool, 'Language changed.')
    }
    case 'go_back':
    case 'sign_out': {
      only(input, [])
      if (tool === 'sign_out' && role !== 'caregiver') invalid('agent tool')
      state.event = { kind: 'interface', target: tool === 'go_back' ? 'back' : 'logout' }
      return success(tool, tool === 'go_back' ? 'Going back.' : 'Signing out.')
    }
    case 'open_page': {
      const args = only(input, ['page'])
      const target = choice(args, 'page', role === 'patient' ? patientPages : caregiverPages)
      state.event = { kind: 'page', target }
      const modules = navigationModules[role]
      const guide = modules[target as keyof typeof modules].guidance
      const message = interfaceText(language, guide)
      return success(tool, message, { speech: message })
    }
    case 'read_schedule': {
      const args = only(input, ['day', 'category'])
      const day = text(args, 'day', 10, true)
      const date = dateFrom(day === 'next' ? 'today' : day, clock.date)
      const category = args.category === undefined ? undefined : choice(args, 'category', scheduleCategories)
      const matchesDay = (row: Row) => row.enabled && occursOn(row, date) && (!category || row.category === category)
      const nextForPatient = role === 'patient' && day === 'next' && !category
      const [routines, reminders] = await Promise.all([
        listResource('routines', patientId),
        nextForPatient ? remindersForToday(patientId, clock).then(items => items.filter(item => item.state === 'open'))
          : listResource('reminders', patientId).then(items => items.filter(matchesDay)),
      ])
      const entries = [...routines.filter(matchesDay), ...reminders]
        .filter(row => day !== 'next' || row.time >= clock.time)
        .sort((a, b) => a.time.localeCompare(b.time))
      const rows = (day === 'next' ? entries.slice(0, 1) : entries.slice(0, 40)).map(row => `${localClockLabel(String(row.time), language)} · ${row.title}`)
      if (role === 'patient') {
        if (day !== 'next' || category === 'Medication Schedule') state.event = { kind: 'page', target: 'today' }
        const [next, empty] = nextLabels[language]
        const label = interfaceText(language, category === 'Medication Schedule' ? 'Medication Schedule' : 'My schedule')
        const message = day === 'next' ? (rows.length ? `${next}. ${rows[0]}` : empty) : rows.length ? label : empty
        return success(tool, message, { rows: day === 'next' ? undefined : rows, speech: day === 'next' ? message : [message, ...rows.slice(0, 8)].join('. ') })
      }
      return success(tool, rows.length ? `Schedule for ${date} (${zone}).` : `There are no matching entries for ${date}.`, { rows })
    }
    case 'suggest_activity':
    case 'launch_activity': {
      if (role !== 'patient') invalid('agent tool')
      const args = only(input, tool === 'suggest_activity' ? [] : ['activity'])
      const requested = args.activity === undefined ? undefined : choice(args, 'activity', activityIds)
      const enabled = (await getActivityPreferences(patientId)).enabled
      const { rows } = await database.query<{ id: string }>('SELECT id FROM activities WHERE enabled')
      const available = activityIds.filter(id => rows.some(row => row.id === id) && enabled[id] !== false)
      const target = requested ?? available.find(id => id === state.suggestedActivity) ?? available[0]
      if (!target || !available.some(id => id === target)) {
        state.event = { kind: 'page', target: 'activities' }
        return clarify(tool, 'That activity is unavailable. You can choose from the activities here.')
      }
      if (tool === 'suggest_activity') {
        state.suggestedActivity = target
        const message = 'Would you like to try a memory activity?'
        return success(tool, message, { speech: interfaceText(language, message) })
      }
      state.suggestedActivity = undefined
      state.event = { kind: 'activity', target }
      return success(tool, 'Opening your activity.')
    }
    case 'launch_story': {
      if (role !== 'patient') invalid('agent tool')
      const args = only(input, ['another'])
      const another = bool(args, 'another', false)
      const { rows: [prefs] } = await database.query('SELECT disabled_story_ids AS disabled FROM patient_story_preferences WHERE patient_id=$1', [patientId])
      const story = (await listResource('stories', patientId)).find(item =>
        item.enabled && item.language === language && !prefs?.disabled?.includes(item.id) && (!another || item.id !== state.lastStory))
      if (!story) {
        state.event = { kind: 'page', target: 'stories' }
        return clarify(tool, 'There is no matching story in this language. You can browse the story library.')
      }
      state.lastStory = story.id
      state.event = { kind: 'story', target: story.id }
      return success(tool, 'Opening your story.')
    }
  }

  if (role !== 'caregiver') invalid('agent tool')
  switch (tool) {
    case 'open_profile_editor': {
      const target = choice(only(input, ['section']), 'section', ['photo', 'contacts', 'details'])
      state.event = { kind: 'profileEditor', target }
      return success(tool, target === 'photo' ? 'Use the camera or file picker, then save the profile.' : 'The patient profile editor is open.')
    }
    case 'update_emergency_phone': {
      const args = only(input, ['name', 'phone'])
      const contacts: SavedContact[] = Array.isArray(patient.emergencyContacts) ? patient.emergencyContacts : []
      const name = text(args, 'name', 100) || state.emergencyDraft?.contactName
      const matches = name ? contacts.filter(contact => normalized(contact.name) === normalized(name)) : contacts
      state.event = { kind: 'profileEditor', target: 'contacts' }
      if (matches.length !== 1) {
        state.emergencyDraft = {}
        return clarify(tool, 'Which saved emergency contact should I update?')
      }
      const contact = matches[0]
      const phone = text(args, 'phone', 40)
      if (!phone) {
        state.emergencyDraft = { contactName: contact.name }
        return clarify(tool, 'What is the new phone number?')
      }
      const changed = { ...patient, emergencyContacts: contacts.map(item => item === contact ? { ...item, phone } : item) }
      profileValues(changed)
      return propose(state, tool, now, `Change ${contact.name}’s phone number to ${phone}?`, async () => {
        const current = await getPatient(patientId, context.userId)
        if (!current || current.version !== patient.version) throw new ApiError(409, 'The profile changed. Please ask again.')
        await saveProfile(patientId, changed)
        state.emergencyDraft = undefined
        return success(tool, 'Saved.', { changed: true })
      })
    }
    case 'read_patient_update': {
      only(input, [])
      if (role !== 'caregiver') invalid('agent tool')
      const [activityResult, reminders, routines] = await Promise.all([
        database.query<{ id: string; name: string; completions: number }>(`
          SELECT a.id, a.name, count(*)::int AS completions
          FROM patient_activity_history h JOIN activities a ON a.id=h.activity_id
          WHERE h.patient_id=$1 AND (h.completed_at AT TIME ZONE $2)::date=$3::date
          GROUP BY a.id, a.name ORDER BY a.name
        `, [patientId, zone, clock.date]),
        remindersForToday(patientId, clock),
        routinesForToday(patientId, clock),
      ])
      const activityNames = activityResult.rows.map(row =>
        `${interfaceText(language, row.name)} (${row.completions})`)
      const completedReminders = reminders.filter(item => item.state === 'done').map(item => item.title)
      const laterReminders = reminders.filter(item => item.state === 'later').map(item => item.title)
      const waitingReminders = reminders.filter(item => item.state === 'open').map(item => item.title)
      const completedRoutines = routines.filter(row => row.state === 'done')
        .map(row => `${localClockLabel(row.time, language)} · ${row.title}`)
      const waitingRoutines = routines.filter(row => row.state === 'open' && row.time <= clock.time)
        .map(row => `${localClockLabel(row.time, language)} · ${row.title}`)
      const upcomingRoutines = routines.filter(row => row.state === 'open' && row.time > clock.time)
        .map(row => `${localClockLabel(row.time, language)} · ${row.title}`)
      const rows: string[] = []
      if (activityNames.length) rows.push(`${interfaceText(language, 'Completed activities')}: ${activityNames.join(', ')}`)
      if (completedRoutines.length) rows.push(`${interfaceText(language, 'Routines marked complete')}: ${completedRoutines.join(', ')}`)
      if (waitingRoutines.length) rows.push(`${interfaceText(language, 'Routines not marked complete')}: ${waitingRoutines.join(', ')}`)
      if (upcomingRoutines.length) rows.push(`${interfaceText(language, 'Upcoming routines')}: ${upcomingRoutines.join(', ')}`)
      if (completedReminders.length) rows.push(`${interfaceText(language, 'Reminders marked done')}: ${completedReminders.join(', ')}`)
      if (laterReminders.length) rows.push(`${interfaceText(language, 'Reminders marked for later')}: ${laterReminders.join(', ')}`)
      if (waitingReminders.length) rows.push(`${interfaceText(language, 'Still awaiting a reminder response')}: ${waitingReminders.join(', ')}`)
      if (!activityNames.length && !completedReminders.length && !laterReminders.length && !waitingReminders.length) {
        rows.push(interfaceText(language, 'No activity or reminder responses are recorded for today.'))
      }
      if (!routines.length) rows.push(interfaceText(language, 'No routines are scheduled today.'))
      const message = interfaceText(language, 'Today’s patient update')
      return success(tool, message, { rows, speech: [message, ...rows].join('. ') })
    }
    case 'activity_progress': {
      const args = only(input, ['day', 'open'])
      const date = dateFrom(text(args, 'day', 10, true), clock.date)
      if (bool(args, 'open', false)) state.event = { kind: 'page', target: 'activities' }
      const { rows } = await database.query<{ name: string; completions: number }>(`
        SELECT a.name, count(*)::int AS completions
        FROM patient_activity_history h JOIN activities a ON a.id=h.activity_id
        WHERE h.patient_id=$1 AND (h.completed_at AT TIME ZONE $2)::date=$3::date
        GROUP BY a.id, a.name ORDER BY a.name
      `, [patientId, zone, date])
      const summary = rows.map(row => `${row.name}: ${row.completions}`)
      const message = summary.length ? 'Recorded activity completions.' : 'No activity completions are recorded for that date.'
      return success(tool, message, { rows: summary, speech: [interfaceText(language, message), ...summary].join(' ') })
    }
    case 'open_photo_editor': {
      const args = only(input, ['resource', 'target'])
      const resource = choice(args, 'resource', ['family', 'photos']) as 'family' | 'photos'
      const target = text(args, 'target', 160)
      const row = target ? await matchRecord(resource, patientId, target)
        : resource === 'family' && state.lastFamily ? await getResource(resource, patientId, state.lastFamily) : undefined
      if (resource === 'family' && !row) return clarify(tool, 'Whose photo would you like to add?')
      if (resource === 'photos' && row) state.lastPhoto = row.id
      state.event = { kind: 'photo', target: row ? `${resource}:${row.id}` : 'photos:new' }
      return success(tool, 'Choose a photo or take one with your device, then save the changes.')
    }
    case 'schedule_change': return scheduleChange(input, context, state, clock.date)
    case 'list_records': {
      const args = only(input, ['resource', 'search'])
      const resource = choice(args, 'resource', listNames)
      const search = text(args, 'search', 150).toLowerCase()
      if (resource === 'profile') {
        const profile = patient.profile ?? {}
        const values = Object.fromEntries([
          'dateOfBirth', 'phone', 'email', 'address', 'emergencyContacts',
          'primaryLanguage', 'timezone', ...profileFields,
        ].map(key => [key, key === 'emergencyContacts' ? patient.emergencyContacts : profile[key]])
          .filter(([, value]) => value !== undefined))
        return success(tool, 'Saved patient profile.', { rows: [String(patient.name), ...confirmationRows(values)] })
      }
      if (resource === 'activity_preferences') {
        const prefs = await getActivityPreferences(patientId)
        return success(tool, 'Saved activity preferences.', { rows: [
          ...activityIds.map(id => `${id} · ${prefs.enabled[id] === false ? 'Disabled' : 'Enabled'}${prefs.favorites[id] ? ' · Favorite' : ''}`),
          ...prefs.categories,
        ] })
      }
      if (resource === 'activities') {
        const { rows } = await database.query('SELECT name, enabled FROM activities ORDER BY name')
        return success(tool, 'Activity catalog.', { rows: rows.map(row => `${row.name} · ${row.enabled ? 'Enabled' : 'Disabled'}`) })
      }
      const name = resource as ResourceName
      const records = (await listResource(name, patientId)).filter(row => !search ||
        [label(name, row), row.description, row.details, row.relationship].some(value => typeof value === 'string' && value.toLowerCase().includes(search)))
      return success(tool, records.length ? `Saved ${name} (${records.length}).` : `No ${name} are saved.`, {
        rows: records.slice(0, 40).map(row => {
          const details = name === 'family' || name === 'photos' ? [row.description, row.details].filter(Boolean) : []
          return [summarize(name, row), ...details].join(' · ')
        }),
      })
    }
    case 'delete_record': {
      const args = only(input, ['resource', 'target'])
      const resource = choice(args, 'resource', resourceNames) as ResourceName
      const target = text(args, 'target', 160)
      const selected = resource === 'photos' && (context.selectedPhoto || state.lastPhoto)
      if (!target && !selected) return clarify(tool, 'Which saved record should I remove?')
      const row = target ? await matchRecord(resource, patientId, target) : await getResource(resource, patientId, selected)
      if (row.sample) throw new ApiError(400, 'The shared sample is read-only.')
      const summary = `Delete ${summarize(resource, row)}?`
      return propose(state, tool, now, summary, async () => {
        const current = await getResource(resource, patientId, row.id)
        if (JSON.stringify(current) !== JSON.stringify(row)) throw new ApiError(409, 'This record changed. Ask again to review the current record.')
        await deleteResource(resource, patientId, row.id)
        return success(tool, 'Record deleted.', { changed: true })
      })
    }
    case 'save_record': {
      const args = only(input, ['resource', 'target', 'fields'])
      const resource = choice(args, 'resource', ['family', 'photos', 'stories']) as keyof typeof recordFields
      const target = text(args, 'target', 160)
      const incoming = only(args.fields, recordFields[resource])
      const draft = !target && state.recordDraft?.resource === resource ? state.recordDraft : undefined
      const fields = { ...draft?.fields, ...incoming }
      if (context.voice && resource === 'family') state.event = { kind: 'page', target: 'family' }
      for (const [key, value] of Object.entries(fields)) {
        if (!(typeof value === 'string' && value.length <= 12000) && typeof value !== 'boolean' && typeof value !== 'number') invalid(key)
      }
      const row = target ? await matchRecord(resource, patientId, target) : undefined
      if (row?.sample) throw new ApiError(400, 'The shared sample is read-only.')
      const defaults = resource === 'stories' ? { minutes: 1, illustration: false, enabled: true } : {}
      const record = { ...defaults, ...row, ...fields }
      if (resource === 'photos' && Object.hasOwn(fields, 'familyMember')) {
        const member = text(fields, 'familyMember', 100)
        record.familyMemberId = member ? (await matchRecord('family', patientId, member)).id : null
      }
      for (const field of resource === 'family' ? ['name', 'relationship'] : resource === 'photos' ? ['album'] : ['title', 'content', 'category', 'language']) {
        if (!record[field]) {
          if (!target) state.recordDraft = { resource, fields }
          return clarify(tool, field === 'name' ? 'What is their name?' : field === 'relationship' ? 'How are they related to the patient?' : `What should I use for the ${field}?`)
        }
      }
      validateResource(resource, record)
      if (!target) state.recordDraft = { resource, fields }
      const summary = resource === 'family' ? (language === 'English' ? `Save ${record.name} as ${record.relationship}?`
        : [interfaceText(language, 'Please confirm the change.'), `${interfaceText(language, 'Name')}: ${record.name}`,
          `${interfaceText(language, 'Relationship')}: ${record.relationship}`].join(' '))
        : row ? `Update ${label(resource, row)}?` : `Create this ${resource === 'photos' ? 'photo entry' : 'story'}?`
      return propose(state, tool, now, summary, async () => {
        if (row) {
          const current = await getResource(resource, patientId, row.id)
          if (JSON.stringify(current) !== JSON.stringify(row)) throw new ApiError(409, 'This record changed. Request the edit again.')
        }
        const saved = await saveResource(resource, patientId, record, row?.id)
        state.recordDraft = undefined
        if (resource === 'family') state.lastFamily = saved.id
        return success(tool, row ? 'Record updated.' : 'Record created.', {
          changed: true, rows: [summarize(resource, saved)],
          speech: resource === 'family' ? interfaceText(language, 'Family member saved. You can ask me to open the photo controls.') : undefined,
        })
      }, confirmationRows(fields))
    }
    case 'set_profile': {
      const args = only(input, ['language', 'fields'])
      const fields = args.fields === undefined ? {} : only(args.fields, [...profileFields, ...patientIdentityFields, 'preferredName', 'gender', 'timezone'])
      const primary = args.language === undefined ? undefined : choice(args, 'language', languages)
      if (!primary && !Object.keys(fields).length) return clarify(tool, 'Which patient preference would you like to change?')
      function changes(current: Row) {
        const { name, age, city, dateOfBirth, phone, email, address, emergencyContacts, ...preferences } = fields
        const profile = { ...object(current.profile), ...preferences }
        if (primary) {
          profile.primaryLanguage = primary
          profile.additionalLanguages = (profile.additionalLanguages as string[]).filter(value => value !== primary)
        }
        return {
          ...current, ...(name !== undefined && { name }), ...(age !== undefined && { age }),
          ...(city !== undefined && { city }), ...(dateOfBirth !== undefined && { dateOfBirth }),
          ...(phone !== undefined && { phone }), ...(email !== undefined && { email }),
          ...(address !== undefined && { address }), ...(emergencyContacts !== undefined && { emergencyContacts }), profile,
        }
      }
      profileValues(changes(patient))
      return propose(state, tool, now, 'Update these patient preferences?', async () => {
        const current = await getPatient(patientId, context.userId)
        if (!current) throw new ApiError(404, 'Patient not found.')
        const updated = await saveProfile(patientId, changes(current))
        return success(tool, 'Patient preferences updated.', { rows: primary ? [updated.profile.primaryLanguage] : confirmationRows(fields), changed: true })
      }, confirmationRows(primary ? { language: primary, ...fields } : fields))
    }
    case 'set_activity': {
      const args = only(input, ['activity', 'enabled', 'favorite', 'categories'])
      const activity = args.activity === undefined ? undefined : choice(args, 'activity', activityIds)
      const enabled = args.enabled === undefined ? undefined : bool(args, 'enabled')
      const favorite = args.favorite === undefined ? undefined : bool(args, 'favorite')
      const categories = args.categories === undefined ? undefined : choices(args, 'categories', activityCategories)
      if ((!activity && (enabled !== undefined || favorite !== undefined)) || (enabled === undefined && favorite === undefined && categories === undefined)) {
        return clarify(tool, 'Which activity preference would you like to change?')
      }
      return propose(state, tool, now, 'Update these activity preferences?', async () => {
        const prefs = await getActivityPreferences(patientId)
        if (activity && enabled !== undefined) prefs.enabled[activity] = enabled
        if (activity && favorite !== undefined) prefs.favorites[activity] = favorite
        if (categories) prefs.categories = categories
        await saveActivityPreferences(patientId, prefs)
        return success(tool, 'Activity preferences updated.', { changed: true })
      }, confirmationRows(args))
    }
    default: invalid('agent tool')
  }
}

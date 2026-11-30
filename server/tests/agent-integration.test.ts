import { runAgentTurn } from '../agent-api.ts'
import type { AgentContextState } from '../agent-tools.ts'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { randomBytes } from 'node:crypto'
import test from 'node:test'
import { hash } from 'bcryptjs'
import { createApiApp } from '../app.ts'
import { database } from '../database.ts'
import { getActivityPreferences, saveActivityPreferences } from '../patient-settings.ts'
import { listResource } from '../patient-resources.ts'
import type { AgentCall } from '../agent-provider.ts'

const patientId = '20000000-0000-4000-8000-000000000001'
const isolated = process.env.AGENT_TEST_DATABASE === 'true'

test('agent HTTP workflow with real PostgreSQL and mocked Gemini transport', { skip: !isolated }, async t => {
  process.env.AGENT_SYNTHETIC_DEMO = 'true'
  process.env.AGENT_PROVIDER = 'gemini'
  process.env.GEMINI_API_KEY = 'integration-fixture'
  const app = createApiApp()
  process.env.SARVAM_API_KEY = 'fixture-speech-key'
  const server = app.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const address = server.address()
  assert(address && typeof address !== 'string')
  const origin = `http://127.0.0.1:${address.port}`
  const path = `/patients/${patientId}/agent`
  const prefix = `Agent test ${randomBytes(5).toString('hex')}`
  const users: string[] = []
  const patients: string[] = []
  const activityHistory: string[] = []
  let calls: AgentCall[] = []
  let providerCalls = 0
  let speechCalls = 0
  const modelRequests: Record<string, any>[] = []
  const speechFixture = Buffer.alloc(48)
  speechFixture.write('RIFF', 0)
  speechFixture.write('WAVE', 8)
  const original = globalThis.fetch
  t.mock.method(globalThis, 'fetch', async (input: string | URL, init?: RequestInit) => {
    const url = new URL(input)
    if (url.origin === origin) return original(input, init)
    if (url.origin === 'https://api.sarvam.ai') {
      speechCalls++
      const body = JSON.parse(String(init?.body))
      assert.equal(body.language_code, 'ta-IN')
      return Response.json({ audios: [speechFixture.toString('base64')] })
    }
    assert.equal(url.origin, 'https://generativelanguage.googleapis.com')
    providerCalls++
    const body = JSON.parse(String(init?.body))
    modelRequests.push(body)
    assert(!JSON.stringify(body).includes(patientId))
    const first = !body.contents.at(-1)?.parts?.every((part: any) => part.functionResponse)
    if (!first) {
      assert(body.contents.at(-1).parts.every((part: any) => Object.keys(part.functionResponse.response).join() === 'status'))
    }
    return Response.json({ candidates: [{ content: { role: 'model',
      parts: first ? calls.map(({ name, args }) => ({ functionCall: { name, args } })) : [{ text: 'Done.' }],
    } }] })
  })

  t.after(async () => {
    server.close()
    for (const table of ['routines', 'reminders', 'stories']) {
      await database.query(`DELETE FROM ${table} WHERE patient_id=$1 AND title LIKE $2`, [patientId, prefix + '%'])
    }
    await database.query('DELETE FROM family_photos WHERE patient_id=$1 AND caption LIKE $2', [patientId, prefix + '%'])
    await database.query('DELETE FROM family_members WHERE patient_id=$1 AND name LIKE $2', [patientId, prefix + '%'])
    await database.query('DELETE FROM patient_activity_history WHERE id=ANY($1::uuid[])', [activityHistory])
    await database.query('DELETE FROM patients WHERE id=ANY($1::uuid[])', [patients])
    await database.query('DELETE FROM users WHERE id=ANY($1::uuid[])', [users])
    await database.end()
  })

  async function request(url: string, status: number, cookie?: string, body?: object) {
    const response = await fetch(origin + '/api' + url, {
      method: body ? 'POST' : 'GET',
      headers: { ...(cookie && { Cookie: cookie }), ...(body && { Origin: origin, 'Content-Type': 'application/json' }) },
      body: body && JSON.stringify(body),
    })
    const payload = response.status === 204 ? undefined : await response.json()
    assert.equal(response.status, status, JSON.stringify({ url, payload }))
    return { data: payload?.data, cookie: response.headers.get('set-cookie')?.split(';')[0] }
  }
  async function staff(assigned: boolean) {
    const email = `${randomBytes(8).toString('hex')}@example.com`
    const password = randomBytes(18).toString('hex')
    const { rows: [{ id }] } = await database.query(
      "INSERT INTO users (role,name,email,password_hash) VALUES ('caregiver','Synthetic agent test',$1,$2) RETURNING id",
      [email, await hash(password, 12)],
    )
    users.push(id)
    if (assigned) await database.query('INSERT INTO caregiver_patient_assignments (caregiver_id,patient_id) VALUES ($1,$2)', [id, patientId])
    return (await request('/auth/login', 200, undefined, { role: 'caregiver', email, password })).cookie
  }
  const caregiver = await staff(true)
  const unassigned = await staff(false)
  const patientPreview = await staff(true)
  await request('/admin/caregivers', 404, caregiver)
  await request('/auth/signup', 404, caregiver, {})
  await request('/auth/login', 400, undefined, {
    role: 'admin', email: 'legacy-admin@example.com', password: 'not-a-real-password',
  })
  const createdPatient = await request('/patients', 201, caregiver, {
    name: prefix + ' Patient', age: 68, city: 'Chennai',
  })
  patients.push(createdPatient.data.id)
  assert.equal((await request('/patients', 200, caregiver)).data.some((patient: { id: string }) =>
    patient.id === createdPatient.data.id), true)
  await request(`/patients/${createdPatient.data.id}`, 404, unassigned)
  assert.equal(await request(path + '/caregiver', 200, caregiver).then(response => response.data.available), true)
  await request(path + '/caregiver/turn', 401, undefined, { utterance: 'test' })
  await request(path + '/caregiver/turn', 404, unassigned, { utterance: 'test' })
  const brokenRecording = await fetch(origin + '/api' + path + '/patient/voice?language=English', {
    method: 'POST', headers: { Cookie: patientPreview!, Origin: origin, 'Content-Type': 'audio/wav' }, body: Buffer.alloc(44),
  })
  assert.equal(brokenRecording.status, 400)
  assert.match((await brokenRecording.json()).error.message, /WAV recording/)
  assert.equal(providerCalls, 0)

  function turn(cookie: string | undefined, role: string, utterance: string, ...requested: AgentCall[]) {
    calls = requested
    return request(path + `/${role}/turn`, 200, cookie, { utterance, language: "English" }).then(response => response.data)
  }
  const change = (args: AgentCall['args']) => ({ name: 'schedule_change', args })
  const base = { resource: 'routines', operation: 'create', title: prefix + ' Breakfast', time: '08:00', recurrence: 'daily' }
  const breakfast = await turn(caregiver, 'caregiver', 'Add breakfast at 8 AM every day.', change(base))
  assert.deepEqual(breakfast.outcomes[0].rows, [base.title + ' · 08:00 · daily'])
  const duplicate = await turn(caregiver, 'caregiver', 'Add breakfast at 8 AM every day.', change(base))
  assert.equal(duplicate.outcomes[0].changed, false)

  const walk = { resource: 'reminders', operation: 'create', title: prefix + ' Walk' }
  const missing = await turn(caregiver, 'caregiver', 'Add a walk reminder.', change(walk))
  assert.match(missing.replyText, /What time/)
  const recurrence = await turn(caregiver, 'caregiver', '6 in the evening.', change({ operation: 'correct', time: '18:00' }))
  assert.match(recurrence.replyText, /every day/)
  const daily = await turn(caregiver, 'caregiver', 'Every day.', change({ operation: 'correct', recurrence: 'daily' }))
  assert.match(daily.outcomes[0].rows[0], /18:00 · daily/)
  const corrected = await turn(caregiver, 'caregiver', 'Actually 6:30 instead.', change({ operation: 'correct', time: '18:30' }))
  assert.match(corrected.outcomes[0].rows[0], /18:30/)
  const matchingWalks = () => listResource('reminders', patientId).then(rows => rows.filter(row => row.title === walk.title))
  assert.equal((await matchingWalks()).length, 1)

  const partial = await turn(caregiver, 'caregiver', 'Tomorrow add lunch at 1 PM; move breakfast to 8:30 AM.', change({
    ...base, title: prefix + ' Lunch', time: '13:00', date: 'tomorrow', recurrence: 'once',
  }), change({ resource: 'routines', operation: 'update', title: base.title, time: '08:30' }), change({ ...base, patientId: 'spoofed-scope' }))
  assert.deepEqual(partial.outcomes.map((item: any) => item.status), ['success', 'success', 'failed'])
  const tomorrow = await turn(caregiver, 'caregiver', 'What is scheduled tomorrow?', { name: 'read_schedule', args: { day: 'tomorrow' } })
  assert(tomorrow.outcomes[0].rows.some((row: string) => row.includes(prefix + ' Lunch')))
  const propose = await turn(caregiver, 'caregiver', 'Delete the walk reminder.', { name: 'delete_record', args: { resource: 'reminders', target: walk.title } })
  assert.equal(propose.interactionState, 'confirmation_required')
  assert.equal((await matchingWalks()).length, 1)
  await request(path + '/caregiver/confirm', 409, caregiver, { id: '20000000-0000-4000-8000-000000000099' })
  await request(path + '/caregiver/confirm', 200, caregiver, { id: propose.pendingConfirmation.id })
  assert.equal((await matchingWalks()).length, 0)
  await request(path + '/caregiver/confirm', 409, caregiver, { id: propose.pendingConfirmation.id })

  const editor = await staff(true)
  const queued = await turn(editor, 'caregiver', 'Add breakfast at 8, tea at 4 and a walk at 6 every day.',
    ...['Breakfast', 'Tea', 'Evening walk'].map(title => change({ ...base, title: prefix + ' Queued ' + title, time: undefined })))
  assert.match(queued.replyText, /Queued Breakfast/)
  assert(queued.outcomes.every((item: { status: string }) => item.status === 'clarification'))
  const tea = await turn(editor, 'caregiver', '8 AM.', change({ operation: 'correct', time: '08:00' }))
  assert.match(tea.replyText, /Queued Tea/)
  const eveningWalk = await turn(editor, 'caregiver', '4 PM.', change({ operation: 'correct', time: '16:00' }))
  assert.match(eveningWalk.replyText, /Queued Evening walk/)
  const allSaved = await turn(editor, 'caregiver', '6 PM.', change({ operation: 'correct', time: '18:00' }))
  assert.equal(allSaved.interactionState, 'success')

  const stale = await turn(editor, 'caregiver', 'Delete breakfast.', { name: 'delete_record', args: { resource: 'routines', target: base.title } })
  const now = Date.now
  const clock = t.mock.method(Date, 'now', () => now() + 100_000)
  try {
    await request(path + '/caregiver/confirm', 409, editor, { id: stale.pendingConfirmation.id })
  } finally { clock.mock.restore() }
  assert((await listResource('routines', patientId)).some(row => row.title === base.title))

  const records = await staff(true)
  async function writeWithConfirmation(utterance: string, call: AgentCall) {
    const proposed = await turn(records, 'caregiver', utterance, call)
    assert.equal(proposed.interactionState, 'confirmation_required')
    return (await request(path + '/caregiver/confirm', 200, records, { id: proposed.pendingConfirmation.id })).data
  }
  const name = prefix + ' Family'
  const familySaved = await writeWithConfirmation('Create this fictional family member.', { name: 'save_record', args: {
    resource: 'family', fields: { name, relationship: 'Sibling' },
  } })
  assert(familySaved.outcomes[0].rows[0].includes(name))
  const photo = await writeWithConfirmation('Link this fictional photo entry.', { name: 'save_record', args: {
    resource: 'photos', fields: { album: 'Family', caption: prefix + ' Photo', familyMember: name },
  } })
  assert.equal(photo.interactionState, 'success')
  const imagePayload = {
    record: { name: prefix + ' Image', relationship: 'Sibling' },
    image: { type: 'image/png', base64: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4UCMHAAQTAYcj/kwhAAAAAElFTkSuQmCC' },
  }
  const upload = await fetch(`${origin}/api/patients/${patientId}/family/with-image`, {
    method: 'POST',
    headers: { Cookie: records!, Origin: origin, 'Content-Type': 'application/vnd.smaransaathi.photo+json' },
    body: JSON.stringify(imagePayload),
  })
  assert.equal(upload.status, 201)
  const { data: savedImage } = await upload.json()
  assert(savedImage.imageVersion)
  assert(!Object.hasOwn(savedImage, 'image_bytes'))
  const imageUrl = `${origin}/api/patients/${patientId}/family/${savedImage.id}/image`
  assert.equal((await fetch(imageUrl)).status, 401)
  assert.equal((await fetch(imageUrl, { headers: { Cookie: unassigned! } })).status, 404)
  const image = await fetch(imageUrl, { headers: { Cookie: records! } })
  assert.equal(image.headers.get('x-content-type-options'), 'nosniff')
  assert.equal(image.headers.get('cache-control'), 'no-store')
  assert.equal(image.headers.get('content-type'), 'image/png')
  assert.deepEqual(Buffer.from(await image.arrayBuffer()), Buffer.from(imagePayload.image.base64, 'base64'))
  const familyRow = (await listResource('family', patientId)).find(row => row.name === name)
  assert.equal((await listResource('photos', patientId)).find(row => row.caption === prefix + ' Photo').familyMemberId, familyRow.id)
  await writeWithConfirmation('Save this story.', { name: 'save_record', args: {
    resource: 'stories', fields: { title: prefix + ' Story', category: 'Everyday Life', content: 'A little cup sat on a wooden table.', language: 'English' },
  } })
  const stories = await turn(records, 'caregiver', 'List stories.', { name: 'list_records', args: { resource: 'stories' } })
  assert(stories.outcomes[0].rows.some((row: string) => row.includes(prefix + ' Story')))
  const language = await writeWithConfirmation('Change her language to Tamil.', { name: 'set_profile', args: { language: 'Tamil' } })
  assert.deepEqual(language.outcomes[0].rows, ['Tamil'])
  const nav = await turn(records, 'caregiver', 'Open routines.', { name: 'open_page', args: { page: 'routines' } })
  assert.equal(nav.navigationEvent.target, 'routines')

  const settingsEditor = await staff(true)
  const currentActivity = await getActivityPreferences(patientId)
  const favorite = currentActivity.favorites.pictures !== true
  try {
    const activity = await turn(settingsEditor, 'caregiver', 'Change the picture matching preference.', {
      name: 'set_activity', args: { activity: 'pictures', favorite },
    })
    await request(path + '/caregiver/confirm', 200, settingsEditor, { id: activity.pendingConfirmation.id })
    assert.equal((await getActivityPreferences(patientId)).favorites.pictures, favorite)
  } finally {
    await saveActivityPreferences(patientId, currentActivity)
  }
  const unknown = await turn(settingsEditor, 'caregiver', 'Delete that story.', { name: 'delete_record',
    args: { resource: 'stories', target: '60000000-0000-4000-8000-000000000099' },
  })
  assert.equal(unknown.outcomes[0].status, 'failed')
  assert.equal(unknown.pendingConfirmation, undefined)

  const languageSave = await fetch(origin + '/api/auth/language', {
    method: 'PUT', headers: { Cookie: patientPreview!, Origin: origin, 'Content-Type': 'application/json' },
    body: JSON.stringify({ language: 'Bengali' }),
  })
  assert.equal(languageSave.status, 204)
  assert.equal((await request('/auth/session', 200, patientPreview)).data.interfaceLanguage, 'Bengali')
  const offer = await turn(patientPreview, 'patient', 'என் பொண்ணு ஞாபகமா இருக்கு.', {
    name: 'family_memory', args: { mode: 'offer', name: 'Kavitha', relationship: 'daughter' },
  })
  assert.match(offer.replyText, /Kavitha/)
  assert.equal(offer.navigationEvent, undefined)
  const show = await turn(patientPreview, 'patient', 'அவளோட போட்டோ காட்டு.', {
    name: 'family_memory', args: { mode: 'show', recent: true },
  })
  assert.equal(show.navigationEvent.kind, 'familyPerson')
  assert.equal(show.navigationEvent.target, (await listResource('family', patientId)).find(row => row.name === 'Kavitha').id)
  const nameAnswer = await turn(patientPreview, 'patient', 'What is her name?', {
    name: 'family_memory', args: { mode: 'describe', recent: true },
  })
  assert.match(nameAnswer.outcomes[0].message, /Kavitha/)
  const contextualRequest = modelRequests.find(body => body.contents.at(-1)?.parts?.[0]?.text === 'What is her name?')
  assert(contextualRequest?.contents.some((item: any) => item.parts?.some((part: any) => part.text === 'என் பொண்ணு ஞாபகமா இருக்கு.')))
  const pictures = await turn(patientPreview, 'patient', "Let's play with pictures.", { name: 'launch_activity', args: { activity: 'pictures' } })
  assert.deepEqual(pictures.navigationEvent, { kind: 'activity', target: 'pictures' })
  const anyActivity = await turn(patientPreview, 'patient', 'I want to play a game.', { name: 'launch_activity', args: {} })
  assert.equal(anyActivity.navigationEvent.kind, 'activity')
  const companion = await turn(patientPreview, 'patient', 'I want to talk.', { name: 'open_page', args: { page: 'companion' } })
  assert.equal(companion.navigationEvent.target, 'companion')
  const story = await turn(patientPreview, 'patient', 'Tell me a story.', { name: 'launch_story', args: {} })
  const another = await turn(patientPreview, 'patient', 'Another story.', { name: 'launch_story', args: { another: true } })
  assert.equal(another.navigationEvent.kind, 'story')
  assert.notEqual(another.navigationEvent.target, story.navigationEvent.target)
  const family = await turn(patientPreview, 'patient', 'Show me my family.', { name: 'open_page', args: { page: 'family' } })
  assert.deepEqual(family.navigationEvent, { kind: 'page', target: 'family' })
  const next = await turn(patientPreview, 'patient', 'What should I do now?', { name: 'read_schedule', args: { day: 'next' } })
  assert.match(next.replyText, /schedule/)
  const blocked = await turn(patientPreview, 'patient', 'delete something', { name: 'delete_record', args: { resource: 'routines', target: base.title } })
  assert.equal(blocked.outcomes[0].status, 'failed')
  await request(path + '/patient/stop', 204, patientPreview, {})
  const { rows: [activity] } = await database.query<{ id: string }>("SELECT id FROM activities WHERE id='pictures'")
  const { rows: [historyEntry] } = await database.query<{ id: string }>(
    'INSERT INTO patient_activity_history (patient_id,activity_id) VALUES ($1,$2) RETURNING id',
    [patientId, activity.id],
  )
  activityHistory.push(historyEntry.id)
  const completedRoutineTitle = prefix + ' Completed Routine'
  await turn(caregiver, 'caregiver', 'Add a morning routine.', change({
    ...base, title: completedRoutineTitle, time: '00:00',
  }))
  const completedRoutine = (await listResource('routines', patientId)).find(row => row.title === completedRoutineTitle)
  assert(completedRoutine)
  const todayRoutines = await request(`/patients/${patientId}/schedule/routines`, 200, patientPreview)
  assert(todayRoutines.data.items.some((row: any) => row.id === completedRoutine.id && row.state === 'open'))
  const routineCompletion = await request(`/patients/${patientId}/schedule/routine-state`, 200, patientPreview, {
    routineId: completedRoutine.id, date: todayRoutines.data.date,
  })
  assert.equal(routineCompletion.data.state, 'done')
  const updateReader = await staff(true)
  calls = [{ name: 'read_patient_update', args: {} }]
  const patientUpdate = await request(path + '/caregiver/turn', 200, updateReader, {
    utterance: "Get today's patient update", language: 'Tamil', speak: true,
  })
  assert(patientUpdate.data.outcomes[0].rows.some((row: string) => row.includes('படங்களைப் பொருத்துதல் (1)')))
  assert(patientUpdate.data.outcomes[0].rows.some((row: string) => row.includes('முடித்த வழக்கங்கள்') && row.includes(completedRoutineTitle)))
  assert(patientUpdate.data.audio)
  assert.equal(speechCalls, 1)
  // Exercise the spoken planner branch with real assigned PostgreSQL records.
  const id = (await request('/auth/session', 200, records)).data.id
  const voiceState: AgentContextState = {}
  const plannerSignal = new AbortController().signal
  async function voiceTurn(name: string, args: object, role: 'patient' | 'caregiver' = 'caregiver', state = voiceState) {
    return runAgentTurn({ async begin() {
      return { calls: [{ name, args }], reply: '', async followUp() { throw new Error('Unexpected follow-up') } }
    } }, { role, language: 'English', voice: true, now: new Date(), userId: id, patientId }, state, 'Synthetic speech fixture', plannerSignal)
  }

  const editorRoute = await voiceTurn('open_profile_editor', { section: 'photo' })
  assert.deepEqual(editorRoute.result.navigationEvent, { kind: 'profileEditor', target: 'photo' })
  const startReminder = await voiceTurn('schedule_change', { resource: 'reminders', operation: 'create' })
  assert.equal(startReminder.result.replyText, 'What would you like to remind the patient about?')
  assert.equal(startReminder.result.navigationEvent?.target, 'reminders')
  const reminderTitle = prefix + ' saved medication fixture'
  await voiceTurn('schedule_change', { operation: 'correct', title: reminderTitle, category: 'Medication Schedule' })
  await voiceTurn('schedule_change', { operation: 'correct', time: '10:00' })
  const review = await voiceTurn('schedule_change', { operation: 'correct', recurrence: 'daily' })
  assert.equal(review.result.interactionState, 'confirmation_required')
  assert(!(await listResource('reminders', patientId)).some(row => row.title === reminderTitle))
  const completed = await voiceTurn('decide_confirmation', { decision: 'confirm' })
  assert(completed.result.outcomes[0].changed)
  const medication = await voiceTurn('read_schedule', { day: 'today', category: 'Medication Schedule' }, 'patient', {})
  assert.equal(medication.result.navigationEvent?.target, 'today')
  assert.match(medication.speech ?? '', new RegExp(reminderTitle))
  const { rows: [previousProfile] } = await database.query('SELECT emergency_contacts FROM patients WHERE id=$1', [patientId])
  try {
    const emergencyFixture = [{ name: 'Fixture Contact', relationship: 'Caregiver', phone: '+919990000001' }]
    await database.query('UPDATE patients SET emergency_contacts=$2::jsonb WHERE id=$1', [patientId, JSON.stringify(emergencyFixture)])
    const invite = await voiceTurn('update_emergency_phone', {})
    assert.equal(invite.result.replyText, 'What is the new phone number?')
    assert.equal(invite.result.navigationEvent?.kind, 'profileEditor')
    const phoneReview = await voiceTurn('update_emergency_phone', { phone: '+919990000002' })
    assert.equal(phoneReview.result.interactionState, 'confirmation_required')
    await voiceTurn('decide_confirmation', { decision: 'confirm' })
    const support = await voiceTurn('request_assistance', {}, 'patient', {})
    assert.deepEqual(support.result.outcomes[0].contacts, [{ name: 'Fixture Contact', phone: '+919990000002' }])
    assert.equal(support.result.navigationEvent, undefined)
    assert.doesNotMatch(support.result.replyText, /contacted|on the way/)
  } finally {
    await database.query('UPDATE patients SET emergency_contacts=$2::jsonb WHERE id=$1',
      [patientId, JSON.stringify(previousProfile.emergency_contacts)])
  }
  const suggestion: AgentContextState = {}
  assert.equal((await voiceTurn('suggest_activity', {}, 'patient', suggestion)).result.navigationEvent, undefined)
  assert.equal((await voiceTurn('launch_activity', {}, 'patient', suggestion)).result.navigationEvent?.kind, 'activity')
  assert.equal((await voiceTurn('open_profile_editor', { section: 'photo' }, 'patient', {})).result.outcomes[0].status, 'failed')

})

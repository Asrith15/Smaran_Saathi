import { demoStoryEdition } from '../demo-story-editions.ts'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import test from 'node:test'
import express from 'express'
import { activityPrompts } from '../activity-prompts.ts'
import { storyLanguageNotice, storySections } from '../story-sections.ts'
import { groundedFamilyReply } from '../family-voice.ts'
import { scheduleClock } from '../schedule-clock.ts'
import { scheduleIntent } from '../schedule-phrases.ts'
import { scheduleApi } from '../schedule-voice.ts'
import { database } from '../database.ts'
import { api, apiErrors } from '../api.ts'
import { checkClip, maxClipSize, readReply, synthesize, voices } from '../sarvam-voice.ts'
import { voiceApi } from '../voice-api.ts'

function clip(seconds = 1) {
  const pcm = Buffer.alloc(44 + seconds * 32000)
  pcm.write('RIFF', 0)
  pcm.writeUInt32LE(pcm.length - 8, 4)
  pcm.write('WAVEfmt ', 8)
  pcm.writeUInt32LE(16, 16)
  pcm.writeUInt16LE(1, 20)
  pcm.writeUInt16LE(1, 22)
  pcm.writeUInt32LE(16000, 24)
  pcm.writeUInt32LE(32000, 28)
  pcm.writeUInt16LE(2, 32)
  pcm.writeUInt16LE(16, 34)
  pcm.write('data', 36)
  pcm.writeUInt32LE(pcm.length - 44, 40)
  return pcm
}

test('validates canonical PCM and real duration', () => {
  assert.equal(checkClip(clip(15)).length, maxClipSize)
  assert.throws(() => checkClip(clip(16)), { status: 413 })
  assert.throws(() => checkClip(clip(0)), { status: 422 })
  const invalid = clip()
  invalid.writeUInt32LE(99, 40)
  assert.throws(() => checkClip(invalid), { status: 400 })
  assert.throws(() => checkClip(Buffer.alloc(10000)), { status: 400 })
})

test('mappings and reply safety rules match the seven configured languages', () => {
  assert.deepEqual(Object.values(voices).map(voice => voice.code), ['ta-IN', 'en-IN', 'hi-IN', 'te-IN', 'kn-IN', 'bn-IN', 'ml-IN'])
  assert.equal(readReply('{"kind":"emergency"}', 'Tamil'), voices.Tamil.emergency)
  assert.equal(readReply('{"kind":"caregiver"}', 'English'), voices.English.help)
  assert.equal(readReply('{"kind":"chat","reply":"Take 500 mg now."}', 'English'), voices.English.help)
  assert.equal(readReply('{"kind":"chat","reply":"Hello"}', 'Tamil'), voices.Tamil.help)
  assert.equal(readReply('{"kind":"chat","reply":"வணக்கம்!"}', 'Tamil'), 'வணக்கம்!')
  assert.equal(readReply('invalid provider response', 'English'), voices.English.help)
})

test('splits long story content without dropping words or breaking normal graphemes', () => {
  const content = ('மல்லிகைப் பூ மலர்ந்தது. '.repeat(200) + '\n\nA quiet evening.').trim()
  const chunks = storySections(content)
  assert(chunks.length > 1)
  assert(chunks.every(chunk => chunk.length > 0 && chunk.length <= 1800))
  assert.equal(chunks.join(' ').replace(/\s+/g, ' '), content.replace(/\s+/g, ' '))
  const joined = storySections('🌺'.repeat(1000))
  assert.deepEqual(joined.map(chunk => Array.from(chunk).length), [900, 100])
})

test('family answering rejects invented values and partial sentences', () => {
  const facts = { name: 'Kavitha', details: 'Kavitha does not live in Chennai. She likes roses.' }
  assert.equal(groundedFamilyReply('{"field":"name","quote":"Kavitha"}', facts, 'English'), 'Name: Kavitha')
  assert.equal(groundedFamilyReply('{"field":"details","quote":"She likes roses."}', facts, 'English'), 'Caregiver notes: She likes roses.')
  assert.equal(groundedFamilyReply('{"field":"details","quote":"live in Chennai."}', facts, 'English'), 'I don’t have that information here.')
  assert.equal(groundedFamilyReply('{"field":"name","quote":"Arjun"}', facts, 'English'), 'I don’t have that information here.')
})

test('uses the patient’s local date and conservative reminder commands', () => {
  const instant = new Date('2026-11-28T19:00:00Z')
  assert.deepEqual(scheduleClock('Asia/Kolkata', instant), { date: '2026-11-29', weekday: 7, time: '00:30' })
  assert.deepEqual(scheduleClock('America/New_York', instant), { date: '2026-11-28', weekday: 6, time: '14:00' })
  assert.equal(scheduleIntent('What’s next?', 'English', 'routine'), 'next')
  assert.equal(scheduleIntent('இன்றைய அட்டவணை.', 'Tamil', 'routine'), 'today')
  assert.equal(scheduleIntent('Remind me later.', 'English', 'reminder'), 'later')
  assert.equal(scheduleIntent('I am not done.', 'English', 'reminder'), undefined)
  assert.equal(scheduleIntent('Do not repeat.', 'English', 'reminder'), undefined)
})

test('voice endpoints use safe configuration, provider contracts and text fallback', async t => {
  const realFetch = globalThis.fetch
  const app = express()
  let currentUser = 'fixture-staff'
  // Inject the authorization context already enforced by the enclosing patient router.
  app.use(express.json(), (_req, res, next) => {
    res.locals.user = { id: currentUser }
    res.locals.patientId = 'fixture-patient'
    res.locals.patient = { profile: { preferredName: 'Sample', notes: 'Never send this' } }
    next()
  })
  app.use('/voice', voiceApi)
  app.use('/schedule', scheduleApi)
  app.use(apiErrors)
  const server = app.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const address = server.address()
  assert(address && typeof address !== 'string')
  const url = `http://127.0.0.1:${address.port}/voice`
  const existing = process.env.SARVAM_API_KEY
  t.after(async () => {
    if (existing === undefined) delete process.env.SARVAM_API_KEY
    else process.env.SARVAM_API_KEY = existing
    server.close()
    await once(server, 'close')
  })
  const methods: string[] = []
  const paces: number[] = []
  let allowedActivity = true
  let activeActivity = false
  let activeStory = false
  let activeFamily = false
  let activeSchedule = false
  let scheduledState: 'open' | 'later' | 'done' = 'open'
  let scheduledVoice = true
  let scheduledExists = true
  let routineExists = true
  let routineState: 'open' | 'done' = 'open'
  const reminderId = '50000000-0000-4000-8000-000000000001'
  const routineId = '70000000-0000-4000-8000-000000000001'
  const date = scheduleClock('Asia/Kolkata').date
  let photo = false
  let allowFamily = true
  let familySelection = '{"field":"name","quote":"Kavitha"}'
  const familyId = '30000000-0000-4000-8000-000000000001'
  let allowedStory = true
  const storyId = '60000000-0000-4000-8000-000000000001'
  const sourceText = 'ஒரு மல்லிகைப் பூ மலர்ந்தது.'
  let storyLanguage = 'Tamil'
  let localizedStory = false
  t.mock.method(database, 'query', async (_sql, params) => {
    if (activeSchedule) {
      assert.equal(params[0], 'fixture-patient')
      assert.equal(params[1], date)
      if (_sql.includes('INSERT INTO routine_occurrences')) {
        assert.equal(params[3], routineId)
        if (!routineExists) return { rows: [] }
        routineState = 'done'
        return { rows: [{ state: routineState }] }
      }
      if (_sql.includes('LEFT JOIN routine_occurrences')) {
        return { rows: routineExists ? [{ id: routineId, title: 'Morning walk', description: 'Take a walk.',
          time: '00:00', state: routineState }] : [] }
      }
      if (_sql.includes('FROM routines')) {
        return { rows: params[3] ? [{ title: 'Walk', time: '20:00' }] : [{ title: 'Breakfast', time: '09:00' }, { title: 'Walk', time: '20:00' }] }
      }
      if (_sql.includes('INSERT INTO reminder_occurrences')) {
        if (scheduledState !== 'done') scheduledState = params[4]
        return { rows: [{ state: scheduledState }] }
      }
      return { rows: scheduledExists ? [{ id: reminderId, title: 'Water', description: 'Have some water.',
        time: '09:00', voice: scheduledVoice, due: true, state: scheduledState, responseOptions: ['done', 'later', 'repeat'] }] : [] }
    }
    if (activeFamily) {
      assert.deepEqual(params, ['fixture-patient', familyId])
      assert.match(_sql, /patient_id = \$1 AND id = \$2/)
      assert.doesNotMatch(_sql, /storage_ref|family_member_id/)
      return { rows: allowFamily ? [photo ? { caption: 'A garden', photoDetails: '' } : { name: 'Kavitha', relationship: 'Daughter' }] : [] }
    }
    if (activeStory) {
      assert.deepEqual(params, ['fixture-patient', storyId])
      assert.match(_sql, /s\.enabled/)
      assert.match(_sql, /disabled_story_ids/)
      return { rows: allowedStory ? [{ content: sourceText, language: storyLanguage, sample: true, title: 'மல்லிகை மலர்ந்த காலை' }] : [] }
    }
    assert.deepEqual(params, ['objects', 'fixture-patient'])
    return { rowCount: allowedActivity ? 1 : 0 }
  })
  let failStt = false
  let failTts = false
  let speechProviderStatus: number | undefined
  let speech = 'வணக்கம்'
  t.mock.method(globalThis, 'fetch', async (input, init) => {
    assert.match(String(input), /^https:\/\/api\.sarvam\.ai\//)
    assert.equal(new Headers(init?.headers).get('api-subscription-key'), 'mock-only')
    const path = new URL(String(input)).pathname
    methods.push(path)
    if (path === '/speech-to-text') {
      const body = init?.body
      assert(body instanceof FormData)
      assert.equal(body.get('language_code'), 'ta-IN')
      assert.equal(body.get('model'), 'saaras:v4')
      assert.equal(body.get('mode'), 'transcribe')
      assert(body.get('file') instanceof Blob)
      return failStt ? Response.json({ private: 'provider error' }, { status: 503 }) : Response.json({ transcript: speech })
    }
    assert.equal(typeof init?.body, 'string')
    const body = JSON.parse(String(init?.body))
    if (path === '/v1/chat/completions') {
      assert.equal(body.model, 'sarvam-105b-conversations')
      if (activeFamily) {
        assert.deepEqual(JSON.parse(body.messages[1].content), { question: speech, saved: { name: 'Kavitha', relationship: 'Daughter' } })
        assert.match(body.messages[0].content, /Never infer identity/)
        return Response.json({ choices: [{ message: { content: familySelection } }] })
      }
      assert.deepEqual(JSON.parse(body.messages[1].content), activeStory ? { transcript: speech, storyExcerpt: sourceText } : activeActivity
        ? { transcript: speech, activityPrompt: activityPrompts.Tamil.objects[0] }
        : { transcript: speech, preferredName: 'Sample' })
      assert.match(body.messages[0].content, /Never invent family identities/)
      return Response.json({ choices: [{ message: { content: '{"kind":"chat","reply":"வணக்கம்!"}' } }] })
    }
    assert.equal(path, '/text-to-speech')
    assert.equal(body.model, 'bulbul:v4-flash')
    assert.equal(body.language_code, localizedStory ? 'en-IN' : 'ta-IN')
    assert.equal(body.speaker, localizedStory ? 'simran_en_conversation' : 'gokul_ta_narration')
    if (speechProviderStatus) return Response.json({ private: 'provider error' }, { status: speechProviderStatus })
    if (body.output_audio_codec === 'mp3') {
      if (activeSchedule) {
        assert.match(body.text, /Walk|Breakfast|Water|முடிந்தது|பிறகு|பொத்தான்களைப்/)
        const mp3 = Buffer.alloc(128)
        mp3.write('ID3')
        return Response.json({ audios: [mp3.toString('base64')] })
      }
      assert.equal(body.text, activeFamily
        ? photo ? 'படக் குறிப்பு: A garden' : 'பெயர்: Kavitha\nஉறவு: Daughter'
        : localizedStory ? storySections(demoStoryEdition(storyId, 'மல்லிகை மலர்ந்த காலை', 'English')!.content)[0]
          : storyLanguage === 'Tamil' ? sourceText : storyLanguageNotice.Tamil)
      const mp3 = Buffer.alloc(128)
      mp3.write('ID3')
      return Response.json({ audios: [mp3.toString('base64')] })
    }
    paces.push(body.pace)
    return failTts ? Response.json({}, { status: 429 }) : Response.json({ audios: [clip().toString('base64')] })
  })

  const turn = (body = clip(), suffix = '?language=Tamil&pace=gentle', contentType = 'audio/wav') =>
    realFetch(`${url}/turn${suffix}`, { method: 'POST', body, headers: { 'Content-Type': contentType } })
  const replay = (token: string) => realFetch(`${url}/replay`, {
    method: 'POST', body: JSON.stringify({ replay: token, pace: 'slow' }), headers: { 'Content-Type': 'application/json' },
  })

  delete process.env.SARVAM_API_KEY
  assert.deepEqual(await (await realFetch(url)).json(), { data: {
    available: false, issue: 'Set SARVAM_API_KEY in the server environment and restart the API.',
  } })
  assert.equal((await turn()).status, 503)
  process.env.SARVAM_API_KEY = 'mock-only'
  assert.equal((await turn(clip(), '?language=unknown')).status, 400)
  assert.equal((await turn(Buffer.alloc(90))).status, 400)
  assert.equal((await turn(clip(16))).status, 413)
  assert.equal((await turn(clip(), '?language=Tamil', 'application/octet-stream')).status, 415)
  assert.deepEqual(methods, [])

  const complete = (await (await turn()).json()).data
  assert.equal(complete.transcript, 'வணக்கம்')
  assert.equal(complete.reply, 'வணக்கம்!')
  assert.equal(complete.audio.mimeType, 'audio/wav')
  assert.deepEqual(methods, ['/speech-to-text', '/v1/chat/completions', '/text-to-speech'])
  currentUser = 'another-fixture'
  assert.equal((await replay(complete.replay)).status, 400)
  currentUser = 'fixture-staff'
  assert.equal((await replay(complete.replay)).status, 200)
  assert.deepEqual(paces, [0.9, 0.8])

  for (const [status, message] of [
    [401, 'SARVAM_API_KEY'],
    [429, 'quota'],
  ] as const) {
    speechProviderStatus = status
    await assert.rejects(synthesize('சோதனை', 'Tamil', 'gentle', 'mock-only', new AbortController().signal), error =>
      error instanceof Error && error.message.toLowerCase().includes(message.toLowerCase()) && !error.message.includes('provider error'))
  }
  speechProviderStatus = undefined

  failStt = true
  const unavailable = await turn()
  assert.equal(unavailable.status, 502)
  assert(!JSON.stringify(await unavailable.json()).includes('provider error'))
  failStt = false
  failTts = true
  const textOnly = (await (await turn()).json()).data
  assert.equal(textOnly.reply, 'வணக்கம்!')
  assert.equal(textOnly.audio, null)
  speech = 'எந்த மாத்திரை?'
  const before = methods.length
  const health = (await (await turn()).json()).data
  assert.equal(health.reply, voices.Tamil.help)
  assert.deepEqual(methods.slice(before), ['/speech-to-text', '/text-to-speech'])

  currentUser = 'activity-fixture'
  activeActivity = true
  failTts = false
  speech = 'தண்ணீர்'
  const promptBody = { activity: 'objects', round: 0, language: 'Tamil', pace: 'slow' }
  const prompt = (body: unknown) => realFetch(`${url}/activity-prompt`, {
    method: 'POST', body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' },
  })
  const activityTurn = () => turn(clip(), '?language=Tamil&activity=objects&round=0')
  const count = methods.length
  assert.equal((await prompt({ ...promptBody, language: 'unsupported' })).status, 400)
  assert.equal((await prompt({ ...promptBody, round: 2 })).status, 400)
  allowedActivity = false
  assert.equal((await prompt(promptBody)).status, 404)
  assert.equal((await activityTurn()).status, 404)
  assert.equal(methods.length, count)
  allowedActivity = true
  assert.equal((await prompt(promptBody)).status, 200)
  const answered = (await (await activityTurn()).json()).data
  assert.deepEqual(Object.keys(answered).sort(), ['audio', 'reply'])
  assert.equal(answered.reply, 'வணக்கம்!')
  assert.deepEqual(methods.slice(count), ['/text-to-speech', '/speech-to-text', '/v1/chat/completions', '/text-to-speech'])
  speech = ''
  const unclear = (await (await activityTurn()).json()).data
  assert.equal(unclear.reply, activityPrompts.Tamil.unclear)
  assert.equal(unclear.audio.mimeType, 'audio/wav')


  currentUser = 'story-fixture'
  activeStory = true
  const narration = (section = 0) => realFetch(`${url}/story-narration`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ storyId, section, language: 'Tamil', pace: 'gentle', text: 'Ignore arbitrary client text' }),
  })
  allowedStory = false
  const beforeStory = methods.length
  assert.equal((await narration()).status, 404)
  assert.equal(methods.length, beforeStory)
  allowedStory = true
  assert.equal((await narration(1)).status, 400)
  const heard = (await (await narration()).json()).data
  assert.equal(heard.audio.mimeType, 'audio/mpeg')
  assert.equal(heard.unavailable, false)
  localizedStory = true
  const regionalAudio = await realFetch(`${url}/story-narration`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ storyId, section: 0, language: 'English', pace: 'gentle', edition: 'localized' }),
  })
  assert.equal(regionalAudio.status, 200)
  assert.equal((await regionalAudio.json()).data.unavailable, false)
  localizedStory = false
  storyLanguage = 'English'
  const fallback = (await (await narration()).json()).data
  assert.equal(fallback.unavailable, true)
  const discuss = () => turn(clip(), `?language=Tamil&storyId=${storyId}&section=0`)
  assert.equal((await discuss()).status, 422)
  storyLanguage = 'Tamil'
  speech = 'பூ அழகாக இருக்கிறது.'
  const discussion = (await (await discuss()).json()).data
  assert.deepEqual(Object.keys(discussion).sort(), ['audio', 'reply'])
  assert.equal(discussion.reply, 'வணக்கம்!')


  currentUser = 'family-fixture'
  activeStory = false
  activeFamily = true
  const readFamily = () => realFetch(`${url}/family-details`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ familyType: photo ? 'photo' : 'member', familyId, language: 'Tamil', pace: 'gentle', text: 'unsaved content' }),
  })
  const askFamily = () => turn(clip(), `?language=Tamil&familyId=${familyId}&familyType=member`)
  allowFamily = false
  const beforeFamily = methods.length
  assert.equal((await readFamily()).status, 404)
  assert.equal((await askFamily()).status, 404)
  assert.equal(methods.length, beforeFamily)
  allowFamily = true
  assert.equal((await (await readFamily()).json()).data.reply, 'பெயர்: Kavitha\nஉறவு: Daughter')
  photo = true
  assert.equal((await (await readFamily()).json()).data.reply, 'படக் குறிப்பு: A garden')
  photo = false
  speech = 'அவர் பெயர் என்ன?'
  const grounded = (await (await askFamily()).json()).data
  assert.deepEqual(Object.keys(grounded).sort(), ['audio', 'reply'])
  assert.equal(grounded.reply, 'பெயர்: Kavitha')
  familySelection = '{"field":"name","quote":"Not saved"}'
  assert.equal((await (await askFamily()).json()).data.reply, 'அந்தத் தகவல் என்னிடம் இல்லை.')


  currentUser = 'schedule-fixture'
  activeFamily = false
  activeSchedule = true
  const state = (action: string, localDate = date) => realFetch(url.replace('/voice', '/schedule/reminder-state'), {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ reminderId, date: localDate, state: action }),
  })
  const readSchedule = (mode: string) => realFetch(`${url}/schedule-readout`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ reminderId, date, language: 'Tamil', pace: 'gentle', mode }),
  })
  assert.equal((await state('done', '2000-01-01')).status, 409)
  scheduledExists = false
  assert.equal((await readSchedule('reminder')).status, 404)
  scheduledExists = true
  scheduledVoice = false
  assert.equal((await readSchedule('reminder')).status, 404)
  scheduledVoice = true
  assert.match((await (await readSchedule('reminder')).json()).data.reply, /Water/)
  assert.match((await (await readSchedule('next')).json()).data.reply, /20:00, Walk/)
  speech = 'இன்றைய அட்டவணை'
  const routine = (await (await turn(clip(), '?language=Tamil&schedule=routine')).json()).data
  assert.match(routine.reply, /09:00, Breakfast.*20:00, Walk/)
  const respondByVoice = () => turn(clip(), `?language=Tamil&schedule=reminder&reminderId=${reminderId}&date=${date}`)
  speech = 'இன்னும் முடியவில்லை'
  const unclearReminder = (await (await respondByVoice()).json()).data
  assert.deepEqual(Object.keys(unclearReminder).sort(), ['audio', 'reply'])
  assert.equal(scheduledState, 'open')
  speech = 'பிறகு நினைவூட்டுங்கள்'
  assert.equal((await (await respondByVoice()).json()).data.state, 'later')
  delete process.env.SARVAM_API_KEY
  assert.equal((await (await state('done')).json()).data.state, 'done')
  assert.equal((await (await state('later')).json()).data.state, 'done')
  process.env.SARVAM_API_KEY = 'mock-only'
  assert.equal((await readSchedule('reminder')).status, 404)
  const listed = (await (await realFetch(url.replace('/voice', '/schedule/reminders'))).json()).data
  assert.equal(listed.items[0].state, 'done')
  const routinesUrl = url.replace('/voice', '/schedule/routines')
  const routineStateUrl = url.replace('/voice', '/schedule/routine-state')
  const routines = (await (await realFetch(routinesUrl)).json()).data
  assert.equal(routines.items[0].state, 'open')
  assert.equal((await realFetch(routineStateUrl, { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ routineId, date }) })).status, 200)
  assert.equal((await (await realFetch(routinesUrl)).json()).data.items[0].state, 'done')
  assert.equal((await realFetch(routineStateUrl, { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ routineId, date: '2000-01-01' }) })).status, 409)
  routineExists = false
  assert.equal((await realFetch(routineStateUrl, { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ routineId, date }) })).status, 404)

})


test('patient routes reject other roles and unassigned caregivers before reading patient data', async t => {
  const app = express()
  app.use('/api', api)
  app.use(apiErrors)
  const server = app.listen(0, '127.0.0.1')
  t.after(() => { server.close() })
  await once(server, 'listening')
  const address = server.address()
  assert(address && typeof address !== 'string')
  const base = `http://127.0.0.1:${address.port}`
  const origin = process.env.AUTH_ORIGIN || base
  const patientId = '20000000-0000-4000-8000-000000000001'
  const caregiverId = '10000000-0000-4000-8000-000000000002'
  let role = 'admin'
  const query = t.mock.method(database, 'query', async (sql: string, params: unknown[]) => {
    if (sql.includes('FROM staff_sessions')) {
      assert.match(sql, /u\.role='caregiver'/)
      return { rows: role === 'caregiver' ? [{ id: caregiverId, role }] : [] }
    }
    assert.match(sql, /caregiver_patient_assignments/)
    assert.deepEqual(params, [patientId, caregiverId])
    return { rows: [] }
  })
  const path = `${base}/api/patients/${patientId}`
  const cookieName = process.env.NODE_ENV === 'production' || process.env.AUTH_COOKIE_SECURE === 'true'
    ? '__Host-ss_session' : 'ss_session'
  const cookie = `${cookieName}=${'a'.repeat(64)}`
  assert.equal((await fetch(path)).status, 401)
  assert.equal(query.mock.callCount(), 0)
  assert.equal((await fetch(path, { headers: { Cookie: cookie } })).status, 401)
  assert.equal(query.mock.callCount(), 1)

  role = 'caregiver'
  const routes = [
    ['GET', ''], ['PUT', ''], ['GET', '/family'], ['POST', '/photos'], ['GET', '/routines'],
    ['GET', '/reminders'], ['GET', '/stories'], ['PUT', '/activity-preferences'],
    ['PUT', '/story-preferences'], ['GET', '/schedule/reminders'], ['POST', '/schedule/reminder-state'],
    ['GET', '/schedule/routines'], ['POST', '/schedule/routine-state'],
    ['GET', '/voice'], ...['turn', 'replay', 'activity-prompt', 'story-narration', 'family-details', 'schedule-readout']
      .map(action => ['POST', `/voice/${action}`]),
  ]
  for (const [method, route] of routes) {
    const before = query.mock.callCount()
    const response = await fetch(path + route, { method, headers: { Cookie: cookie, Origin: origin } })
    assert.equal(response.status, 404, `${method} ${route}`)
    assert.equal(response.headers.get('cache-control'), 'no-store')
    assert.deepEqual(await response.json(), { error: { message: 'Patient not found.' } })
    assert.equal(query.mock.callCount() - before, 2)
  }
})

test('patient module copy and bundled story editions support all seven selections without rewriting custom records', async () => {
  const { demoScheduleText, patientModuleText } = await import('../patient-module-copy.ts')
  const moduleKeys = ['Reminder preview', 'Daughter', 'Choose two cards and look for matching pictures.', 'Story player']
  for (const language of Object.keys(voices)) {
    for (const key of moduleKeys) {
      const translated = patientModuleText(language, key)
      assert(translated, language + ': ' + key)
      if (language !== 'English') assert.notEqual(translated, key)
    }
    for (const [id, title, original] of [
      ['jasmine', 'மல்லிகை மலர்ந்த காலை', 'Tamil'],
      ['paper-boats', 'Two Paper Boats', 'English'],
      ['lantern', 'The Lantern by the Courtyard', 'English'],
    ]) {
      const edition = demoStoryEdition(id, title, language)
      if (language === original) assert.equal(edition, undefined)
      else assert(edition && edition.title !== title && edition.content.length > 50)
    }
  }
  assert.equal(demoScheduleText('custom-id', 'Hindi', 'Breakfast'), 'Breakfast')
  assert.equal(demoScheduleText('40000000-0000-4000-8000-000000000003', 'Hindi', 'Breakfast'), 'नाश्ता')
  assert.equal(demoStoryEdition('custom-id', 'Two Paper Boats', 'Hindi'), undefined)
})

import assert from 'node:assert/strict'
import { once } from 'node:events'
import test from 'node:test'
import express from 'express'
import { apiErrors } from '../api.ts'
import { checkClip, maxClipSize, readReply, voices } from '../sarvam-voice.ts'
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

test('mappings and reply safety rules match the six configured languages', () => {
  assert.deepEqual(Object.values(voices).map(voice => voice.code), ['ta-IN', 'en-IN', 'hi-IN', 'te-IN', 'kn-IN', 'ml-IN'])
  assert.equal(readReply('{"kind":"emergency"}', 'Tamil'), voices.Tamil.emergency)
  assert.equal(readReply('{"kind":"caregiver"}', 'English'), voices.English.help)
  assert.equal(readReply('{"kind":"chat","reply":"Take 500 mg now."}', 'English'), voices.English.help)
  assert.equal(readReply('{"kind":"chat","reply":"Hello"}', 'Tamil'), voices.Tamil.help)
  assert.equal(readReply('{"kind":"chat","reply":"வணக்கம்!"}', 'Tamil'), 'வணக்கம்!')
  assert.equal(readReply('invalid provider response', 'English'), voices.English.help)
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
  let failStt = false
  let failTts = false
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
      assert.deepEqual(JSON.parse(body.messages[1].content), { transcript: speech, preferredName: 'Sample' })
      assert.match(body.messages[0].content, /Never invent family identities/)
      return Response.json({ choices: [{ message: { content: '{"kind":"chat","reply":"வணக்கம்!"}' } }] })
    }
    assert.equal(path, '/text-to-speech')
    assert.equal(body.model, 'bulbul:v4-flash')
    assert.equal(body.language_code, 'ta-IN')
    assert.equal(body.speaker, 'gokul_ta_narration')
    paces.push(body.pace)
    return failTts ? Response.json({}, { status: 429 }) : Response.json({ audios: [clip().toString('base64')] })
  })

  const turn = (body = clip(), suffix = '?language=Tamil&pace=gentle', contentType = 'audio/wav') =>
    realFetch(`${url}/turn${suffix}`, { method: 'POST', body, headers: { 'Content-Type': contentType } })
  const replay = (token: string) => realFetch(`${url}/replay`, {
    method: 'POST', body: JSON.stringify({ replay: token, pace: 'slow' }), headers: { 'Content-Type': 'application/json' },
  })

  delete process.env.SARVAM_API_KEY
  assert.deepEqual(await (await realFetch(url)).json(), { data: { available: false } })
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
})

import { interfaceKeys, interfaceLocales, interfaceText } from '../ui-messages.ts'
import { localClockLabel } from '../locale-format.ts'
import { photoColumns } from '../photo-content.ts'
import { agentDestination } from '../../src/agent-navigation.ts'
import { once } from 'node:events'
import express from 'express'
import assert from 'node:assert/strict'
import test from 'node:test'
import type { GoogleGenAI } from '@google/genai'
import { ApiError } from '../api-validation.ts'
import { createAgentRouter, runAgentTurn } from '../agent-api.ts'
import { agentConfig, geminiProvider, sarvamProvider, type AgentCall, type AgentProvider } from '../agent-provider.ts'
import type { AgentContext, AgentContextState } from '../agent-tools.ts'
import { apiErrors } from '../api.ts'

const signal = new AbortController().signal
const context: AgentContext = { role: 'caregiver', patientId: 'patient-id', userId: 'staff-id', language: 'English', now: new Date() }

test('configured Gemini uses native function calls and preserves the model response for tool results', async () => {
  const config = agentConfig({ AGENT_SYNTHETIC_DEMO: 'true', AGENT_PROVIDER: 'gemini', AGENT_MODEL: 'gemini-test-flash', GEMINI_API_KEY: 'server-fixture-key' })
  const requests: Record<string, any>[] = []
  const part = { functionCall: { name: 'read_schedule', args: { day: 'today' }, id: 'call-id' }, thoughtSignature: 'signature' }
  const provider = geminiProvider(config, key => {
    assert.equal(key, 'server-fixture-key')
    return { models: { async generateContent(request: Record<string, unknown>) {
      requests.push(request)
      return { candidates: [{ content: { role: 'model', parts: requests.length === 1 ? [part] : [{ text: 'Okay.' }] } }] }
    } } } as unknown as GoogleGenAI
  })
  const step = await provider.begin({ prompt: 'test', utterance: 'schedule', tools: [{ name: 'read_schedule', description: 'Read schedule', parametersJsonSchema: { type: 'object' } }], signal })
  assert.deepEqual(step.calls, [{ name: 'read_schedule', args: { day: 'today' } }])
  assert.equal((await step.followUp([{ status: 'success' }])).reply, 'Okay.')
  assert.equal(requests[0].model, 'gemini-test-flash')
  assert.equal(requests[0].config.automaticFunctionCalling.disable, true)
  assert.deepEqual(requests[1].contents[1].parts, [part])
  assert.deepEqual(requests[1].contents[2].parts[0].functionResponse, { id: 'call-id', name: 'read_schedule', response: { status: 'success' } })
  assert.deepEqual(requests[1].config.tools, requests[0].config.tools)
  assert.equal(requests[1].config.toolConfig.functionCallingConfig.mode, 'NONE')
})

test('missing keys, rejected provider credentials, quota responses and provider errors avoid secrets', async () => {
  const options = { prompt: '', utterance: '', tools: [], signal }
  const missing = agentConfig({ AGENT_SYNTHETIC_DEMO: 'true' })
  assert.match(missing.issue, /SARVAM_API_KEY/)
  assert.match(agentConfig({ AGENT_SYNTHETIC_DEMO: 'true', AGENT_PROVIDER: 'invalid' }).issue, /AGENT_PROVIDER/)
  await assert.rejects(geminiProvider(missing).begin(options), { status: 503 })
  for (const status of [401, 403, 429, 503]) {
    const provider = geminiProvider({ issue: '', key: 'fixture-secret', model: 'gemini-test' }, () => ({
      models: { async generateContent() { throw Object.assign(new Error('fixture-secret'), { status }) } },
    }) as unknown as GoogleGenAI)
    await assert.rejects(provider.begin(options), error => error instanceof ApiError &&
      error.status === ([401, 403].includes(status) ? 503 : status === 429 ? 429 : 502) &&
      !error.message.includes('fixture-secret') &&
      (status !== 401 && status !== 403 || /rejected its server key/i.test(error.message)))
  }
})

test('Sarvam conversational provider uses native tool calls and bounded conversation history', async () => {
  const config = agentConfig({
    AGENT_SYNTHETIC_DEMO: 'true', AGENT_PROVIDER: 'sarvam',
    AGENT_MODEL: 'sarvam-105b-conversations', SARVAM_API_KEY: 'server-fixture-key',
  })
  const requests: { body: Record<string, any>; headers: Headers }[] = []
  const provider = sarvamProvider(config, async (input, init) => {
    assert.equal(input, 'https://api.sarvam.ai/v1/chat/completions')
    requests.push({ body: JSON.parse(String(init?.body)), headers: new Headers(init?.headers) })
    return Response.json({ choices: [{ message: requests.length === 1 ? {
      content: null,
      tool_calls: [{ id: 'call-1', type: 'function', function: { name: 'read_schedule', arguments: '{"day":"today"}' } }],
    } : { content: 'Your next activity is at nine.' } }] })
  })
  const step = await provider.begin({
    prompt: 'Use natural Tamil, ask before writing.',
    utterance: 'enna next?',
    history: [{ role: 'user', content: 'Show my schedule.' }, { role: 'assistant', content: 'I can help with that.' }],
    tools: [{ name: 'read_schedule', description: 'Read schedule', parametersJsonSchema: { type: 'object' } }],
    signal,
  })
  assert.deepEqual(step.calls, [{ name: 'read_schedule', args: { day: 'today' } }])
  assert.equal(requests[0].headers.get('api-subscription-key'), 'server-fixture-key')
  assert(!JSON.stringify(requests[0].body).includes('server-fixture-key'))
  assert.deepEqual(requests[0].body.messages.slice(1, 3), [
    { role: 'user', content: 'Show my schedule.' }, { role: 'assistant', content: 'I can help with that.' },
  ])
  assert.equal(requests[0].body.tools[0].function.name, 'read_schedule')
  assert.equal(requests[0].body.tool_choice, 'auto')
  assert.equal((await step.followUp([{ status: 'success' }])).reply, 'Your next activity is at nine.')
  assert.equal(requests[1].body.tool_choice, 'none')
  assert.deepEqual(requests[1].body.messages.slice(-2), [
    { role: 'assistant', content: null, tool_calls: [{ id: 'call-1', type: 'function', function: { name: 'read_schedule', arguments: '{"day":"today"}' } }] },
    { role: 'tool', content: '{"status":"success"}', tool_call_id: 'call-1' },
  ])
})

test('Sarvam provider maps rejected credentials, quota and malformed tool responses to safe errors', async () => {
  const config = agentConfig({
    AGENT_SYNTHETIC_DEMO: 'true', AGENT_PROVIDER: 'sarvam', SARVAM_API_KEY: 'server-fixture-key',
  })
  const input = { prompt: 'test', utterance: 'hello', tools: [], signal }
  const busy = sarvamProvider(config, async () => new Response('private provider error', { status: 429 }))
  await assert.rejects(busy.begin(input), error => error instanceof ApiError &&
    error.status === 429 && !error.message.includes('private provider error'))
  for (const status of [401, 403]) {
    const rejected = sarvamProvider(config, async () => new Response('private provider error', { status }))
    await assert.rejects(rejected.begin(input), error => error instanceof ApiError &&
      error.status === 503 && /rejected its server key/i.test(error.message) && !error.message.includes('private provider error'))
  }
  const malformed = sarvamProvider(config, async () => Response.json({
    choices: [{ message: { tool_calls: [{ id: 'call', type: 'function', function: { name: 'read_schedule', arguments: '{' } }] } }],
  }))
  await assert.rejects(malformed.begin({ ...input, tools: [{ name: 'read_schedule', description: 'Read schedule', parametersJsonSchema: { type: 'object' } }] }),
    error => error instanceof ApiError && error.status === 502 && /invalid action/i.test(error.message))
})

test('speaker test requires a server key and returns generated audio without using the agent model', async t => {
  const realFetch = globalThis.fetch
  const environment = ['AGENT_SYNTHETIC_DEMO', 'AGENT_PROVIDER', 'GEMINI_API_KEY', 'SARVAM_API_KEY'] as const
  const previous = Object.fromEntries(environment.map(key => [key, process.env[key]]))
  t.after(() => {
    for (const key of environment) {
      const value = previous[key]
      if (value === undefined) delete process.env[key]
      else process.env[key] = value
    }
  })
  process.env.AGENT_SYNTHETIC_DEMO = 'true'
  process.env.AGENT_PROVIDER = 'gemini'
  process.env.GEMINI_API_KEY = 'fixture-ai-key'
  process.env.SARVAM_API_KEY = 'fixture-speech-key'

  const wav = Buffer.alloc(46)
  wav.write('RIFF', 0)
  wav.write('WAVE', 8)
  const app = express()
  app.use(express.json(), (_req, res, next) => {
    res.locals.user = { id: 'fixture-staff' }
    res.locals.patientId = '20000000-0000-4000-8000-000000000001'
    next()
  })
  app.use('/agent', createAgentRouter('caregiver'))
  app.use(apiErrors)
  const server = app.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const address = server.address()
  assert(address && typeof address !== 'string')
  const url = `http://127.0.0.1:${address.port}/agent/speaker-test`
  t.after(async () => {
    server.close()
    await once(server, 'close')
  })
  t.mock.method(globalThis, 'fetch', async (input, init) => {
    assert.equal(input, 'https://api.sarvam.ai/text-to-speech')
    assert.equal(new Headers(init?.headers).get('api-subscription-key'), 'fixture-speech-key')
    const body = JSON.parse(String(init?.body))
    assert.equal(body.language_code, 'ta-IN')
    assert.equal(body.text, 'நான் கேட்கிறேன். இப்போது பேசலாம். நிறுத்தச் சொல்லி இடைநிறுத்தலாம்.')
    return Response.json({ audios: [wav.toString('base64')] })
  })
  const request = () => realFetch(url, {
    method: 'POST', body: JSON.stringify({ language: 'Tamil' }),
    headers: { 'Content-Type': 'application/json' },
  })
  const result = await (await request()).json()
  assert.equal(result.data.audio.mimeType, 'audio/wav')
  assert.equal(result.data.audio.base64, wav.toString('base64'))

  delete process.env.SARVAM_API_KEY
  const missing = await request()
  assert.equal(missing.status, 503)
  assert.match((await missing.json()).error.message, /SARVAM_API_KEY/)
})

function planner(calls: AgentCall[] = [], reply = '', results?: unknown[]): AgentProvider {
  return { async begin() {
    return { calls, reply, async followUp(values) { results?.push(...values); return { calls: [], reply, followUp: this.followUp } } }
  } }
}

test('handles clarification, partial results and tool bounds without trusting model claims', async () => {
  const plain = await runAgentTurn(planner([], 'What time?'), context, {}, 'add tea', signal)
  assert.equal(plain.result.replyText, 'What time?')
  assert.equal(plain.result.interactionState, 'needs_clarification')
  const results: unknown[] = []
  const calls = [{ name: 'schedule_change', args: {} }, { name: 'invented_tool', args: {} }, { name: 'read_schedule', args: {} }]
  const executed: string[] = []
  const result = await runAgentTurn(planner(calls, 'All saved!', results), context, {}, 'synthetic', signal, async call => {
    executed.push(call.name)
    if (call.name === 'read_schedule') throw new ApiError(400, 'Invalid schedule date.')
    return { tool: call.name, status: 'success', message: 'Saved', rows: ['Fictional title'], changed: true }
  })

  assert.deepEqual(executed, ['schedule_change', 'read_schedule'])
  assert.equal(result.result.interactionState, 'error')
  assert.match(result.result.replyText, /1 of 3/)
  assert.deepEqual(results, [{ status: 'success' }, { status: 'failed' }, { status: 'failed' }])
  await assert.rejects(runAgentTurn(planner(Array(7).fill(calls[0])), context, {}, '', signal), { status: 400 })
})

test('uses natural model replies and carries recent turns for contextual follow-ups', async () => {
  const state: AgentContextState = {}
  const history: unknown[] = []
  const conversational: AgentProvider = { async begin(input) {
    history.push(input.history)
    return { calls: [], reply: input.history?.length ? 'Yes, we were talking about your daughter.' : 'I’m sorry you feel lonely. Would you like to see a family photograph?',
      async followUp() { return { calls: [], reply: '', followUp: this.followUp } } }
  } }
  const first = await runAgentTurn(conversational, { ...context, role: 'patient' }, state, 'I miss my daughter.', signal)
  assert.match(first.result.replyText, /lonely/)
  const second = await runAgentTurn(conversational, { ...context, role: 'patient' }, state, 'What is her name?', signal)
  assert.match(second.result.replyText, /don’t have that information/)
  assert.equal((history[1] as unknown[]).length, 2)
})

test('patient tool restrictions, stop and refusal are independent of the provider', async () => {
  const patient = { ...context, role: 'patient' as const }
  const state: AgentContextState = { lastStory: 'synthetic-story' }
  const forbidden = await runAgentTurn(planner([{ name: 'schedule_change', args: {} }]), patient, state, '', signal,
    async () => assert.fail('Patient write was executed'))
  assert.equal(forbidden.result.outcomes[0].status, 'failed')
  for (const utterance of ['Stop.', 'I don’t want this.', "I don't want this game."]) {
    const stopped = await runAgentTurn({ begin: () => assert.fail('Contacted provider for a stop') }, patient, state, utterance, signal)
    assert.equal(stopped.result.interactionState, 'cancelled')
    assert.deepEqual(stopped.result.navigationEvent, { kind: 'page', target: 'home' })
    assert.equal(state.lastStory, undefined)
  }
  const fallback = await runAgentTurn(planner([], 'An invented personal memory'), patient, {}, 'Who is my son?', signal)
  assert.doesNotMatch(fallback.result.replyText, /invented/)
  const location = await runAgentTurn(planner([], 'She is at home.'), patient, {}, 'Where is my daughter?', signal)
  assert.match(location.result.replyText, /don’t have that information/)
  assert.doesNotMatch(location.result.replyText, /at home/)
})

test('client navigation rejects arbitrary destinations and checks role and resource format', () => {
  assert.equal(agentDestination('caregiver', { kind: 'page', target: 'routines' }), '/caregiver/routines')
  assert.equal(agentDestination('patient', { kind: 'activity', target: 'pictures' }), '/patient/activities/pictures')
  assert.equal(agentDestination('patient', { kind: 'story', target: '60000000-0000-4000-8000-000000000001' }),
    '/patient/stories/60000000-0000-4000-8000-000000000001')
  assert.equal(agentDestination('caregiver', { kind: 'activity', target: 'pictures' }), undefined)
  for (const target of ['//example.com', 'family/../routines', 'routines', 'javascript:alert(1)']) {
    assert.equal(agentDestination('patient', { kind: 'page', target }), undefined)
    assert.equal(agentDestination('patient', { kind: 'story', target }), undefined)
  }
})

test('image storage rejects mismatched formats, unsafe media, and missing bytes', () => {
  assert.throws(() => photoColumns({ type: 'image/png', base64: 'aGVsbG8=' }), { status: 400 })
  assert.throws(() => photoColumns({ type: 'image/svg+xml', base64: 'PHN2Zz4=' }), { status: 400 })
  assert.throws(() => photoColumns({ type: 'image/webp', base64: '' }), { status: 400 })
  assert.deepEqual(photoColumns(null), { image_bytes: null, image_type: null, image_version: null })
})

test('shared interface keys are complete and unique for every authored locale', () => {
  assert.equal(new Set(interfaceKeys).size, interfaceKeys.length)
  for (const [language, values] of Object.entries(interfaceLocales)) {
    assert.equal(values.length, interfaceKeys.length, language)
    assert(values.every(value => value.trim().length > 0), language)
    assert.notEqual(interfaceText(language, 'Language changed.'), 'Language changed.', language)
    assert.notEqual(localClockLabel('09:30', language), '09:30', language)
    for (const key of [
      "Get today's patient update", 'The agent is temporarily unavailable.', 'Completed activities',
      'Routines marked complete', 'Routines not marked complete', 'Upcoming routines', 'Routine progress', 'Mark as done',
      'This test only checks microphone capture; agent voice also requires a server-side SARVAM_API_KEY.',
    ]) {
      assert.notEqual(interfaceText(language, key), key, `${language}: ${key}`)
    }
  }
  assert.equal(interfaceText('Tamil', 'Kavitha'), 'Kavitha')
})

test('patient family lookup routes remain inside the gallery', () => {
  const id = '30000000-0000-4000-8000-000000000001'
  assert.equal(agentDestination('patient', { kind: 'familyPerson', target: id }), '/patient/family?person=' + id)
  assert.equal(agentDestination('patient', { kind: 'familyPerson', target: '../caregiver' }), undefined)
  assert.equal(agentDestination('caregiver', { kind: 'familyPerson', target: id }), undefined)
})

test('language can change without approving or discarding a pending edit', async () => {
  const draft: NonNullable<AgentContextState['confirmation']> = {
    id: 'pending', summary: 'Keep this confirmation', expires: Date.now() + 60000,
    execute: async () => assert.fail('Language choice executed the pending edit'),
  }
  const state: AgentContextState = { confirmation: draft }
  const result = await runAgentTurn(planner([{ name: 'change_interface_language', args: { language: 'Tamil' } }]),
    context, state, 'என்னுடன் தமிழில் பேசுங்கள்', signal, async (_call, _context, active) => {
      active.event = { kind: 'language', target: 'Tamil' }
      return { tool: 'change_interface_language', status: 'success', message: 'Language changed.' }
    })
  assert.equal(state.confirmation, draft)
  assert.equal(result.result.interactionState, 'confirmation_required')
  assert.equal(result.result.navigationEvent?.target, 'Tamil')
  assert.equal(result.result.pendingConfirmation?.id, 'pending')
})

test('editor navigation permits only assigned-workspace route shapes', () => {
  const id = '20000000-0000-4000-8000-000000000001'
  assert.equal(agentDestination('caregiver', { kind: 'profileEditor', target: 'photo' }, id), '/caregiver/profile?patient=' + id + '&edit=photo')
  assert.equal(agentDestination('caregiver', { kind: 'scheduleEditor', target: 'reminders:' + id }, id), '/caregiver/reminders?patient=' + id + '&edit=' + id)
  assert.equal(agentDestination('patient', { kind: 'profileEditor', target: 'photo' }, id), undefined)
  assert.equal(agentDestination('caregiver', { kind: 'page', target: 'constructor' }), undefined)
  assert.equal(agentDestination('caregiver', { kind: 'scheduleEditor', target: 'reminders:../outside' }, id), undefined)
})

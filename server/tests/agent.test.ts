import { interfaceKeys, interfaceLocales, interfaceText } from '../ui-messages.ts'
import { localClockLabel } from '../locale-format.ts'
import { photoColumns } from '../photo-content.ts'
import { agentDestination } from '../../src/agent-navigation.ts'
import assert from 'node:assert/strict'
import test from 'node:test'
import type { GoogleGenAI } from '@google/genai'
import { ApiError } from '../api-validation.ts'
import { runAgentTurn } from '../agent-api.ts'
import { agentConfig, geminiProvider, type AgentCall, type AgentProvider } from '../agent-provider.ts'
import type { AgentContext, AgentContextState } from '../agent-tools.ts'

const signal = new AbortController().signal
const context: AgentContext = { role: 'caregiver', patientId: 'patient-id', userId: 'staff-id', language: 'English', now: new Date() }

test('configured Gemini uses native function calls and preserves the model response for tool results', async () => {
  const config = agentConfig({ AGENT_SYNTHETIC_DEMO: 'true', AGENT_MODEL: 'gemini-test-flash', GEMINI_API_KEY: 'server-fixture-key' })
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

test('missing key, invalid configuration, provider errors and quota responses avoid secrets', async () => {
  const options = { prompt: '', utterance: '', tools: [], signal }
  const missing = agentConfig({ AGENT_SYNTHETIC_DEMO: 'true' })
  assert.match(missing.issue, /GEMINI_API_KEY/)
  assert.match(agentConfig({ AGENT_SYNTHETIC_DEMO: 'true', AGENT_PROVIDER: 'invalid' }).issue, /AGENT_PROVIDER/)
  await assert.rejects(geminiProvider(missing).begin(options), { status: 503 })
  for (const status of [429, 503]) {
    const provider = geminiProvider({ issue: '', key: 'fixture-secret', model: 'gemini-test' }, () => ({
      models: { async generateContent() { throw Object.assign(new Error('fixture-secret'), { status }) } },
    }) as unknown as GoogleGenAI)
    await assert.rejects(provider.begin(options), error => error instanceof ApiError &&
      error.status === (status === 429 ? 429 : 502) && !error.message.includes('fixture-secret'))
  }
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

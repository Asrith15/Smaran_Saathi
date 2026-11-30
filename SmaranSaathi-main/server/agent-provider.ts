import { FunctionCallingConfigMode, GoogleGenAI, type Content, type FunctionDeclaration } from '@google/genai'
import { ApiError } from './api-validation.ts'

export type AgentCall = { name: string; args: unknown }
export type AgentTool = { name: string; description: string; parametersJsonSchema: Record<string, unknown> }
export type AgentHistoryMessage = { role: 'user' | 'assistant'; content: string }
export type AgentStep = { reply: string; calls: AgentCall[]; followUp: (results: Record<string, unknown>[]) => Promise<AgentStep> }
export type AgentProvider = {
  begin: (input: { prompt: string; utterance: string; tools: AgentTool[]; signal: AbortSignal; history?: AgentHistoryMessage[] }) => Promise<AgentStep>
}

export function agentConfig(env = process.env) {
  const enabled = env.AGENT_SYNTHETIC_DEMO === 'true'
  const provider = env.AGENT_PROVIDER?.trim() || 'sarvam'
  const model = env.AGENT_MODEL?.trim() || (provider === 'sarvam' ? 'sarvam-105b-conversations' : 'gemini-3.8-flash')
  const configuredKey = (provider === 'sarvam' ? env.SARVAM_API_KEY : env.GEMINI_API_KEY)?.trim()
  const key = configuredKey && /^[!-~]{1,512}$/.test(configuredKey) ? configuredKey : undefined
  const invalidModel = (provider === 'sarvam' && !['sarvam-105b', 'sarvam-105b-conversations'].includes(model)) ||
    (provider === 'gemini' && !/^gemini-[a-z0-9][a-z0-9.-]{0,79}$/.test(model)) ||
    !['sarvam', 'gemini'].includes(provider)
  const issue = !enabled ? 'Enable AGENT_SYNTHETIC_DEMO for fictional demo data.'
    : invalidModel ? 'Check the server AGENT_PROVIDER and AGENT_MODEL settings.'
      : !key ? `Set ${provider === 'sarvam' ? 'SARVAM_API_KEY' : 'GEMINI_API_KEY'} in the server environment and restart the API.` : ''
  return { issue, key, model, provider }
}

export function geminiProvider(
  config = agentConfig(),
  connect = (key: string) => new GoogleGenAI({ apiKey: key }),
): AgentProvider {
  return {
    async begin({ prompt, utterance, tools, signal, history = [] }) {
      if (config.issue || !config.key) throw new ApiError(503, config.issue || 'Set GEMINI_API_KEY on the server.')
      const client = connect(config.key)
      const contents: Content[] = [
        ...history.map(message => ({ role: message.role === 'assistant' ? 'model' as const : 'user' as const, parts: [{ text: message.content }] })),
        { role: 'user', parts: [{ text: utterance }] },
      ]
      async function generate(allowTools: boolean): Promise<AgentStep> {
        try {
          const response = await client.models.generateContent({
            model: config.model,
            contents: [...contents],
            config: {
              systemInstruction: prompt,
              abortSignal: signal,
              maxOutputTokens: 3000,
              tools: tools.length ? [{ functionDeclarations: tools satisfies FunctionDeclaration[] }] : undefined,
              toolConfig: !allowTools && tools.length ? { functionCallingConfig: { mode: FunctionCallingConfigMode.NONE } } : undefined,
              automaticFunctionCalling: { disable: true },
            },
          })
          const content = response.candidates?.[0]?.content
          const calls = content?.parts?.flatMap(part => part.functionCall ? [part.functionCall] : []) ?? []
          const reply = content?.parts?.filter(part => !part.thought).map(part => part.text ?? '').join('').trim().slice(0, 500) ?? ''
          return {
            reply, calls: calls.map(call => ({ name: call.name ?? '', args: call.args })),
            async followUp(results) {
              if (calls.length && content) {
                contents.push(content, { role: 'user', parts: calls.map((call, index) => ({
                  functionResponse: { id: call.id, name: call.name, response: results[index] ?? {} },
                })) })
              }
              return generate(false)
            },
          }
        } catch (error) {
          if (signal.aborted) throw signal.reason
          if (error instanceof ApiError) throw error
          const status = (error as { status?: number } | null)?.status
          if (status === 401 || status === 403) {
            throw new ApiError(503, 'The configured AI provider rejected its server key. Ask an administrator to check provider settings.')
          }
          if (status === 429) {
            throw new ApiError(429, 'The AI provider quota was reached. Ask an administrator to check provider billing.')
          }
          throw new ApiError(502, 'The AI service could not respond. You can retry or use the manual controls.')
        }
      }
      return generate(true)
    },
  }
}

type SarvamMessage = {
  role: 'system' | 'user' | 'assistant' | 'tool'
  content: string | null
  tool_calls?: { id: string; type: 'function'; function: { name: string; arguments: string } }[]
  tool_call_id?: string
}

export function sarvamProvider(config = agentConfig(), fetcher: typeof fetch = fetch): AgentProvider {
  return {
    async begin({ prompt, utterance, tools, signal, history = [] }) {
      if (config.issue || !config.key || config.provider !== 'sarvam') {
        throw new ApiError(503, config.issue || 'Check the server Sarvam agent configuration.')
      }
      const messages: SarvamMessage[] = [
        { role: 'system', content: prompt },
        ...history.map(message => ({ role: message.role, content: message.content })),
        { role: 'user', content: utterance },
      ]
      async function generate(allowTools: boolean): Promise<AgentStep> {
        try {
          const response = await fetcher('https://api.sarvam.ai/v1/chat/completions', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'api-subscription-key': config.key! },
            body: JSON.stringify({
              model: config.model, messages, temperature: 0.3, max_tokens: 500,
              ...(tools.length ? {
                tools: tools.map(tool => ({ type: 'function', function: {
                  name: tool.name, description: tool.description, parameters: tool.parametersJsonSchema,
                } })),
                tool_choice: allowTools ? 'auto' : 'none',
              } : {}),
            }),
            signal: AbortSignal.any([signal, AbortSignal.timeout(12_000)]),
            redirect: 'error',
          })
          if (!response.ok) {
            const status = response.status
            await response.body?.cancel()
            if (status === 401 || status === 403) {
              throw new ApiError(503, 'The configured AI provider rejected its server key. Ask an administrator to check provider settings.')
            }
            if (status === 429) {
              throw new ApiError(429, 'The AI provider quota was reached. Ask an administrator to check provider billing.')
            }
            throw new ApiError(502, 'The AI service could not respond. You can retry or use the manual controls.')
          }
          const result = await response.json() as {
            choices?: { message?: { content?: unknown; tool_calls?: SarvamMessage['tool_calls'] } }[]
          }
          const message = result.choices?.[0]?.message
          const rawCalls = message?.tool_calls ?? []
          if (rawCalls.length > 6 || rawCalls.some(call => !call.id || !call.function?.name || typeof call.function.arguments !== 'string')) {
            throw new ApiError(502, 'The AI service returned an invalid action. No change was made.')
          }
          const calls = rawCalls.map(call => {
            let args: unknown
            try { args = JSON.parse(call.function.arguments) } catch {
              throw new ApiError(502, 'The AI service returned an invalid action. No change was made.')
            }
            return { name: call.function.name, args }
          })
          const reply = typeof message?.content === 'string' ? message.content.trim().slice(0, 500) : ''
          return {
            reply, calls,
            async followUp(results) {
              if (rawCalls.length) {
                messages.push(
                  { role: 'assistant', content: reply || null, tool_calls: rawCalls },
                  ...rawCalls.map((call, index) => ({
                    role: 'tool' as const, content: JSON.stringify(results[index] ?? {}), tool_call_id: call.id,
                  })),
                )
              }
              return generate(false)
            },
          }
        } catch (error) {
          if (signal.aborted) throw signal.reason
          if (error instanceof ApiError) throw error
          const status = (error as { status?: number } | null)?.status
          throw new ApiError(status === 429 ? 429 : 502, status === 429
            ? 'The AI service is busy or has reached its quota. Try again later.'
            : 'The AI service could not respond. You can retry or use the manual controls.')
        }
      }
      return generate(true)
    },
  }
}

export function configuredAgentProvider(config = agentConfig()): AgentProvider {
  return config.provider === 'sarvam' ? sarvamProvider(config) : geminiProvider(config)
}

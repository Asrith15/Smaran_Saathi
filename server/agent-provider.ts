import { FunctionCallingConfigMode, GoogleGenAI, type Content, type FunctionDeclaration } from '@google/genai'
import { ApiError } from './api-validation.ts'

export type AgentCall = { name: string; args: unknown }
export type AgentTool = { name: string; description: string; parametersJsonSchema: Record<string, unknown> }
export type AgentStep = { reply: string; calls: AgentCall[]; followUp: (results: Record<string, unknown>[]) => Promise<AgentStep> }
export type AgentProvider = {
  begin: (input: { prompt: string; utterance: string; tools: AgentTool[]; signal: AbortSignal }) => Promise<AgentStep>
}

export function agentConfig(env = process.env) {
  const enabled = env.AGENT_SYNTHETIC_DEMO === 'true'
  const provider = env.AGENT_PROVIDER?.trim() || 'gemini'
  const model = env.AGENT_MODEL?.trim() || 'gemini-3.8-flash'
  const key = env.GEMINI_API_KEY?.trim()
  const issue = !enabled ? 'Enable AGENT_SYNTHETIC_DEMO for fictional demo data.'
    : provider !== 'gemini' || !/^gemini-[a-z0-9][a-z0-9.-]{0,79}$/.test(model)
      ? 'Check the server AGENT_PROVIDER and AGENT_MODEL settings.'
      : !key ? 'Set GEMINI_API_KEY in the server environment and restart the API.' : ''
  return { issue, key, model }
}

export function geminiProvider(
  config = agentConfig(),
  connect = (key: string) => new GoogleGenAI({ apiKey: key }),
): AgentProvider {
  return {
    async begin({ prompt, utterance, tools, signal }) {
      if (config.issue || !config.key) throw new ApiError(503, config.issue || 'Set GEMINI_API_KEY on the server.')
      const client = connect(config.key)
      const contents: Content[] = [{ role: 'user', parts: [{ text: utterance }] }]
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
              // This single summary step has no tools. The backend renders actual outcomes.
              return generate(false)
            },
          }
        } catch (error) {
          if (signal.aborted) throw signal.reason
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

import type { AgentContextState } from './agent-tools.ts'

type Session = AgentContextState & { expires: number; active?: AbortController }
const sessions = new Map<string, Session>()
const ttl = 15 * 60_000

function prune(now: number) {
  for (const [key, state] of sessions) if (state.expires <= now && !state.active) sessions.delete(key)
}

const cleanup = setInterval(() => prune(Date.now()), 15_000)
cleanup.unref()

export function agentSession(key: string) {
  const now = Date.now()
  prune(now)
  const prior = sessions.get(key)
  if (prior) {
    prior.expires = now + ttl
    return prior
  }
  if (sessions.size >= 500) return
  const session: Session = { expires: now + ttl }
  sessions.set(key, session)
  return session
}

export function clearAgentSession(prefix: string) {
  for (const [key, state] of sessions) {
    if (key !== prefix && !key.startsWith(prefix + ':')) continue
    state.active?.abort()
    sessions.delete(key)
  }
}

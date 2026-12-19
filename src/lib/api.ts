import type { GameAction, GameState, Player } from '../../shared/game'

export interface Snapshot {
  matchId: string
  game: GameState
  players: Record<Player, { name: string; connected: boolean } | null>
  rematch: Player[]
}
export interface Session {
  accountId?: string
  code: string
  token: string
  player: Player
  snapshot: Snapshot
}

export function subscribeRoom(session: Session, onSnapshot: (snapshot: Snapshot) => void, onConnection: (connected: boolean) => void, onError: (message: string) => void) {
  const controller = new AbortController()
  let retry: ReturnType<typeof setTimeout> | undefined
  async function connect() {
    try {
      const response = await fetch(apiUrl(`/rooms/${session.code}/events`), {
        headers: { Authorization: `Bearer ${session.token}` }, signal: controller.signal,
      })
      if (!response.ok || !response.body) throw new ApiError(response.status, 'This room is unavailable. Reopen it from Account or join again.')
      onConnection(true)
      const reader = response.body.getReader()
      const decoder = new TextDecoder()
      let buffer = ''
      try {
        while (!controller.signal.aborted) {
          const chunk = await reader.read()
          if (chunk.done) break
          buffer += decoder.decode(chunk.value, { stream: true })
          let boundary: number
          while ((boundary = buffer.indexOf('\n\n')) >= 0) {
            const event = buffer.slice(0, boundary)
            buffer = buffer.slice(boundary + 2)
            const data = event.split('\n').find(line => line.startsWith('data: '))
            if (data) onSnapshot(JSON.parse(data.slice(6)) as Snapshot)
          }
        }
      } finally { await reader.cancel(); reader.releaseLock() }
    } catch (error) {
      if (controller.signal.aborted) return
      if (error instanceof ApiError && error.status < 500) { onConnection(false); onError(error.message); return }
      onError(error instanceof Error ? error.message : 'Live connection failed. Reconnecting.')
    }
    if (!controller.signal.aborted) { onConnection(false); retry = setTimeout(() => void connect(), 2000) }
  }
  void connect()
  return () => { controller.abort(); clearTimeout(retry) }
}

// The extracted archive can be tested with the local game server without writing to production.
const localPreview = import.meta.env.VITE_PLATFORM === 'crazygames-basic' && ['localhost','127.0.0.1'].includes(location.hostname)
const apiOrigin = localPreview ? '' : (import.meta.env.VITE_API_URL || '').replace(/\/$/, '')
export const apiUrl = (path: string) => `${apiOrigin}/api${path}`

export class ApiError extends Error {
  status: number
  constructor(status: number, message: string) { super(message); this.status = status }
}

export async function request<T>(path: string, body: unknown, token?: string): Promise<T> {
  const controller = new AbortController()
  const timeout = window.setTimeout(() => controller.abort(), 10000)
  try {
    const response = await fetch(apiUrl(path), {
      method: body === undefined ? 'GET' : 'POST',
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: controller.signal,
    })
    const data = await response.json().catch(() => null)
    if (!response.ok) throw new ApiError(response.status, data?.error || 'The game server is unavailable. Please try again.')
    return data as T
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') throw new Error('The connection timed out. Please try again.')
    throw error
  } finally {
    window.clearTimeout(timeout)
  }
}

export async function sendAction(session: Session, action: GameAction, revision: number, matchId: string) {
  const body = { action, revision, matchId, requestId: crypto.randomUUID() }
  try { return await request<Snapshot>(`/rooms/${session.code}/action`, body, session.token) }
  catch (error) {
    // A timeout/network failure can happen after commit. Retry the same command once.
    if (error instanceof ApiError) throw error
    return request<Snapshot>(`/rooms/${session.code}/action`, body, session.token)
  }
}

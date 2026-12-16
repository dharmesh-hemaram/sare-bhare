import { createClient } from '@supabase/supabase-js'
import { ApiError, request } from './api'

export interface Account { id: string; name: string }
export interface AccountSession { account: Account; token: string; provider?: 'guest' | 'supabase' | 'crazygames' }
export const isSignInCallback = new URLSearchParams(location.search).has('code') || new URLSearchParams(location.hash.slice(1)).has('error_description')
const ACCOUNT_KEY = 'sare-bhare.account.v1'
let current: AccountSession | null = null
export const supabase = import.meta.env.VITE_SUPABASE_URL && import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY
  ? createClient(import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY, {
    auth: { flowType: 'pkce', detectSessionInUrl: true },
  }) : null

export function readAccount(): AccountSession | null {
  if (current) return current
  const raw = localStorage.getItem(ACCOUNT_KEY)
  if (!raw) return null
  const value: unknown = JSON.parse(raw)
  if (!value || typeof value !== 'object' || !('token' in value) || typeof value.token !== 'string' ||
    !/^[a-f0-9]{48}$/.test(value.token) || !('account' in value) || !value.account || typeof value.account !== 'object' ||
    !('id' in value.account) || typeof value.account.id !== 'string' ||
    !('name' in value.account) || typeof value.account.name !== 'string') {
    throw new Error('Saved player session is invalid. Open Account to sign in again.')
  }
  const provider = 'provider' in value && (value.provider === 'guest' || value.provider === 'supabase' || value.provider === 'crazygames') ? value.provider : undefined
  current = { token: value.token, account: { id: value.account.id, name: value.account.name }, provider }
  return current
}
/** Keep an open Account popup in sync when a magic link signs in through another tab. */
export function subscribeAccount(listener: (session: AccountSession | null) => void) {
  const changed = (event: StorageEvent) => {
    if (event.key !== ACCOUNT_KEY && event.key !== null) return
    current = null
    try { listener(readAccount()) } catch { listener(null) }
  }
  window.addEventListener('storage', changed)
  return () => window.removeEventListener('storage', changed)
}
export function saveAccount(session: AccountSession): AccountSession {
  current = session
  try { localStorage.setItem(ACCOUNT_KEY, JSON.stringify(session)) }
  catch { throw new Error('Player signed in, but this browser cannot save the session. Keep this page open.') }
  return session
}
export function forgetAccount() { current = null; localStorage.removeItem(ACCOUNT_KEY) }
export async function ensureAccount(name: string): Promise<AccountSession> {
  const saved = readAccount()
  if (saved) {
    const account = await request<Account>('/me', undefined, saved.token)
    return saveAccount({ ...saved, account })
  }
  return saveAccount({ ...await request<AccountSession>('/auth/guest', { name }), provider: 'guest' })
}
export async function exchangeIdentity(provider: 'supabase' | 'crazygames', token: string) {
  return saveAccount({ ...await request<AccountSession>('/auth/exchange', { provider, token }), provider })
}
export async function restoreAccount(): Promise<AccountSession | null> {
  if (supabase && import.meta.env.VITE_PLATFORM !== 'crazygames') {
    const initialized = await supabase.auth.initialize()
    if (isSignInCallback && initialized.error) throw new Error('This sign-in link has expired or belongs to another browser. Request a new link here and open it in this browser.')
    const { data, error } = await supabase.auth.getSession()
    if (error) throw error
    if (data.session) {
      const user = data.session.user
      const hasName = [user.user_metadata?.full_name, user.user_metadata?.name].some(value => typeof value === 'string' && value.trim())
      // Initialize email-only profiles through Supabase; the API still verifies all identity data.
      if (!hasName && user.email && user.app_metadata.provider === 'email') {
        const name = [...user.email.split('@')[0]].filter(char => char.charCodeAt(0) >= 32 && char.charCodeAt(0) !== 127).join('').trim().slice(0, 24) || 'Player'
        const { error } = await supabase.auth.updateUser({ data: { name } })
        if (error) throw error
      }
      return exchangeIdentity('supabase', data.session.access_token)
    }
    if (isSignInCallback) throw new Error('This sign-in link could not be completed. Request a new link here and open it in this browser.')
  }
  const saved = readAccount()
  if (!saved) return null
  try { return saveAccount({ ...saved, account: await request<Account>('/me', undefined, saved.token) }) }
  catch (error) {
    if (error instanceof ApiError && error.status === 401) forgetAccount()
    throw error
  }
}

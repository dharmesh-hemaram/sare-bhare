import { useEffect, useState } from 'react'
import { ensureAccount, forgetAccount, supabase, type AccountSession } from '../lib/accounts'
import { request, type Snapshot } from '../lib/api'
import { crazyGamesAccount, initializePlatform, isCrazyGames } from '../lib/platform'
import './AccountPanel.css'

interface Props {
  account: AccountSession | null
  onAccount: (session: AccountSession | null) => void
  onResume: (code: string) => void
}
export function AccountPanel({ account, onAccount, onResume }: Props) {
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [email, setEmail] = useState('')
  const [emailSent, setEmailSent] = useState(false)
  const [rooms, setRooms] = useState<{ code: string; snapshot: Snapshot }[] | null>(null)
  const [page, setPage] = useState(0)
  useEffect(() => { setRooms(null); setPage(0) }, [account?.account.id])
  const signedIn = account?.provider === 'supabase' || account?.provider === 'crazygames'
  async function run(operation: () => Promise<void>) {
    setBusy(true); setError(''); setMessage('')
    try { await operation() } catch (error) { setError(error instanceof Error ? error.message : 'Account request failed.') }
    finally { setBusy(false) }
  }
  return <section className="account-panel">
    {signedIn ? <>
      <p className="account-name">{account.account.name}</p>
      <p className="account-caption">You’re signed in.</p>
      <fieldset disabled={busy}>
        <button className="button primary" onClick={() => void run(async () => {
          const session = await ensureAccount(account.account.name); onAccount(session)
          setRooms(await request('/me/rooms', undefined, session.token)); setPage(0)
        })}>Find my rooms</button>
        {rooms?.slice(page * 2, page * 2 + 2).map(room => <button key={room.code} className="button secondary" onClick={() => onResume(room.code)}>Resume {room.code} · {room.snapshot.game.variant}</button>)}
        {rooms?.length === 0 && <p role="status">No saved rooms yet. Start an online game to create one.</p>}
        {rooms && rooms.length > 2 && <div className="account-pagination"><button className="text-button" disabled={page === 0} onClick={() => setPage(page - 1)}>Previous rooms</button><span>{page + 1} / {Math.ceil(rooms.length / 2)}</span><button className="text-button" disabled={(page + 1) * 2 >= rooms.length} onClick={() => setPage(page + 1)}>Next rooms</button></div>}
        {!isCrazyGames && <button className="button secondary" onClick={() => void run(async () => {
          await request('/auth/logout', {}, account.token)
          if (supabase) { const { error } = await supabase.auth.signOut(); if (error) throw error }
          forgetAccount(); onAccount(null); setRooms(null); setEmail(''); setEmailSent(false); setMessage('Signed out.')
        })}>Sign out</button>}
      </fieldset>
    </> : <>
      <p>Sign in to save your games and return on another device.</p>
      <fieldset disabled={busy}>
        {!isCrazyGames ? <form onSubmit={event => { event.preventDefault(); void run(async () => {
          if (!supabase) throw new Error('Email sign-in is not configured yet. Guest play is available.')
          const { error } = await supabase.auth.signInWithOtp({ email, options: { emailRedirectTo: `${location.origin}${import.meta.env.BASE_URL}` } })
          if (error) throw error
          setEmailSent(true); setMessage('Check your email and open the sign-in link in this browser. You can close this window while you wait.')
        }) }}>
          <label>Email<input type="email" autoComplete="email" value={email} onChange={event => { setEmail(event.target.value); setEmailSent(false) }} required /></label>
          <button className="button primary" type="submit">{emailSent ? 'Send another link' : 'Send sign-in link'}</button>
        </form> : import.meta.env.VITE_CRAZYGAMES_ACCOUNTS === 'true' && <button className="button primary" onClick={() => void run(async () => {
          const sdk = await initializePlatform()
          if (!sdk || !await sdk.user.isUserAccountAvailable()) throw new Error('CrazyGames accounts are unavailable here.')
          await sdk.user.showAuthPrompt()
          const session = await crazyGamesAccount()
          if (!session) throw new Error('CrazyGames sign-in was not completed.')
          onAccount(session)
        })}>Sign in with CrazyGames</button>}
      </fieldset>
    </>}
    {error && <p className="form-error" role="alert">{error}</p>}
    {!signedIn && error && <button className="text-button" onClick={() => { forgetAccount(); onAccount(null); setError(''); setMessage('Saved device session cleared.') }}>Clear saved device session</button>}
    {message && <p role="status">{message}</p>}
  </section>
}

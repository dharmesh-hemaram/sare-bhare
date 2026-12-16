import { useState } from 'react'
import { ensureAccount, type AccountSession } from '../lib/accounts'
import { request } from '../lib/api'
import { approvePlatformLink } from '../lib/platform'
import './AccountPanel.css'
interface Props { name: string; account: AccountSession | null; onAccount: (session: AccountSession) => void }
interface LinkStatus { destination: { id: string; name: string } | null; consumed: boolean; expiresAt: number }
export function SettingsPanel({ name, account, onAccount }: Props) {
  const [view, setView] = useState<'menu' | 'source' | 'destination'>('menu')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [code, setCode] = useState('')
  const [link, setLink] = useState<{ id: string; code: string } | null>(null)
  const [status, setStatus] = useState<LinkStatus | null>(null)
  async function current() { const session = await ensureAccount(name); onAccount(session); return session }
  async function run(operation: () => Promise<void>) {
    setBusy(true); setError(''); setMessage('')
    try { await operation() } catch (error) { setError(error instanceof Error ? error.message : 'Settings request failed.') }
    finally { setBusy(false) }
  }
  function back() { setView('menu'); setMessage(''); setError('') }
  return <section className="account-panel settings-panel">
    <fieldset disabled={busy}>
      {view === 'menu' ? <>
        <p>Connect your player across devices and platforms.</p>
        {account && <p className="account-id">Player ID: {account.account.id}</p>}
        <button className="button secondary" onClick={() => void run(async () => {
          if (!await approvePlatformLink()) { setMessage('Linking cancelled.'); return }
          const session = await current(); setLink(await request('/links', {}, session.token)); setStatus(null); setView('source')
        })}>Create linking code</button>
        <button className="button secondary" onClick={() => { setView('destination'); setMessage(''); setError('') }}>Enter linking code</button>
      </> : <>
        <button className="text-button settings-back" onClick={back}>← Back to settings</button>
        {view === 'source' && link && <>
          <p className="link-help">On the other device, open Settings and enter this code.</p>
          <p className="link-code"><strong>{link.code}</strong><small>Valid for five minutes</small></p>
          <button className="button secondary" onClick={() => void run(async () => { const session = await current(); setStatus(await request(`/links/${link.id}`, undefined, session.token)) })}>Check destination</button>
          {status?.destination && !status.consumed && <button className="button primary" onClick={() => void run(async () => {
            const session = await current(); await request(`/links/${link.id}/confirm`, {}, session.token); setLink(null); setStatus(null); setView('menu'); setMessage('Linked. Open Account on the other device to find your rooms after sign-in.')
          })}>Confirm {status.destination.name} ({status.destination.id.slice(0, 8)})</button>}
          {status && !status.destination && <p role="status">Waiting for the other device.</p>}
        </>}
        {view === 'destination' && !message && <form onSubmit={event => { event.preventDefault(); void run(async () => {
          if (!await approvePlatformLink()) { setMessage('Linking cancelled.'); return }
          const session = await current(); await request('/links/claim', { code: code.trim().toUpperCase() }, session.token); setMessage('Request sent. Confirm it on the source device.')
        }) }}>
          <p>Use a fresh account. Existing match histories cannot be merged.</p>
          <label>Code from the source device<input value={code} onChange={event => setCode(event.target.value)} autoComplete="off" maxLength={12} required /></label>
          <button className="button primary" type="submit">Request link</button>
        </form>}
      </>}
    </fieldset>
    {error && <p className="form-error" role="alert">{error}</p>}
    {message && <p role="status">{message}</p>}
  </section>
}

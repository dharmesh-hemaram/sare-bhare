import { lazy, Suspense, useCallback, useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react'
import { VARIANTS, getVariant, applyAction, captureTargets, getPhase, initialGame, legalDestinations, otherPlayer, pieceCount, type GameAction, type GameState, type Player, type VariantId } from '../shared/game'
import { ApiError, request, sendAction, subscribeRoom, type Session, type Snapshot } from './lib/api'
import { ensureAccount, isSignInCallback, readAccount, restoreAccount, subscribeAccount, type AccountSession } from './lib/accounts'
import { crazyGamesAccount, initializePlatform, inviteLink, isCrazyGames } from './lib/platform'
import { AccountPanel } from './Components/AccountPanel'
import { SettingsPanel } from './Components/SettingsPanel'
import { SKINS, COIN_STYLES, type CoinStyle, type SkinId } from './lib/skins'
import { useGameAudio } from './lib/useGameAudio'
import { GameSetup } from './Components/GameSetup'
import './App.css'
import './flow.css'
import './viewport.css'
import './water.css'
import './terrain.css'
import './landscape.css'
import './pieces.css'
const TerrainBoard = lazy(() => import('./Components/TerrainBoard'))
import { CoinArt } from './Components/CoinArt'

type Dialog = 'rules' | 'styles' | 'online' | 'new' | 'resign' | 'history' | 'room' | 'account' | 'settings' | 'names' | null
type Connection = 'connecting' | 'connected' | 'disconnected'
const LOCAL_KEY = 'sare-bhare.local.v2'
const SESSION_KEY = 'sare-bhare.room.v1'
const STYLE_KEY = 'sare-bhare.style.v1'
const PROFILE_KEY = 'sare-bhare.guest.v1'
function readProfile(): string | null {
  try { const value = JSON.parse(localStorage.getItem(PROFILE_KEY) || 'null'); return typeof value?.name === 'string' ? value.name : null } catch { return null }
}
const PLAYERS: Player[] = ['P1', 'P2']

function isGameState(value: unknown): value is GameState {
  if (!value || typeof value !== 'object') return false
  const game = value as GameState
  if (!VARIANTS.some(v => v.id === game.variant)) return false
  const rules = getVariant(game)
  if (!Array.isArray(game.board) || game.board.length !== rules.points.length ||
    !game.board.every(p => p === null || PLAYERS.includes(p)) ||
    !Array.isArray(game.stoneIds) || game.stoneIds.length !== rules.points.length ||
    !game.stoneIds.every((id, at) => game.board[at] === null ? id === null :
      typeof id === 'string' && /^P[12]-(?:[1-9]|1[0-2])$/.test(id) && id.startsWith(`${game.board[at]}-`)) ||
    new Set(game.stoneIds.filter(id => id !== null)).size !== game.stoneIds.filter(id => id !== null).length ||
    !PLAYERS.includes(game.turn) || !game.placed || typeof game.placed !== 'object' ||
    !PLAYERS.every(p => Number.isInteger(game.placed[p]) && game.placed[p] >= 0 && game.placed[p] <= rules.stones && pieceCount(game, p) <= game.placed[p]) ||
    !Array.isArray(game.history) || !game.history.every((move, index) => move && typeof move === 'object' &&
      move.id === index + 1 && PLAYERS.includes(move.player) && typeof move.text === 'string' &&
      ['place', 'move', 'capture', 'resign', 'skip'].includes(move.kind)) ||
    !Array.isArray(game.mill) || !game.mill.every(at => Number.isInteger(at) && at >= 0 && at < rules.points.length) ||
    typeof game.capturePending !== 'boolean' || typeof game.draw !== 'boolean' ||
    !(game.winner === null || PLAYERS.includes(game.winner)) ||
    !(game.result === null || typeof game.result === 'string') ||
    !Number.isInteger(game.revision) || game.revision < 0 ||
    !Number.isInteger(game.quietTurns) || game.quietTurns < 0 ||
    !game.positions || typeof game.positions !== 'object' || Array.isArray(game.positions) ||
    !Object.values(game.positions).every(count => Number.isInteger(count) && count >= 0)) return false
  return true
}

function readLocal(): { game: GameState; names: Record<Player, string>; started: boolean } {
  const fallback = { game: initialGame(), names: { P1: 'Player one', P2: 'Player two' }, started: false }
  try {
    const saved = JSON.parse(localStorage.getItem(LOCAL_KEY) || 'null')
    const game = saved?.game as GameState | undefined
    if (isGameState(game) && typeof saved.names?.P1 === 'string' && typeof saved.names?.P2 === 'string') return { game, names: saved.names, started: saved.started === true || game.history.length > 0 }
  } catch { /* A fresh game is safe when storage is unavailable or outdated. */ }
  return fallback
}

function readRoom(): Session | null {
  try {
    const saved = JSON.parse(sessionStorage.getItem(SESSION_KEY) || 'null') as Session | null
    const code = new URLSearchParams(location.hash.slice(1)).get('room')
    const validSeat = (seat: Snapshot['players'][Player]) => seat !== null && typeof seat === 'object' &&
      typeof seat.name === 'string' && typeof seat.connected === 'boolean'
    return saved && /^[A-Z2-9]{6}$/.test(saved.code) && /^[a-f0-9]{48}$/.test(saved.token) &&
      PLAYERS.includes(saved.player) && isGameState(saved.snapshot?.game) &&
      validSeat(saved.snapshot.players?.P1) && (saved.snapshot.players?.P2 === null || validSeat(saved.snapshot.players?.P2)) &&
      Array.isArray(saved.snapshot.rematch) && saved.snapshot.rematch.every(player => PLAYERS.includes(player)) &&
      (!code || saved.code === code) ? saved : null
  } catch { return null }
}

function Icon({ name, size = 18 }: { name: 'help' | 'sound' | 'mute' | 'arrow' | 'close' | 'style' | 'copy' | 'refresh' | 'globe' | 'users'; size?: number }) {
  const paths = {
    help: <><circle cx="12" cy="12" r="9" /><path d="M9.5 9a2.5 2.5 0 0 1 5 .3c0 1.8-2.5 2-2.5 3.7M12 16.5h.01" /></>,
    sound: <><path d="m11 5-6 4H2v6h3l6 4V5ZM15 8c2 2 2 6 0 8M18 5c4 4 4 10 0 14" /></>,
    mute: <><path d="m11 5-6 4H2v6h3l6 4V5ZM16 9l6 6m0-6-6 6" /></>,
    arrow: <path d="M4 12h16m-6-6 6 6-6 6" />,
    close: <path d="m6 6 12 12M18 6 6 18" />,
    style: <><path d="m12 3 9 5-9 5-9-5 9-5ZM3 12l9 5 9-5M3 16l9 5 9-5" /></>,
    copy: <><rect x="8" y="8" width="12" height="13" rx="2" /><path d="M16 8V3H3v13h5" /></>,
    refresh: <><path d="M20 8a8 8 0 1 0 0 8M20 3v5h-5" /></>,
    globe: <><circle cx="12" cy="12" r="9" /><ellipse cx="12" cy="12" rx="4" ry="9" /><path d="M3 12h18" /></>,
    users: <><circle cx="9" cy="8" r="3" /><path d="M3 21v-3a6 6 0 0 1 12 0v3M16 5a3 3 0 0 1 0 6M18 15a5 5 0 0 1 3 5" /></>,
  }
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>
}

function Modal({ title, children, close, locked = false }: { title: string; children: ReactNode; close: () => void; locked?: boolean }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null
    const container = ref.current
    const first = container?.querySelector<HTMLElement>('input:not(:disabled), select:not(:disabled), button:not(:disabled)')
    if (first) first.focus()
    else container?.focus()
    const handle = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') { event.preventDefault(); close() }
      if (event.key !== 'Tab') return
      const items = container?.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), select:not(:disabled), a[href], [tabindex="0"]')
      if (!items?.length) { event.preventDefault(); container?.focus(); return }
      if (event.shiftKey && document.activeElement === items[0]) { event.preventDefault(); items[items.length - 1].focus() }
      else if (!event.shiftKey && document.activeElement === items[items.length - 1]) { event.preventDefault(); items[0].focus() }
    }
    document.addEventListener('keydown', handle)
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.removeEventListener('keydown', handle); document.body.style.overflow = previousOverflow; previous?.focus() }
  }, [close])
  return <div className="modal-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) close() }}>
    <div className="modal" role="dialog" tabIndex={-1} aria-modal="true" aria-labelledby="dialog-title" ref={ref}>
      <div className="modal-header"><h2 className="modal-title" id="dialog-title">{title}</h2><button className="icon-button" onClick={close} disabled={locked} aria-label="Close dialog"><Icon name="close" /></button></div>
      {children}
    </div>
  </div>
}

function BoardStones({ game, selected, scope, coinStyle }: { game: GameState; selected: number | null; scope: string; coinStyle: CoinStyle }) {
  const POINTS = getVariant(game).points
  type Ghost = { key: string; point: number; player: Player }
  const [ghosts, setGhosts] = useState<Ghost[]>([])
  const previous = useRef({ game, scope })
  const timers = useRef(new Map<string, number>())

  useEffect(() => {
    const before = previous.current
    previous.current = { game, scope }
    if (before.game === game && before.scope === scope) return
    if (before.scope !== scope || game.revision < before.game.revision ||
      game.variant !== before.game.variant || (game.history.length === 0 && before.game.history.length > 0)) {
      for (const timer of timers.current.values()) window.clearTimeout(timer)
      timers.current.clear()
      setGhosts([])
      return
    }
    const remaining = new Set(game.stoneIds)
    const captured = POINTS.flatMap(point => {
      const id = before.game.stoneIds[point.id]
      const player = before.game.board[point.id]
      return id && player && !remaining.has(id)
        ? [{ key: `capture-${id}-${game.revision}`, point: point.id, player }]
        : []
    })
    if (!captured.length) return
    setGhosts(current => [...current, ...captured])
    for (const ghost of captured) {
      const timer = window.setTimeout(() => {
        timers.current.delete(ghost.key)
        setGhosts(current => current.filter(item => item.key !== ghost.key))
      }, 450)
      timers.current.set(ghost.key, timer)
    }
  }, [game, scope, POINTS])

  useEffect(() => {
    const pending = timers.current
    return () => { for (const timer of pending.values()) window.clearTimeout(timer); pending.clear() }
  }, [])

  return <>
    {POINTS.filter(point => game.board[point.id]).map(point => <div key={game.stoneIds[point.id] || `fallback-${point.id}`} className={`board-stone ${selected === point.id ? 'selected' : ''} ${game.mill.includes(point.id) ? 'in-mill' : ''}`} data-player={game.board[point.id]} style={{ left: `${point.x}%`, top: `${point.y}%` }} aria-hidden="true"><span className="stone-inner" /><CoinArt kind={coinStyle} /></div>)}
    {ghosts.map(ghost => <div key={ghost.key} className="board-stone capture-ghost" data-player={ghost.player} style={{ left: `${POINTS[ghost.point].x}%`, top: `${POINTS[ghost.point].y}%` }} aria-hidden="true"><span className="stone-inner" /><CoinArt kind={coinStyle} /></div>)}
  </>
}

function currentPath(x1: number, y1: number, x2: number, y2: number) {
  const length = Math.hypot(x2 - x1, y2 - y1)
  const steps = Math.max(8, Math.ceil(length / 1.2))
  return Array.from({ length: steps + 1 }, (_, i) => {
    const t = i / steps
    const wave = Math.sin(t * length * 2) * .22 * Math.sin(Math.PI * t)
    const x = x1 + (x2 - x1) * t - (y2 - y1) / length * wave
    const y = y1 + (y2 - y1) * t + (x2 - x1) / length * wave
    return `${i ? 'L' : 'M'}${x.toFixed(2)},${y.toFixed(2)}`
  }).join(' ')
}

function App() {
  const [saved] = useState(readLocal)
  const [profile, setProfile] = useState<string | null>(readProfile)
  const [helpPage, setHelpPage] = useState(0)
  const [historyPage, setHistoryPage] = useState(0)
  const [themePage, setThemePage] = useState(0)
  const [styleTab, setStyleTab] = useState<'board' | 'coins'>('board')
  const [coinPage, setCoinPage] = useState(0)
  const [coinStyle, setCoinStyle] = useState<CoinStyle>(() => {
    try { return COIN_STYLES.find(style => style.id === localStorage.getItem('sare-bhare.coins.v1'))?.id ?? 'classic' } catch { return 'classic' }
  })
  useEffect(() => { try { localStorage.setItem('sare-bhare.coins.v1', coinStyle) } catch { /* Cosmetic preferences are optional. */ } }, [coinStyle])
  const [local, setLocal] = useState(saved.game)
  const [localNames, setLocalNames] = useState(saved.names)
  const [localStarted, setLocalStarted] = useState(saved.started)
  const [showSetup, setShowSetup] = useState(() => !readRoom() && !location.hash.includes('room=') && !saved.started)
  const [setupMode, setSetupMode] = useState<'local' | 'online'>('local')
  const [session, setSession] = useState<Session | null>(readRoom)
  const [snapshot, setSnapshot] = useState<Snapshot | null>(() => readRoom()?.snapshot ?? null)
  const [mode, setMode] = useState<'local' | 'online'>(() => readRoom() ? 'online' : 'local')
  const [dialog, setDialog] = useState<Dialog>(() => location.hash.includes('room=') && !readRoom() ? 'online' : null)
  const [skin, setSkin] = useState<SkinId>(() => {
    try { const value = localStorage.getItem(STYLE_KEY); return SKINS.find(s => s.id === value)?.id ?? 'manuscript' } catch { return 'manuscript' }
  })
  const [selected, setSelected] = useState<number | null>(null)
  const [hints, setHints] = useState(true)
  const [connection, setConnection] = useState<Connection>('connecting')
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [formError, setFormError] = useState('')
  const [roomName, setRoomName] = useState(() => readProfile() || '')
  const [roomCode, setRoomCode] = useState(() => new URLSearchParams(location.hash.slice(1)).get('room') || '')
  const [draftNames, setDraftNames] = useState(localNames)
  const [editNames, setEditNames] = useState(localNames)
  const [draftVariant, setDraftVariant] = useState<VariantId>(local.variant)
  const pointRefs = useRef<(HTMLButtonElement | null)[]>([])
  const historyContainer = useRef<HTMLDivElement>(null)
  const [accountSession, setAccountSession] = useState<AccountSession | null>(() => { try { return readAccount() } catch { return null } })
  const sessionRef = useRef(session)
  useEffect(() => { sessionRef.current = session }, [session])
  const updateAccount = useCallback((next: AccountSession | null) => {
    setAccountSession(next)
    if (sessionRef.current && sessionRef.current.accountId !== next?.account.id) {
      sessionStorage.removeItem(SESSION_KEY)
      setSession(null); setSnapshot(null); setMode('local'); setShowSetup(true)
    }
    if (next) {
      setProfile(next.account.name); setRoomName(next.account.name)
      setDraftNames(previous => ({ ...previous, P1: next.account.name }))
    }
  }, [])
  useEffect(() => subscribeAccount(updateAccount), [updateAccount])
  const game = mode === 'online' && snapshot ? snapshot.game : local
  const names = mode === 'online' && snapshot
    ? { P1: snapshot.players.P1?.name || 'Player one', P2: snapshot.players.P2?.name || 'Waiting for a friend' }
    : localNames
  const { sound, toggleSound, selectSound } = useGameAudio(game, mode === 'online' ? `room-${session?.code}` : 'local', Boolean(profile && !showSetup && (mode === 'online' || localStarted)), coinStyle, skin)
  const rules = getVariant(game)
  const POINTS = rules.points
  const ADJACENCY = rules.adjacency
  const MILLS = rules.mills
  const phase = getPhase(game)
  const finished = Boolean(game.winner || game.draw)
  const bothConnected = Boolean(snapshot?.players.P1?.connected && snapshot.players.P2?.connected && connection === 'connected')
  const canPlay = profile !== null && !showSetup && (mode === 'online' || localStarted) && !finished && !busy && (mode === 'local' || (bothConnected && session?.player === game.turn))
  const destinations = selected !== null ? legalDestinations(game, selected) : []
  const targets = captureTargets(game)
  const theme = SKINS.find(s => s.id === skin)!
  const closeDialog = useCallback(() => { setDialog(null); setFormError('') }, [])
  const dismissDialog = useCallback(() => {
    if (busy) return
    closeDialog()
    if (!localStarted && !session) setShowSetup(true)
  }, [busy, closeDialog, localStarted, session])

  useEffect(() => { try { localStorage.setItem(LOCAL_KEY, JSON.stringify({ game: local, names: localNames, started: localStarted })) } catch { /* Play still works without storage. */ } }, [local, localNames, localStarted])
  useEffect(() => {
    const resize = () => {
      const height = window.visualViewport?.height ?? window.innerHeight
      document.documentElement.style.setProperty('--screen-height', `${height}px`)
      document.documentElement.dataset.keyboard = String(height < window.innerHeight * .75)
    }
    resize()
    window.visualViewport?.addEventListener('resize', resize)
    window.addEventListener('resize', resize)
    return () => { window.visualViewport?.removeEventListener('resize', resize); window.removeEventListener('resize', resize) }
  }, [])
  useEffect(() => { try { localStorage.setItem(STYLE_KEY, skin) } catch { /* Style selection remains available. */ } }, [skin])
  useEffect(() => { if (!notice) return; const timer = setTimeout(() => setNotice(''), 4500); return () => clearTimeout(timer) }, [notice])
  useEffect(() => {
    let disposed = false
    let removeListener: (() => void) | undefined
    async function restore() {
      const sdk = await initializePlatform()
      const account = isCrazyGames ? await crazyGamesAccount() : await restoreAccount()
      if (disposed) return
      if (account) { updateAccount(account); if (isSignInCallback) { setDialog('account'); setNotice('Signed in successfully.') } }
      else if (isCrazyGames) updateAccount(readAccount())
      if (sdk) {
        const code = await sdk.game.getInviteParam('roomId')
        if (code && !disposed) { setRoomCode(code); setDialog('online') }
        if (import.meta.env.VITE_CRAZYGAMES_ACCOUNTS === 'true') {
          const listener = () => { void crazyGamesAccount().then(next => { if (!disposed && next) updateAccount(next) }).catch(error => setNotice(error instanceof Error ? error.message : 'CrazyGames sign-in failed.')) }
          sdk.user.addAuthListener(listener)
          removeListener = () => sdk.user.removeAuthListener(listener)
        }
      }
    }
    void restore().catch(error => { if (!disposed) setNotice(error instanceof Error ? error.message : 'Player account could not be restored.') })
    return () => { disposed = true; removeListener?.() }
  }, [updateAccount])
  useEffect(() => {
    if (!isCrazyGames) return
    let disposed = false
    void initializePlatform().then(sdk => {
      if (!sdk || disposed) return
      if (profile && !showSetup && (mode === 'online' || localStarted)) sdk.game.gameplayStart()
      else sdk.game.gameplayStop()
      if (session && !snapshot?.players.P2) return sdk.game.showInviteButton({ roomId: session.code })
      sdk.game.hideInviteButton()
    }).catch(error => setNotice(error instanceof Error ? error.message : 'CrazyGames gameplay update failed.'))
    return () => { disposed = true }
  }, [profile, showSetup, mode, localStarted, session, snapshot?.players.P2])
  useEffect(() => {
    const container = historyContainer.current
    container?.scrollTo({ top: container.scrollHeight, behavior: 'instant' })
  }, [game.history.length])
  useEffect(() => {
    if (!session || mode !== 'online') return
    return subscribeRoom(session, next => {
      setSnapshot(previous => !previous || next.game.revision >= previous.game.revision ? next : previous)
      setSelected(null)
    }, connected => setConnection(connected ? 'connected' : 'disconnected'), setNotice)
  }, [session, mode])
  useEffect(() => {
    const followInvite = () => {
      const code = new URLSearchParams(location.hash.slice(1)).get('room')
      if (!code || code === session?.code) return
      setRoomCode(code.toUpperCase())
      setFormError('')
      setDialog('online')
    }
    window.addEventListener('hashchange', followInvite)
    return () => window.removeEventListener('hashchange', followInvite)
  }, [session])
  async function act(action: GameAction) {
    if (busy) return
    try {
      if (mode === 'online' && session) {
        setBusy(true)
        const next = await sendAction(session, action, game.revision, snapshot?.matchId ?? session.snapshot.matchId)
        setSnapshot(previous => !previous || next.game.revision >= previous.game.revision ? next : previous)
      } else setLocal(applyAction(game, game.turn, action))
      setSelected(null)
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Please try that move again.')
      if (error instanceof ApiError && error.status === 409 && session) {
        try {
          const next = await request<Snapshot>(`/rooms/${session.code}/snapshot`, undefined, session.token)
          setSnapshot(previous => !previous || next.game.revision >= previous.game.revision ? next : previous)
        } catch (syncError) { setNotice(syncError instanceof Error ? syncError.message : 'Could not restore the current board.') }
      }
    }
    finally { setBusy(false) }
  }

  function clickPoint(id: number) {
    if (!canPlay) return
    if (game.capturePending) {
      if (targets.includes(id)) void act({ type: 'capture', at: id })
      else setNotice('Choose any opposing stone to capture.')
    } else if (phase === 'placing') {
      if (game.board[id] === null) void act({ type: 'place', to: id })
      else setNotice('Choose an empty point to place your stone.')
    } else if (game.board[id] === game.turn) { if (selected !== id) selectSound(); setSelected(previous => previous === id ? null : id) }
    else if (selected !== null && destinations.includes(id)) void act({ type: 'move', from: selected, to: id })
    else setNotice(selected === null ? 'Select one of your stones first.' : 'Move to an empty point connected by one line.')
  }

  function pointKey(event: KeyboardEvent<HTMLButtonElement>, id: number) {
    if (event.key === 'Escape') { setSelected(null); return }
    if (event.key === 'Home' || event.key === 'End') { event.preventDefault(); pointRefs.current[event.key === 'Home' ? 0 : POINTS.length - 1]?.focus(); return }
    const direction = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key]
    if (!direction) return
    event.preventDefault()
    const origin = POINTS[id]
    const next = ADJACENCY[id].map(at => POINTS[at]).filter(p => (p.x - origin.x) * direction[0] + (p.y - origin.y) * direction[1] > 0)
      .sort((a, b) => Math.hypot(a.x - origin.x, a.y - origin.y) - Math.hypot(b.x - origin.x, b.y - origin.y))[0]
    if (next) pointRefs.current[next.id]?.focus()
  }

  async function enterRoom(join: boolean, resumeCode?: string) {
    if (!roomName.trim()) { setFormError('Add your name so your friend knows who is playing.'); return }
    const code = (resumeCode ?? roomCode).trim().toUpperCase()
    if (join && !/^[A-Z2-9]{6}$/.test(code)) { setFormError('Enter the six-character room code.'); return }
    setBusy(true); setFormError('')
    try {
      const account = await ensureAccount(roomName.trim())
      const next = await request<Session>(join ? `/rooms/${code}/join` : '/rooms', { name: roomName.trim(), ...(join ? {} : { variant: draftVariant }) }, account.token)
      if (account.provider === 'guest') {
        setProfile(roomName.trim())
        try { localStorage.setItem(PROFILE_KEY, JSON.stringify({ name: roomName.trim() })) } catch { /* The room retains the name. */ }
      }
      next.accountId = account.account.id
      setSession(next); setSnapshot(next.snapshot); setConnection('connecting'); setMode('online'); setSelected(null); setShowSetup(false)
      try { sessionStorage.setItem(SESSION_KEY, JSON.stringify(next)) } catch { setNotice('Keep this tab open to retain your room seat.') }
      history.replaceState(null, '', `${location.pathname}${location.search}#room=${next.code}`)
      closeDialog()
    } catch (error) { setFormError(error instanceof Error ? error.message : 'Cannot connect to the game server. Try local play for now.') }
    finally { setBusy(false) }
  }

  async function copyInvite() {
    if (!session) return
    try { await navigator.clipboard.writeText(await inviteLink(session.code)); setNotice('Invite link copied. Send it to your friend.') }
    catch { setNotice(`Share room code ${session.code} with your friend.`) }
  }

  async function rematch() {
    if (!session) return
    setBusy(true)
    try {
      const next = await request<Snapshot>(`/rooms/${session.code}/rematch`, { matchId: snapshot?.matchId }, session.token)
      setSnapshot(previous => !previous || next.game.revision >= previous.game.revision ? next : previous)
    }
    catch (error) { setNotice(error instanceof Error ? error.message : 'Please try again.') }
    finally { setBusy(false) }
  }

  function openSetup() {
    setDraftNames(localNames)
    setDraftVariant(game.variant)
    setSetupMode(mode)
    setFormError('')
    setShowSetup(true)
  }

  function startMatch() {
    if (busy) return
    if (setupMode === 'online') { void enterRoom(false); return }
    setLocal(initialGame(draftVariant))
    setLocalNames({ P1: draftNames.P1.trim() || 'Player one', P2: draftNames.P2.trim() || 'Player two' })
    if (!accountSession || accountSession.provider === 'guest') {
      const name = draftNames.P1.trim() || 'Player one'
      setProfile(name)
      try { localStorage.setItem(PROFILE_KEY, JSON.stringify({ name })) } catch { /* Names still work for this session. */ }
    }
    setLocalStarted(true)
    setMode('local')
    setSession(null)
    setSnapshot(null)
    try { sessionStorage.removeItem(SESSION_KEY) } catch { /* Local play does not need storage. */ }
    history.replaceState(null, '', `${location.pathname}${location.search}`)
    setSelected(null)
    setShowSetup(false)
    closeDialog()
  }

  function setupForm() {
    return <GameSetup variant={draftVariant} mode={setupMode} names={draftNames} onlineName={roomName}
      busy={busy} error={formError} replacing={localStarted && local.history.length > 0 && !local.winner}
      onVariant={setDraftVariant} onMode={setSetupMode} onNames={setDraftNames} onOnlineName={setRoomName}
      onStart={startMatch} onJoin={() => { setFormError(''); setDialog('online') }}
      onCancel={showSetup ? localStarted || session ? () => setShowSetup(false) : undefined : dismissDialog} />
  }

  const waiting = mode === 'online' && !bothConnected
  const theirTurn = mode === 'online' && session?.player !== game.turn
  const title = game.winner ? `${names[game.winner]} wins.` : game.draw ? 'A game well played.' : waiting ? !snapshot?.players.P2 ? 'Better with a friend.' : 'A moment to reconnect.' : game.capturePending ? 'Three in a row.' : `${names[game.turn]}’s turn.`
  const instruction = game.winner ? game.result || 'Ready for another round?' : game.draw ? game.result : waiting ? !snapshot?.players.P2 ? 'Share your room link and invite someone to the board.' : 'Play resumes when you are both connected.' : theirTurn ? `${names[game.turn]} is ${game.capturePending ? 'choosing a stone to capture' : phase === 'placing' ? 'placing a stone' : 'thinking about a move'}.` : game.capturePending ? 'You made a mill. Choose any opposing stone to capture.' : phase === 'placing' ? 'Choose an empty point to place a stone.' : selected !== null ? 'Choose a connected empty point to move your selected stone.' : 'Select your stone, then a connected empty point.'
  const guideRules = showSetup || dialog === 'new' ? getVariant(draftVariant) : rules
  const lastSkip = game.history.at(-1)?.kind === 'skip' ? game.history.at(-1) : null

  return <div className="app" data-screen={!profile ? 'entry' : showSetup ? 'setup' : 'match'} data-theme={skin} data-coin-style={coinStyle} style={{ '--slide-duration': theme.motion.duration, '--slide-easing': theme.motion.easing } as CSSProperties}>
    <header className="site-header">
      <div className="brand" aria-label="Sare Bhare">
        <span className="brand-mark" aria-hidden="true"><img className="brand-icon" src={`${import.meta.env.BASE_URL}brand/sare-bhare-icon.svg?v=board`} alt="" /></span>
        <span><span className="brand-name">sare bhare<span>.</span></span><span className="brand-sub">A meeting of minds</span></span>
      </div>
      <div className="header-actions"><button className="icon-button" aria-label="Settings" onClick={() => setDialog('settings')}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><path d="m9 3-1 3-3 1-2 5 2 5 3 1 1 3h6l1-3 3-1 2-5-2-5-3-1-1-3Z" /><circle cx="12" cy="12" r="3" /></svg></button><button className="text-button" onClick={() => setDialog('account')}>Account</button><button className="text-button" aria-label="How to play" onClick={() => setDialog('rules')}><Icon name="help" /><span>How to play</span></button><span className="header-divider" /><button className="icon-button" onClick={toggleSound} aria-label={sound ? 'Turn sound off' : 'Turn sound on'} aria-pressed={sound}><Icon name={sound ? 'sound' : 'mute'} /></button></div>
    </header>

    {!profile ? <main className="entry-page"><section className="entry-card"><p className="eyebrow">WELCOME TO SARE BHARE</p><h1>A board.<br />A friend.<br /><em>Your next move.</em></h1><p>Simple stones. Clever moves.</p><div className="entry-actions"><button className="button primary setup-start" onClick={() => setDialog('account')}>Sign in with email <span aria-hidden="true">→</span></button><button className="button secondary setup-start" onClick={() => { try { localStorage.setItem(PROFILE_KEY, JSON.stringify({ name: 'Guest' })) } catch { /* Session still works. */ } setProfile('Guest'); setRoomName(''); setDraftNames({ P1: '', P2: '' }); setShowSetup(true) }}>Play as guest</button></div><small>Guest? Choose player names when you set up a match.</small></section></main> : showSetup ? <main className="setup-page"><div className="setup-heading"><p className="eyebrow">SARE BHARE</p><h1>Before the first move.</h1><p>Choose a board and how you’ll play.</p></div><div className="setup-card">{setupForm()}</div></main> : <main className="page match-page">
      <div className="game-layout">
        <section className="play-column" aria-label="Game board and controls">
          <div className="play-toolbar match-toolbar"><div className="match-meta" aria-label="Match settings"><strong>{rules.stones} stones</strong><span>{mode === 'local' ? 'Same device' : 'Private online room'}</span></div><button className="text-button style-trigger" onClick={() => { setThemePage(Math.floor(SKINS.findIndex(s => s.id === skin) / 4)); setCoinPage(Math.floor(COIN_STYLES.findIndex(s => s.id === coinStyle) / 4)); setDialog('styles') }} aria-label="Board & stones"><Icon name="style" size={16} /><span>Board & stones</span></button></div>

          <div className="board-slot"><div className="board-shell" aria-label={`${theme.name} board`}>
            <div className="board-grid" role="group" aria-label={`${POINTS.length}-point Sare Bhare board. Use Tab or arrow keys to navigate; Enter or Space to play.`}>
              <Suspense fallback={null}><TerrainBoard skin={skin} variant={game.variant} game={game} selected={selected} coinStyle={coinStyle} /></Suspense>
              <svg className="board-lines" viewBox="0 0 100 100" aria-hidden="true">
                {skin === 'water' && <defs><linearGradient id="water-channel" gradientUnits="userSpaceOnUse" x1="5" y1="5" x2="95" y2="95"><stop stopColor="#b7eeed" /><stop offset=".35" stopColor="#39a8c0" /><stop offset=".7" stopColor="#78d8d5" /><stop offset="1" stopColor="#278eb0" /></linearGradient></defs>}
                {POINTS.flatMap(p => ADJACENCY[p.id].filter(to => to > p.id).map(to => (skin === 'water' || skin === 'lava') ? <g key={`${p.id}-${to}`}><line className="water-bank" x1={p.x} y1={p.y} x2={POINTS[to].x} y2={POINTS[to].y} /><line className="track" x1={p.x} y1={p.y} x2={POINTS[to].x} y2={POINTS[to].y} /><path className="water-current" fill="none" d={currentPath(p.x, p.y, POINTS[to].x, POINTS[to].y)} /></g> : <line className="track" key={`${p.id}-${to}`} x1={p.x} y1={p.y} x2={POINTS[to].x} y2={POINTS[to].y} />))}
                {game.capturePending && MILLS.filter(m => m.every(id => game.mill.includes(id))).map(m => <line className="mill-line" data-player={game.turn} key={m.join('-')} x1={POINTS[m[0]].x} y1={POINTS[m[0]].y} x2={POINTS[m[2]].x} y2={POINTS[m[2]].y} />)}
              </svg>
              {rules.id !== 'three' && <span className="board-monogram" aria-hidden="true">s<span>•</span>b</span>}
              {[...new Map(POINTS.map(point => [point.x, point.label[0]])).entries()].sort((a, b) => a[0] - b[0]).map(([x, label]) => <span key={label} className="coordinate file" style={{ left: `${x}%`, top: '103%' }} aria-hidden="true">{label}</span>)}
              {[...new Map(POINTS.map(point => [point.y, point.label.slice(1)])).entries()].sort((a, b) => a[0] - b[0]).map(([y, label]) => <span key={label} className="coordinate rank" style={{ left: '-4%', top: `${y}%` }} aria-hidden="true">{label}</span>)}
              {POINTS.map(point => {
                const occupant = game.board[point.id]
                const legal = canPlay && !occupant && !game.capturePending && (phase === 'placing' || destinations.includes(point.id))
                const target = canPlay && targets.includes(point.id)
                return <button key={point.id} ref={el => { pointRefs.current[point.id] = el }} className={`point ${occupant ? 'occupied' : ''} ${hints && legal ? 'legal' : ''} ${target ? 'capture-target' : ''} ${selected === point.id ? 'selected' : ''}`} style={{ left: `${point.x}%`, top: `${point.y}%` }} onClick={() => clickPoint(point.id)} onKeyDown={e => pointKey(e, point.id)} aria-label={`${point.label}: ${occupant ? `${names[occupant]} stone${target ? ', available to capture' : ''}` : `empty${legal ? ', legal destination' : ''}`}`} aria-pressed={selected === point.id} aria-disabled={!canPlay} data-point={point.id} />
              })}
              <BoardStones key={`${mode === 'online' && session ? session.code : 'local'}-${game.variant}`} game={game} selected={selected} coinStyle={coinStyle} scope={mode === 'online' && session ? `room-${session.code}` : `local-${game.variant}`} />
            </div>
          </div>
          </div><div className="board-caption"><span><i className="caption-dot" />{finished ? 'Game complete' : game.capturePending ? 'Mill formed · capture a stone' : phase === 'placing' ? `${rules.stones} stones · Place your stones` : `${rules.stones} stones · Move your stones`}</span><label className="hints-toggle"><input type="checkbox" checked={hints} onChange={e => setHints(e.target.checked)} />Show hints</label></div>
          {lastSkip && <p className="skip-note" role="status">{names[lastSkip.player]} has no legal moves. Turn skipped.</p>}

        </section>

        <aside className="game-sidebar" aria-label="Match details">
          <div className={`turn-card ${finished ? 'complete' : ''}`} aria-live="polite" aria-atomic="true"><div className="turn-label"><span className="turn-indicator" data-player={game.winner || game.turn} />{finished ? 'THE FINAL MOVE' : waiting ? 'YOUR PRIVATE TABLE' : theirTurn ? 'TAKE A BREATH' : game.capturePending ? 'A CLEVER CONNECTION' : 'THE BOARD IS YOURS'}</div><h2 className="turn-title">{title}</h2><p className="turn-copy">{instruction}</p>{finished && (mode === 'local' ? <button className="button primary" onClick={openSetup}>Play again<Icon name="arrow" size={16} /></button> : <button className="button primary" disabled={busy || !bothConnected || Boolean(session && snapshot?.rematch.includes(session.player))} onClick={() => void rematch()}>{session && snapshot?.rematch.includes(session.player) ? 'Waiting for their rematch…' : snapshot?.rematch.length ? 'Accept rematch' : 'Play again together'}</button>)}</div>
          <div className="players-list">{PLAYERS.map(player => <div className={`player-card ${!finished && game.turn === player ? 'active' : ''}`} key={player}>
            <div className="player-top"><span className="player-avatar" data-player={player}><span /></span><div className="player-identity"><h3 className="player-name">{mode === 'local' ? <button className="player-name-edit" aria-label={`Edit ${player === 'P1' ? 'player one' : 'player two'} name`} onClick={() => { setEditNames(localNames); setDialog('names') }}><span>{names[player]}</span><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><path d="m15 5 4 4M4 20l4-1L20 7a2.8 2.8 0 0 0-4-4L4 15Z" /></svg></button> : <>{names[player]}{session?.player === player && <small> (you)</small>}</>}</h3><span className="player-color">{theme.colors[player]} stones</span></div>{!finished && game.turn === player && <span className="player-turn">{game.capturePending ? 'Capture' : 'To play'}</span>}{game.winner === player && <span className="player-turn">Winner</span>}</div>
            <div className="player-stats"><span className="stat"><strong>{pieceCount(game, player)}</strong> on board</span><span className="stat"><strong>{rules.stones - game.placed[player]}</strong> in hand</span><span className="stat"><strong>{game.placed[player] - pieceCount(game, player)}</strong> lost</span></div>
            <div className="reserve-stones" aria-label={`${rules.stones - game.placed[player]} stones remaining in hand`}>{Array.from({ length: rules.stones }, (_, index) => <i key={index} data-player={player} data-used={index >= rules.stones - game.placed[player]} />)}</div>
          </div>)}</div>

          <div className="match-tools"><button className="text-button" onClick={() => { setHistoryPage(Math.max(0, Math.ceil(game.history.length / 5) - 1)); setDialog('history') }}>History <span>{game.history.length}</span></button>{mode === 'online' && <button className="text-button" onClick={() => setDialog('room')}>Room & invite</button>}</div>
          <div className="sidebar-actions"><button className="text-button" onClick={() => { if (mode === 'local' || finished || !bothConnected) { openSetup(); if (mode === 'online' && !bothConnected) setSetupMode('local') } else setDialog('resign') }} disabled={busy}><Icon name={mode === 'local' || finished ? 'refresh' : 'close'} size={15} />{mode === 'online' && !finished && !bothConnected ? 'Leave room' : mode === 'local' || finished ? 'New game' : 'Resign game'}</button><span className="mode-status">{mode === 'local' ? 'Saved on this device' : 'Private · live game'}</span></div>
        </aside>
      </div>
    </main>}

    {notice && <div className="notice" role="status">{notice}<button className="icon-button" onClick={() => setNotice('')} aria-label="Dismiss message"><Icon name="close" size={15} /></button></div>}
    {dialog === 'names' && mode === 'local' && <Modal title="Player names" close={closeDialog}><form onSubmit={event => { event.preventDefault(); setLocalNames({ P1: editNames.P1.trim() || 'Player one', P2: editNames.P2.trim() || 'Player two' }); closeDialog() }}><div className="setup-fields"><div className="field"><label htmlFor="edit-player-one">Player one</label><input id="edit-player-one" value={editNames.P1} onChange={event => setEditNames({ ...editNames, P1: event.target.value })} maxLength={24} placeholder="Player one" autoComplete="off" /></div><div className="field"><label htmlFor="edit-player-two">Player two</label><input id="edit-player-two" value={editNames.P2} onChange={event => setEditNames({ ...editNames, P2: event.target.value })} maxLength={24} placeholder="Player two" autoComplete="off" /></div></div><div className="form-actions"><button type="button" className="button secondary" onClick={closeDialog}>Cancel</button><button className="button primary" type="submit">Save names</button></div></form></Modal>}
    {dialog === 'settings' && <Modal title="Settings" close={closeDialog}><SettingsPanel name={profile || 'Guest'} account={accountSession} onAccount={updateAccount} /></Modal>}
    {dialog === 'account' && <Modal title="Your player account" close={closeDialog}><AccountPanel account={accountSession} onAccount={updateAccount} onResume={code => { setRoomCode(code); void enterRoom(true, code) }} /></Modal>}

    {profile && dialog === 'rules' && <Modal title="How to play" close={closeDialog}><p className="rules-version">{guideRules.name}</p><div className="help-page"><h3>{['Place your stones', 'Make a mill', 'Move and win', 'Your controls'][helpPage]}</h3><p>{[
`Take turns placing your ${guideRules.stones} stones on empty points. Player one begins.`,
guideRules.firstMillWins ? 'Three stones along a marked straight line win immediately. There are no captures in this version.' : 'Make three along a marked straight line to capture any opposing stone, even one in a mill. A double mill earns one capture. Finish the capture before the next turn.',
guideRules.firstMillWins ? 'After placement, move to adjacent connected empty points until a player makes a mill.' : 'After placement, select a stone and move it to an adjacent empty point. There is no flying. Reduce your rival to two stones to win. Blocked players skip; a full twelve-stone board draws after pending captures.',
'Tap or click to place. To move, select your stone, then its destination. Keyboard: Tab or arrow keys to navigate, Enter or Space to play, Escape to deselect.'
][helpPage]}</p></div><div className="pager"><button className="button secondary" disabled={helpPage === 0} onClick={() => setHelpPage(helpPage - 1)}>Back</button><span>{helpPage + 1} / 4</span><button className="button primary" onClick={() => helpPage === 3 ? closeDialog() : setHelpPage(helpPage + 1)}>{helpPage === 3 ? 'Play' : 'Next'}</button></div></Modal>}

    {profile && dialog === 'history' && <Modal title="Move history" close={closeDialog}><ol className="move-list paged-history">{game.history.slice(historyPage * 5, historyPage * 5 + 5).map(move => <li className="move-row" key={move.id}><span className="move-number">{move.id}</span><i className="move-dot" data-player={move.player} /><span>{move.text}</span></li>)}</ol>{!game.history.length && <p className="modal-copy">Your first move starts the story.</p>}<div className="pager"><button className="button secondary" disabled={historyPage === 0} onClick={() => setHistoryPage(historyPage - 1)}>Previous</button><span>{historyPage + 1} / {Math.max(1, Math.ceil(game.history.length / 5))}</span><button className="button secondary" disabled={(historyPage + 1) * 5 >= game.history.length} onClick={() => setHistoryPage(historyPage + 1)}>Next</button></div></Modal>}

    {profile && dialog === 'room' && session && <Modal title="Your private room" close={closeDialog}><p className="modal-copy">{bothConnected ? 'Both players connected' : 'Waiting for your friend to connect'}</p><p className="room-code">{session.code}</p><button className="button primary" onClick={() => void copyInvite()}>Copy invite</button></Modal>}

    {profile && dialog === 'styles' && <Modal title="Board & coins" close={closeDialog}><div className="style-tabs" aria-label="Customize appearance"><button className={styleTab === 'board' ? 'active' : ''} aria-pressed={styleTab === 'board'} onClick={() => setStyleTab('board')}>Board themes <span>{SKINS.length}</span></button><button className={styleTab === 'coins' ? 'active' : ''} aria-pressed={styleTab === 'coins'} onClick={() => setStyleTab('coins')}>Coin styles <span>{COIN_STYLES.length}</span></button></div>{styleTab === 'board' ? <><div className="theme-grid">{SKINS.slice(themePage * 4, themePage * 4 + 4).map(style => <button key={style.id} className={`theme-option ${skin === style.id ? 'selected' : ''}`} aria-pressed={skin === style.id} onClick={() => setSkin(style.id)}><span className="theme-preview scene-preview" data-theme={style.id} style={{ backgroundImage: `url(${import.meta.env.BASE_URL}themes-3d/${style.id}.png)` }}><span className="theme-stone" data-player="P1" /><span className="theme-stone" data-player="P2" /></span><span className="theme-name">{style.name}{skin === style.id && <span aria-hidden="true"> ✓</span>}</span><span className="theme-desc">{style.description}</span></button>)}</div><div className="pager theme-pager"><button className="text-button" disabled={themePage === 0} onClick={() => setThemePage(themePage - 1)}>Previous themes</button><span>{themePage + 1} / {Math.ceil(SKINS.length / 4)}</span><button className="text-button" disabled={(themePage + 1) * 4 >= SKINS.length} onClick={() => setThemePage(themePage + 1)}>More themes</button></div></> : <><div className="theme-grid coin-grid">{COIN_STYLES.slice(coinPage * 4, coinPage * 4 + 4).map(style => <button className={`theme-option ${coinStyle === style.id ? 'selected' : ''}`} key={style.id} aria-pressed={coinStyle === style.id} onClick={() => setCoinStyle(style.id)}><span className="coin-preview piece-preview" style={{ backgroundImage: `url(${import.meta.env.BASE_URL}pieces-3d/${style.id}.png)` }}><span className="sample-coin" data-player="P1"><CoinArt kind={style.id} /></span><span className="sample-coin" data-player="P2"><CoinArt kind={style.id} /></span></span><span className="theme-name">{style.name}{coinStyle === style.id && ' ✓'}</span><span className="theme-desc">{style.description}</span></button>)}</div><div className="pager theme-pager"><button className="text-button" disabled={coinPage === 0} onClick={() => setCoinPage(coinPage - 1)}>Previous coins</button><span>{coinPage + 1} / {Math.ceil(COIN_STYLES.length / 4)}</span><button className="text-button" disabled={(coinPage + 1) * 4 >= COIN_STYLES.length} onClick={() => setCoinPage(coinPage + 1)}>More coins</button></div></>}<button className="button primary" onClick={closeDialog}>Back to the board<Icon name="arrow" size={16} /></button></Modal>}

    {profile && dialog === 'online' && <Modal title="Join your friend." close={dismissDialog} locked={busy}><p className="modal-copy">Enter your name and room code. You’ll play the version chosen by your host.</p><form onSubmit={e => { e.preventDefault(); void enterRoom(true) }}><fieldset className="join-fieldset" disabled={busy}><div className="field"><label htmlFor="join-name">Your name</label><input id="join-name" value={roomName} onChange={e => setRoomName(e.target.value)} maxLength={24} placeholder="What should we call you?" autoComplete="nickname" required /></div><div className="field"><label htmlFor="room-code">Room code</label><input id="room-code" value={roomCode} onChange={e => setRoomCode(e.target.value.toUpperCase().replace(/[^A-Z2-9]/g, ''))} maxLength={6} minLength={6} placeholder="ABC234" autoCapitalize="characters" autoComplete="off" spellCheck={false} required /></div>{formError && <p className="form-error" role="alert">{formError}</p>}<button className="button primary setup-start" type="submit">{busy ? 'Joining…' : 'Join room'}<Icon name="arrow" size={16} /></button></fieldset></form></Modal>}

    {profile && dialog === 'new' && <Modal title="Set up a new game." close={dismissDialog} locked={busy}>{setupForm()}</Modal>}

    {profile && dialog === 'resign' && <Modal title="Leave this one to your rival?" close={closeDialog}><p className="modal-copy">Resigning awards this game to {names[otherPlayer(session?.player || game.turn)]}. You can both request a rematch afterward.</p><div className="form-actions"><button className="button secondary" onClick={closeDialog}>Keep playing</button><button className="button danger" onClick={() => { closeDialog(); void act({ type: 'resign' }) }}>Resign game</button></div></Modal>}
  </div>
}

export default App

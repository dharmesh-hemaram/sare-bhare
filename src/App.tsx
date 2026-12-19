import { basicLaunch, computerTurn, MOVE_LIMIT, withMoveLimit } from './lib/practice'
import { lazy, Suspense, useCallback, useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react'
import { VARIANTS, getVariant, applyAction, captureTargets, getPhase, initialGame, legalDestinations, otherPlayer, pieceCount, type GameAction, type GameState, type Player, type VariantId } from '../shared/game'
import { ApiError, request, sendAction, subscribeRoom, type Session, type Snapshot } from './lib/api'
import { ensureAccount, isSignInCallback, readAccount, restoreAccount, subscribeAccount, type AccountSession } from './lib/accounts'
import { crazyGamesAccount, initializePlatform, inviteLink, isCrazyGames } from './lib/platform'
import { AccountPanel } from './Components/AccountPanel'
import { SettingsPanel } from './Components/SettingsPanel'
import { SKINS, COIN_STYLES, STYLE_CHOICE, FIXED_SKIN, FIXED_COIN, type CoinStyle, type SkinId } from './lib/skins'
import { useGameAudio } from './lib/useGameAudio'
import { GameSetup } from './Components/GameSetup'
import './App.css'
import './flow.css'
import './viewport.css'
import './water.css'
import './terrain.css'
import './landscape.css'
import './pieces.css'
import './collections.css'
import { Appearance } from './Components/Appearance'
import { boardSet } from './lib/collections'
const TerrainBoard = lazy(() => import('./Components/TerrainBoard'))
import { CoinArt } from './Components/CoinArt'

type Dialog = 'rules' | 'styles' | 'online' | 'new' | 'resign' | 'history' | 'room' | 'account' | 'settings' | 'names' | null
type Connection = 'connecting' | 'connected' | 'disconnected'
const LOCAL_KEY = 'sare-bhare.local.v2'
const SESSION_KEY = 'sare-bhare.room.v1'
const STYLE_KEY = 'sare-bhare.style.v1'
const PROFILE_KEY = 'sare-bhare.guest.v1'
const TIPS_KEY = 'sare-bhare.tips.v1'
const SCORE_KEY = 'sare-bhare.score.v1'
/** Wins in the current run of rematches: one local setup, or one online room. Kept for this tab only. */
interface Score { key: string; wins: Record<Player, number>; draws: number; counted: string[] }
function readScore(): Score | null {
  try {
    const value = JSON.parse(sessionStorage.getItem(SCORE_KEY) || 'null')
    return value && typeof value.key === 'string' && Number.isInteger(value.wins?.P1) && Number.isInteger(value.wins?.P2) && Array.isArray(value.counted) ? value : null
  } catch { return null }
}
const newSeries = () => Math.random().toString(36).slice(2, 10)
type Tip = 'mill' | 'move'
function readTips(): Partial<Record<Tip, boolean>> {
  try { const value = JSON.parse(localStorage.getItem(TIPS_KEY) || '{}'); return value && typeof value === 'object' ? value : {} } catch { return {} }
}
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

function readLocal(): { game: GameState; names: Record<Player, string>; started: boolean; series: string; match: number } {
  const fallback = { game: initialGame(), names: { P1: 'Player one', P2: 'Player two' }, started: false, series: newSeries(), match: 0 }
  try {
    const saved = JSON.parse(localStorage.getItem(LOCAL_KEY) || 'null')
    const game = saved?.game as GameState | undefined
    if (isGameState(game) && typeof saved.names?.P1 === 'string' && typeof saved.names?.P2 === 'string') return { game, names: saved.names, started: saved.started === true || game.history.length > 0,
      series: typeof saved.series === 'string' ? saved.series : newSeries(), match: Number.isInteger(saved.match) ? saved.match : 0 }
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

/** The rules engine states the reason from the winner's side; show it with names instead. */
function resultText(game: GameState, names: Record<Player, string>) {
  if (!game.winner) return game.result
  const loser = otherPlayer(game.winner)
  if (game.history.at(-1)?.kind === 'resign') return `${names[loser]} resigned.`
  if (getVariant(game).firstMillWins) return `${names[game.winner]} made the first line of three.`
  const left = pieceCount(game, loser)
  if (left < 3) return `${names[loser]} has only ${['no stones', 'one stone', 'two stones'][left]} left.`
  return `${names[loser]} has no legal moves.`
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
  const [profile, setProfile] = useState<string | null>(()=>basicLaunch?'Guest':readProfile())
  const [practice,setPractice]=useState(()=>{
    try{return basicLaunch && localStorage.getItem('sare-bhare.practice')!=='off'}catch{return basicLaunch}
  })
  const [draftPractice,setDraftPractice]=useState(practice)
  // CrazyGames first visit: one Play button; the full setup waits behind Change game.
  const [quickStart,setQuickStart]=useState(basicLaunch)
  const [helpPage, setHelpPage] = useState(0)
  const [historyPage, setHistoryPage] = useState(0)
  const [coinStyle, setCoinStyle] = useState<CoinStyle>(() => {
    if (!STYLE_CHOICE) return FIXED_COIN
    try { return COIN_STYLES.find(style => style.id === localStorage.getItem('sare-bhare.coins.v1'))?.id ?? (basicLaunch?'diya':'classic') } catch { return 'classic' }
  })
  useEffect(() => { if (STYLE_CHOICE) try { localStorage.setItem('sare-bhare.coins.v1', coinStyle) } catch { /* Cosmetic preferences are optional. */ } }, [coinStyle])
  const [local, setLocal] = useState(saved.game)
  const [localNames, setLocalNames] = useState(saved.names)
  const [localStarted, setLocalStarted] = useState(saved.started)
  const [localSeries, setLocalSeries] = useState(saved.series)
  const [localMatch, setLocalMatch] = useState(saved.match)
  const [score, setScore] = useState(readScore)
  const [celebrate, setCelebrate] = useState(false)
  const sawUnfinished = useRef(new Set<string>())
  const [showSetup, setShowSetup] = useState(() => !readRoom() && (basicLaunch || !location.hash.includes('room=')) && !saved.started)
  const [setupMode, setSetupMode] = useState<'local' | 'online'>('local')
  const [session, setSession] = useState<Session | null>(readRoom)
  const [snapshot, setSnapshot] = useState<Snapshot | null>(() => readRoom()?.snapshot ?? null)
  const [mode, setMode] = useState<'local' | 'online'>(() => readRoom() ? 'online' : 'local')
  const [dialog, setDialog] = useState<Dialog>(() => !basicLaunch && location.hash.includes('room=') && !readRoom() ? 'online' : null)
  const [skin, setSkin] = useState<SkinId>(() => {
    if (!STYLE_CHOICE) return FIXED_SKIN
    try { const value = localStorage.getItem(STYLE_KEY); return SKINS.find(s => s.id === value)?.id ?? (basicLaunch?'diwali':'manuscript') } catch { return 'manuscript' }
  })
  const [selected, setSelected] = useState<number | null>(null)
  const [tipsSeen, setTipsSeen] = useState(readTips)
  // Against the computer: positions at the start of each of the player's turns, newest last.
  const [undoStack, setUndoStack] = useState<GameState[]>([])
  const shownTip = useRef<Tip | null>(null)
  const [hints, setHints] = useState(true)
  const [connection, setConnection] = useState<Connection>('connecting')
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [formError, setFormError] = useState('')
  const [roomName, setRoomName] = useState(() => basicLaunch ? 'Guest '+Math.floor(1000+Math.random()*9000) : readProfile() || '')
  const [platformMuted,setPlatformMuted]=useState(false)
  const playingRef=useRef(false)
  const advertisedRoom=useRef<string|null>(null)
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
  const { sound, toggleSound, selectSound } = useGameAudio(game, mode === 'online' ? `room-${session?.code}` : 'local', Boolean(profile && !showSetup && (mode === 'online' || localStarted)), coinStyle, skin, platformMuted)
  const rules = getVariant(game)
  const POINTS = rules.points
  const ADJACENCY = rules.adjacency
  const MILLS = rules.mills
  const phase = getPhase(game)
  const finished = Boolean(game.winner || game.draw)
  const bothConnected = Boolean(snapshot?.players.P1?.connected && snapshot.players.P2?.connected && connection === 'connected')
  const computerGame=mode==='local' && practice
  const computerPlaying=computerGame && game.turn==='P2'
  useEffect(()=>{
    if(!computerPlaying || finished || !localStarted || showSetup || dialog)return
    const timer=setTimeout(()=>setLocal(withMoveLimit(computerTurn(game))),850)
    return ()=>clearTimeout(timer)
  },[computerPlaying,finished,localStarted,showSetup,dialog,game])
  const canPlay = !computerPlaying && profile !== null && !showSetup && (mode === 'online' || localStarted) && !finished && !busy && (mode === 'local' || (bothConnected && session?.player === game.turn))
  const destinations = selected !== null ? legalDestinations(game, selected) : []
  const targets = captureTargets(game)
  // One-time teaching at the two moments beginners get lost: the first mill and the switch to moving.
  const tip: Tip | null = !canPlay ? null : game.capturePending ? (tipsSeen.mill ? null : 'mill') : phase === 'moving' && !tipsSeen.move ? 'move' : null
  const seeTip = useCallback((name: Tip) => setTipsSeen(previous => {
    const next = { ...previous, [name]: true }
    try { localStorage.setItem(TIPS_KEY, JSON.stringify(next)) } catch { /* The tip may show again next visit. */ }
    return next
  }), [])
  const gameKey = mode === 'online' && session && snapshot ? `room:${session.code}:${snapshot.matchId}` : `local:${localSeries}:${localMatch}`
  const scoreKey = gameKey.slice(0, gameKey.lastIndexOf(':'))
  const shownScore = score?.key === scoreKey && score.counted.length ? score : null
  useEffect(() => {
    // Count a result only for a game seen in progress on this page, so a reload never counts it twice.
    if (!finished) { sawUnfinished.current.add(gameKey); return }
    if (!sawUnfinished.current.delete(gameKey)) return
    setScore(previous => {
      const base = previous?.key === scoreKey ? previous : { key: scoreKey, wins: { P1: 0, P2: 0 }, draws: 0, counted: [] }
      if (base.counted.includes(gameKey)) return base
      const next = { ...base, wins: { ...base.wins }, counted: [...base.counted.slice(-30), gameKey] }
      if (game.winner) next.wins[game.winner] += 1
      else next.draws += 1
      try { sessionStorage.setItem(SCORE_KEY, JSON.stringify(next)) } catch { /* The score lasts until reload. */ }
      return next
    })
    // Celebrate your own wins: never the computer's, and online only on the winner's screen.
    const winner = game.winner
    if (winner && (mode === 'online' ? session?.player === winner : !computerGame || winner === 'P1')) setCelebrate(true)
  }, [finished, gameKey, scoreKey, game.winner, mode, session?.player, computerGame])
  useEffect(() => { if (!celebrate) return; const timer = setTimeout(() => setCelebrate(false), 2400); return () => clearTimeout(timer) }, [celebrate])
  useEffect(() => {
    // A tip counts as seen once the player acts on it.
    if (shownTip.current && shownTip.current !== tip) seeTip(shownTip.current)
    shownTip.current = tip
  }, [tip, seeTip])
  const collection = boardSet(skin)
  const theme = SKINS.find(s => s.id === skin)!
  const closeDialog = useCallback(() => { setDialog(null); setFormError('') }, [])
  const dismissDialog = useCallback(() => {
    if (busy) return
    closeDialog()
    if (!localStarted && !session) setShowSetup(true)
  }, [busy, closeDialog, localStarted, session])

  useEffect(() => { try { localStorage.setItem(LOCAL_KEY, JSON.stringify({ game: local, names: localNames, started: localStarted, series: localSeries, match: localMatch })) } catch { /* Play still works without storage. */ } }, [local, localNames, localStarted, localSeries, localMatch])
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
  useEffect(() => { if (STYLE_CHOICE) try { localStorage.setItem(STYLE_KEY, skin) } catch { /* Style selection remains available. */ } }, [skin])
  useEffect(() => { if (!notice) return; const timer = setTimeout(() => setNotice(''), 4500); return () => clearTimeout(timer) }, [notice])
  useEffect(() => {
    let disposed = false
    let removeListener: (() => void) | undefined
    async function restore() {
      if(basicLaunch){
        const invite=({roomId}:{roomId?:string})=>{
          const code=roomId?.toUpperCase()
          if(disposed || !code || !/^[A-Z2-9]{6}$/.test(code) || sessionRef.current?.code===code)return
          if(sessionRef.current){setNotice('Leave your current room before joining another.');return}
          setRoomCode(code);setFormError('');setDialog('online')
        }
        const sdk=await initializePlatform()
        if(disposed)return
        if(!sdk){invite({roomId:new URLSearchParams(location.search).get('roomId')||undefined});return}
        const settings=(value:{muteAudio?:boolean})=>setPlatformMuted(Boolean(value?.muteAudio))
        settings(sdk.game.settings||{})
        const identity=async()=>{
          const user=sdk.user.isUserAccountAvailable ? await sdk.user.getUser().catch(()=>null) : null
          if(!disposed)setRoomName(user?.username?.trim().slice(0,24)||'Guest '+Math.floor(1000+Math.random()*9000))
        }
        const onIdentity=()=>{void identity()}
        sdk.game.addJoinRoomListener(invite)
        sdk.game.addSettingsChangeListener(settings)
        sdk.user.addAuthListener(onIdentity)
        removeListener=()=>{
          sdk.game.removeJoinRoomListener(invite)
          sdk.game.removeSettingsChangeListener(settings)
          sdk.user.removeAuthListener(onIdentity)
        }
        const code=await sdk.game.getInviteParam('roomId')
        if(disposed)return
        if(code)invite({roomId:code})
        else if(sdk.game.isInstantMultiplayer && !sessionRef.current){setSetupMode('online');setShowSetup(true)}
        await identity()
        return
      }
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
      const playing=Boolean(profile && !showSetup && !dialog && !finished && (mode==='online'?bothConnected:localStarted))
      if(playing!==playingRef.current){
        if(playing)sdk.game.gameplayStart()
        else sdk.game.gameplayStop()
        playingRef.current=playing
      }
      const room=mode==='online' && session && connection==='connected' ? session.code : null
      const joinable=!snapshot?.players.P2 && !finished
      const key=room ? room+':'+joinable : null
      if(advertisedRoom.current!==key){
        if(room)sdk.game.updateRoom({roomId:room,isJoinable:joinable,inviteParams:{roomId:room}})
        else sdk.game.leftRoom()
        advertisedRoom.current=key
      }
    }).catch(()=>{ /* Manual room codes still work if the platform is unavailable. */ })
    return () => { disposed = true }
  }, [profile, showSetup, mode, localStarted, session, snapshot?.players.P2, bothConnected, finished, dialog, connection])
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
    if(basicLaunch)return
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
      } else {
        const next = applyAction(game, game.turn, action)
        if (practice) {
          if (game.turn === 'P1' && !game.capturePending) setUndoStack(stack => [...stack.slice(-49), game])
          setLocal(withMoveLimit(next))
        } else setLocal(next)
      }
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
    if (busy) return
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
      if(!isCrazyGames)history.replaceState(null, '', `${location.pathname}${location.search}#room=${next.code}`)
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
    setDraftPractice(practice)
    setDraftNames(practice?{...localNames,P2:""}:localNames)
    setDraftVariant(game.variant)
    if(basicLaunch && mode==='online' && (finished || !bothConnected)){
      setSession(null);setSnapshot(null);setMode('local')
      try{sessionStorage.removeItem(SESSION_KEY)}catch{ /* In-memory seat cleared. */ }
    }
    setSetupMode(mode)
    setFormError('')
    setShowSetup(true)
  }

  // Same settings, and whoever moved second last game moves first.
  function rematchLocal() {
    const next = initialGame(local.variant)
    next.turn = otherPlayer(local.history[0]?.player ?? 'P1')
    setLocal(next)
    setUndoStack([])
    setLocalMatch(match => match + 1)
    setSelected(null)
    closeDialog()
  }

  // Back to the start of the player's previous turn, taking back the computer's reply too.
  function undo() {
    const previous = undoStack.at(-1)
    if (!previous) return
    setUndoStack(stack => stack.slice(0, -1))
    setLocal(previous)
    setSelected(null)
  }

  function startMatch() {
    if (busy) return
    if (setupMode === 'online') { void enterRoom(false); return }
    setPractice(draftPractice)
    if(basicLaunch)try{localStorage.setItem('sare-bhare.practice',draftPractice?'on':'off')}catch{ /* Session only */ }
    setLocal(initialGame(draftVariant))
    setUndoStack([])
    setLocalSeries(newSeries())
    setLocalMatch(0)
    setLocalNames({ P1: draftNames.P1.trim() || 'Player one', P2: draftPractice ? 'Computer' : draftNames.P2.trim() || 'Player two' })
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
    if(!isCrazyGames)history.replaceState(null, '', `${location.pathname}${location.search}`)
    setSelected(null)
    setShowSetup(false)
    closeDialog()
  }

  const quickSetup = quickStart && showSetup && !localStarted && !session && setupMode === 'local'
  function setupForm() {
    return <GameSetup quick={quickSetup && dialog !== 'new'} onCustomize={() => setQuickStart(false)} practice={draftPractice} onPractice={setDraftPractice} variant={draftVariant} mode={setupMode} names={draftNames} onlineName={roomName}
      busy={busy} error={formError} replacing={localStarted && local.history.length > 0 && !local.winner}
      onVariant={setDraftVariant} onMode={setSetupMode} onNames={setDraftNames} onOnlineName={setRoomName}
      onStart={startMatch} onJoin={() => { setFormError(''); setDialog('online') }}
      onCancel={showSetup ? localStarted || session ? () => setShowSetup(false) : undefined : dismissDialog} />
  }

  const waiting = mode === 'online' && !bothConnected
  const theirTurn = computerPlaying || mode === 'online' && session?.player !== game.turn
  const title = game.winner ? `${names[game.winner]} wins.` : game.draw ? 'A game well played.' : waiting ? !snapshot?.players.P2 ? 'Better with a friend.' : 'A moment to reconnect.' : game.capturePending ? 'Three in a row.' : `${names[game.turn]}’s turn.`
  const instruction = game.winner ? resultText(game, names) : game.draw ? game.result : waiting ? !snapshot?.players.P2 ? 'Share your room link and invite someone to the board.' : 'Play resumes when you are both connected.' : theirTurn ? `${names[game.turn]} is ${game.capturePending ? 'choosing a stone to capture' : phase === 'placing' ? 'placing a stone' : 'thinking about a move'}.` : game.capturePending ? 'You made a mill. Choose any opposing stone to capture.' : phase === 'placing' ? 'Choose an empty point to place a stone.' : selected !== null ? 'Choose a connected empty point to move your selected stone.' : 'Select your stone, then a connected empty point.'
  const guideRules = showSetup || dialog === 'new' ? getVariant(draftVariant) : rules
  const lastSkip = game.history.at(-1)?.kind === 'skip' ? game.history.at(-1) : null

  return <div className="app" data-screen={!profile ? 'entry' : showSetup ? 'setup' : 'match'} data-theme={skin} data-collection={collection?.id} data-coin-style={coinStyle} style={{
    '--board-bg':collection?.edge, '--board-line':collection?.path, '--board-text':collection?.accent,
    '--slide-duration': theme.motion.duration, '--slide-easing': theme.motion.easing } as CSSProperties}>
    <header className="site-header">
      <div className="brand" aria-label="Sare Bhare">
        <span className="brand-mark" aria-hidden="true"><img className="brand-icon" src={`${import.meta.env.BASE_URL}brand/sare-bhare-icon.svg?v=board`} alt="" /></span>
        <span><span className="brand-name">sare bhare<span>.</span></span><span className="brand-sub">A meeting of minds</span></span>
      </div>
      <div className="header-actions">{!basicLaunch && <><button className="icon-button" aria-label="Settings" onClick={() => setDialog('settings')}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><path d="m9 3-1 3-3 1-2 5 2 5 3 1 1 3h6l1-3 3-1 2-5-2-5-3-1-1-3Z" /><circle cx="12" cy="12" r="3" /></svg></button><button className="text-button" onClick={() => setDialog('account')}>Account</button></>}<button className="text-button" aria-label="How to play" onClick={() => setDialog('rules')}><Icon name="help" /><span>How to play</span></button><span className="header-divider" /><button className="icon-button" disabled={platformMuted} onClick={toggleSound} aria-label={sound ? 'Turn sound off' : 'Turn sound on'} aria-pressed={sound}><Icon name={sound ? 'sound' : 'mute'} /></button></div>
    </header>

    {!profile ? <main className="entry-page"><section className="entry-card"><p className="eyebrow">WELCOME TO SARE BHARE</p><h1>A board.<br />A friend.<br /><em>Your next move.</em></h1><p>Simple stones. Clever moves.</p><div className="entry-actions"><button className="button primary setup-start" onClick={() => setDialog('account')}>Sign in with email <span aria-hidden="true">→</span></button><button className="button secondary setup-start" onClick={() => { try { localStorage.setItem(PROFILE_KEY, JSON.stringify({ name: 'Guest' })) } catch { /* Session still works. */ } setProfile('Guest'); setRoomName(''); setDraftNames({ P1: '', P2: '' }); setShowSetup(true) }}>Play as guest</button></div><small>Guest? Choose player names when you set up a match.</small></section></main> : showSetup ? <main className="setup-page"><div className="setup-heading"><p className="eyebrow">SARE BHARE</p><h1>{quickSetup ? 'Line up three.' : 'Before the first move.'}</h1><p>{quickSetup ? 'Make a mill, capture a stone, outsmart your rival.' : 'Choose a board and how you’ll play.'}</p></div><div className="setup-card">{setupForm()}</div></main> : <main className="page match-page">
      <div className="game-layout">
        <section className="play-column" aria-label="Game board and controls">
          <div className="play-toolbar match-toolbar">{tip && !dialog ? <div className="board-tip" role="status"><span>{tip === 'mill' ? `You made a mill! Tap a ${theme.colors[otherPlayer(game.turn)].toLowerCase()} stone to remove it.` : 'All stones placed. Now tap your stone, then a free point next to it.'}</span><button className="icon-button" aria-label="Dismiss tip" onClick={() => seeTip(tip)}><Icon name="close" size={14} /></button></div> : <div className="match-meta" aria-label="Match settings"><strong>{rules.stones} stones</strong><span>{practice && mode==='local' ? 'Computer' : mode === 'local' ? 'Same device' : 'Private online room'}</span>{shownScore && <span className="match-score" aria-label={`Score: ${names.P1} ${shownScore.wins.P1}, ${names.P2} ${shownScore.wins.P2}${shownScore.draws ? `, ${shownScore.draws} drawn` : ''}`}>Score {shownScore.wins.P1} – {shownScore.wins.P2}</span>}</div>}{STYLE_CHOICE && <button className={`text-button style-trigger ${tip && !dialog ? 'compact' : ''}`} onClick={() => setDialog('styles')} aria-label="Board & stones"><Icon name="style" size={16} /><span>Board & stones</span></button>}</div>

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
          {celebrate && <div className="celebration" aria-hidden="true">{Array.from({ length: 24 }, (_, i) => <i key={i} data-tone={i % 3} style={{ '--a': `${i * 15}deg`, '--d': 30 + (i * 7) % 16, '--t': `${(i % 4) * 70}ms` } as CSSProperties} />)}</div>}
          </div><div className="board-caption"><span><i className="caption-dot" />{finished ? 'Game complete' : game.capturePending ? 'Mill formed · capture a stone' : computerGame && game.quietTurns >= MOVE_LIMIT - 10 ? `No capture in ${game.quietTurns} moves · draw at ${MOVE_LIMIT}` : phase === 'placing' ? `${rules.stones} stones · Place your stones` : `${rules.stones} stones · Move your stones`}</span><label className="hints-toggle"><input type="checkbox" checked={hints} onChange={e => setHints(e.target.checked)} />Show hints</label></div>
          {lastSkip && <p className="skip-note" role="status">{names[lastSkip.player]} has no legal moves. Turn skipped.</p>}

        </section>

        <aside className="game-sidebar" aria-label="Match details">
          <div className={`turn-card ${finished ? 'complete' : ''} ${celebrate ? 'celebrate' : ''}`} aria-live="polite" aria-atomic="true"><div className="turn-label"><span className="turn-indicator" data-player={game.winner || game.turn} />{finished ? 'THE FINAL MOVE' : waiting ? 'YOUR PRIVATE TABLE' : theirTurn ? 'TAKE A BREATH' : game.capturePending ? 'A CLEVER CONNECTION' : 'THE BOARD IS YOURS'}</div><h2 className="turn-title">{title}</h2><p className="turn-copy">{instruction}</p>{finished && (mode === 'local' ? <div className="turn-actions"><button className="button primary" onClick={rematchLocal}>Play again<Icon name="arrow" size={16} /></button><button className="text-button" onClick={openSetup}>Change game</button></div> : <button className="button primary" disabled={busy || !bothConnected || Boolean(session && snapshot?.rematch.includes(session.player))} onClick={() => void rematch()}>{session && snapshot?.rematch.includes(session.player) ? 'Waiting for their rematch…' : snapshot?.rematch.length ? 'Accept rematch' : 'Play again together'}</button>)}</div>
          <div className="players-list">{PLAYERS.map(player => <div className={`player-card ${!finished && game.turn === player ? 'active' : ''}`} key={player}>
            <div className="player-top"><span className="player-avatar" data-player={player}><span /></span><div className="player-identity"><h3 className="player-name">{!practice && mode === 'local' ? <button className="player-name-edit" aria-label={`Edit ${player === 'P1' ? 'player one' : 'player two'} name`} onClick={() => { setEditNames(localNames); setDialog('names') }}><span>{names[player]}</span><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><path d="m15 5 4 4M4 20l4-1L20 7a2.8 2.8 0 0 0-4-4L4 15Z" /></svg></button> : <>{names[player]}{session?.player === player && <small> (you)</small>}</>}</h3><span className="player-color">{theme.colors[player]} stones</span></div>{!finished && game.turn === player && <span className="player-turn">{game.capturePending ? 'Capture' : 'To play'}</span>}{game.winner === player && <span className="player-turn">Winner</span>}</div>
            <div className="player-stats"><span className="stat"><strong>{pieceCount(game, player)}</strong> on board</span><span className="stat"><strong>{rules.stones - game.placed[player]}</strong> in hand</span><span className="stat"><strong>{game.placed[player] - pieceCount(game, player)}</strong> lost</span></div>
            <div className="reserve-stones" aria-label={`${rules.stones - game.placed[player]} stones remaining in hand`}>{Array.from({ length: rules.stones }, (_, index) => <i key={index} data-player={player} data-used={index >= rules.stones - game.placed[player]} />)}</div>
          </div>)}</div>

          <div className="match-tools"><button className="text-button" onClick={() => { setHistoryPage(Math.max(0, Math.ceil(game.history.length / 5) - 1)); setDialog('history') }}>History <span>{game.history.length}</span></button>{mode === 'online' && <button className="text-button" onClick={() => setDialog('room')}>Room & invite</button>}{mode === 'local' && practice && <button className="text-button" disabled={!undoStack.length} onClick={undo}>Undo</button>}</div>
          <div className="sidebar-actions"><button className="text-button" onClick={() => { if (mode === 'local' || finished || !bothConnected) { openSetup(); if (mode === 'online' && !bothConnected) setSetupMode('local') } else setDialog('resign') }} disabled={busy}><Icon name={mode === 'local' || finished ? 'refresh' : 'close'} size={15} />{mode === 'online' && !finished && !bothConnected ? 'Leave room' : mode === 'local' || finished ? 'New game' : 'Resign game'}</button><span className="mode-status">{mode === 'local' ? 'Saved on this device' : 'Private · live game'}</span></div>
        </aside>
      </div>
    </main>}

    {notice && <div className="notice" role="status">{notice}<button className="icon-button" onClick={() => setNotice('')} aria-label="Dismiss message"><Icon name="close" size={15} /></button></div>}
    {dialog === 'names' && mode === 'local' && <Modal title="Player names" close={closeDialog}><form onSubmit={event => { event.preventDefault(); setLocalNames({ P1: editNames.P1.trim() || 'Player one', P2: editNames.P2.trim() || 'Player two' }); closeDialog() }}><div className="setup-fields"><div className="field"><label htmlFor="edit-player-one">Player one</label><input id="edit-player-one" value={editNames.P1} onChange={event => setEditNames({ ...editNames, P1: event.target.value })} maxLength={24} placeholder="Player one" autoComplete="off" /></div><div className="field"><label htmlFor="edit-player-two">Player two</label><input id="edit-player-two" value={editNames.P2} onChange={event => setEditNames({ ...editNames, P2: event.target.value })} maxLength={24} placeholder="Player two" autoComplete="off" /></div></div><div className="form-actions"><button type="button" className="button secondary" onClick={closeDialog}>Cancel</button><button className="button primary" type="submit">Save names</button></div></form></Modal>}
    {dialog === 'settings' && <Modal title="Settings" close={closeDialog}><SettingsPanel name={profile || 'Guest'} account={accountSession} onAccount={updateAccount} /></Modal>}
    {dialog === 'account' && <Modal title="Your player account" close={closeDialog}><AccountPanel account={accountSession} onAccount={updateAccount} onResume={code => { setRoomCode(code); void enterRoom(true, code) }} /></Modal>}

    {profile && dialog === 'rules' && <Modal title="How to play" close={closeDialog}><p className="rules-version">{guideRules.name}</p><div className="help-page"><h3>{['Place your stones', 'Make a mill', 'Move and win', 'Your controls'][helpPage]}</h3><p>{[
`Take turns placing your ${guideRules.stones} stones on empty points. Player one begins; each rematch swaps who goes first.`,
guideRules.firstMillWins ? 'Three stones along a marked straight line win immediately. There are no captures in this version.' : 'Make three along a marked straight line to capture any opposing stone, even one in a mill. A double mill earns one capture. Finish the capture before the next turn.',
guideRules.firstMillWins ? 'After placement, move to adjacent connected empty points until a player makes a mill.' : 'After placement, select a stone and move it to an adjacent empty point. There is no flying. Reduce your rival to two stones to win. Blocked players skip; a full twelve-stone board draws after pending captures.',
'Tap or click to place. To move, select your stone, then its destination. Keyboard: Tab or arrow keys to navigate, Enter or Space to play, Escape to deselect.'
][helpPage]}</p></div><div className="pager"><button className="button secondary" disabled={helpPage === 0} onClick={() => setHelpPage(helpPage - 1)}>Back</button><span>{helpPage + 1} / 4</span><button className="button primary" onClick={() => helpPage === 3 ? closeDialog() : setHelpPage(helpPage + 1)}>{helpPage === 3 ? 'Play' : 'Next'}</button></div></Modal>}

    {profile && dialog === 'history' && <Modal title="Move history" close={closeDialog}><ol className="move-list paged-history">{game.history.slice(historyPage * 5, historyPage * 5 + 5).map(move => <li className="move-row" key={move.id}><span className="move-number">{move.id}</span><i className="move-dot" data-player={move.player} /><span>{move.text}</span></li>)}</ol>{!game.history.length && <p className="modal-copy">Your first move starts the story.</p>}<div className="pager"><button className="button secondary" disabled={historyPage === 0} onClick={() => setHistoryPage(historyPage - 1)}>Previous</button><span>{historyPage + 1} / {Math.max(1, Math.ceil(game.history.length / 5))}</span><button className="button secondary" disabled={(historyPage + 1) * 5 >= game.history.length} onClick={() => setHistoryPage(historyPage + 1)}>Next</button></div></Modal>}

    {profile && dialog === 'room' && session && <Modal title="Your private room" close={closeDialog}><p className="modal-copy">{bothConnected ? 'Both players connected' : 'Waiting for your friend to connect'}</p><p className="room-code">{session.code}</p><button className="button primary" onClick={() => void copyInvite()}>Copy invite</button></Modal>}

    {STYLE_CHOICE && profile && dialog === 'styles' && <Modal title="Board & coins" close={closeDialog}>
      <Appearance skin={skin} coin={coinStyle} onSkin={setSkin} onCoin={setCoinStyle} />
      <button className="button primary" onClick={closeDialog}>Back to the board<Icon name="arrow" size={16} /></button>
    </Modal>}

    {profile && dialog === 'online' && <Modal title="Join your friend." close={dismissDialog} locked={busy}><p className="modal-copy">{basicLaunch?'Check the room code.':'Enter your name and room code.'} You’ll play the version chosen by your host.</p><form onSubmit={e => { e.preventDefault(); void enterRoom(true) }}><fieldset className="join-fieldset" disabled={busy}><div className="field"><label htmlFor="join-name">Your name</label><input id="join-name" readOnly={basicLaunch} value={roomName} onChange={e => setRoomName(e.target.value)} maxLength={24} placeholder="What should we call you?" autoComplete="nickname" required /></div><div className="field"><label htmlFor="room-code">Room code</label><input id="room-code" value={roomCode} onChange={e => setRoomCode(e.target.value.toUpperCase().replace(/[^A-Z2-9]/g, ''))} maxLength={6} minLength={6} placeholder="ABC234" autoCapitalize="characters" autoComplete="off" spellCheck={false} required /></div>{formError && <p className="form-error" role="alert">{formError}</p>}<button className="button primary setup-start" type="submit">{busy ? 'Joining…' : 'Join room'}<Icon name="arrow" size={16} /></button></fieldset></form></Modal>}

    {profile && dialog === 'new' && <Modal title="Set up a new game." close={dismissDialog} locked={busy}>{setupForm()}</Modal>}

    {profile && dialog === 'resign' && <Modal title="Leave this one to your rival?" close={closeDialog}><p className="modal-copy">Resigning awards this game to {names[otherPlayer(session?.player || game.turn)]}. You can both request a rematch afterward.</p><div className="form-actions"><button className="button secondary" onClick={closeDialog}>Keep playing</button><button className="button danger" onClick={() => { closeDialog(); void act({ type: 'resign' }) }}>Resign game</button></div></Modal>}
  </div>
}

export default App

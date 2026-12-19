import { basicLaunch } from '../lib/practice'
import { VARIANTS, getVariant, type Player, type VariantId } from '../../shared/game'

interface GameSetupProps {
  practice:boolean
  onPractice:(value:boolean)=>void
  variant: VariantId
  mode: 'local' | 'online'
  names: Record<Player, string>
  onlineName: string
  busy: boolean
  error: string
  replacing: boolean
  onVariant: (value: VariantId) => void
  onMode: (value: 'local' | 'online') => void
  onNames: (value: Record<Player, string>) => void
  onOnlineName: (value: string) => void
  onStart: () => void
  onJoin: () => void
  onCancel?: () => void
  /** First visit: one Play button with the defaults, and the full form behind Change game. */
  quick?: boolean
  onCustomize?: () => void
}

export function GameSetup(props: GameSetupProps) {
  const selected = getVariant(props.variant)
  if (props.quick) return <form className="game-setup quick-start" onSubmit={event => { event.preventDefault(); props.onStart() }}>
    <button className="button primary setup-start quick-play" type="submit">Play<span aria-hidden="true">→</span></button>
    <p className="quick-meta">{props.practice ? 'Against the computer' : props.mode === 'online' ? 'Private online room' : 'Two players, one device'} · {selected.stones} stones · You move first</p>
    <button type="button" className="text-button quick-change" onClick={props.onCustomize}>Change game</button>
  </form>
  return <form className="game-setup" onSubmit={event => { event.preventDefault(); props.onStart() }}>
    <fieldset disabled={props.busy}>
      <legend className="setup-section-title">{basicLaunch?'Choose an opponent':'Play with a friend'}</legend>
      <div className={basicLaunch?'setup-modes platform-modes':'setup-modes'} aria-label="Choose play mode">
        {basicLaunch ? <>
          <button type="button" className={props.mode==='local'&&props.practice?'active':''} aria-pressed={props.mode==='local'&&props.practice} onClick={()=>{props.onMode('local');props.onPractice(true)}}>Computer</button>
          <button type="button" className={props.mode==='local'&&!props.practice?'active':''} aria-pressed={props.mode==='local'&&!props.practice} onClick={()=>{props.onMode('local');props.onPractice(false)}}>Same device</button>
          <button type="button" className={props.mode==='online'?'active':''} aria-pressed={props.mode==='online'} onClick={()=>props.onMode('online')}>Online room</button>
        </> : <>
        <button type="button" className={props.mode === 'local' ? 'active' : ''} aria-pressed={props.mode === 'local'} onClick={() => props.onMode('local')}>Same device</button>
        <button type="button" className={props.mode === 'online' ? 'active' : ''} aria-pressed={props.mode === 'online'} onClick={() => props.onMode('online')}>Online room</button></>}
      </div>
      <p className="setup-section-title" id="version-label">Choose your game</p>
      <div className="setup-variants" role="group" aria-labelledby="version-label">
        {VARIANTS.map(version => <button type="button" key={version.id} className={`setup-variant ${props.variant === version.id ? 'selected' : ''}`} aria-pressed={props.variant === version.id} aria-label={`${version.stones} stones${version.id === 'nine' ? ', the original' : ''}`} onClick={() => props.onVariant(version.id)}>
          <span className="setup-preview"><svg viewBox="-5 -5 110 110" fill="none" aria-hidden="true">
            {version.points.flatMap(point => version.adjacency[point.id].filter(to => to > point.id).map(to => <line key={`${point.id}-${to}`} x1={point.x} y1={point.y} x2={version.points[to].x} y2={version.points[to].y} />))}
            {version.points.map(point => <circle key={point.id} cx={point.x} cy={point.y} r="2.8" />)}
          </svg></span>
          <span><strong className="setup-count">{version.stones} stones</strong><span className="setup-variant-name">{version.id === 'three' ? 'First mill wins' : version.id === 'six' ? 'Small & strategic' : version.id === 'nine' ? 'The original' : 'Diagonal connections'}</span></span>
          {props.variant === version.id && <span className="setup-check" aria-hidden="true">✓</span>}
        </button>)}
      </div>
      <p className="setup-ruleline">{selected.stones} stones each · {selected.points.length} points · {selected.firstMillWins ? 'First line of three wins' : 'Make mills and capture'}.</p>
      <div className="setup-fields">
        {props.mode === 'local' ? <>
          <div className="field"><label htmlFor="player-one-name">Player one</label><input id="player-one-name" value={props.names.P1} onChange={event => props.onNames({ ...props.names, P1: event.target.value })} maxLength={24} placeholder="Player one" autoComplete="off" /></div>
          <div className="field"><label htmlFor="player-two-name">Player two</label><input id="player-two-name" disabled={props.practice} value={props.practice?'Computer':props.names.P2} onChange={event => props.onNames({ ...props.names, P2: event.target.value })} maxLength={24} placeholder="Player two" autoComplete="off" /></div>
        </> : <div className="field"><label htmlFor="online-player-name">Your name</label><input id="online-player-name" readOnly={basicLaunch} value={props.onlineName} onChange={event => props.onOnlineName(event.target.value)} maxLength={24} placeholder="Your name" autoComplete="nickname" required /></div>}
      </div>
      {props.replacing && props.mode === 'local' && <p className="setup-replace-note">Starting a new game replaces your current local match.</p>}
      {props.error && <p className="form-error" role="alert">{props.error}</p>}
      <button className="button primary setup-start" type="submit" disabled={props.busy}>{props.busy ? 'Creating your room…' : props.mode === 'local' ? 'Start game' : 'Create private room'}<span aria-hidden="true">→</span></button>
      <div className="setup-links">{(!basicLaunch || props.mode==='online') && <button type="button" className="text-button" onClick={props.onJoin}>Have a room code? Join a friend</button>}{props.onCancel && <button type="button" className="text-button setup-cancel" onClick={props.onCancel}>Back to game</button>}</div>
    </fieldset>
  </form>
}

import { useEffect, useRef, useState } from 'react'
import type { GameState } from '../../shared/game'
import type { CoinStyle, SkinId } from './skins'
import { GameAudio, readSoundPreference, SOUND_KEY } from './GameAudio'
import { transitionSound, type SoundOptions } from './soundScore'

export function useGameAudio(game: GameState, scope: string, active: boolean, style: CoinStyle, skin: SkinId, muted = false) {
  const [engine] = useState(() => new GameAudio())
  const [preference, setSound] = useState(readSoundPreference)
  const sound = preference && !muted
  const previous = useRef({ game, scope, active })
  const options = (): SoundOptions => ({ style, skin, reduced: matchMedia('(prefers-reduced-motion: reduce)').matches })
  useEffect(() => {
    engine.setEnabled(sound)
    try { localStorage.setItem(SOUND_KEY, preference ? 'on' : 'off') } catch { /* Storage is optional. */ }
    // Capture phase unlocks Web Audio for mouse, keyboard, and touch before an action.
    const unlock = () => { if (sound) void engine.unlock() }
    const visibility = () => { if (document.hidden) engine.pause() }
    window.addEventListener('pointerdown', unlock, true)
    window.addEventListener('keydown', unlock, true)
    document.addEventListener('visibilitychange', visibility)
    return () => { window.removeEventListener('pointerdown', unlock, true); window.removeEventListener('keydown', unlock, true); document.removeEventListener('visibilitychange', visibility) }
  }, [engine, sound, preference])
  useEffect(() => () => engine.dispose(), [engine])
  useEffect(() => {
    const before = previous.current
    previous.current = { game, scope, active }
    if (scope !== before.scope || !active || !before.active || game.revision < before.game.revision ||
      game.history.length < before.game.history.length || game.variant !== before.game.variant) { engine.cancel(); return }
    const cue = transitionSound(before.game, game)
    if (cue) engine.play(cue, { style, skin, reduced: matchMedia('(prefers-reduced-motion: reduce)').matches })
  }, [game, scope, active, style, skin, engine])
  function toggleSound() {
    if (muted) return
    const enabled = !sound
    engine.setEnabled(enabled); setSound(enabled)
    if (enabled) void engine.unlock().then(() => engine.play({ event: 'enable', pan: 0 }, options()))
  }
  return { sound, toggleSound, selectSound: () => engine.play({ event: 'select', pan: 0 }, options()) }
}

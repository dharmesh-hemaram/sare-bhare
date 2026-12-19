import { coinSet } from './collections'
import { getVariant, type GameState } from '../../shared/game'
import type { CoinStyle, SkinId } from './skins'
import { PIECE_DURATIONS } from './pieceMotion'

export type SoundEvent = 'select' | 'place' | 'move' | 'capture' | 'enable'
export interface SoundCue { event: SoundEvent; pan: number; mill?: boolean; result?: 'win' | 'draw' }
export interface SoundOptions { style: CoinStyle; skin: SkinId; reduced: boolean }
export interface SoundVoice {
  kind: 'tone' | 'noise'; at: number; duration: number; frequency: number; endFrequency?: number
  gain: number; wave?: OscillatorType; filter?: BiquadFilterType; q?: number; attack?: number; pan: number
}

/** Only a new, consecutive authoritative action is audible. Restores/presence cannot replay it. */
export function transitionSound(before: GameState, after: GameState): SoundCue | null {
  if (before.variant !== after.variant || after.revision !== before.revision + 1 ||
    before.winner || before.draw || after.history.length <= before.history.length ||
    before.history.some((entry, i) => entry.id !== after.history[i]?.id || entry.kind !== after.history[i]?.kind || entry.text !== after.history[i]?.text || entry.player !== after.history[i]?.player)) return null
  const action = after.history.slice(before.history.length).find(entry => entry.kind !== 'skip')
  if (!action) return null
  const result = after.winner ? 'win' : after.draw ? 'draw' : undefined
  // A resignation has a result cue, without inventing an impact on a board point.
  if (action.kind === 'resign') return { event: 'select', pan: 0, result }
  const ids = action.kind === 'capture' ? before.stoneIds : after.stoneIds
  const at = ids.findIndex((id, i) => id !== (action.kind === 'capture' ? after : before).stoneIds[i] && id !== null)
  const x = at < 0 ? 50 : pointX(after, at)
  return { event: action.kind as 'place' | 'move' | 'capture', pan: (x - 50) / 110,
    mill: after.mill.length > 0 && (after.capturePending || Boolean(after.winner)), result }
}

// Keep board geometry shared with gameplay, including the smaller versions.
function pointX(state: GameState, at: number) { return getVariant(state).points[at].x }

/** Layered, deliberately short scores. No downloads, loops, timers, or rule changes. */
export function soundScore(cue: SoundCue, options: SoundOptions): SoundVoice[] {
  const score: SoundVoice[] = [], pan = Math.max(-.45, Math.min(.45, cue.pan))
  const tone = (at: number, duration: number, frequency: number, gain: number, endFrequency = frequency, wave: OscillatorType = 'sine', attack = .004) => score.push({ kind: 'tone', at, duration, frequency, gain, endFrequency, wave, attack, pan })
  const noise = (at: number, duration: number, frequency: number, gain: number, filter: BiquadFilterType = 'bandpass', attack = .008) => score.push({ kind: 'noise', at, duration, frequency, gain, filter, q: .75, attack, pan })
  const chime = (at: number, frequency: number, gain = .11, duration = .38) => {
    tone(at, duration, frequency, gain, frequency * .999, 'sine', .008)
    tone(at, duration * .65, frequency * 2.01, gain * .18)
  }
  const tap = (at: number, strength = 1) => {
    const skin = options.skin
    if (skin === 'glass') { chime(at, 659, .15 * strength, .24); tone(at, .09, 1320, .025 * strength); return }
    const wood = ['wood', 'water', 'mountains', 'trees', 'forest'].includes(skin)
    const sand = skin === 'beach' || skin === 'grass'
    tone(at, wood ? .105 : .14, wood ? 235 : 190, .24 * strength, wood ? 145 : 115, 'sine')
    tone(at, .055, wood ? 610 : 920, .045 * strength, wood ? 420 : 680, 'triangle')
    noise(at, sand ? .1 : .045, sand ? 800 : wood ? 1400 : 2300, .2 * strength, 'lowpass', .002)
  }
  const duration = options.reduced ? .14 : PIECE_DURATIONS[options.style] / 1000
  let finish = 0
  if (cue.event === 'enable') { chime(0, 392, .09, .18); chime(.08, 523.25, .09, .24); return score }
  if (cue.event === 'select') { if (!cue.result) tone(0, .065, 430, .065, 320); }
  if (cue.event === 'place') {
    finish = options.reduced ? 0 : duration * .64
    noise(0, Math.max(.06, finish), 1700, .035, 'bandpass', .02)
    tap(finish)
    if (options.style === 'robot') tone(0, .09, 280, .035, 390, 'triangle')
    if (options.style === 'bird') { tone(0, .075, 1480, .035, 1950); tone(.08, .065, 1830, .025, 1390) }
    if (options.style === 'skull') tone(0, Math.max(.14, finish), 150, .055, 230, 'sine', .035)
  }
  if (cue.event === 'move') {
    finish = duration
    if (options.reduced) tap(0)
    else if (options.style === 'classic') noise(0, duration * .85, 900, .075, 'lowpass', .025)
    else if (options.style === 'animal') for (const t of [.16, .49, .82]) { noise(duration * t, .065, 700, .12, 'lowpass', .003); tone(duration * t, .07, 160, .07, 95) }
    else if (options.style === 'robot') {
      tone(0, duration * .8, 175, .035, 360, 'triangle', .025)
      for (const t of [.16, .36, .56, .76]) { tone(duration * t, .045, 720, .055, 410, 'triangle'); noise(duration * t, .025, 2800, .05) }
    } else if (options.style === 'human') for (const t of [.1, .3, .5, .7, .9]) { noise(duration * t, .06, 1100, .11, 'lowpass', .003); tone(duration * t, .055, 190, .055, 110) }
    else if (options.style === 'bird') {
      for (const t of [.08, .24, .4, .56, .72]) noise(duration * t, .13, 1400, .08, 'bandpass', .035)
      tone(.02, .09, 1500, .04, 2100); tone(.14, .08, 1950, .03, 1450)
    } else if (options.style === 'skull') {
      noise(0, duration * .9, 650, .09, 'bandpass', .08)
      tone(0, duration, 175, .075, 265, 'sine', .06); tone(.1, duration * .75, 354, .025, 526, 'sine', .06)
    }
    const set = coinSet(options.style)
    if (set && !options.reduced) {
      tone(0, duration * .55, set.note, .05, set.note * 1.5, 'sine', .025)
      chime(duration * .58, set.note * 1.5, .04, .2)
    }
    if (!options.reduced) tap(finish, .72)
  }
  if (cue.event === 'capture') {
    noise(0, .26, 1900, .13, 'bandpass', .025)
    chime(.025, 523.25, .10, .24); chime(.11, 392, .085, .28)
    finish = .25
  }
  // Results supersede the mill phrase so the final move doesn't play two fanfares.
  if (cue.result) {
    const notes = cue.result === 'win' ? [392, 523.25, 659.25, 783.99] : [392, 493.88, 587.33]
    notes.forEach((hz, i) => chime(finish + .11 + i * .14, hz, .105, i === notes.length - 1 ? .65 : .38))
  } else if (cue.mill) [523.25, 659.25, 783.99].forEach((hz, i) => chime(finish + .07 + i * .11, hz, .09, .32))
  return score
}

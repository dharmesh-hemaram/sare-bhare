import assert from 'node:assert/strict'
import test from 'node:test'
import { applyAction, initialGame, type GameState } from '../shared/game'
import { soundScore, transitionSound, type SoundCue } from '../src/lib/soundScore'
import { COIN_STYLES, SKINS } from '../src/lib/skins'

const place = (s: GameState, to: number) => applyAction(s, s.turn, { type: 'place', to })
test('sound transitions identify placement, mill, capture and their board positions', () => {
  let s = initialGame()
  const next = place(s, 0); assert.deepEqual(transitionSound(s, next), { event: 'place', pan: -45 / 110, mill: false, result: undefined })
  s = [0,8,1,9].reduce(place, s)
  const mill = place(s, 2); assert.equal(transitionSound(s, mill)?.mill, true)
  const capture = applyAction(mill, 'P1', { type: 'capture', at: 8 })
  assert.equal(transitionSound(mill, capture)?.event, 'capture'); assert.ok(transitionSound(mill, capture)!.pan < 0)
})
test('sound comes from the moved stone destination while its stable ID is preserved', () => {
  const s = initialGame(); s.placed = { P1: 9, P2: 9 }
  for (const [owner, points] of [['P1',[0,8,16]],['P2',[2,4,6]]] as const) points.forEach((at, i) => { s.board[at] = owner; s.stoneIds[at] = `${owner}-${i+1}` })
  const next = applyAction(s, 'P1', { type: 'move', from: 0, to: 1 })
  assert.equal(transitionSound(s, next)?.event, 'move'); assert.equal(transitionSound(s, next)?.pan, 0)
})
test('duplicate snapshots, missed revisions, resets and different variants stay silent', () => {
  const s = place(initialGame(), 0), next = place(s, 8)
  assert.equal(transitionSound(s, structuredClone(s)), null)
  assert.equal(transitionSound(initialGame(), next), null)
  assert.equal(transitionSound(next, initialGame()), null)
  assert.equal(transitionSound(s, initialGame('six')), null)
  const unrelated = structuredClone(next); unrelated.history[0].text = 'Different match'
  assert.equal(transitionSound(s, unrelated), null)
})
test('first-mill wins and resignation have result cues without an extra mill fanfare', () => {
  let s = initialGame('three'); s = [0,3,1,4].reduce(place, s)
  const win = place(s, 2), cue = transitionSound(s, win)!
  assert.equal(cue.result, 'win'); assert.equal(cue.mill, true)
  const options = { style: 'classic', skin: 'wood', reduced: false } as const
  assert.deepEqual(soundScore(cue, options), soundScore({ ...cue, mill: false }, options))
  const resign = applyAction(initialGame(), 'P2', { type: 'resign' })
  assert.deepEqual(transitionSound(initialGame(), resign), { event: 'select', pan: 0, result: 'win' })
})
test('all families, board materials and events produce finite short, modest-gain scores', () => {
  for (const style of COIN_STYLES) for (const skin of SKINS) for (const event of ['enable','select','place','move','capture'] as const) {
    const voices = soundScore({ event, pan: 2, mill: event === 'place' }, { style: style.id, skin: skin.id, reduced: false })
    assert.ok(voices.length > 0 && voices.length < 40)
    for (const v of voices) { assert.ok(v.at >= 0 && v.at + v.duration < 2.5); assert.ok(v.duration > 0); assert.ok(v.gain > 0 && v.gain <= .25); assert.ok(v.frequency > 0 && v.frequency < 8000); assert.ok(Math.abs(v.pan) <= .45) }
  }
})
test('character movement and material landing scores are distinct', () => {
  const cue: SoundCue = { event: 'move', pan: 0 }
  assert.equal(new Set(COIN_STYLES.map(s => JSON.stringify(soundScore(cue, { style: s.id, skin: 'wood', reduced: false })))).size, COIN_STYLES.length)
  const wood = soundScore({ event: 'place', pan: 0 }, { style: 'classic', skin: 'wood', reduced: false })
  const glass = soundScore({ event: 'place', pan: 0 }, { style: 'classic', skin: 'glass', reduced: false })
  assert.notDeepEqual(wood, glass)
})
test('reduced motion removes movement footsteps and settles the audio promptly', () => {
  for (const style of COIN_STYLES) {
    const voices = soundScore({ event: 'move', pan: 0 }, { style: style.id, skin: 'wood', reduced: true })
    assert.equal(voices.length, 3); assert.ok(voices.every(v => v.at === 0))
  }
})

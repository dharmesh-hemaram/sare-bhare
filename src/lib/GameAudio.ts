import { soundScore, type SoundCue, type SoundOptions, type SoundVoice } from './soundScore'

export const SOUND_KEY = 'sare-bhare.sound.v1'
export function readSoundPreference(): boolean {
  try { return localStorage.getItem(SOUND_KEY) === 'on' } catch { return false }
}

const noiseBuffers = new WeakMap<BaseAudioContext, AudioBuffer>()

/** Shared by live playback and OfflineAudioContext verification/audition. */
export function renderScore(context: BaseAudioContext, destination: AudioNode, score: SoundVoice[], start = context.currentTime + .008) {
  const sources: AudioScheduledSourceNode[] = [], nodes: AudioNode[] = []
  const bus = context.createGain(); bus.connect(destination); nodes.push(bus)
  // A deterministic noise buffer gives soft impacts without a downloaded sample pack.
  let noise = noiseBuffers.get(context)
  if (!noise) {
    noise = context.createBuffer(1, context.sampleRate, context.sampleRate)
    const data = noise.getChannelData(0); let seed = 7483
    for (let i = 0; i < data.length; i++) { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; data[i] = (seed / 4294967296) * 2 - 1 }
    noiseBuffers.set(context, noise)
  }
  for (const voice of score) {
    const at = start + voice.at, end = at + voice.duration
    const envelope = context.createGain(), panner = context.createStereoPanner()
    const attack = Math.min(voice.attack ?? .004, voice.duration * .4)
    envelope.gain.setValueAtTime(.0001, at)
    envelope.gain.exponentialRampToValueAtTime(Math.max(.0001, voice.gain), at + attack)
    envelope.gain.exponentialRampToValueAtTime(.0001, end)
    panner.pan.value = voice.pan
    envelope.connect(panner).connect(bus); nodes.push(envelope, panner)
    if (voice.kind === 'tone') {
      const source = context.createOscillator(); source.type = voice.wave ?? 'sine'
      source.frequency.setValueAtTime(voice.frequency, at)
      source.frequency.exponentialRampToValueAtTime(voice.endFrequency ?? voice.frequency, end)
      source.connect(envelope); source.start(at); source.stop(end + .01); sources.push(source); nodes.push(source)
    } else {
      const source = context.createBufferSource(), filter = context.createBiquadFilter()
      source.buffer = noise; source.loop = true; filter.type = voice.filter ?? 'bandpass'
      filter.frequency.value = voice.frequency; filter.Q.value = voice.q ?? .75
      source.connect(filter).connect(envelope); source.start(at); source.stop(end + .01); sources.push(source); nodes.push(source, filter)
    }
  }
  let disposed = false
  const dispose = () => { if (disposed) return; disposed = true; for (const node of nodes) node.disconnect() }
  const stop = () => { for (const source of sources) { try { source.stop() } catch { /* Already ended. */ } } dispose() }
  const done = Promise.all(sources.map(source => new Promise<void>(resolve => { source.onended = () => resolve() }))).then(dispose)
  return { stop, done }
}

/** One lazily unlocked context. Muting cancels scheduled tails and never queues old moves. */
export class GameAudio {
  private context: AudioContext | null = null
  private master: GainNode | null = null
  private active = new Set<ReturnType<typeof renderScore>>()
  private enabled = false
  setEnabled(value: boolean) { this.enabled = value; if (!value) this.pause() }
  async unlock() {
    if (!this.enabled) return
    try {
      if (!this.context) {
        const Audio = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
        if (!Audio) return
        this.context = new Audio({ latencyHint: 'interactive' })
        this.master = this.context.createGain(); this.master.gain.value = .58
        const limiter = this.context.createDynamicsCompressor()
        limiter.threshold.value = -10; limiter.knee.value = 12; limiter.ratio.value = 6; limiter.attack.value = .003; limiter.release.value = .12
        this.master.connect(limiter).connect(this.context.destination)
      }
      if (this.context.state !== 'running' && this.context.state !== 'closed') await this.context.resume()
    } catch { /* Audio remains optional when a browser or device blocks playback. */ }
  }
  play(cue: SoundCue, options: SoundOptions) {
      // Never hold an event waiting for an autoplay unlock: it would replay a stale move.
      if (!this.enabled || document.hidden || this.context?.state !== 'running' || !this.master) return
      // Cap rapid interaction polyphony; release the oldest score before another starts.
      if (this.active.size >= 6) { const oldest = this.active.values().next().value; oldest?.stop(); if (oldest) this.active.delete(oldest) }
      const playback = renderScore(this.context, this.master, soundScore(cue, options))
      this.active.add(playback); void playback.done.then(() => this.active.delete(playback))
  }
  cancel() { for (const playback of this.active) playback.stop(); this.active.clear() }
  pause() { this.cancel(); if (this.context?.state === 'running') void this.context.suspend().catch(() => {}) }
  dispose() { this.cancel(); if (this.context && this.context.state !== 'closed') void this.context.close().catch(() => {}); this.context = null; this.master = null }
}

import { predict } from './arranger.js'

export const gestures = ['nota limpa', 'boca abrindo', 'vibrato', 'deslize']

// One continuous stem per lead. Never slide between two different parts.
export function articulate(events, bpm, enabled) {
  const last = new Map(),
    beat = 60 / bpm
  for (const e of events) {
    delete e.ota
    const lane = e.part || 'melody'
    if (
      !enabled ||
      !['melody', 'voice', 'support'].includes(lane) ||
      e.audioOnly ||
      e.raw ||
      !Number.isFinite(e.m) ||
      !e.d
    )
      continue
    const prev = last.get(lane)
    last.set(lane, e)
    const gap = prev ? Math.max(0, e.t - prev.t - prev.d) : 1
    const distance = prev ? prev.m - e.m : 0
    const scores = predict('otamatone', [
      Math.min(1, e.d / 1.2),
      Math.min(1, e.d / beat / 3),
      Math.min(1, e.v ?? 0.7),
      Math.min(1, Math.abs(distance) / 12),
      Math.min(1, gap / 0.24),
      +!!e.full,
      +(lane === 'voice'),
    ])
    let gesture = scores.indexOf(Math.max(...scores))
    if (
      gesture === 3 &&
      (gap > 0.1 || Math.abs(distance) > 5 || !distance || e.d < 0.17)
    )
      gesture = 0
    if (gesture === 2 && e.d < 0.36) gesture = 0
    e.ota = { gesture, distance }
  }
}

// Mouth movement changes the resonance, not the target pitch. Delay vibrato
// until the pitch has settled. The very same curves run in the WAV export.
export function express(src, envelope, e, start, duration) {
  const { gesture, distance } = e.ota || {}
  if (gesture === 1) {
    const filter = src.context.createBiquadFilter()
    filter.type = 'peaking'
    filter.Q.value = 1.35
    const opening = Math.min(0.11, duration * 0.33)
    filter.frequency.setValueAtTime(580, start)
    filter.frequency.exponentialRampToValueAtTime(1750, start + opening)
    filter.frequency.exponentialRampToValueAtTime(960, start + duration * 0.93)
    filter.gain.setValueAtTime(-2, start)
    filter.gain.linearRampToValueAtTime(4.5, start + opening)
    filter.gain.linearRampToValueAtTime(0, start + duration)
    src.connect(filter).connect(envelope)
    return
  }
  if (gesture === 2 && duration > 0.32) {
    const span = duration - 0.23
    const n = Math.min(8192, Math.ceil(span * 80) + 1)
    const curve = Float32Array.from({ length: n }, (_, i) => {
      const t = (i * span) / (n - 1)
      return (
        17 *
        Math.min(1, t / 0.115, (span - t) / 0.06) *
        Math.sin(2 * Math.PI * 5.3 * t)
      )
    })
    src.detune.setValueCurveAtTime(curve, start + 0.23, span)
  }
  if (gesture === 3) {
    src.detune.setValueAtTime(distance * 100, start)
    src.detune.linearRampToValueAtTime(
      0,
      start + Math.min(0.07, duration * 0.25),
    )
  }
  src.connect(envelope)
}

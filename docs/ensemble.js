import { candidates, leadRow } from './lead.js'
import { predict } from './arranger.js'
import { transform } from './spectrum.js'

// Compare each proposed counterline with the simultaneously sounding lead.
// Energy already accounted for by the lead's overtones is weak evidence.
export function secondaryFeatures(list, main) {
  if (main.m == null || main.v < 0.0006) return []
  list = list.filter((p) => p.f >= 115)
  const f0 = 440 * 2 ** ((main.m - 69) / 12)
  const max = list.reduce((v, q) => Math.max(v, q.v), 0)
  const choices = []
  for (const { m, v, x } of candidates(list)) {
    const delta = m - main.m
    if (m < 43 || m > 88 || Math.abs(delta) < 1.45) continue
    const f = 440 * 2 ** ((m - 69) / 12)
    let direct = 0,
      total = 0,
      shared = 0,
      independent = 0,
      count = 0,
      partials = 0
    for (const p of list) {
      const k = Math.round(p.f / f),
        l = Math.round(p.f / f0)
      if (!k || k > 9 || Math.abs(p.f - k * f) > Math.max(5, 0.017 * p.f))
        continue
      const power = (p.v / max) ** 2
      total += power
      if (l && Math.abs(p.f - l * f0) < Math.max(6, 0.022 * p.f)) {
        shared += power
        continue
      }
      if (k === 1) direct = p.v / max
      else partials += power
      if (p.v > max * 0.1) count++
      independent = Math.max(independent, p.v / max)
    }
    if (independent < 0.055) continue
    const octave = Math.abs(delta - 12 * Math.round(delta / 12))
    const inputs = [
      ...x,
      Math.min(1, Math.max(0, (main.m - 42) / 40)),
      main.solo || 0,
      main.confidence || 0,
      0.5 + 0.5 * Math.tanh(delta / 12),
      octave / 6,
      Math.min(1, Math.abs(delta) / 12),
      direct,
      Math.min(1, partials),
      shared / (total || 1),
      independent,
      Math.min(1, count / 4),
      v / (v + main.v),
    ]
    choices.push({ x: inputs, m, v, direct })
  }
  return choices
}

const fft = transform(2048)
export const attackThreshold = 0.62

// Keep only supported pitches in the worker output. A quiet continuation
// can follow an established pitch, but cannot introduce a new part.
export function counterline(x, sr, main, peaks, recovered = null) {
  const notes = []
  let line
  function end() {
    if (
      line &&
      line.count >= 5 &&
      (line.strong >= 2 || (line.count >= 8 && line.weight / line.count > 0.4))
    ) {
      const m = line.sum / line.weight
      const confidence = line.weight / line.count
      // A period tracker can lock to a low common subharmonic of two
      // singers. Only substitute the spectral lead for a confirmed duet.
      if (recovered)
        for (const [index, pitch] of line.voices) {
          recovered[index] = pitch
          if (index + 1 < recovered.length) recovered[index + 1] = pitch
        }
      notes.push({
        t: line.t,
        d: line.last + 0.04 - line.t,
        m,
        v: Math.min(0.95, 0.35 + 0.55 * confidence),
        confidence,
      })
    }
    line = null
  }
  const dt = main.frames[1]?.t || 0.02
  for (let i = 0; i < main.frames.length; i += 2) {
    let f = main.frames[i]
    if (line && f.t - line.last > dt * 5) end()
    if (
      (!recovered && f.m == null) ||
      f.v < main.peak * (recovered ? 0.055 : 0.035) ||
      !f.v ||
      f.solo > 0.45
    )
      continue
    const list = peaks(
      fft(x, Math.round(f.t * sr)),
      sr / 2048,
      recovered ? 50 : 115,
      1800,
    )
    if (recovered) {
      const { choices, solo } = leadRow(list)
      if (!choices.length || solo > 0.45) continue
      // Preserve identity when two vowels briefly exchange loudness.
      const previous = line?.voices?.at(-1)?.[1]
      const level = Math.max(...choices.map((q) => q.v))
      const rank = (q) =>
        q.score +
        (1.6 * q.v) / level +
        (Math.abs(q.m - previous) < 1 ? 0.95 : 0)
      const primary = choices.reduce((a, b) => (rank(a) >= rank(b) ? a : b))
      f = { ...primary, t: f.t, solo }
    }
    let best = null
    for (const q of secondaryFeatures(list, f)) {
      const delta = Math.abs(q.m - f.m)
      if (delta < 2.25 || delta > 17.5 || Math.abs(delta - 12) < 1 || q.m < 46)
        continue
      const p = predict('counter', q.x)[1]
      const follows = line && Math.abs(q.m - line.sum / line.weight) < 0.85
      const score = p + (follows ? 0.2 : 0)
      if (
        p < (follows ? 0.23 : f.solo < 0.25 ? 0.38 : attackThreshold) ||
        (best && best.score >= score)
      )
        continue
      best = { ...q, p, follows, score }
    }
    if (!best) continue
    if (!best.follows) {
      end()
      line = { t: f.t, count: 0, sum: 0, weight: 0, strong: 0 }
      if (recovered) line.voices = []
    }
    if (recovered) line.voices.push([i, f.m])
    line.last = f.t
    line.count++
    line.strong += +(best.p >= (f.solo < 0.25 ? 0.5 : attackThreshold))
    line.sum += best.m * best.p
    line.weight += best.p
  }
  end()
  return notes
}

// A background line must hold its own against both the lead and the bass.
// Keep an independent lane only if a phrase survives these tests.
export function supportingNotes(notes, lead, bass, tune) {
  const distinct = (line) => {
    let i = 0
    return (e) => {
      while (i < line.length && line[i].t + line[i].d <= e.t) i++
      let same = 0
      for (let j = i; j < line.length && line[j].t < e.t + e.d; j++) {
        const n = line[j]
        if (Math.abs(e.m - n.m) < 1.4)
          same += Math.min(e.t + e.d, n.t + n.d) - Math.max(e.t, n.t)
      }
      return same < e.d * 0.4
    }
  }
  const result = notes
    .map((e) => ({ ...e, m: tune(e.m), part: 'support' }))
    .filter(distinct(lead))
    .filter(distinct(bass))
  return result.filter(
    (e, i) =>
      e.d >= 0.65 ||
      result[i - 1]?.t > e.t - 2.6 ||
      result[i + 1]?.t < e.t + 2.6,
  )
}

const lanes = ['melody', 'support', 'bass', 'chords', 'drums']
// Estimate which parts are sustained over a 2.5-second context. The network
// can soften an isolated detection but cannot add unobserved notes.
export function orchestrateActivity(events) {
  if (!events.length) return
  const bins = []
  for (const e of events) {
    if (e.off || e.audioOnly) continue
    const lane = e.part === 'voice' ? 0 : lanes.indexOf(e.part)
    if (lane < 0) continue
    const start = Math.floor(e.t * 2)
    const stop = Math.max(start + 1, Math.ceil((e.t + e.d) * 2))
    for (let j = start; j < stop; j++) {
      const row = (bins[j] ??= new Float32Array(5))
      const length = Math.min(e.t + e.d, (j + 1) / 2) - Math.max(e.t, j / 2)
      const strength = e.kind
        ? 0.35 + 0.42 * e.v
        : Math.min(1, length * 3) * (0.48 + 0.52 * (e.confidence ?? e.v))
      row[lane] = Math.min(1, row[lane] + strength)
    }
  }
  const blank = [0, 0, 0, 0, 0],
    cache = new Map()
  for (const e of events) {
    if (!['support', 'bass', 'drums', 'chords'].includes(e.part)) continue
    const lane = lanes.indexOf(e.part),
      at = Math.floor(e.t * 2)
    const key = at * 5 + lane
    if (!cache.has(key)) {
      const x = []
      for (let j = at - 2; j <= at + 2; j++)
        x.push(...(bins[Math.max(0, Math.min(bins.length - 1, j))] || blank))
      x.push(...lanes.map((_, k) => +(k === lane)))
      cache.set(key, predict('context', x)[1])
    }
    const sustained = e.d >= 0.4 || e.v > 0.84
    const belief = cache.get(key)
    e.v *= 1 - (1 - belief) * (sustained ? 0.08 : e.kind ? 0.34 : 0.27)
    if (e.part === 'chords' && bins[at]?.[1] > 0.3) e.v *= 0.78
  }
}

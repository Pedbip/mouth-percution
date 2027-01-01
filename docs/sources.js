import { analyze, reduce, rms, arrangeLine } from './dsp.js?v=240'
import { analyzeBand, peaks } from './band.js?v=240'
import { counterline } from './ensemble.js'
import { transform } from './spectrum.js'
import { candidates, traceLead } from './lead.js'

const rate = 22050,
  fft = transform(1024)
const limit = (x) => Math.max(0, Math.min(1, x))
const quantile = (values, q) =>
  [...values].sort((a, b) => a - b)[Math.floor(values.length * q)] || 0
export function envelope(x, sr) {
  const values = []
  for (let j = 0; j < x.length; j += Math.round(sr / 10))
    values.push(rms(x.subarray(j, j + Math.round(sr / 10))))
  return { values, reference: quantile(values, 0.89) }
}

// Measure the same log spectral centroid, low band and decay as the sampler
// library. For the kit, listen at the attacks belonging to that drum only.
export function describeSource(x, events) {
  const levels = envelope(x, rate)
  const top = levels.reference
  let total = 0,
    low = 0,
    moment = 0,
    tail = 0,
    weight = 0
  const positions = events
    ? events.map((e) => Math.round(e.t * rate) + 270)
    : levels.values.map((v, i) =>
        v >= Math.max(top * 0.3, 0.0002) ? i * 2205 + 1102 : -1,
      )
  const stride = Math.max(1, Math.ceil(positions.length / 800))
  for (let i = 0; i < positions.length; i += stride) {
    const at = positions[i]
    if (at < 0 || at >= x.length) continue
    const a = fft(x, at)
    let energy = 0
    for (let k = 1; k < a.length; k++) {
      const power = a[k] ** 2,
        hz = (k * rate) / 1024
      if (hz < 180) low += power
      moment += power * hz
      energy += power
    }
    total += energy
    const j = Math.floor(at / 2205),
      v = levels.values[j]
    if (v > 0) {
      tail += Math.min(v, levels.values[j + 2] || 0)
      weight += v
    }
  }
  return {
    bright: limit((Math.log2(1 + moment / (total || 1)) - 6) / 7),
    low: low / (total || 1),
    tail: tail / (weight || 1),
    level: rms(x),
  }
}

// Compare fundamental and partials with the period detector over the whole
// phrase. YIN can track a common subharmonic when several voices overlap.
export function vocalPath(x, sr, voice) {
  const spectrum = transform(2048)
  const rows = voice.frames.map((f) => {
    const choices = []
    if (f.v > voice.peak * 0.058) {
      const a = spectrum(
        x,
        Math.round(sr * f.t),
        Math.min(2048, Math.round(sr * 0.084)),
      )
      const list = peaks(a, sr / 2048, 47, Math.min(4400, sr * 0.47))
      for (const { m, x: p } of candidates(list)) {
        const period = f.m != null && Math.abs(f.m - m) < 0.78
        const confidence = limit(
          0.52 * p[2] + 0.35 * p[1] + 0.35 * Number(period),
        )
        if (confidence < 0.125) continue
        const score =
          1.3 * p[2] +
          0.52 * p[1] +
          0.5 * Number(period) +
          0.13 * p[8] -
          0.72 * p[7]
        choices.push({ m, v: f.v, score, confidence })
      }
      choices.sort((a, b) => b.score - a.score)
      const top = choices[0]?.score
      for (const c of choices) c.score -= top
    }
    return { choices, solo: 0 }
  })
  const path = traceLead(rows, voice.duration)
  for (const [i, f] of path.frames.entries()) {
    if (f.m != null) voice.recovered[i] = f.m
  }
}

export function readSources(stems, update, refine) {
  const { vocals, piano, other, bass, drums, effects } = stems
  update('Lendo o canto e as vozes de apoio…')
  let voice = analyze(vocals, rate, 'voice')
  for (const f of voice.frames) if (f.v < voice.peak * 0.058) f.m = null
  voice.recovered = new Float32Array(voice.frames.length)
  voice.support = counterline(
    ...reduce(vocals, rate),
    voice,
    peaks,
    voice.recovered,
  )
  vocalPath(vocals, rate, voice)
  let detail
  if (refine) {
    const harmony = refine(vocals, voice, stems.width)
    delete stems.width
    const choir = harmony.waves.choir
    if (choir) {
      stems.choir = choir
      for (let i = 0; i < vocals.length; i++) vocals[i] -= choir[i]
      voice = analyze(vocals, rate, 'voice')
      for (const f of voice.frames) if (f.v < voice.peak * 0.058) f.m = null
      voice.recovered = new Float32Array(voice.frames.length)
      vocalPath(vocals, rate, voice)
      const backingVoice = analyze(choir, rate, 'voice')
      for (const f of backingVoice.frames)
        if (f.v < backingVoice.peak * 0.085) f.m = null
      const sung = arrangeLine(backingVoice, {
        tune: 1,
        key: 0,
        mode: 'voice',
        grid: 0,
        scale: 'chrom',
      }).filter((e) => e.d > 0.12)
      voice.support = harmony.events.map(({ m, t, v, d, confidence }) => ({
        m,
        t,
        v,
        d,
        confidence,
      }))
      for (const e of sung)
        if (!harmony.events.some((n) => n.t < e.t + e.d && n.t + n.d > e.t))
          voice.support.push({ ...e, confidence: 0.6 })
      voice.support.sort((a, b) => a.t - b.t)
    } else voice.support = []
    update('Identificando instrumentos pelas notas e pelos harmônicos…')
    detail = refine(other)
  }
  const backing = new Float32Array(other.length)
  for (let i = 0; i < other.length; i++) backing[i] = other[i] + piano[i]
  const result = analyzeBand(
    ...reduce(backing, rate),
    backing,
    rate,
    (p) => update('Lendo instrumentos e batidas · ' + p + '%'),
    undefined,
    true,
    { kit: reduce(drums, rate)[0], drums, bass: reduce(bass, rate)[0] },
  )
  const hints = {
    voice: describeSource(vocals),
    melody: describeSource(backing),
    bass: describeSource(bass),
    effects: describeSource(effects),
  }
  hints.chords =
    rms(piano) > 0.18 * hints.melody.level
      ? describeSource(piano)
      : hints.melody
  hints.support = hints.voice
  for (const kind of ['kick', 'snare', 'hat'])
    hints[kind] = describeSource(
      drums,
      result.drums.filter((e) => e.kind === kind),
    )
  const levels = {}
  for (const [key, x] of Object.entries({
    voice: vocals,
    melody: backing,
    bass,
    drums,
    effects,
  }))
    levels[key] = envelope(x, rate)
  if (detail) {
    for (const [id, wave] of Object.entries(detail.waves)) {
      stems[id] = wave
      for (let i = 0; i < other.length; i++) other[i] -= wave[i]
      hints[id] = describeSource(wave)
      levels[id] = envelope(wave, rate)
    }
    if (stems.choir) {
      hints.support = describeSource(stems.choir)
      levels.support = envelope(stems.choir, rate)
    }
    result.sources = detail.events
    result.families = detail.stats
    result.choir = !!stems.choir
  }
  return { ...result, isolated: true, voice, hints, levels }
}

const at = (a, i) => a[i] || 0
function local(a, i) {
  return Math.max(at(a, i - 1) * 0.78, at(a, i), at(a, i + 1) * 0.85)
}

// Recreate a distinct swell only where the residual is locally prominent,
// using the register of a nearby played note. Never infer a pitch from hiss.
export function textureEvents(events, levels) {
  const a = levels.effects.values,
    out = []
  const line = events.filter(
    (e) =>
      !e.off &&
      !e.raw &&
      ['melody', 'voice'].includes(e.part) &&
      Number.isFinite(e.m),
  )
  let j = 0,
    last = -40
  for (let i = 2; i < a.length - 2; i++) {
    const v = a[i]
    if (
      i - last < 24 ||
      v < Math.max(0.0015, levels.effects.reference * 1.6) ||
      v < Math.max(...a.slice(i - 2, i + 3)) ||
      v < 0.34 * local(levels.melody.values, i) ||
      v < 0.16 * local(levels.drums.values, i)
    )
      continue
    while (j + 1 < line.length && line[j + 1].t <= i / 10) j++
    const e = line[j]
    if (!e || e.t > i / 10 || i / 10 - e.t - e.d > 0.68) continue
    out.push({
      part: 'effects',
      texture: true,
      t: i / 10,
      d: 0.22,
      m: e.m,
      v: 0.25 * limit(v / (levels.effects.reference * 3 + 0.001)),
    })
    last = i
  }
  return out
}

// Follow the dynamics of the input independently of the number of notes
// the recognizer happened to find. Reject bleed against the simultaneous mix.
export function followSource(events, energy, levels, withVoice = true) {
  if (!energy?.reference) return events
  const a = energy.values
  return events.filter((e) => {
    if (e.audioOnly || e.off || e.raw) return true
    const i = Math.floor(e.t * 10),
      peak = local(a, i)
    const role = { support: 'voice', chords: 'melody' }[e.part] || e.part
    const src = levels?.[e.source] || levels?.[e.part] || levels?.[role]
    if (src) {
      const v = Math.max(local(src.values, i), at(src.values, i + 2) * 0.68)
      if (
        v <
        Math.max(
          0.0006,
          peak * (role === 'drums' ? 0.033 : 0.055),
          src.reference * 0.043,
        )
      )
        return false
      e.v *= 0.58 + 0.42 * limit(v / (peak * 0.43 + 0.0001))
      if (
        withVoice &&
        role === 'melody' &&
        e.part === 'melody' &&
        local(levels.voice.values, i) > peak * 0.32
      )
        e.v *= 0.65
      if (e.part === 'voice' && levels.melody) {
        const backing = Math.max(
          local(levels.melody.values, i),
          local(levels.drums.values, i),
          local(levels.bass.values, i),
        )
        e.v *= 1 + 0.31 * limit(1 - backing / (peak * 0.38 + 0.0001))
      }
    }
    if (peak < 0.036 * energy.reference) return false
    const mean = a.slice(Math.max(0, i - 4), i + 6)
    const level = mean.reduce((s, v) => s + v, 0) / mean.length || 0
    e.v *= Math.max(
      0.18,
      Math.min(1.14, ((0.8 * level + 0.2 * peak) / energy.reference) ** 0.52),
    )
    return true
  })
}

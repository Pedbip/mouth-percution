import { predict } from './arranger.js'
import { transform, peakBin } from './spectrum.js'
import { leadRow, traceLead } from './lead.js'
import { counterline } from './ensemble.js'

const longFFT = transform(2048),
  midFFT = transform(1024),
  shortFFT = transform(512)
const midi = (f) => 69 + 12 * Math.log2(f / 440)
const pc = (m) => (Math.round(m) + 120) % 12
const near = (a, b) => Math.abs(a - b) < 0.72

// Rank likely fundamentals, discounting peaks already explained by a lower partial.
export function peaks(a, bin, min, max) {
  const list = []
  let total = 0,
    top = 0
  for (let i = 2; i < a.length - 1; i++) {
    total += a[i]
    top = Math.max(top, a[i])
  }
  const gate = Math.max(0.00008, top * 0.043, total * 0.004)
  for (
    let i = Math.max(2, Math.floor(min / bin));
    i < Math.min(a.length - 1, max / bin);
    i++
  ) {
    if (a[i] < gate || a[i] < a[i - 1] || a[i] <= a[i + 1]) continue
    const f = peakBin(a, i) * bin
    if (f < min || f > max) continue
    let strength = a[i]
    for (let h = 2; h <= 5; h++) {
      const j = Math.round((h * f) / bin)
      if (j >= a.length - 1) break
      strength += Math.min(1.6 * a[i], Math.max(a[j - 1], a[j], a[j + 1])) / h
    }
    let residual = 1
    for (const p of list) {
      const h = Math.round(f / p.f)
      if (
        h >= 2 &&
        h <= 8 &&
        Math.abs(f - h * p.f) < Math.max(bin * 0.95, f * 0.013) &&
        p.v > a[i] * 1.55
      )
        residual = Math.min(residual, h > 3 ? 0.62 : 0.36)
    }
    list.push({ m: midi(f), f, v: a[i], strength: strength * residual })
  }
  return list
}
function strongest(candidates, last, threshold) {
  let winner = null,
    best = threshold
  for (const p of candidates) {
    const continuity =
      last == null
        ? 1
        : near(last, p.m)
          ? 1.28
          : Math.abs(p.m - last) < 4
            ? 1.07
            : 1
    const score = p.strength * continuity
    if (score > best) {
      best = score
      winner = p
    }
  }
  return winner
}
// Broad-band positive spectral changes discriminate noise attacks from new pitched notes.
function percussion(x, sr, raw, rate) {
  const hop = Math.round(sr / 100),
    series = []
  let prev = new Float32Array(256),
    oldHigh = 0
  for (let i = 0; i < x.length; i += hop) {
    const a = shortFFT(x, i, Math.round(sr * 0.032))
    let floor = 0,
      low = 0,
      mid = 0,
      high = 0,
      spread = 0,
      wide = 0,
      highEnergy = 0
    for (let j = 1; j < a.length; j++) {
      const f = (j * sr) / 512,
        flux = Math.max(0, a[j] - prev[j])
      if (f < 125) low += flux
      if (f > 200 && f < 3000) {
        mid += flux
        spread += flux * flux
      }
      if (f > 3100) high += flux
      if (f > 1500) floor += Math.min(0.002, a[j])
    }
    // First differences of the full-rate input preserve hi-hats above the analysis Nyquist.
    const start = Math.max(1, Math.floor(((i - hop / 2) * rate) / sr))
    for (let j = start; j < Math.min(raw.length, start + rate * 0.01); j++)
      wide += (raw[j] - raw[j - 1]) ** 2
    highEnergy = Math.sqrt(wide / (rate * 0.01))
    high += Math.max(0, highEnergy - oldHigh) * 1.8
    const noise = (mid * mid) / (spread + 1e-12)
    series.push({
      t: i / sr,
      kick: low,
      snare: noise > 10 ? mid : 0,
      hat: high,
      mid,
      noise,
      highEnergy,
      floor,
    })
    oldHigh = highEnergy
    prev = a
  }
  const hits = []
  for (const kind of ['kick', 'snare', 'hat']) {
    const values = series.map((f) => f[kind])
    const max = values.reduce((a, b) => Math.max(a, b), 0)
    const gate = Math.max(0.0025, max * (kind === 'kick' ? 0.17 : 0.11))
    let last = -1
    for (let i = 0; i < series.length; i++) {
      const e = series[i],
        v = values[i]
      if (
        v < gate ||
        v < (values[i - 1] || 0) ||
        v <= (values[i + 1] || 0) ||
        e.t - last < 0.085
      )
        continue
      let mean = 0
      for (let j = i - 10; j <= i + 10; j++) mean += (values[j] || 0) / 21
      if (v < mean * 2.1) continue
      if (
        kind === 'hat' &&
        (e.hat < e.mid * 0.52 ||
          Math.max(e.floor, series[i + 1]?.floor || 0) < 0.025)
      )
        continue
      if (kind === 'snare') {
        const tail =
          ((series[i + 2]?.floor || 0) + (series[i + 3]?.floor || 0)) / 2
        const base = series[i + 7]?.floor || 0
        if (
          tail <
          Math.max(
            base * 1.2 + 0.005,
            0.62 * Math.max(e.floor, series[i + 1]?.floor || 0),
          )
        )
          continue
      }
      if (i > series.length - 3) continue
      if (kind === 'kick') {
        // A sustained bass entrance is not automatically a kick.
        const at = Math.round(e.t * sr),
          w = Math.round(0.08 * sr)
        const power = (p) => {
          const a = midFFT(x, p, Math.min(w, 1024))
          let s = 0
          for (let j = 2; (j * sr) / 1024 < 135; j++) s += a[j] ** 2
          return s
        }
        if (
          power(at + Math.round(0.03 * sr)) < 0.000002 ||
          (power(at + Math.round(0.13 * sr)) >
            power(at + Math.round(0.03 * sr)) * 0.95 &&
            e.t + 0.14 < x.length / sr)
        )
          continue
      }
      hits.push({
        kind,
        t: e.t,
        v: Math.sqrt(v / max),
        d: kind === 'hat' ? 0.07 : 0.18,
      })
      last = e.t
    }
  }
  return hits.sort((a, b) => a.t - b.t)
}
function tempo(hits) {
  if (hits.length < 5) return null
  const histogram = new Float32Array(201)
  for (let i = 0; i < hits.length; i++)
    for (let j = i + 1; j < hits.length; j++) {
      const dt = hits[j].t - hits[i].t
      if (dt > 2) break
      if (dt < 0.12) continue
      const weight =
        hits[i].v * hits[j].v * (hits[i].kind === hits[j].kind ? 1.4 : 1)
      for (let beat = 1; beat <= 4; beat++) {
        const bpm = (60 * beat) / dt
        for (
          let b = Math.max(60, Math.round(bpm) - 4);
          b <= Math.min(200, Math.round(bpm) + 4);
          b++
        )
          histogram[b] += (weight * Math.exp(-((b - bpm) ** 2) / 9)) / beat
      }
    }
  const n = histogram.indexOf(Math.max(...histogram))
  return histogram[n] > 1 ? n : null
}
// Estimate triads from local pitch-class evidence, with separate votes for
// the bass and sustained inner voices. Do not create chords from a single tone.
function chordTrack(rows, duration, collect) {
  const candidates = []
  for (let root = 0; root < 12; root++)
    for (const third of [4, 3]) candidates.push({ root, third })
  const events = [],
    windows = []
  let current = null
  for (let i = 0; i < rows.length; i += 10) {
    const w = new Float32Array(12),
      bass = new Float32Array(12)
    const lead = new Float32Array(12),
      held = new Float32Array(12)
    for (const row of rows.slice(Math.max(0, i - 4), i + 14)) {
      if (row.lead != null) lead[pc(row.lead)]++
      for (let k = 0; k < 12; k++) if (row.chroma[k] > 0.12) held[k]++
      if (row.bass != null) bass[pc(row.bass)]++
      for (let j = 0; j < 12; j++) w[j] += row.chroma[j]
    }
    const max = Math.max(...w)
    const quality = (n) => Math.sqrt(w[n % 12] / (max || 1))
    const features = [
      ...Array.from(w, (_, k) => quality(k)),
      ...Array.from(bass, (b) => b / 18),
    ]
    const prior = predict('chroma', features)
    const input = [
      ...features,
      ...Array.from(lead, (v) => v / 18),
      ...Array.from(held, (v) => v / 18),
    ]
    if (collect) collect(input)
    else windows.push(chordEvidence(input))
    let best = null,
      score = 0
    for (const c of candidates) {
      const { root: r, third: d } = c,
        a = quality(r),
        b = quality(r + d),
        f = quality(r + 7)
      const support = bass[r] / 18
      const probability = prior[2 * r + (4 - d)]
      const threshold = probability > 0.85 ? 0.23 : 0.31
      if (b < threshold || f < threshold - 0.04 || (a < 0.25 && support < 0.4))
        continue
      const strength =
        a +
        b +
        f +
        0.72 * probability +
        0.8 * support +
        (current?.root === r && current.third === d ? 0.18 : 0)
      if (strength > score) {
        score = strength
        best = c
      }
    }
    const t = i * 0.02
    if (!best) {
      current = null
      continue
    }
    if (
      !current ||
      best.root !== current.root ||
      best.third !== current.third
    ) {
      const root = best.root + (best.root >= 5 ? 48 : 60)
      current = {
        ...best,
        t,
        notes: [root, root + best.third, root + 7],
        v: 0.62,
      }
      events.push(current)
    }
    current.d = Math.min(duration, t + 0.2) - current.t
  }
  return {
    chords: events.filter((e) => e.d > 0.24),
    harmony: {
      balanced: chooseChords(windows, duration),
      faithful: chooseChords(windows, duration, 0.34),
      clean: chooseChords(windows, duration, 0.6),
    },
  }
}

// Apply one relative classifier to all keys. The score is evidence for a
// sounding triad, including whether the lead alone could explain the overtones.
export function chordEvidence(input) {
  const probs = []
  const rotated = new Float32Array(48)
  for (let root = 0; root < 12; root++) {
    for (let k = 0; k < 12; k++) {
      const pc = (root + k) % 12
      for (let j = 0; j < 48; j += 12) rotated[j + k] = input[j + pc]
    }
    const [, major, minor] = predict('support', rotated)
    probs.push(major, minor)
  }
  return probs
}

export const chordThreshold = 0.4
export function chooseChords(windows, duration, threshold = chordThreshold) {
  const result = []
  let current
  for (const [i, row] of windows.entries()) {
    let choice = -1,
      best = threshold
    for (let j = 0; j < 24; j++) {
      const prev = windows[i - 1]?.[j] ?? row[j],
        next = windows[i + 1]?.[j] ?? row[j]
      const score =
        row[j] * 0.72 + 0.14 * (prev + next) + (current?.code === j ? 0.06 : 0)
      if (score > best) {
        choice = j
        best = score
      }
    }
    if (choice < 0) {
      current = null
      continue
    }
    const t = i * 0.2
    if (current?.code !== choice) {
      const root = choice >> 1,
        third = 4 - (choice % 2),
        m = root + (root >= 5 ? 48 : 60)
      current = {
        code: choice,
        root,
        third,
        t,
        notes: [m, m + third, m + 7],
        v: 0.62,
        confidence: 0,
      }
      result.push(current)
    }
    current.confidence = Math.max(current.confidence, best)
    current.d = Math.min(duration, t + 0.2) - current.t
  }
  // A brief, isolated guess amid a solo needs stronger support than one
  // surrounded by harmonic changes. Leave room for a cappella passages.
  return result
    .filter((e) => e.d > 0.24)
    .filter((e, i, list) => {
      const prev = list[i - 1],
        next = list[i + 1]
      return (
        e.d >= 0.55 ||
        e.confidence >= Math.min(0.8, threshold + 0.26) ||
        (prev && e.t - prev.t - prev.d < 0.8) ||
        (next && next.t - e.t - e.d < 0.8)
      )
    })
}
export function analyzeBand(
  x,
  sr,
  raw,
  rate,
  progress,
  collect,
  trackLead = !collect,
  isolated,
) {
  const duration = raw.length / rate
  const drums = isolated
    ? percussion(isolated.kit, sr, isolated.drums, rate)
    : percussion(x, sr, raw, rate)
  progress(25)
  const frames = [],
    lattice = [],
    bass = [],
    rows = []
  let last = null,
    low = null,
    peak = 0,
    bassPeak = 0
  for (let i = 0; i * 0.02 < duration; i++) {
    const t = i * 0.02,
      j = Math.round(t * sr)
    if (i % 100 === 0) progress(25 + Math.floor((74 * t) / duration))
    const a = longFFT(x, j),
      b = midFFT(x, j)
    const list = peaks(a, sr / 2048, 30, 1800)
    const max = list.reduce((v, p) => Math.max(v, p.v), 0)
    const lows = isolated
      ? peaks(longFFT(isolated.bass, j), sr / 2048, 30, 200)
      : list.filter((p) => p.f <= 155)
    const bottom = strongest(
      lows,
      low,
      isolated ? 0.0012 : Math.max(0.0006, 0.09 * max),
    )
    low = bottom?.m ?? null
    const lead = peaks(b, sr / 1024, 128, 3100).filter(
      (p) => low == null || p.m > low + 1.2,
    )
    for (const p of lead) {
      if (bottom) {
        const h = Math.round(p.f / bottom.f)
        if (
          h >= 2 &&
          h < 8 &&
          Math.abs(p.f - h * bottom.f) < Math.max(5, p.f * 0.012) &&
          p.v < bottom.v * 0.34
        )
          p.strength *= 0.26
      }
      p.strength =
        (p.v * 0.85 + p.strength * 0.15) * Math.min(1.15, Math.sqrt(p.f / 390))
    }
    const melody = strongest(lead, last, Math.max(0.0006, max * 0.09))
    last = melody?.m ?? null
    frames.push({ t, m: last, v: melody?.v || 0 })
    if (trackLead) {
      const whistle =
        melody ||
        (max < 0.001 && strongest(peaks(b, sr / 1024, 3100, 4200), null, 0.001))
      lattice.push(leadRow(list, whistle))
    }
    bass.push({ t, m: low, v: bottom?.v || 0 })
    peak = Math.max(peak, melody?.v || 0)
    bassPeak = Math.max(bassPeak, bottom?.v || 0)
    const chroma = new Float32Array(12)
    for (const p of list) {
      if (p.f < 120 || p.f > 1100 || p.strength < max * 0.095) continue
      const vote =
        (Math.min(p.v, p.strength) / (max || 1)) *
        (last != null && near(p.m, last) ? 0.19 : 1)
      chroma[pc(p.m)] = Math.max(chroma[pc(p.m)], vote)
    }
    rows.push({ chroma, bass: low, lead: last })
  }
  // Require sustained bass, rejecting short pitch sweeps from a kick.
  for (let i = 0; i < bass.length; i++) {
    const f = bass[i]
    if (
      f.m != null &&
      bass
        .slice(Math.max(0, i - 5), i + 6)
        .filter((p) => p.m != null && near(p.m, f.m)).length < 5
    )
      f.m = null
    rows[i].bass = f.m
  }
  const performance = trackLead ? traceLead(lattice, duration) : undefined
  lattice.length = 0
  if (performance && !isolated)
    performance.support = counterline(x, sr, performance, peaks)
  return {
    duration,
    frames,
    performance,
    peak,
    bass,
    bassPeak,
    ...chordTrack(rows, duration, collect),
    drums,
    bpm: tempo(drums),
    hits: [],
  }
}

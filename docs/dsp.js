import { synchronize, voiceChords, balanceChords } from './sync.js'
import { intensity } from './routes.js'
import { treble } from './spectrum.js'
import { analyzeBand } from './band.js'
import { backgroundFilter, phrasing } from './lead.js'
import { supportingNotes } from './ensemble.js'
// Frequencies are estimated in fractional MIDI semitones. Time is in seconds.
export const clamp = (x, a, b) => Math.max(a, Math.min(b, x))
export const midi = (f) => 69 + 12 * Math.log2(f / 440)
export const hz = (m) => 440 * 2 ** ((m - 69) / 12)
export const names = 'Dó Dó♯ Ré Ré♯ Mi Fá Fá♯ Sol Sol♯ Lá Lá♯ Si'.split(' ')
export const label = (m) =>
  names[Math.round(m) % 12] + (Math.floor(Math.round(m) / 12) - 1)
const median = (a) => a.sort((a, b) => a - b)[a.length >> 1]
const scales = {
  major: [0, 2, 4, 5, 7, 9, 11],
  minor: [0, 2, 3, 5, 7, 8, 10],
  pent: [0, 2, 4, 7, 9],
}
export function snap(m, o) {
  const s = scales[o.scale]
  if (!s) return Math.round(m)
  let best = 0
  for (let n = Math.floor(m) - 3; n <= m + 3; n++)
    if (
      s.includes((n - o.key + 120) % 12) &&
      Math.abs(n - m) < Math.abs(best - m)
    )
      best = n
  return best
}
// Chunked box integration doubles as an anti-alias filter for the voice detector.
export function reduce(x, sr) {
  const k = Math.max(1, Math.round(sr / 12000)),
    y = new Float32Array(Math.floor(x.length / k))
  for (let i = 0, j = 0; i < y.length; i++) {
    let a = 0
    for (let n = 0; n < k; n++) a += x[j++]
    y[i] = a / k
  }
  return [y, sr / k]
}
export function rms(x) {
  let power = 0
  for (let i = 0; i < x.length; i++) power += x[i] * x[i]
  return Math.sqrt(power / x.length) || 0
}
const parabola = (a, b, c) =>
  clamp((0.5 * (a - c)) / (a - 2 * b + c || 1), -0.5, 0.5)
// YIN cumulative mean normalized difference. Prefer the earliest good period.
function periodPitch(x, sr, threshold = 0.24) {
  const end = Math.min(
      Math.ceil(sr / (x.length < sr * 0.055 ? 65 : 34)),
      x.length >> 1,
    ),
    count = x.length - end
  const d = new Float32Array(end + 1)
  let sum = 0,
    best = 0
  for (let t = 1; t <= end; t++) {
    let v = 0
    for (let i = 0; i < count; i++) {
      const a = x[i] - x[i + t]
      v += a * a
    }
    sum += v
    d[t] = sum ? (v * t) / sum : 1
    const p = t - 1
    if (p < sr / 1100 || d[p] > d[p - 1] || d[p] > d[t]) continue
    if (!best || d[p] < d[best]) best = p
    if (d[p] < threshold) break
  }
  if (!best || d[best] > 0.4) return null
  return midi(sr / (best + parabola(d[best - 1], d[best], d[best + 1])))
}
export function pitch(x, sr, threshold = 0.24) {
  const recent = x.subarray(-Math.round(sr * 0.044))
  let m = periodPitch(recent, sr, threshold)
  if (x.length > recent.length && (m == null || m < 41))
    m = periodPitch(x, sr, threshold) ?? m
  const f = treble(recent, sr, m == null ? null : hz(m))
  return f ? midi(f) : null
}
// Optional expressive mapping. Loudness is deliberately independent of pitch
// in normal singing mode. In shout mode it can drive unpitched bursts too.
export function voiceNote(x, sr, level, mode) {
  const m = pitch(x, sr)
  if (mode !== 'shout' || level < 0.045) return m
  const boost = clamp((20 * Math.log10(level) + 27) / 17, 0, 1)
  return Math.max(m ?? 0, 72 + 30 * boost)
}
export class Tracker {
  constructor() {
    this.history = []
    this.current = null
    this.gaps = 0
    this.age = 0
  }
  feed(m, o) {
    if (m == null) {
      if (++this.gaps >= 4) {
        this.current = null
        this.history = []
      }
      return this.current
    }
    this.gaps = 0
    this.history.push(m)
    if (this.history.length > 5) this.history.shift()
    if (this.history.length < 2) return null
    const mid = median([...this.history])
    const target = snap(mid, o)
    if (
      this.current == null ||
      Math.abs(mid - this.current) > Math.abs(mid - target) + 0.32
    ) {
      this.current = target
    }
    return this.current
  }
}
export function analyze(
  signal,
  rate,
  mode,
  progress = () => {},
  { trackLead = true } = {},
) {
  const [x, sr] = reduce(signal, rate)
  if (mode === 'mix')
    return analyzeBand(x, sr, signal, rate, progress, undefined, trackLead)
  const hop = Math.round(sr * 0.01),
    width = Math.round(sr * 0.084)
  const env = [],
    frames = [],
    hits = []
  let peak = 0,
    prev = 0,
    hit = -1
  for (let i = 0; i < x.length; i += hop) {
    let v = rms(x.subarray(i, i + hop))
    env.push(v)
    peak = Math.max(peak, v)
  }
  const floor = Math.max(0.00015, peak * 0.012)
  for (let i = 0; i < env.length; i++) {
    const j = i * hop,
      t = j / sr,
      v = env[i]
    const onset =
      v > Math.max(peak * 0.045, prev * 1.95, floor * 2) && t - hit > 0.084
    if (onset) {
      hits.push({ t, v })
      hit = t
    }
    prev = Math.max(v, prev * 0.8)
    if (mode === 'beat' || i % 2) continue
    if (i % 200 === 0) progress(Math.round((i / env.length) * 100))
    let m = null
    if (v > floor) {
      const voice = x.subarray(Math.max(0, j - (width >> 1)), j + (width >> 1))
      const short = x.subarray(
        Math.max(0, j - Math.round(sr * 0.022)),
        j + Math.round(sr * 0.022),
      )
      m = voiceNote(short, sr, v, mode)
      if (m == null || m < 41) m = voiceNote(voice, sr, v, mode) ?? m
    }
    frames.push({ m, t, v })
  }
  return { frames, hits, peak, duration: signal.length / rate }
}
export function arrangeLine(data, o) {
  const { frames, hits, peak, duration } = data
  const events = []
  const gain = (v) => clamp(Math.sqrt(v / (peak || 1)), 0.32, 1)
  if (o.mode === 'beat') {
    for (const h of hits) events.push({ t: h.t, v: gain(h.v), m: 60, d: 0.14 })
  } else {
    const filtered = frames.map(({ m }, i) => {
      const around = frames
        .slice(Math.max(0, i - 2), i + 3)
        .map((f) => f.m)
        .filter((a) => a != null)
      return around.length >= (m >= 84 ? 2 : 3) ? median(around) : null
    })
    let run
    function flush(t) {
      if (run && run.values.length >= (run.note >= 84 ? 2 : 3)) {
        const m = median(run.values)
        events.push({
          m: m + (run.note - m) * o.tune,
          t: run.t,
          d: Math.max(0.06, t - run.t),
          v: gain(run.v),
        })
      }
      run = null
    }
    let missing = 0
    filtered.forEach((m, i) => {
      const { t, v } = frames[i]
      if (m == null) {
        if (++missing === 3) flush(t - 0.04)
        return
      }
      const note = snap(m, o)
      const change =
        run &&
        note !== run.note &&
        Math.abs(m - run.note) > Math.abs(m - note) + 0.26
      const repeated =
        run &&
        t - run.t > 0.12 &&
        (missing >= 2 || (v > frames[i - 1].v * 2.4 && v > peak * 0.18))
      if (change || repeated) flush(t)
      if (!run) run = { note, t, values: [], v }
      missing = 0
      run.values.push(m)
      run.v = Math.max(run.v, v)
    })
    flush(duration)
    if (o.mode === 'dynamic') {
      let index = 0
      for (const e of events) {
        while (index < frames.length && frames[index].t < e.t) index++
        const curve = []
        let v = frames[index]?.v || 0
        for (let i = index; i < frames.length && frames[i].t < e.t + e.d; i++) {
          v = 0.58 * v + 0.42 * frames[i].v
          curve.push([frames[i].t - e.t, intensity(v)])
        }
        e.expression = curve[0]?.[1] ?? 0
        e.curve = curve
      }
    }
  }
  if (o.grid && events.length) {
    const unit = 60 / o.bpm / 4,
      start = events[0].t
    for (const e of events)
      e.t += o.grid * (Math.round((e.t - start) / unit) * unit + start - e.t)
    for (let i = events.length - 2; i >= 0; i--) {
      const dist = events[i + 1].t - events[i].t
      if (dist < 0.028) events.splice(i, 1)
      else events[i].d = Math.min(dist, events[i].d)
    }
  }
  return events
}

export function harmonyInterval(m, o, voice) {
  const scale = scales[o.scale]
  if (!scale) return voice === 1 ? 4 : 7
  const n = snap(m, o)
  const degree = scale.indexOf((n - o.key + 120) % 12)
  const target = degree + (scale.length === 5 ? voice : 2 * voice)
  return (
    scale[target % scale.length] +
    12 * Math.floor(target / scale.length) -
    scale[degree]
  )
}
// Estimate a key from duration and level weighted pitch classes.
export function estimateKey(frames) {
  const hist = Array(12).fill(0)
  for (const { m, v } of frames)
    if (m != null) hist[Math.round(m) % 12] += Math.sqrt(v)
  if (hist.filter((a) => a > Math.max(...hist) * 0.06).length < 3) return null
  let best = -Infinity,
    result = null
  for (const scale of ['major', 'minor'])
    for (let key = 0; key < 12; key++) {
      const profile = scales[scale]
      const score = hist.reduce((total, weight, i) => {
        const degree = profile.indexOf((i - key + 12) % 12)
        return (
          total +
          weight *
            (degree < 0
              ? -1.8
              : degree === 0
                ? 1
                : degree === 4
                  ? 0.69
                  : degree === 2
                    ? 0.55
                    : 0.28)
        )
      }, 0)
      if (score > best) {
        best = score
        result = { key, scale }
      }
    }
  return result
}
export function arrange(data, o) {
  if (o.mode !== 'mix' || !data.bass) return arrangeLine(data, o)
  const clean = { ...o, grid: 0 }
  const production = o.review === 'production'
  const performance =
    production && (!data.voice || data.isolated) && data.performance
  const line = arrangeLine(performance || data, clean)
  let lead = (performance ? phrasing(line, performance) : line).map((e) => ({
    ...e,
    part: 'melody',
  }))
  if (data.sources?.length) {
    // Select a clear moving line per family. Keep polyphonic evidence for
    // chord estimation, and do not double the same note on the generic lane.
    const families = new Map()
    for (const n of data.sources) {
      if (n.d < 0.1 || n.v < 0.29) continue
      const e = {
        ...n,
        part: 'melody',
        m: n.m + (snap(n.m, clean) - n.m) * clean.tune,
      }
      if (!families.has(n.source)) families.set(n.source, [])
      const events = families.get(n.source),
        last = events.at(-1)
      if (last && last.t + last.d > e.t) {
        if (last.v * Math.sqrt(last.d) > e.v * Math.sqrt(e.d)) continue
        if (e.t - last.t < 0.115) events.pop()
        else last.d = e.t - last.t
      }
      events.push(e)
    }
    const identified = [...families.values()].flat().sort((a, b) => a.t - b.t)
    let first = 0
    lead = lead.filter((e) => {
      while (
        first < identified.length &&
        identified[first].t + identified[first].d < e.t
      )
        first++
      for (
        let j = first;
        j < identified.length && identified[j].t < e.t + e.d;
        j++
      ) {
        const n = identified[j]
        if (Math.abs(n.m - e.m) < 1.1 && n.t + n.d > e.t) return false
      }
      return true
    })
    for (const e of identified) {
      e.v *= 0.72
      lead.push(e)
    }
    lead.sort((a, b) => a.t - b.t)
  }
  let low = arrangeLine(
    { ...data, frames: data.bass, peak: data.bassPeak },
    clean,
  )
    .filter((e) => e.d >= 0.095)
    .map((e) => ({ ...e, part: 'bass' }))
  let drums = data.drums.map((e) => ({ ...e, part: 'drums', m: 60 }))
  const reviewed =
    data.harmony?.[production ? 'balanced' : (o.review ?? 'balanced')]
  let chords = (reviewed ?? data.chords).map((e) => ({
    ...e,
    part: 'chords',
    notes: e.notes.map((n) => n + (snap(n, o) - n) * o.tune),
  }))
  if (performance && !data.isolated) {
    const supported = backgroundFilter(performance)
    low = low.filter(supported)
    drums = drums.filter(supported)
    chords = chords.filter(supported)
  }
  let voice = []
  const vocalNotes = production && ['notes', 'both'].includes(o.voiceMode)
  if (data.voice) {
    const original = data.voice
    const source =
      vocalNotes && original.recovered?.some(Boolean)
        ? {
            ...original,
            frames: original.frames.map((f, i) =>
              original.recovered[i] ? { ...f, m: original.recovered[i] } : f,
            ),
          }
        : original
    const rawVoice = arrangeLine(source, { ...clean, mode: 'voice' })
    const line = production ? phrasing(rawVoice, source) : rawVoice
    for (const [i, e] of line.entries()) {
      // A short scoop into a sustained vowel can cross a semitone boundary.
      const next = line[i + 1]
      if (
        e.d < 0.15 &&
        next?.d > 0.32 &&
        Math.abs(next.m - e.m) <= 1.15 &&
        Math.abs(next.t - e.t - e.d) < 0.025 &&
        next.v < e.v * 1.7
      ) {
        next.d += next.t - e.t
        next.t = e.t
      } else if (e.d >= 0.08) voice.push({ ...e, part: 'voice' })
    }
    // Keep a real audio stem controllable even when no stable note was found.
    if (!voice.length && data.voice.peak > 0.00015)
      voice.push({
        part: 'voice',
        audioOnly: true,
        t: 0,
        d: data.duration,
        v: 1,
      })
  }
  const foreground =
    voice.length && !voice[0].audioOnly && o.voiceMode !== 'off' ? voice : lead
  const second = data.choir
    ? data.voice.support
    : performance?.support || (vocalNotes && data.voice?.support)
  const support = second
    ? supportingNotes(
        second,
        data.choir ? voice : foreground,
        low,
        (m) => m + (snap(m, o) - m) * o.tune,
      )
    : []
  if (data.choir && !support.length)
    support.push({
      part: 'support',
      audioOnly: true,
      t: 0,
      d: data.duration,
      v: 1,
    })
  const all = [...voice, ...lead, ...support, ...low, ...drums, ...chords].sort(
    (a, b) => a.t - b.t,
  )
  if (reviewed) {
    const occupied =
      support.length && !support[0].audioOnly
        ? [...foreground, ...support].sort((a, b) => a.t - b.t)
        : foreground
    balanceChords(chords, occupied, low)
  } else voiceChords(chords, foreground)
  return synchronize(all, o)
}

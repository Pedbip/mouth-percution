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
export function pitch(x, sr, threshold = 0.24) {
  const end = Math.min(Math.ceil(sr / 65), x.length >> 1),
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
// Spectral peaks + harmonics for backing tracks where a single period is unreliable.
const N = 1024
const cos = Float64Array.from({ length: N }, (_, i) =>
  Math.cos((i * 2 * Math.PI) / N),
)
const sin = cos.map((_, i) => Math.sin((i * 2 * Math.PI) / N))
const rev = cos.map((_, i) =>
  parseInt(i.toString(2).padStart(10, '0').split('').reverse().join(''), 2),
)
function spectrum(x) {
  const r = new Float64Array(N),
    im = new Float64Array(N)
  for (let i = 0; i < x.length; i++) r[rev[i]] = x[i] * (1 - cos[i])
  for (let step = 1; step < N; step *= 2) {
    for (let start = 0; start < N; start += 2 * step)
      for (let i = 0; i < step; i++) {
        const a = start + i,
          b = a + step,
          k = (i * N) / (2 * step)
        const re = r[b] * cos[k] + im[b] * sin[k],
          q = im[b] * cos[k] - r[b] * sin[k]
        r[b] = r[a] - re
        im[b] = im[a] - q
        r[a] += re
        im[a] += q
      }
  }
  return Float32Array.from({ length: N / 2 }, (_, i) =>
    Math.sqrt(r[i] ** 2 + im[i] ** 2),
  )
}
function prominent(x, sr, last) {
  const a = spectrum(x),
    bin = sr / N
  let best = 0,
    note = null,
    total = 0
  for (let i = 4; i < a.length; i++) total += a[i]
  for (let i = Math.ceil(78 / bin); i < 1250 / bin; i++) {
    if (a[i - 1] >= a[i] || a[i + 1] > a[i]) continue
    const f = i + parabola(a[i - 1], a[i], a[i + 1]),
      m = midi(f * bin)
    let score = a[i]
    for (let h = 2; h < 6; h++) {
      const j = Math.round(f * h)
      score += Math.min(a[i] * 1.6, Math.max(a[j - 1], a[j], a[j + 1]) || 0) / h
    }
    if (last && Math.abs(m - last) < 0.8) score *= 1.19
    if (m < 48) score *= 0.62
    if (m > 78) score *= 0.84
    if (score > best) {
      best = score
      note = m
    }
  }
  return best > 0.023 * total ? note : null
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
export function analyze(signal, rate, mode, progress = () => {}) {
  const [x, sr] = reduce(signal, rate)
  const hop = Math.round(sr * 0.01),
    width = Math.round(sr * 0.044)
  const env = [],
    frames = [],
    hits = []
  let last = null,
    peak = 0,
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
      if (mode === 'voice') m = pitch(voice, sr)
      else {
        const w = x.subarray(Math.max(0, j - N / 2), j + N / 2)
        const p = pitch(voice, sr, 0.16)
        const s = prominent(w, sr, last)
        m = p != null && (!s || Math.abs(p - s) < 0.9) ? p : s
      }
    }
    frames.push({ m, t, v })
    last = m
  }
  return { frames, hits, peak, duration: signal.length / rate }
}
export function arrange(data, o) {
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
      return around.length >= 3 ? median(around) : null
    })
    let run
    function flush(t) {
      if (run && run.values.length >= 3) {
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

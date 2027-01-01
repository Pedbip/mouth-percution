import { familyIds, fingerprint, timbreFeatures } from './families.js'
import { predict } from './arranger.js?v=240'
import { peaks } from './band.js?v=240'
import { transform, fftKernel } from './spectrum.js'
import { secondaryFeatures } from './ensemble.js'

const sr = 22050,
  N = 2048,
  H = 512,
  bin = sr / N,
  dt = H / sr
const frequency = (m) => 440 * 2 ** ((m - 69) / 12)
const limit = (v) => Math.min(1, Math.max(0, v))
const hann = Float32Array.from(
  { length: N },
  (_, k) => 0.5 - 0.5 * Math.cos((2 * Math.PI * k) / N),
)
const spectrum = transform(N)

// Follow independent fundamentals, allowing vibrato but never assigning
// one peak to two simultaneous lines. A brief dropout need not end a note.
export function trajectories(x, voice) {
  const done = [],
    active = []
  const stop = (i) => {
    const [line] = active.splice(i, 1)
    if (line.length >= (voice ? 6 : 4)) done.push(line)
  }
  for (let j = 0; j * H < x.length; j++) {
    for (let i = active.length - 1; i >= 0; i--)
      if (j - active[i].at(-1).j > 2) stop(i)
    const pos = j * H,
      t = pos / sr
    const index = voice ? Math.round(t / (voice.frames[1]?.t || 0.02)) : 0
    const lead = voice?.recovered[index] || voice?.frames[index]?.m
    if (voice && (!lead || voice.frames[index]?.v < 0.055 * voice.peak))
      continue
    const a = spectrum(x, pos)
    const list = peaks(a, bin, 62, voice ? 3000 : 1900)
    const top = list.reduce((m, q) => Math.max(m, q.strength), 0)
    if (top < 0.0012) continue
    let choices
    if (voice) {
      const main = {
        m: lead,
        v: voice.frames[index].v,
        solo: 0,
        confidence: 0.8,
      }
      choices = secondaryFeatures(list, main)
        .map((q) => {
          const d = Math.abs(q.m - lead)
          if (
            d < 1.75 ||
            d > 20 ||
            Math.abs(d - 12) < 0.9 ||
            q.m > 85 ||
            q.m < 39
          )
            return null
          const f = frequency(q.m),
            primary = frequency(lead)
          if (Math.abs(f / primary - Math.round(f / primary)) < 0.04)
            return null
          const p = predict('counter', q.x)[1]
          const independent = list.filter((peak) => {
            const k = Math.round(peak.f / f),
              n = Math.round(peak.f / primary)
            return (
              k >= 1 &&
              k <= 8 &&
              Math.abs(k * f - peak.f) < Math.max(7, peak.f * 0.018) &&
              Math.abs(n * primary - peak.f) > Math.max(12, peak.f * 0.027) &&
              peak.v > top * 0.058
            )
          })
          if (
            !independent.length ||
            q.direct < 0.07 ||
            (p < 0.28 && independent.length < 2)
          )
            return null
          return {
            m: q.m,
            f,
            weight: p + q.direct * 0.5 + 0.12 * independent.length,
            lead,
          }
        })
        .filter(Boolean)
    } else
      choices = list
        .filter((p) => p.strength > top * 0.19 && p.v > 0.0008)
        .map((p) => ({ ...p, weight: p.strength }))
    choices.sort((a, b) => b.weight - a.weight)
    const used = []
    for (const q of choices) {
      if (used.length >= (voice ? 2 : 4)) break
      if (
        used.some((f) => {
          const ratio = Math.max(q.f / f, f / q.f)
          return (
            ratio < 1.075 ||
            (ratio < 8.1 && Math.abs(ratio - Math.round(ratio)) < 0.021 * ratio)
          )
        })
      )
        continue
      const info = fingerprint(a, q.f, bin)
      if (!voice && info.noise > 0.85) continue
      let line,
        nearest = 0.92
      for (const path of active) {
        const prev = path.at(-1)
        if (prev.j === j) continue
        const dist = Math.abs(prev.m - q.m)
        if (dist < nearest && Math.abs(q.m - path[0].m) < 1.38) {
          nearest = dist
          line = path
        }
      }
      if (!line) {
        line = []
        active.push(line)
      }
      line.push({ j, m: q.m, lead: q.lead, weight: q.weight, ...info })
      used.push(q.f)
    }
  }
  while (active.length) stop(0)
  return done
}

function classify(lines) {
  const evidence = Array(familyIds.length).fill(0)
  for (const line of lines) {
    line.probs = predict('timbre', timbreFeatures(line))
    const duration = Math.min(1, line.length * dt)
    for (const [i, p] of line.probs.entries()) evidence[i] += duration * p ** 2
  }
  const sum = evidence.reduce((a, b) => a + b, 0) || 1
  for (const line of lines) {
    const scores = line.probs.map(
      (p, i) => p * (0.6 + Math.min(0.65, (2 * evidence[i]) / sum)),
    )
    const i = scores.indexOf(Math.max(...scores))
    const p = line.probs[i]
    const runnerUp = Math.max(...line.probs.filter((_, k) => k !== i))
    if (
      p < 0.55 ||
      p - runnerUp < 0.14 ||
      evidence[i] < Math.min(0.32, sum * 0.19)
    )
      continue
    line.label = familyIds[i]
    line.confidence = p
  }
}

// A smooth harmonic mask assigns overlapping partials proportionally.
// Subtract only what was rendered. Unclaimed audio remains in the parent.
function reconstruct(x, lines, keys, width) {
  const output = Object.fromEntries(
    keys.map((k) => [k, new Float32Array(x.length)]),
  )
  const rows = []
  for (const line of lines) {
    if (!output[line.label]) continue
    for (const point of line)
      (rows[point.j] ??= []).push({ point, id: line.label })
  }
  const { r, im, rev, run } = fftKernel(N)
  const real = new Float32Array(N / 2),
    imag = real.slice(),
    sum = real.slice()
  const masks = Object.fromEntries(keys.map((k) => [k, real.slice()]))
  if (width && output.choir) rows.length = Math.ceil(x.length / H)
  const spatial = real.slice()
  const paint = (dst, f, amount, h) => {
    for (let p = 1; p <= 16; p++) {
      const center = (p * f) / bin
      if (center > N / 2) break
      const width = 1.12 + center * 0.009
      const top =
        amount * (h ? 0.35 + 0.65 * Math.min(1, (h[p - 1] || 0) * 3) : 1)
      for (
        let k = Math.max(1, Math.floor(center - 3 * width));
        k < Math.min(N / 2, center + 3 * width);
        k++
      ) {
        const v = top * Math.exp(-0.5 * ((k - center) / width) ** 2)
        dst[k] = Math.max(dst[k], v)
      }
    }
  }
  for (const [j, row] of rows.entries()) {
    if (!row && !width) continue
    const ids = new Set(row?.map((r) => r.id))
    if (width && output.choir) ids.add('choir')
    for (const id of ids) masks[id].fill(0)
    sum.fill(0.07)
    for (const { point: p, id } of row || []) {
      paint(masks[id], frequency(p.m), 1, p.h)
      if (p.lead) paint(sum, frequency(p.lead), 4)
    }
    const offset = j * H - N / 2
    im.fill(0)
    for (let k = 0; k < N; k++) r[rev[k]] = hann[k] * (x[offset + k] || 0)
    run()
    let wide = 0,
      all = 0,
      squares = 0
    for (let k = 0; k < N / 2; k++) {
      real[k] = r[k]
      imag[k] = im[k]
      if (width) {
        const power = r[k] * r[k] + im[k] * im[k]
        const at = (j * N) / 2 + k
        spatial[k] =
          0.5 * spatial[k] + 0.5 * limit(((width[at] || 0) / 255 - 0.023) * 4.3)
        squares += spatial[k] ** 2 * power
        all += power
        wide += spatial[k] * power
      }
    }
    // Panning an entire solo to one side is not evidence of a duet.
    const average = wide / (all || 1),
      variance = squares / (all || 1) - average ** 2
    const ambience = limit((average - 0.036) * 6) * limit(variance / 0.012)
    for (const id of ids) {
      const mask = masks[id]
      for (let k = 0; k < N / 2; k++) sum[k] += mask[k]
    }
    for (const id of ids) {
      const mask = masks[id],
        y = output[id]
      r[rev[N / 2]] = im[rev[N / 2]] = 0
      for (let k = 0; k < N / 2; k++) {
        let v = mask[k] / sum[k]
        if (width && id === 'choir') v += (1 - v) * 0.93 * ambience * spatial[k]
        r[rev[k]] = real[k] * v
        im[rev[k]] = -imag[k] * v
        if (k) {
          r[rev[N - k]] = real[k] * v
          im[rev[N - k]] = imag[k] * v
        }
      }
      run()
      for (
        let k = Math.max(0, -offset);
        k < Math.min(N, x.length - offset);
        k++
      )
        y[offset + k] += (hann[k] * r[k]) / (N * 1.5)
    }
  }
  return output
}

export function refine(x, voice = null, width = null) {
  const lines = trajectories(x, voice)
  if (voice) {
    for (const line of lines) {
      const confidence = line.reduce((s, q) => s + q.weight, 0) / line.length
      if (confidence < 0.69) continue
      line.label = 'choir'
      line.confidence = limit(confidence / 1.35)
    }
  } else classify(lines)
  const stats = {}
  let peak = 0
  for (const line of lines) {
    line.energy = line.reduce((s, p) => s + p.norm ** 2, 0)
    peak = Math.max(peak, Math.sqrt(line.energy / line.length))
    if (!line.label) continue
    const s = (stats[line.label] ??= { seconds: 0, power: 0, confidence: 0 })
    s.seconds += line.length * dt
    s.power += line.energy
    s.confidence += line.confidence * line.energy
  }
  const total = lines.reduce((s, l) => s + l.energy, 0) || 1
  for (const [id, s] of Object.entries(stats)) {
    s.confidence /= s.power
    if (
      s.seconds < Math.min(0.65, (x.length / sr) * 0.055) ||
      s.power / total < (voice ? 0.002 : 0.045)
    )
      delete stats[id]
  }
  const keys = Object.keys(stats)
  if (width && !keys.includes('choir')) keys.push('choir')
  const active = lines.filter(
    (l) => stats[l.label] && Math.sqrt(l.energy / l.length) > peak * 0.034,
  )
  const waves = reconstruct(x, active, keys, width)
  if (waves.choir) {
    let power = 0,
      original = 0
    for (let i = 0; i < x.length; i++) {
      power += waves.choir[i] ** 2
      original += x[i] ** 2
    }
    if (power < Math.max(original * 0.002, x.length * 1e-8)) {
      delete waves.choir
      delete stats.choir
    } else stats.choir ??= { seconds: 0, power, confidence: 0 }
  }
  const events = active
    .map((line) => {
      const t = Math.max(0, dt * (line[0].j - 0.5)),
        last = Math.min(x.length / sr, dt * (line.at(-1).j + 0.5))
      return {
        source: line.label,
        m: line.reduce((v, q) => v + q.m * q.norm ** 2, 0) / line.energy,
        t,
        d: last - t,
        v: 0.23 + 0.7 * (line.energy / line.length / (peak * peak)) ** 0.25,
        confidence: line.confidence,
      }
    })
    .sort((a, b) => a.t - b.t)
  return { waves, stats, events }
}

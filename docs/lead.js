import { predict } from './arranger.js'

// Compare fundamentals using their own harmonics and competing pitches.
// Identical features are used by the browser and tools/lead_features.js.
export function candidates(list) {
  if (!list.length) return []
  const p = list
    .filter((n) => n.f >= 44)
    .sort((a, b) => b.v - a.v)
    .slice(0, 20)
  if (!p.length || p[0].v < 0.0006) return []
  const max = p[0].v
  const total = p.reduce((s, q) => s + q.v * q.v, 0)
  const choices = p.slice(0, 6)
  // A sung vowel or a reed can have a very quiet fundamental. A subharmonic
  // must also explain a separate, odd partial before it becomes a candidate.
  for (const divisor of [2, 3, 4]) {
    const f = p[0].f / divisor
    if (
      f < 70 ||
      choices.some((q) => Math.abs(q.f - f) < Math.max(4, f * 0.028))
    )
      continue
    const candidates = p.filter(
      (q) => Math.abs(q.f - f) < Math.max(4, f * 0.028),
    )
    if (
      !candidates.length &&
      !p.some((q) => {
        const h = Math.round(q.f / f)
        return (
          h > 1 &&
          h < 7 &&
          h % divisor &&
          Math.abs(q.f - h * f) < Math.max(5, 0.014 * q.f)
        )
      })
    )
      continue
    choices.push(candidates[0] || { f, m: 69 + 12 * Math.log2(f / 440), v: 0 })
  }
  return choices.map(({ m, f, v }) => {
    const h = [0, 0, 0, 0, 0, 0, 0, 0]
    let related = 0,
      lower = 0,
      upper = 0,
      below = 0,
      above = 0,
      sub = 0,
      even = 0,
      odd = 0
    for (const q of p) {
      const j = Math.round(q.f / f),
        value = q.v / max
      if (
        j > 0 &&
        j <= 12 &&
        Math.abs(q.f - f * j) < Math.max(5, 0.016 * q.f)
      ) {
        if (j <= 8) h[j - 1] = Math.max(h[j - 1], value)
        related += q.v * q.v
        if (j % 2) odd += value * value
        else even += value * value
      } else if (q.f < f) {
        lower = Math.max(lower, value)
        below += q.v * q.v
        const r = Math.round(f / q.f)
        if (r >= 2 && r <= 8 && Math.abs(f - r * q.f) < Math.max(6, 0.021 * f))
          sub = Math.max(sub, value)
      } else {
        upper = Math.max(upper, value)
        above += q.v * q.v
      }
    }
    return {
      m,
      v: Math.sqrt(related),
      x: [
        Math.max(0, Math.min(1, (m - 42) / 40)),
        v / max,
        related / total,
        below / total,
        above / total,
        lower,
        upper,
        sub,
        odd / (even + odd + 0.00001),
        (max * max) / total,
        ...h,
      ],
    }
  })
}

// Retain only the short list of pitches and path back-pointers in the worker.
// A missing frame breaks the path so a rest never becomes a sustained note.
export function leadRow(list, high) {
  const row = []
  let solo = 0,
    weight = 0
  for (const { m, x, v } of candidates(list)) {
    const p = predict('lead', x)
    const lead = p[1] + p[3]
    const w = 0.15 + lead
    solo += w * (p[2] + p[3])
    weight += w
    const score = Math.log(0.018 + lead) + 0.24 * x[2]
    // Reject a bass doubling in a dense chord, but keep a low soloist.
    const bass = Math.max(0, Math.min(1, (51 - m) / 6)) * (1 - p[2] - p[3])
    row.push({ m, v, confidence: lead, score: score - 2.65 * bass })
  }
  // The shorter spectrum also reaches the top register of a whistle.
  if (
    high?.f > 1800 &&
    (!row.length || high.v > Math.max(...row.map((n) => n.v)) * 1.2)
  ) {
    return {
      choices: [{ m: high.m, v: high.v, score: 0, confidence: 1 }],
      solo: 1,
    }
  }
  row.sort((a, b) => b.score - a.score)
  return { choices: row.slice(0, 5), solo: weight ? solo / weight : 0 }
}

function transition(a, b) {
  const d = Math.abs(a.m - b.m)
  const jump =
    Math.min(3.8, 1.1 + d * 0.32) + (Math.abs(12 - d) < 0.65 ? 0.65 : 0)
  return d < 0.82 ? d * 0.48 : jump
}

// A local tessitura helps when a loud accompaniment masks the lead. Learn
// the register from nearby confident moments, reset it as the song changes.
function register(rows) {
  const mass = [0],
    pitch = [0]
  for (const { choices } of rows) {
    const n = choices[0],
      w = n ? Math.exp(1.4 * n.score) : 0
    mass.push(mass.at(-1) + w)
    pitch.push(pitch.at(-1) + (n?.m ?? 0) * w)
  }
  for (const [i, { choices, solo }] of rows.entries()) {
    const a = Math.max(0, i - 250),
      b = Math.min(i + 251, rows.length)
    const s = mass[b] - mass[a]
    if (s < 5) continue
    const center = (pitch[b] - pitch[a]) / s
    for (const note of choices) {
      const dist = Math.max(0, Math.abs(note.m - center) - 5)
      note.score -= Math.min(3, dist * 0.225) * (1 - 0.84 * solo)
    }
  }
}

export const soloThreshold = 0.46
export function traceLead(rows, duration) {
  register(rows)
  let prev = []
  for (const { choices } of rows) {
    for (const note of choices) {
      if (!prev.length) continue
      let best = -Infinity
      for (const p of prev) {
        const score = p.score - transition(p, note)
        if (score > best) {
          best = score
          note.parent = p
        }
      }
      note.score += best
    }
    prev = choices
  }
  const frames = Array(rows.length)
  let peak = 0,
    best = null
  for (let i = rows.length - 1; i >= 0; i--) {
    if (!best)
      for (const p of rows[i].choices)
        if (!best || p.score > best.score) best = p
    let sum = 0,
      count = 0
    for (
      let j = Math.max(0, i - 12);
      j <= Math.min(rows.length - 1, i + 12);
      j++
    ) {
      if (!rows[j].choices.length) continue
      sum += rows[j].solo
      count++
    }
    const v = best?.v ?? 0
    frames[i] = {
      m: best?.m ?? null,
      v,
      t: i * 0.02,
      solo: count >= 5 ? sum / count : 0,
      confidence: best?.confidence ?? 0,
    }
    peak = Math.max(peak, v)
    best = best?.parent
  }
  // Quiet breath and room noise should not start a whistle in a rest.
  for (const f of frames) if (f.v < peak * 0.017) f.m = null
  return { frames, peak, duration }
}

// Require a passage, not an isolated bright note. Bridge short consonants.
export function exposed(frames) {
  const mask = new Uint8Array(frames.length)
  let from = -1,
    last = -1,
    support = 0
  for (let i = 0; i <= frames.length; i++) {
    const f = frames[i]
    if (f && f.solo >= soloThreshold) {
      if (from < 0) from = i
      last = i
      if (f.m != null) support++
    }
    if (from >= 0 && (!f || i - last >= 14)) {
      if (support >= 16) mask.fill(1, Math.max(0, from - 3), last + 4)
      from = -1
      support = 0
    }
  }
  return mask
}

export function backgroundFilter({ frames }) {
  const mask = exposed(frames)
  return (e) => {
    const a = Math.max(0, Math.round(e.t * 50))
    const b = Math.min(
      mask.length,
      Math.max(a + 1, Math.round((e.t + e.d) * 50)),
    )
    let solo = 0,
      same = 0
    for (let i = a; i < b; i++) {
      solo += mask[i]
      if (
        e.part === 'bass' &&
        frames[i].m != null &&
        Math.abs(frames[i].m - e.m) < 0.82
      )
        same++
    }
    const size = Math.max(1, b - a)
    return solo / size < 0.55 && same / size < 0.74
  }
}

// When several sources compete, a lone overtone may briefly win over its
// fundamental. Only change its octave if notes on both sides agree.
function stabilize(line, frames) {
  const result = []
  for (const [i, e] of line.entries()) {
    const before = result.at(-1),
      after = line[i + 1]
    const window = frames.slice(
      Math.round(e.t * 50),
      Math.round((e.t + e.d) * 50),
    )
    const certainty =
      window.reduce((s, f) => s + f.confidence, 0) / (window.length || 1)
    if (
      certainty < 0.45 &&
      e.d < 0.32 &&
      before &&
      after &&
      e.t - before.t - before.d < 0.12 &&
      after.t - e.t - e.d < 0.12 &&
      Math.abs(before.m - after.m) < 6
    ) {
      const center = (before.m + after.m) / 2
      const delta = e.m - center
      if (Math.abs(Math.abs(delta) - 12) < 3.6) e.m -= Math.sign(delta) * 12
    }
    if (
      certainty < 0.32 &&
      e.d < 0.115 &&
      e.v < 0.76 &&
      ((before && e.t - before.t - before.d < 0.06) ||
        (after && after.t - e.t - e.d < 0.06))
    ) {
      if (
        before &&
        Math.abs(e.m - before.m) < 2.2 &&
        e.t - before.t - before.d < 0.04
      )
        before.d = e.t + e.d - before.t
      continue
    }
    result.push(e)
  }
  return result
}

// Keep attacks, slides and dynamics anchored to the source before grid alignment.
export function phrasing(line, data) {
  const { frames } = data
  if (frames[0]?.confidence != null) line = stabilize(line, frames)
  const notes = []
  for (let i = 0; i < line.length; i++) {
    const e = line[i]
    const before = notes.at(-1),
      after = line[i + 1]
    const joined = before && e.t - before.t - before.d < 0.045
    const connects = after && after.t - e.t - e.d < 0.045
    if (
      e.d < 0.14 &&
      joined &&
      connects &&
      Math.abs(before.m - after.m) < 0.5 &&
      (Math.abs(before.m - e.m) <= 1.1 || Math.abs(before.m - e.m) > 8) &&
      before.d + after.d > 0.32 &&
      e.v < Math.max(before.v, after.v) * 1.3
    ) {
      before.d = after.t + after.d - before.t
      before.v = Math.max(before.v, after.v)
      i++
      continue
    }
    if (
      e.d < 0.12 &&
      connects &&
      after.d > 0.2 &&
      Math.abs(after.m - e.m) <= 1.15
    ) {
      after.d += after.t - e.t
      after.t = e.t
      continue
    }
    if (
      e.d < 0.105 &&
      joined &&
      before.d > 0.18 &&
      Math.abs(before.m - e.m) <= 1.15
    ) {
      before.d = e.t + e.d - before.t
      continue
    }
    if (
      e.d < 0.13 &&
      joined &&
      connects &&
      Math.min(Math.abs(before.m - e.m), Math.abs(after.m - e.m)) > 8 &&
      Math.abs(after.m - before.m) < 5
    )
      continue
    notes.push(e)
  }
  const interval = frames[1]?.t || 0.02
  for (const e of notes) {
    if (e.d < 0.12) continue
    const a = Math.round(e.t / interval),
      b = Math.min(frames.length, Math.round((e.t + e.d) / interval))
    const points = []
    let max = 0
    const step = Math.max(2, Math.ceil((b - a) / 24))
    for (let i = a; i < b; i += step) {
      let volume = 0,
        cents = 0,
        count = 0
      for (let j = i; j < Math.min(i + step, b); j++) {
        const f = frames[j]
        volume += f.v * f.v
        if (f.m != null && Math.abs(f.m - e.m) < 0.48) {
          cents += 100 * (f.m - e.m)
          count++
        }
      }
      const value = Math.sqrt(volume / Math.min(step, b - i))
      max = Math.max(max, value)
      points.push([
        (i - a + 0.5 * step) / (b - a),
        value,
        count ? cents / count : 0,
      ])
    }
    e.shape = points.map(([t, v, bend]) => [
      Math.min(0.98, t),
      0.53 + 0.47 * Math.sqrt(v / (max || 1)),
      0.38 * bend,
    ])
  }
  return notes
}

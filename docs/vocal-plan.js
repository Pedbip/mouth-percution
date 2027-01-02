import { durationChances } from './verse-model.js?v=2100'
import profile from './vocal-profile.js?v=291'

const clamp = (a, b, c) => Math.max(b, Math.min(c, a))
const nearest = (list, t) =>
  list.reduce((a, b) => (Math.abs(a.t - t) <= Math.abs(b.t - t) ? a : b))
const strong = (n, i) => n.strong || i === 0

function pitchDistance(a, b) {
  const interval = Math.abs(a - b) % 12
  return Math.min(interval, 12 - interval)
}

// Fit the whole verse at once. An earlier syllable must leave enough room
// for the final vowel, the closing consonant and the next breath.
function rhythm(pulses, syllables, beat) {
  const n = syllables.length,
    end = pulses.length - 1
  const inflected = syllables.some((q) => q.strong)
  const step = pulses[1].grid - pulses[0].grid
  const typical = (pulses[end].grid - pulses[0].grid) / (n + 0.75)
  let states = new Map([[0, { cost: 0, at: [] }]])
  for (let j = 0; j < n; j++) {
    const syll = syllables[j],
      final = j === n - 1
    // Keep a weak syllable short before the accent and avoid lingering
    // on an unstressed ending when the accent was on the penultimate vowel.
    const light = !syll.strong && syllables[j + 1]?.strong
    let desired = 0.82
    if (light) desired = 0.61
    else if (final && syll.strong) desired = 1.78
    else if (final && !syllables[j - 1]?.strong) desired = 1.26
    else if (syll.strong) desired = j === n - 2 ? 1.8 : 1.46
    const next = new Map()
    // The accent depends on the proposed start, not the end of a note.
    const predicted = syll.shape
      ? [0, 0.5, 1].map((a) => durationChances(syllables, j, a))
      : null
    for (const [a, { cost, at }] of states) {
      const p = pulses[a],
        accent = p.weight
      const tag = final
        ? 'close'
        : !j
          ? 'open'
          : syll.strong
            ? 'accent'
            : syll.word
              ? 'word'
              : 'inside'
      const distribution = predicted?.[accent >= 1 ? 2 : accent > 0 ? 1 : 0]
      const chance = profile.timing[tag].map((prior, k) =>
        Math.log(distribution ? 0.77 * distribution[k] + 0.23 * prior : prior),
      )
      // If both syllables must land on melody attacks, keep a weak
      // ending close to the preceding accent. Prefer an earlier release
      // over a large leap on the last unstressed vowel.
      const previous = pulses[at.at(-1)]
      const distance =
        previous?.hit && p.hit ? pitchDistance(previous.e.m, p.e.m) : 0
      const skip = final && !syll.strong ? 0.56 * Math.max(0, distance - 3) : 0
      const limit = Math.min(
        end - (n - 1 - j),
        a + Math.ceil((typical * 3.5) / step),
      )
      for (let b = final ? end : a + 1; b <= limit; b++) {
        const seconds = pulses[b].t - p.t
        if (seconds < 0.105) continue
        const r = seconds / typical
        const dist = profile.ratios.map(
          (q, k) => chance[k] - 5 * Math.log(q / r) ** 2,
        )
        const likelihood = Math.max(...dist)
        const short = Math.max(0, (syll.minimum || 0.16) - seconds)
        const c =
          skip +
          cost -
          0.68 * likelihood +
          (inflected ? 2.35 : 0.72) * Math.log(r / desired) ** 2 +
          short * short * (light ? 70 : 155) +
          (strong(syll, j) ? -0.52 : 0.08) * accent -
          (p.hit ? (syll.strong ? 1.06 : 0.46) : 0) +
          (seconds > 1.03 && !final ? 1.4 : 0) +
          (seconds < Math.min(light ? 0.144 : 0.19, 0.44 * beat) ? 0.59 : 0)
        if (c < (next.get(b)?.cost ?? Infinity))
          next.set(b, { cost: c, at: [...at, a] })
      }
    }
    states = next
  }
  return states.get(end)?.at
}

function writePhrase(
  score,
  form,
  syllables,
  start,
  end,
  beat,
  center,
  register,
  echo,
) {
  const source = score.filter((e) => e.t >= start - beat && e.t <= end + beat)
  if (!source.length) source.push(nearest(score, start))
  const count = syllables.length
  const grid = beat / (beat > 0.78 ? 8 : beat < 0.38 ? 2 : 4)
  const N = Math.max(count, Math.round((end - start) / grid))
  if (N > 260 || end - start < count * 0.12) return
  const points = Array.from({ length: N + 1 }, (_, k) => {
    const gridTime = start + (k * (end - start)) / N
    const tick = gridTime / beat
    const e = nearest(source, gridTime)
    const hit = Math.abs(e.t - gridTime) < Math.min(0.067, grid * 0.42)
    const whole = Math.abs(tick - Math.round(tick)) < 0.055
    const half = Math.abs(tick * 2 - Math.round(tick * 2)) < 0.09
    const weight = whole
      ? Math.round(tick) % 4 === 0
        ? 1.5
        : 1
      : half
        ? 0.5
        : 0
    return {
      t: k > 0 && k < N && hit ? e.t : gridTime,
      grid: gridTime,
      e,
      hit,
      weight,
    }
  })
  const at = rhythm(points, syllables, beat)
  if (!at) return
  // Choose one continuous octave path over the whole line. A local octave
  // fold can turn a step into a seventh, especially near the upper limit.
  let paths = [{ cost: 0, notes: [] }]
  for (const [j, idx] of at.entries()) {
    const { t, e, hit, weight } = points[idx],
      d = points[at[j + 1] ?? N].t - t
    const barIndex = Math.floor((t + 0.01) / (beat * 4))
    const line = form[barIndex]
    const chord = line?.triad ?? []
    const guided = hit || (e.t <= t && e.t + e.d >= t - 0.045)
    // Preserve melody attacks. Between attacks, allow a step along the
    // local scale to carry a weak syllable into the next accent.
    const goal = new Set(guided || !chord.length ? [e.m] : chord)
    if (!hit && j && chord.length) {
      for (const m of chord) goal.add(m)
      if (!syllables[j].strong && j < count - 1) {
        for (
          let i = Math.max(0, barIndex - 2);
          i <= Math.min(form.length - 1, barIndex + 2);
          i++
        ) {
          for (const m of form[i]?.triad ?? [])
            if (pitchDistance(m, e.m) <= 2) goal.add(m)
        }
      }
    }
    const preferred = e.m + register
    const repeated = echo?.[j]?.m
    const classes = new Set([...goal].map((m) => m % 12))
    const pool = []
    for (let m = center - 9; m <= center + 7; m++)
      if (classes.has(m % 12)) pool.push(m)
    const v = clamp(
      0.43 +
        0.26 * e.v +
        0.11 * Number(syllables[j].strong) +
        0.052 * weight +
        (line?.full ? 0.065 : 0),
      0.38,
      0.97,
    )
    paths = pool.map((m) => {
      const local =
        Math.abs(m - preferred) * 0.14 +
        Math.abs(m - center) * 0.085 +
        Math.max(0, m - center - 4) * 0.38 +
        (repeated == null ? 0 : Math.abs(m - repeated) * 0.38)
      return paths
        .map((path) => {
          const prior = path.notes.at(-1)?.m ?? m
          const leap = Math.abs(m - prior)
          const prev = path.notes.at(-2)?.m
          const plateau = !leap && j && (!hit || !path.notes.at(-1)?.hit)
          const flatCost = plateau ? (prev === prior ? 1.95 : 0.52) : 0
          // On a long chord, alternating two pitches on every syllable
          // is just as mechanical as repeating one. Respect written attacks.
          const alternating =
            !hit &&
            leap > 2 &&
            prev === m &&
            path.notes.at(-3)?.m === prior &&
            !path.notes.at(-1).hit
          const stepCost = !hit && leap && leap <= 2 ? -0.22 : 0
          const cost =
            path.cost +
            flatCost +
            (alternating ? 1.25 : 0) +
            stepCost +
            local +
            0.025 * leap +
            (j === count - 1 && !syllables[j].strong ? 0.89 : 0.4) *
              Math.max(0, leap - 4) ** 1.45
          return { cost, notes: [...path.notes, { t, d, m, v, hit }] }
        })
        .reduce((a, b) => (a.cost <= b.cost ? a : b))
    })
  }
  return paths.reduce((a, b) => (a.cost <= b.cost ? a : b)).notes
}

export function placeLines(
  score,
  lines,
  seconds,
  bpm,
  gender,
  automatic,
  form = [],
) {
  if (!score.length)
    throw Error('A criação precisa de uma melodia para cantar.')
  const beat = 60 / bpm
  const center = gender === 'female' ? 63 : 52
  const register =
    12 *
    Math.round(
      (center - score.reduce((sum, e) => sum + e.m, 0) / score.length) / 12,
    )
  const syllables = lines.map((line) => line.nuclei)
  const weights = syllables.map((s, i) =>
    Math.max(1.55, s.length * 0.29 + 0.54, lines[i].frames * 0.021),
  )
  const minimum = weights.reduce((a, b) => a + b, 0)
  const intro = form.findIndex((x) => !x.intro)
  const lead = Math.max(
    beat < 0.39 ? beat * 2 : beat,
    Math.min(
      Math.max(0, intro) * 4 * beat,
      Math.max(0, seconds - minimum - 0.35),
    ),
  )
  const start = Math.max(beat, Math.round(lead / beat) * beat)
  const available = seconds - start - 0.15
  if (available < minimum * 0.72)
    throw Error(
      'Falta espaço para cantar. Encurte os versos ou aumente a duração.',
    )
  // Automatic text already includes all recurrences of the chorus. Allocate
  // it across this exact duration once. Keep authored words in their order.
  const out = [],
    memory = new Map()
  // At fast tempos, rounding to two beats could take the space needed
  // by the next vowel. Keep full-beat alignment and let dense lines use
  // part of the optional instrumental break.
  const unit = beat * (beat > 0.85 ? 0.5 : 1)
  const rest = automatic
    ? Math.min(
        seconds * 0.04,
        beat * 3,
        Math.max(0, available - minimum * 0.91),
      )
    : 0
  const target = automatic
    ? available - rest
    : Math.min(available, Math.max(minimum * 1.72, lines.length * beat * 6))
  const breaks = automatic ? Math.floor((lines.length - 1) / 6) : 0
  const interlude = breaks
    ? Math.min(
        beat * 4,
        (target * 0.1) / breaks,
        Math.max(0, target - minimum * 0.93) / breaks,
      )
    : 0
  const vocalTime = target - interlude * breaks
  let acc = 0
  const boundaries = weights.map((w, i) => {
    const t =
      start + (acc * vocalTime) / minimum + Math.floor(i / 6) * interlude
    acc += w
    return Math.round(t / unit) * unit
  })
  boundaries.push(start + target)
  for (const [index, line] of lines.entries()) {
    const nuclei = syllables[index],
      length = nuclei.length
    const from = Math.max(boundaries[index], 0.32)
    const pauseAfter =
      (index + 1) % 6 === 0 && index + 1 < lines.length ? interlude : 0
    const to = Math.min(
      boundaries[index + 1] - pauseAfter,
      from + Math.max(2.3, Math.min(8.5, length * 0.65 + 1.15)),
    )
    const pause = Math.max(0.3, Math.min(0.56, (to - from) * 0.11))
    const resolution = beat / (beat > 0.75 ? 4 : 2)
    const last = Math.max(
      from + 0.15,
      Math.floor((to - pause + 0.001) / resolution) * resolution,
    )
    const notes = writePhrase(
      score,
      form,
      nuclei,
      from,
      last,
      beat,
      center,
      register,
      memory.get(line.symbols),
    )
    if (
      !notes ||
      last - from < 0.48 ||
      last > seconds - 0.01 ||
      last - from < line.frames * 0.013
    ) {
      throw Error(
        'O verso ' +
          (index + 1) +
          ' precisa de mais tempo para cantar. Encurte o texto ou aumente a duração.',
      )
    }
    memory.set(line.symbols, notes)
    out.push({ index, t: from, until: last, notes })
  }
  return out
}

// Keep instrumental answers between lines, replace the competing solo during
// each vocal phrase and give its notes to both the singer and the lead player.
export function accompany(events, singing) {
  if (!singing?.gain || !singing.clips.length) return events
  const voices = singing.clips.flatMap((clip) => clip.notes)
  const lead = events.filter((e) => e.part === 'melody')
  if (!voices.length || !lead.length) return events
  const out = []
  for (const e of events) {
    if (e.part !== 'melody' && e.part !== 'support') {
      out.push(e)
      continue
    }
    const window = singing.clips.find(
      (c) => c.notes[0].t - 0.04 < e.t + e.d && c.until > e.t,
    )
    if (!window) {
      out.push(e)
      continue
    }
    if (e.part === 'support') out.push({ ...e, v: e.v * 0.42 })
    else if (e.t < window.notes[0].t - 0.1)
      out.push({ ...e, d: window.notes[0].t - e.t - 0.04 })
  }
  for (const { m, t, d, v } of voices) {
    const old = nearest(lead, t)
    const pitch = m + 12 * Math.round((old.m - m) / 12)
    out.push({
      part: 'melody',
      t,
      d: d * 0.91,
      m: pitch,
      v: v * 0.67,
      gain: old.gain,
      full: old.full,
    })
  }
  return out.sort((a, b) => a.t - b.t)
}

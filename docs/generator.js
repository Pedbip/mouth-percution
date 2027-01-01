// Seeded composition. Rhythm, contour and cadences are generated from
// scale degrees, without importing a song or using the microphone.
import { character, chipScore, handpanScore, score } from './scoring.js'
import { random, mixStyles, motif, slots } from './composition.js'
export const styles = {
  pop: ['Pop', 106],
  brisa: ['Balanço', 94],
  space: ['Ambiente', 75],
  chip: ['8-bit', 140],
  handpan: ['Handpan', 76],
  dance: ['Eletrônica', 122],
}
export function idea(seed, seconds, style, ids, fx, scene = 'auto') {
  const rng = random(seed)
  const mood =
    style !== 'auto'
      ? style
      : fx === 'chip' || ids.includes('chip')
        ? 'chip'
        : ids.length === 1 && ids[0] === 'pan'
          ? 'handpan'
          : fx === 'echo'
            ? 'dance'
            : ids.includes('live') || ids.includes('air')
              ? 'space'
              : ids.includes('kal') || ids.includes('pan')
                ? 'brisa'
                : 'pop'
  const detail = character(mood, scene, rng)
  if (style === 'auto' && !detail.scene) {
    detail.blend = mixStyles(rng, ['pop', 'brisa', 'space', 'dance'], mood)
    detail.tempo = Math.round(styles[mood][1] * 0.4 + 0.6 * (65 + 100 * rng()))
  }
  const bpm = (detail.tempo ?? styles[mood][1]) + Math.floor(15 * rng()) - 7
  return {
    ...detail,
    seed,
    seconds,
    mood,
    bpm,
    key: Math.floor(rng() * 12),
    scale:
      rng() < (detail.minor ?? (mood === 'space' ? 0.7 : 0.39))
        ? 'minor'
        : 'major',
  }
}

const wrap = (v, n) => ((v % n) + n) % n
function nearest(note, center) {
  return note + 12 * Math.round((center - note) / 12)
}
function voicing(triad, previous) {
  let best,
    cost = Infinity
  for (let lo = 47; lo <= 58; lo++) {
    const chord = triad.map((m) => lo + wrap(m - lo, 12)).sort((a, b) => a - b)
    const motion =
      chord.reduce((s, m, i) => s + Math.abs(m - previous[i]), 0) +
      0.42 * Math.abs(chord[1] - 58)
    if (motion < cost) {
      best = chord
      cost = motion
    }
  }
  return best
}

export function composeIdea(plan, o, variation = 0) {
  const { mood, seconds } = plan
  if (mood === 'chip') return chipScore(plan, o, variation)
  if (mood === 'handpan') return handpanScore(plan, o, variation)
  const s = score(plan, o, variation)
  const {
    map,
    theme,
    rng,
    feel,
    net,
    tonic,
    pitch,
    lines,
    bar,
    step,
    bars,
    write,
  } = s
  const slow = mood === 'space',
    groove = mood === 'brisa',
    pulse = mood === 'dance'
  const swing = feel.swing * (groove ? 1.2 : pulse ? 0.27 : 0.67)
  const drift = (t) => (t % 2 ? swing : 0)
  const scale = Array.from({ length: 24 }, (_, n) => pitch(n - 10)).filter(
    (n) => n >= 54 && n <= 84,
  )
  const rate = slow ? 2.68 : groove ? 5.1 : 4.2 + theme() * 1.8
  const phraseSize = 2 + Math.floor(theme() * 3)
  const cells = Array.from({ length: 4 * phraseSize }, (_, i) =>
    motif(theme, net, feel, i, rate, slow),
  )
  const chordRate =
    (slow ? 1 : groove ? 3.2 : pulse ? 2.7 : 1.6) * feel.activity + theme()
  const bassRate = (slow ? 1.3 : pulse ? 4 : 2.6) * feel.activity + theme()
  const callLength = 2 + Math.floor(theme() * 4)
  const memory = new Map()
  let prior = [53, 58, 62]
  for (let i = 0; i < bars; i++) {
    const { id, phase, cycle, turn, energy, intro, back, closing, triad } =
      map[i]
    const full = id === 2,
      bridge = id === 3
    const root = wrap(triad[0], 12),
      third = triad[1] - triad[0]
    prior = voicing(triad, prior)
    const base = nearest(root, 38)
    const chord = (t, d, v) =>
      write(i, 'chords', t, d, v * energy, {
        notes: prior.slice(),
        root,
        third,
      })
    const hit = (kind, t, v) =>
      write(i, 'drums', t, kind === 'hat' ? 0.52 : 1.18, v * energy, {
        m: 60,
        kind,
      })
    if (closing) {
      const end = (seconds - i * bar) / step
      chord(0, end * (0.81 + rng() * 0.14), 0.74)
      write(i, 'bass', 0, end * (0.5 + rng() * 0.3), 0.76, { m: base })
      write(i, 'melody', 0, end * (0.65 + rng() * 0.22), 0.87, { m: tonic })
      if (!slow && rng() < 0.71) hit('kick', 0, 0.62)
      continue
    }
    const index = phase + (id === 0 || full ? 0 : cycle)
    const cell = cells[id * phraseSize + (index % phraseSize)]
    const reply = turn && !intro && i < bars - 2
    const stop = reply ? 16 - callLength : turn ? 14 : 16
    let times = cell.times.filter((t) => t < stop)
    if ((intro || bridge) && times.length > 3)
      times = times.slice(0, Math.ceil(times.length * 0.68))
    if (phase && times.length > 2 && rng() < 0.58) {
      const j = 1 + Math.floor(rng() * (times.length - 2))
      const shifted = times[j] + (rng() < 0.5 ? -1 : 1)
      if (shifted > times[j - 1] && shifted < times[j + 1]) times[j] = shifted
    }
    const load = Math.min(1, times.length / 9 + 0.12 * full)
    const lead = []
    for (const [j, t] of times.entries()) {
      const final = j === times.length - 1
      const gap = (times[j + 1] ?? stop) - t
      const goal = pitch(
        cell.outline[j] +
          (full ? 2 : bridge ? -1 : 0) +
          (turn ? -1 : phase % 3),
      )
      const strong = j === 0 || final || t === 8
      const allowed = scale.filter(
        (n) => !strong || triad.some((k) => wrap(n - k, 12) === 0),
      )
      const prev = lines.melody.at(-1) ?? goal
      const near = allowed.filter(
        (n) => Math.abs(n - goal) <= 6 && Math.abs(n - prev) <= 9,
      )
      const anchor = id + ':' + phase + ':' + t
      const recalled = memory.get(anchor)
      let pool = near.length ? near : allowed
      if ((j === 0 || back) && pool.includes(recalled)) pool = [recalled]
      const { m, v, gate } = net.play('melody', pool, {
        previous: lines.melody,
        goal,
        center: tonic + 3,
        triad,
        key: o.key,
        tick: t,
        span: gap,
        load,
        resolve: final,
        memory: 0.89,
        full,
      })
      if (recalled == null) memory.set(anchor, m)
      const offset = drift(t) + (t > 0 ? rng() * 0.044 : 0)
      const length = Math.min(
        gap - offset - 0.04,
        gap * (slow ? 0.97 : 0.18 + 0.79 * gate),
      )
      const level = (0.61 * v + 0.29 + 0.08 * feel.accents[t]) * energy
      write(i, 'melody', t + offset, length, level, { m })
      lead.push({ start: t, end: t + offset + length, m })
    }
    const sounding = (t) => lead.find((e) => e.start <= t && e.end > t)?.m
    const next = map[i + 1].triad
    if (reply) {
      const choices = Array.from({ length: callLength }, (_, j) => ({
        t: stop + j,
        score: feel.accents[stop + j] + rng(),
      }))
      const calls = slots(
        choices,
        slow ? 1 : Math.min(callLength, 1 + Math.floor(rng() * 3)),
        1,
        stop,
      )
      for (const [j, t] of calls.entries()) {
        const gap = (calls[j + 1] ?? 16) - t
        const { m, gate, v } = net.play(
          'support',
          scale.filter((n) => n <= 72),
          {
            previous: lines.support,
            goal: nearest(j === calls.length - 1 ? next[0] : triad[2], 64),
            center: 63,
            triad,
            key: o.key,
            tick: t,
            span: gap,
            load,
            resolve: j === 0,
            full,
          },
        )
        write(i, 'support', t, gap * gate, v * energy, { m })
      }
    } else if (full && rng() < 0.57) {
      const t = 4 + Math.floor(rng() * 7)
      const note =
        prior.find((n) => Math.abs(n - (sounding(t) ?? 80)) > 3) ?? prior[0]
      write(i, 'support', t, (16 - t) * (0.5 + rng() * 0.41), 0.49, { m: note })
    }
    const low = [],
      inner = []
    const last = {}
    for (let t = 0; t < 16; t++) {
      const melody = sounding(t) != null
      const push = turn && t >= 12 && !slow ? energy : 0
      const accent = feel.accents[t]
      const decide = (role, strong = false) =>
        net.rhythm(
          role,
          t,
          i,
          energy,
          load,
          last[role] === t - 1,
          melody,
          strong,
          push,
        )
      const kick = decide('kick', t % 4 === 0)
      const drive =
        kick.p + 0.32 * accent > 0.44 + 0.61 * rng() || (!bridge && t === 0)
      low.push({
        t,
        score:
          decide('bass', drive).p + 0.43 * drive + 0.45 * accent + rng() * 0.84,
      })
      inner.push({
        t,
        score:
          decide('chords').p +
          (!melody ? 0.22 : 0) +
          (groove || pulse ? 0.31 * (t % 4 !== 0) : 0) +
          rng() * 0.89,
      })
      if (
        (intro && i === 0) ||
        (bridge && phase === 0) ||
        (back && rng() < 0.36)
      )
        continue
      for (const kind of ['kick', 'snare', 'hat']) {
        const { p, v } = kind === 'kick' ? kick : decide(kind, t % 4 === 0)
        const play =
          kind === 'kick' ? drive : p + 0.2 * accent > 0.28 + 0.63 * rng()
        if (!play || (intro && kind === 'snare')) continue
        hit(
          kind,
          t + drift(t),
          v *
            (kind === 'hat'
              ? 0.61
              : kind === 'kick'
                ? 1
                : groove
                  ? 0.65
                  : 0.81),
        )
        last[kind] = t
      }
    }
    const count = (rate) =>
      Math.max(1, Math.round(rate * energy + (rng() - 0.5) * 1.6))
    const pads = slots(inner, count(chordRate), slow ? 6 : 3, 0)
    for (const [j, t] of pads.entries()) {
      const gap = (pads[j + 1] ?? 16) - t
      const gate =
        slow || intro || bridge
          ? 0.95
          : groove || pulse
            ? 0.31 + 0.34 * rng()
            : 0.62 + 0.3 * rng()
      chord(
        t + drift(t),
        Math.min(gap - drift(t) - 0.05, gap * gate),
        0.61 + 0.18 * rng(),
      )
    }
    const bass = slots(low, count(bassRate), 2, 0)
    for (const [j, t] of bass.entries()) {
      const gap = (bass[j + 1] ?? 16) - t
      const choices = triad
        .flatMap((n) => [nearest(n, 37), nearest(n, 49)])
        .filter((n) => n >= 30 && n <= 52)
      const goal =
        j === 0
          ? base
          : j === bass.length - 1
            ? nearest(next[0], 40)
            : choices[Math.floor(rng() * choices.length)]
      const { m, gate, v } = net.play('bass', j === 0 ? [base] : choices, {
        previous: lines.bass,
        goal,
        center: 39,
        triad,
        key: o.key,
        tick: t,
        span: gap,
        load,
        full,
        neighbor: sounding(t),
      })
      const length = Math.min(
        gap - drift(t) - 0.06,
        gap * (slow ? 0.87 : gate * (0.61 + 0.37 * rng())),
      )
      write(i, 'bass', t + drift(t), length, v * energy, { m })
    }
  }
  return s.finish()
}

import textures from './reference-weights.js'
import { player } from './style-player.js'

// Keep recorded melodies and bass lines intact. A polyphonic accompaniment
// becomes one broken-chord line with a different attack in each gap.
export function chipBacking(events, bpm) {
  if (!events.some((e) => e.part === 'chords' && e.notes?.length > 1))
    return events
  const net = player('platform', bpm),
    beat = 60 / bpm
  const principal = events.some((e) => e.part === 'voice' && !e.off)
    ? 'voice'
    : 'melody'
  const lead = events.filter(
    (e) => e.part === principal && !e.off && !e.source && Number.isFinite(e.m),
  )
  let cursor = 0,
    previous = 58
  const out = []
  for (const e of events) {
    if (
      e.part !== 'chords' ||
      !e.notes ||
      e.notes.length < 2 ||
      e.off ||
      e.raw
    ) {
      out.push(e)
      continue
    }
    const count = clamp(Math.round(e.d / (beat * 0.5)), 1, 24)
    const step = e.d / count
    for (let j = 0; j < count; j++) {
      const t = e.t + j * step
      while (cursor < lead.length && lead[cursor].t + lead[cursor].d <= t)
        cursor++
      const front = lead[cursor]?.t < t + step ? lead[cursor].m : null
      const tick = Math.round((t * 4) / beat)
      const { p, v } = net.rhythm(
        'chords',
        tick % 16,
        Math.floor(tick / 16),
        0.85,
        0.42,
        false,
        front != null,
      )
      if (j && j < count - 1 && front != null && p < 0.13 && j % 3 === 1)
        continue
      const wanted = e.notes[[0, 1, 2, 1][j % 4] % e.notes.length]
      const cost = (n) =>
        Math.abs(n - previous) * 0.1 +
        (n === previous ? 1.4 : 0) +
        (n === wanted ? 0 : 0.65) +
        (front != null && Math.abs(n - front) < 2 ? 4 : 0)
      const m = e.notes.reduce((a, b) => (cost(a) <= cost(b) ? a : b))
      out.push({
        ...e,
        t,
        d: step * (0.73 + 0.2 * p),
        v: e.v * (0.71 + 0.47 * v),
        notes: [m],
        broken: true,
      })
      previous = m
    }
  }
  return out.sort((a, b) => a.t - b.t)
}

// The texture bank contains aggregate measurements only, no audio, pitches
// or reference sequences. Each piece keeps one tempo throughout.
export const scenes = {
  soft: [
    'Suave',
    112,
    0.43,
    'Melodia redonda, baixo presente e pausas entre as frases.',
  ],
  platform: [
    'Plataforma',
    137,
    0.16,
    'Notas curtas, saltos e respostas no contratempo.',
  ],
  rush: [
    'Corrida',
    166,
    0.45,
    'Baixo rápido, impulso constante e viradas curtas.',
  ],
  quest: [
    'Aventura',
    109,
    0.44,
    'Tema cantável, arpejos e uma segunda voz nas pausas.',
  ],
  boss: [
    'Batalha',
    152,
    0.93,
    'Graves insistentes, tensão em tom menor e cortes na batida.',
  ],
  neon: [
    'Funk arcade',
    114,
    0.48,
    'Baixo sincopado com respostas curtas e acentos deslocados.',
  ],
  orbit: [
    'Espacial',
    83,
    0.58,
    'Notas longas, brilho suave e acompanhamento espaçado.',
  ],
}
const sceneList = Object.keys(scenes)
const mod = (n, d) => ((n % d) + d) % d
const clamp = (x, a, b) => Math.max(a, Math.min(x, b))
const nearest = (m, center) => m + 12 * Math.round((center - m) / 12)
const pick = (rng, list) => list[Math.floor(rng() * list.length)]
const ids = [
  'soft',
  'soft',
  'platform',
  'rush',
  'quest',
  'boss',
  'neon',
  'orbit',
]
export function character(mood, request, rng) {
  if (mood !== 'chip' && mood !== 'handpan') return {}
  const scene =
    mood === 'handpan'
      ? 'handpan'
      : sceneList.includes(request)
        ? request
        : pick(rng, ids)
  const models = scene === 'handpan' ? textures.pan : textures.chip
  let ticket = rng()
  const texture = models.findIndex((t) => (ticket -= t.weight) <= 0)
  const index = texture < 0 ? models.length - 1 : texture
  const base = models[index].tempo
  const tempo =
    scene === 'handpan'
      ? base
      : scene === 'soft'
        ? base * 0.68 + 112 * 0.32
        : scenes[scene][1] * 0.88 + base * 0.12
  return {
    scene,
    texture: index,
    tempo: Math.round(tempo),
    minor: scene === 'handpan' ? 0.68 : scenes[scene][2],
  }
}

// Four functions (home, contrast, lift, bridge) per family of progressions.
// Degrees are relative to the chosen scale. The bridge changes the tonal
// centre briefly, then uses the dominant to rejoin the opening theme.
const harmony = [
  [
    [0, 3, 5, 4],
    [5, 2, 3, 4],
    [3, 4, 0, 5],
    [1, 5, 3, 4],
  ],
  [
    [0, 5, 1, 4],
    [3, 0, 2, 5],
    [5, 3, 4, 0],
    [1, 2, 3, 4],
  ],
  [
    [0, 4, 5, 2],
    [1, 3, 5, 4],
    [3, 0, 4, 5],
    [5, 2, 1, 4],
  ],
  [
    [0, 2, 3, 4],
    [5, 4, 3, 1],
    [3, 5, 4, 0],
    [1, 3, 2, 4],
  ],
]

function structure(bars, rng, minor, scene) {
  const progression = pick(rng, harmony).map((row) => row.slice())
  if (minor) {
    progression[1] = pick(rng, [
      [5, 6, 2, 4],
      [2, 6, 3, 0],
      [3, 5, 2, 6],
    ])
    progression[3] = [3, 6, 5, 4]
    // A diminished triad is a passing colour here, never a resting place.
    for (const row of progression)
      for (let i = 0; i < 4; i++) if (row[i] === 1) row[i] = 6
  }
  if (scene === 'boss') progression[0] = [0, 0, minor ? 5 : 3, 4]
  const map = []
  for (let i = 0; i < bars; i++) {
    const phase = i % 4,
      phrase = Math.floor(i / 4),
      cycle = Math.floor(phrase / 8)
    let id = [0, 0, 1, 2, 2, 3, 1, 2][phrase % 8]
    if (bars <= 20) id = [0, 2, 1, 2, 0][phrase]
    if (cycle % 2 === 1 && phrase % 8 === 1) id = 3
    const closing = i === bars - 1
    const intro = bars >= 16 && i < 2
    const back = bars >= 12 && i >= bars - 4 && !closing
    if (back || closing) id = 0
    const section = closing
      ? 'Final'
      : intro
        ? 'Introdução'
        : back
          ? 'Retorno'
          : ['Tema', 'Preparação', 'Refrão', 'Ponte'][id]
    const degree = closing ? 0 : i === bars - 2 ? 4 : progression[id][phase]
    const energy = closing
      ? 0.72
      : intro
        ? 0.58 + i * 0.13
        : back
          ? 0.73
          : [0.81, 0.85, 1, 0.53][id]
    map.push({
      phase,
      phrase,
      cycle,
      id,
      section,
      degree,
      energy,
      intro,
      back,
      closing,
    })
  }
  return map
}

// Draw a new texture only at a four-bar phrase boundary. The reference
// statistics are per 12 seconds, so faster music groups several phrases.
function phraseDynamics(map, plan, bar, rng) {
  const kind = plan.scene === 'handpan' ? 'pan' : 'chip'
  const family = textures[kind],
    transition = textures.changes[kind]
  const span = 4 * Math.max(1, Math.round(12 / (bar * 4)))
  let state = plan.texture
  for (const [i, row] of map.entries()) {
    if (row.back || row.closing) state = plan.texture
    else if (i > 0 && i % span === 0) {
      let u = rng()
      const next = transition[state].findIndex((p) => (u -= p) <= 0)
      state = next === -1 ? family.length - 1 : next
    }
    row.color = family[state]
    row.densityChange = (row.color.attacks - family[plan.texture].attacks) / 2
    row.energy = clamp(row.energy * (1 + 0.12 * row.densityChange), 0.42, 1)
  }
}

// Reserve the ending for a cadence instead of stretching the beat clock.
function score(plan, o, random, variation) {
  const { seconds, scene, seed, texture } = plan
  const pan = scene === 'handpan'
  const profile = (pan ? textures.pan : textures.chip)[texture]
  const theme = random(seed ^ 0x8197fa31),
    rng = random(seed ^ Math.imul(variation + 1, 0x369dea0f))
  const minor = o.scale === 'minor',
    scale = minor ? [0, 2, 3, 5, 7, 8, 10] : [0, 2, 4, 5, 7, 9, 11]
  const tonic = nearest(o.key, pan ? 55 : 67)
  const pitch = (n) => tonic + 12 * Math.floor(n / 7) + scale[mod(n, 7)]
  const bars = Math.max(2, Math.round((seconds * o.bpm) / 240)),
    bar = 240 / o.bpm,
    step = bar / 16
  const map = structure(bars, theme, minor, scene)
  phraseDynamics(map, plan, bar, random(seed ^ 0x1c50e47a))
  const events = [],
    sections = []
  const net = player(pan ? 'space' : scene === 'soft' ? 'quest' : scene, o.bpm)
  const lines = { melody: [], bass: [], support: [] }
  for (let i = 0; i < bars; i++) {
    const row = map[i],
      degree = row.degree
    row.triad = [0, 2, 4].map((k) => pitch(degree + k))
    if (!pan && minor && degree === 4 && (scene === 'boss' || i === bars - 2))
      row.triad[1]++
    if (sections.at(-1)?.section !== row.section)
      sections.push({ t: i * bar, section: row.section })
  }
  function write(i, part, tick, length, v, values) {
    const t = i * bar + tick * step
    const d = Math.min(length * step, seconds - t - 0.03)
    if (d > 0.022 && t >= 0)
      events.push({
        part,
        t,
        d,
        v: clamp(v, 0.08, 0.99),
        full: map[i].id === 2,
        ...values,
      })
  }
  return {
    map,
    profile,
    theme,
    rng,
    tonic,
    pitch,
    lines,
    net,
    step,
    bar,
    bars,
    write,
    finish: () => ({
      events: events.sort((a, b) => a.t - b.t),
      duration: seconds,
      sections,
    }),
  }
}

// Choose a small number of well-spaced attacks jointly, so a strong accent
// cannot be crowded out just because an earlier subdivision was sampled first.
function slots(candidates, count, separation, first) {
  const chosen = first == null ? [] : [first]
  candidates.sort((a, b) => b.score - a.score)
  for (const { t } of candidates) {
    if (chosen.length >= count) break
    if (chosen.every((other) => Math.abs(t - other) >= separation))
      chosen.push(t)
  }
  return chosen.sort((a, b) => a - b)
}

function hooks(s, scene, tempo) {
  const { theme, net, profile } = s
  const pulse = ['rush', 'boss'].includes(scene),
    air = scene === 'orbit'
  const rate =
    scene === 'soft'
      ? profile.attacks * 0.79
      : air
        ? 1.35
        : pulse
          ? 4.4
          : scene === 'quest'
            ? 2.47
            : 3.14
  const budget = clamp(
    Math.round((rate * 240) / tempo),
    air ? 2 : 4,
    pulse ? 8 : 7,
  )
  const cells = []
  for (let id = 0; id < 8; id++) {
    const active = id % 2 === 0
    const limit = active ? 16 : 13
    const start = active || theme() > 0.42 ? 0 : 2
    const count = clamp(
      budget + Math.floor(theme() * 3) - 1 - (active ? 0 : 1),
      2,
      8,
    )
    const candidates = Array.from({ length: limit }, (_, t) => {
      const { p } = net.rhythm(
        'melody',
        t,
        id,
        0.87,
        0.37,
        false,
        false,
        false,
        0,
      )
      return { t, score: p + 0.68 * theme() + (t % 2 === 0 ? 0.15 : 0) }
    }).filter((c) => c.t >= start)
    const times = slots(candidates, count, air ? 3 : 2, start)
    let degree = pick(theme, [0, 2, 2, 4, -2])
    const direction = theme() > 0.5 ? 1 : -1
    const turn = 1 + Math.floor(theme() * Math.max(1, times.length - 1))
    const outline = times.map((_, i) => {
      if (i === 0) return degree
      const move = pick(
        theme,
        pulse ? [1, 1, 2, 2, 3, -1] : [1, 1, 1, 2, 3, -1],
      )
      const next = degree + move * direction * (i < turn ? 1 : -1)
      degree = next > 6 ? 6 - (next - 6) : next < -4 ? -4 + (-4 - next) : next
      return degree
    })
    cells.push({ times, outline })
  }
  return cells
}

export function chipScore(plan, o, variation, random) {
  const s = score(plan, o, random, variation)
  const { net, tonic, lines, step, bar, bars, map, write, rng, pitch } = s
  const { scene } = plan
  const soft = scene === 'soft',
    orbit = scene === 'orbit',
    neon = scene === 'neon'
  const race = scene === 'rush',
    boss = scene === 'boss',
    drive = race || boss
  const cells = hooks(s, scene, o.bpm)
  const notes = Array.from({ length: 26 }, (_, j) => pitch(j - 13)).filter(
    (n) => n >= 54 && n <= 84,
  )
  const memory = new Map()
  for (let i = 0; i < bars; i++) {
    const {
      id,
      phase,
      cycle,
      energy,
      intro,
      back,
      closing,
      triad,
      color: profile,
      densityChange,
    } = map[i]
    const swing = neon
      ? 0.145
      : scene === 'platform'
        ? 0.078
        : soft
          ? profile.swing * 0.6
          : 0
    const root = mod(triad[0], 12),
      third = triad[1] - triad[0]
    const base = nearest(root, 39)
    const full = id === 2,
      breakdown = id === 3
    const density = clamp(
      profile.attacks / 10 + 0.15 * full - 0.19 * intro - 0.23 * breakdown,
      0,
      1,
    )
    const sonority = triad.map((m) => nearest(m, 57)).sort((a, b) => a - b)
    const chord = (t, d, m, v) =>
      write(i, 'chords', t, d, v, { root, third, notes: [m] })
    const hit = (kind, t, v) =>
      write(i, 'drums', t, kind === 'hat' ? 0.66 : 1.17, v, { kind, m: 60 })
    if (closing) {
      const end = (plan.seconds - i * bar) / step
      write(i, 'bass', 0, end * 0.72, 0.71, { m: base })
      write(i, 'melody', 0, end * 0.76, 0.8, { m: tonic })
      chord(0, end * 0.16, nearest(triad[2], 57), 0.63)
      chord(end * 0.17, end * 0.64, nearest(triad[1], 57), 0.55)
      hit('kick', 0, 0.55)
      continue
    }
    const turn = phase === 3 || i === bars - 2
    const fill = turn && (!back || i === bars - 2)
    const idx =
      id === 0 || full
        ? 2 * id + (phase % 2)
        : 2 * ((id + cycle) % 4) + (phase % 2)
    const cell = cells[idx]
    const breathe = turn || phase === 1 || breakdown
    let times = cell.times.filter((t) => !breathe || t < (turn ? 11 : 13))
    if (
      (phase === 2 || id === 1) &&
      !back &&
      times.length > 2 &&
      rng() < 0.62
    ) {
      const k = 1 + Math.floor(rng() * (times.length - 2))
      const shift = pick(rng, [-1, 1])
      if (times[k] + shift > times[k - 1] && times[k] + shift < times[k + 1])
        times[k] += shift
    }
    if (boss && turn) times = times.filter((t) => t < 9)
    if (densityChange < -0.45 && phase !== 0 && times.length > 3)
      times.splice(-2, 1)
    const lead = []
    const drift = (t) => (t % 2 === 1 ? swing : 0)
    const at = (t) => lead.find((e) => e.t <= t && e.t + e.d > t)?.m
    for (const [j, tick] of times.entries()) {
      const last = j === times.length - 1
      const gap =
        (times[j + 1] ?? (breathe ? (turn ? 11.65 : 12.78) : 16)) - tick
      const end = last && breathe
      const lift = phase === 2 ? 2 : phase === 3 ? -1 : 0
      const goal = pitch(
        cell.outline[j] + lift + (full ? 2 : breakdown ? -2 : 0),
      )
      const prev = lines.melody.at(-1) ?? goal
      const recall = id + ':' + phase + ':' + tick
      const anchor = memory.get(recall)
      const distance = drive ? 7 : 5
      let pool = notes.filter(
        (n) =>
          Math.abs(n - goal) <= distance &&
          ((!end && tick !== 0) || triad.some((x) => mod(n - x, 12) === 0)),
      )
      if (pool.length === 0) pool = triad.map((n) => nearest(n, goal))
      if (!end && tick !== 0 && prev === lines.melody.at(-2) && pool.length > 1)
        pool = pool.filter((n) => n !== prev)
      if (!end && pool.length > 1 && lines.melody.at(-3) === prev)
        pool = pool.filter((n) => n !== lines.melody.at(-2))
      const smooth = pool.filter((n) => Math.abs(n - prev) <= 8)
      if (smooth.length) pool = smooth
      if (
        anchor != null &&
        pool.includes(anchor) &&
        (j < 2 || back || phase === 0)
      )
        pool = [anchor]
      const result = net.play('melody', pool, {
        previous: lines.melody,
        goal,
        center: tonic + (full ? 4 : 1),
        triad,
        key: o.key,
        tick,
        span: gap,
        load: density,
        resolve: end,
        memory: j < 2 ? 0.97 : 0.77,
        full,
      })
      const { m, gate, v } = result
      if (anchor == null) memory.set(recall, m)
      const t = tick + drift(tick)
      const rest = soft ? 0.33 + profile.tail * 0.54 : gate
      const d = Math.min(gap - drift(tick) - 0.065, gap * rest)
      const strength = (v + 0.035) * (energy * 0.56 + 0.44)
      write(i, 'melody', t, d, strength, { m, chipLead: true })
      lead.push({ m, t, d })
    }
    // The second pitched channel is shared by broken chords and replies.
    // A response replaces the end of the ostinato and respects the lead rest.
    const answer = breathe && !intro && i < bars - 2 && (!boss || phase === 1)
    const cutoff = answer ? 12 : boss && turn ? 10 : 16
    const bassPulses = [],
      harmony = [],
      percussion = []
    for (let tick = 0; tick < 16; tick++) {
      const singer = at(tick + drift(tick)) != null
      const push = fill && tick >= 12 ? energy : 0
      function decide(lane, previous = false, strong = false) {
        return net.rhythm(
          lane,
          tick,
          i,
          energy,
          density,
          previous,
          singer,
          strong,
          push,
        )
      }
      const kick = decide('kick')
      const bass = decide('bass', false, kick.p > 0.6)
      bassPulses.push({ t: tick, score: bass.p + 0.25 * kick.p + rng() * 0.4 })
      if (tick < cutoff)
        harmony.push({
          t: tick,
          score:
            decide('chords').p +
            0.52 * rng() +
            (!singer ? 0.28 : 0) +
            (tick % 2 ? 0 : 0.12),
        })
      if (
        (intro && i === 0) ||
        (breakdown && phase === 0) ||
        (boss && turn && tick >= 10 && tick < 14)
      )
        continue
      const snare = decide('snare')
      const hat = decide('hat')
      const force = tick === 0 && !breakdown
      const styleVolume =
        (orbit ? 0.46 : soft ? 0.71 : 1) * (1 + 0.14 * densityChange)
      if (force || kick.p > 0.32 + rng() * 0.53)
        percussion.push(['kick', tick, 0.92 * kick.v * styleVolume])
      else if (snare.p > 0.27 + rng() * 0.54 || (fill && tick === 15 && drive))
        percussion.push([
          'snare',
          tick,
          (0.81 + push * 0.14) * snare.v * styleVolume,
        ])
      else if (!intro && hat.p > 0.16 + rng() * 0.61)
        percussion.push(['hat', tick, 0.62 * hat.v * styleVolume])
    }
    for (const [kind, tick, v] of percussion) hit(kind, tick + drift(tick), v)
    const lowCount =
      breakdown || intro
        ? 2
        : orbit
          ? 2
          : (drive ? (full ? 8 : 6) : neon ? 5 : soft ? 3 : 4) +
            Math.round(densityChange)
    const lows = slots(
      bassPulses.filter((n) => !boss || !turn || n.t < 10),
      lowCount,
      2,
      0,
    )
    for (const [j, t] of lows.entries()) {
      const gap = (lows[j + 1] ?? (boss && turn ? 10 : 16)) - t
      const next = nearest(map[i + 1].triad[0], 39)
      const targets = [base, base + 7, base + 12, base - 5]
      const options = targets.filter(
        (m) => m >= 31 && m <= 52 && triad.some((x) => mod(x - m, 12) === 0),
      )
      const goal =
        j === 0
          ? base
          : j === lows.length - 1
            ? next
            : boss
              ? base
              : pick(rng, [base, base + 12, base + 7])
      const alternate =
        lines.bass.at(-1) === base &&
        (j === lows.length - 1 || lines.bass.at(-2) === base)
      const pool =
        alternate && options.length > 1
          ? options.filter((n) => n !== base)
          : options
      const { m, gate, v } = net.play('bass', !j ? [base] : pool, {
        previous: lines.bass,
        goal,
        center: 40,
        triad,
        key: o.key,
        tick: t,
        span: gap,
        load: density,
        full,
        neighbor: at(t),
      })
      const length =
        gap * (soft ? profile.tail * 0.53 + 0.43 : neon ? 0.49 : gate)
      write(
        i,
        'bass',
        t + drift(t),
        Math.min(length, gap - drift(t) - 0.1),
        v * (0.78 + 0.37 * profile.lows) * energy,
        { m },
      )
    }
    const arpCount =
      (intro ? 2 : breakdown ? 3 : drive ? 7 : soft ? 3 : orbit ? 3 : 5) +
      1.55 * densityChange
    const arps = slots(
      harmony,
      Math.max(1, Math.round((arpCount * cutoff) / 16)),
      2,
      neon ? null : 0,
    )
    const order = pick(rng, [
      [0, 1, 2, 1],
      [2, 1, 0, 1],
      [0, 2, 1, 2],
    ])
    for (const [j, t] of arps.entries()) {
      const gap = (arps[j + 1] ?? cutoff) - t
      let m = sonority[order[j % 4]]
      const lead = at(t + drift(t))
      if (lead != null && Math.abs(lead - m) <= 2)
        m = sonority.find((n) => Math.abs(n - lead) > 2) ?? m - 12
      chord(
        t + drift(t),
        Math.min(
          gap - drift(t) - 0.08,
          gap * (orbit ? 0.94 : soft ? 0.83 : neon ? 0.38 : 0.65),
        ),
        m,
        energy * (soft ? 0.48 : 0.62),
      )
    }
    if (answer) {
      const steps =
        turn && drive ? [12, 13, 14, 15] : turn ? [12, 14] : [13, 15]
      for (const [j, t] of steps.entries()) {
        const gap = (steps[j + 1] ?? 16) - t
        const goal =
          j === steps.length - 1
            ? nearest(map[i + 1].triad[0], 62)
            : nearest(triad[(j + 1) % 3], 62)
        const { m, v, gate } = net.play(
          'support',
          notes.filter((n) => n >= 55 && n <= 71),
          {
            previous: lines.support,
            goal,
            center: 62,
            triad,
            key: o.key,
            tick: t,
            span: gap,
            load: 0.15,
            resolve: j === 0,
            full,
          },
        )
        write(i, 'support', t, gap * gate, 0.91 * v, { m })
      }
    }
  }
  return s.finish()
}

// The centre note and a small ring of tuned notes alternate. Each attack
// can keep ringing under the other hand, but never under a second strike
// of the same note. The profile sets the number of strokes, not a loop.
export function handpanScore(plan, o, variation, random) {
  const s = score(plan, o, random, variation)
  const { net, tonic, lines, step, bar, bars, map, write, rng, theme, pitch } =
    s
  const ring = [-3, -2, 0, 1, 2, 4, 5, 7, 8, 9].map(pitch)
  const ding = tonic - 12
  const motifs = Array.from({ length: 4 }, () => {
    let idx = pick(theme, [2, 3, 4, 5])
    return Array.from({ length: 10 }, () => {
      const value = ring[idx]
      idx = clamp(idx + pick(theme, [-2, -1, -1, 1, 1, 2]), 1, 8)
      return value
    })
  })
  for (let i = 0; i < bars; i++) {
    const {
      phase,
      id,
      triad,
      energy,
      intro,
      closing,
      cycle,
      color: profile,
    } = map[i]
    const sustain = 0.46 + 0.91 * profile.tail
    const intensity = clamp(profile.attacks, 1.65, 3.55)
    const full = id === 2
    const root = mod(triad[0], 12),
      third = triad[1] - triad[0]
    const bass = i % 2 === 0 || closing ? ding : nearest(triad[0], ding + 2)
    const amount = clamp(
      (energy + 0.16) * (0.95 + 0.02 * profile.range),
      0.65,
      1,
    )
    const echo = clamp(sustain / step, 2, 10)
    const playing = { bloom: true }
    write(i, 'bass', 0, echo, (phase === 0 ? 0.72 : 0.53) * amount, {
      m: bass,
      ...playing,
    })
    if (closing) {
      const length = (plan.seconds - i * bar) / step
      write(i, 'chords', length * 0.075, length * 0.69, 0.59, {
        notes: [pitch(4)],
        root,
        third,
        ...playing,
      })
      write(i, 'melody', length * 0.18, length * 0.7, 0.71, {
        m: tonic,
        ...playing,
      })
      continue
    }
    const budget = Math.round(intensity * bar * amount * 1.14)
    const phraseEnd = phase === 3
    const last = phraseEnd ? (full ? 13 : 12) : 16
    const candidates = []
    for (let tick = 1; tick < last; tick++) {
      const { p } = net.rhythm(
        'melody',
        tick,
        i,
        energy,
        0.18,
        false,
        false,
        false,
        0,
      )
      const pulse = tick % 4 === 0 ? 0.54 : tick % 2 === 0 ? 0.33 : 0.08
      const spacing = id === 3 && tick >= 8 ? -0.7 : 0
      candidates.push({ t: tick, score: p + pulse + spacing + rng() * 0.52 })
    }
    const count = clamp(budget - 1 - (phraseEnd ? 1 : 0), 2, 13)
    const taps = slots(
      candidates,
      count,
      count > 7 ? 1 : 2,
      phase === 2 ? 3 : 2,
    )
    const cell = motifs[id === 0 || full ? id : (id + cycle) % 4]
    for (const [j, tick] of taps.entries()) {
      const linger = phraseEnd && tick >= 8 ? (tick - 7) * 0.082 : 0
      const t =
        tick +
        (0.06 + 0.36 * profile.swing) * (tick % 2) +
        (rng() - 0.5) * 0.19 +
        linger
      const end = j === taps.length - 1
      const soft = j % 3 === 1 && (!end || count > 4)
      const answer = end && phase % 2 === 1
      const goal =
        cell[(j + phase * 2) % cell.length] + (full || phase === 2 ? 4 : 0)
      const part = answer ? 'support' : soft ? 'chords' : 'melody'
      const prev = part === 'melody' ? lines.melody : lines.support
      const candidates = ring.filter(
        (m) =>
          m !== prev.at(-1) &&
          (soft
            ? triad.some((n) => mod(m - n, 12) === 0)
            : Math.abs(m - goal) <= 4),
      )
      const { m, gate, v } = net.play(
        soft ? 'support' : part,
        candidates.length ? candidates : ring,
        {
          previous: prev,
          goal: soft ? nearest(triad[2], tonic) : goal,
          center: tonic + 3,
          triad,
          key: o.key,
          tick,
          span: (taps[j + 1] ?? 16) - tick,
          load: 0.16,
          resolve: end,
          memory: 0.93,
          full,
          neighbor: bass,
        },
      )
      const d = echo * gate * (soft ? 0.84 : 1)
      const touch =
        (tick % 4 ? 0.65 : 1.09) *
        (j % 3 === 2 ? 0.79 : 1) *
        (0.89 + 0.22 * rng())
      const level = clamp((v + 0.14) * amount * touch, 0.19, 0.94)
      write(
        i,
        part,
        t,
        d,
        level,
        soft ? { notes: [m], root, third, ...playing } : { m, ...playing },
      )
    }
    if (!intro && i % 2 === 1 && (!phraseEnd || full)) {
      const t = phraseEnd ? 14 : 6
      write(i, 'drums', t, 0.48, 0.12 + 0.13 * profile.pulse, {
        kind: 'hat',
        m: 60,
      })
    }
  }
  const song = s.finish()
  const active = new Map()
  for (const e of song.events) {
    if (e.kind) continue
    const note = e.m ?? e.notes[0],
      prev = active.get(note)
    if (prev && prev.t + prev.d >= e.t)
      prev.d = Math.max(0.025, e.t - prev.t - 0.015)
    active.set(note, e)
  }
  return song
}

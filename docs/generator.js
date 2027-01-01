// Seeded composition. Rhythm, contour and cadences are generated from
// scale degrees, without importing a song or using the microphone.
export const styles = {
  pop: ['Pop', 106],
  brisa: ['Balanço', 94],
  space: ['Ambiente', 75],
  chip: ['8-bit', 140],
  dance: ['Eletrônica', 122],
}
function random(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let a = Math.imul(seed ^ (seed >>> 15), seed | 1)
    a ^= a + Math.imul(a ^ (a >>> 7), a | 61)
    return ((a ^ (a >>> 14)) >>> 0) / 4294967296
  }
}

export function idea(seed, seconds, style, ids, fx) {
  const rng = random(seed)
  const mood =
    style !== 'auto'
      ? style
      : fx === 'chip' || ids.includes('chip')
        ? 'chip'
        : fx === 'echo'
          ? 'dance'
          : ids.includes('live') || ids.includes('air')
            ? 'space'
            : ids.includes('kal') || ids.includes('pan')
              ? 'brisa'
              : 'pop'
  const bpm = styles[mood][1] + Math.floor(15 * rng()) - 7
  return {
    seed,
    seconds,
    mood,
    bpm,
    key: Math.floor(rng() * 12),
    scale: rng() < (mood === 'space' ? 0.7 : 0.39) ? 'minor' : 'major',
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
  const { seed, seconds, mood } = plan
  const theme = random(seed),
    rng = random(seed ^ Math.imul(variation + 1, 0x9e3779b9))
  const pick = (a) => a[Math.floor(rng() * a.length)]
  const slow = mood === 'space',
    chip = mood === 'chip',
    groove = mood === 'brisa',
    pulse = mood === 'dance'
  const degrees =
    o.scale === 'minor' ? [0, 2, 3, 5, 7, 8, 10] : [0, 2, 4, 5, 7, 9, 11]
  const tonic = nearest(60 + o.key, 64)
  const pitch = (d) => tonic + 12 * Math.floor(d / 7) + degrees[wrap(d, 7)]
  // Only the final tonic changes length when the requested time falls between bars.
  const bar = 240 / o.bpm
  const bars = Math.max(2, Math.round((seconds * o.bpm) / 240))
  const step = bar / 16
  const events = [],
    sections = []
  const cadence = () => [0, theme() < 0.5 ? 5 : 2, theme() < 0.5 ? 1 : 3, 4]
  const paths = [cadence(), [5, 3, 0, 4], [3, 4, 2, 5], [1, 5, 3, 4], cadence()]
  const motif = () => {
    let value = Math.floor(theme() * 4)
    const notes = []
    for (let i = 0; i < 10; i++) {
      notes.push(value)
      const delta = [-2, -1, -1, 1, 1, 2, 3][Math.floor(theme() * 7)]
      value = Math.max(-2, Math.min(6, value + delta))
    }
    return notes
  }
  const motifs = Array.from({ length: 5 }, motif)
  const rhythms = slow
    ? [
        [0, 6, 12],
        [0, 9],
        [2, 8, 11],
      ]
    : groove
      ? [
          [0, 3, 6, 10, 13],
          [2, 5, 8, 11, 14],
          [0, 4, 7, 10, 14],
        ]
      : chip
        ? [
            [0, 2, 4, 6, 8, 11, 12, 14],
            [0, 3, 4, 7, 8, 10, 12],
            [0, 2, 5, 6, 8, 12, 14],
          ]
        : [
            [0, 3, 4, 7, 10, 12],
            [0, 4, 6, 8, 11, 14],
            [0, 2, 6, 9, 12],
            [2, 4, 7, 8, 12, 14],
          ]
  const pattern = motifs.map(() => [pick(rhythms), pick(rhythms)])
  let prior = [53, 58, 62],
    prev = tonic,
    previousSection = ''
  for (let i = 0; i < bars; i++) {
    const phrase = Math.floor(i / 4),
      phase = i % 4
    const at = i * bar,
      closing = i === bars - 1
    const ending = (seconds - at) / step
    const cycle = Math.floor(phrase / 8)
    const intro = bars >= 12 && phrase === 0
    const outro = bars > 16 && i >= bars - 4
    const id = closing
      ? 0
      : intro
        ? 0
        : outro
          ? 1
          : bars <= 12
            ? phrase % 2
              ? 2
              : 1
            : [1, 1, 3, 2, 2, 4, 3, 2][phrase % 8]
    const full = id === 2 && !outro,
      breakdown = id === 4 && !outro
    const section = closing
      ? 'Final'
      : intro
        ? 'Introdução'
        : outro
          ? 'Retorno'
          : full
            ? 'Refrão'
            : breakdown
              ? 'Ponte'
              : id === 3
                ? 'Preparação'
                : 'Tema'
    if (section !== previousSection) {
      sections.push({ t: at, section })
      previousSection = section
    }
    const degree = closing ? 0 : i === bars - 2 ? 4 : paths[id][phase]
    const triad = [0, 2, 4].map((k) => pitch(degree + k))
    const root = wrap(triad[0], 12),
      third = triad[1] - triad[0]
    prior = voicing(triad, prior)
    const energy = intro
      ? 0.65 + 0.06 * phase
      : closing
        ? 0.82
        : outro
          ? 0.71
          : full
            ? 1
            : breakdown
              ? 0.65
              : 0.85
    const shuffle = groove ? 0.14 : slow ? 0.06 : 0
    function add(part, t, length, v, values) {
      const offset =
        (t % 2 ? shuffle : 0) + (t > 0 && !chip ? (rng() - 0.5) * 0.045 : 0)
      const start = at + (t + offset) * step
      const d = Math.min(length * step, seconds - start - 0.04)
      if (d > 0.025)
        events.push({
          part,
          t: start,
          d,
          v: v * energy * (0.93 + 0.07 * rng()),
          full,
          ...values,
        })
    }
    const chord = (t, d, v, notes = prior) =>
      add('chords', t, d, v, { notes: [...notes], root, third })
    if (closing || slow || intro || breakdown)
      chord(0, closing ? ending * 0.8 : 14.9, 0.68)
    else if (chip) {
      const up = (i + variation) % 2
      for (let j = 0; j < 8; j++)
        chord(j * 2, 1.5, 0.61, [prior[[0, 1, 2, 1][(j + up) % 4]]])
    } else if (groove) {
      for (const j of phase % 2 ? [0, 5, 10, 14] : [0, 3, 7, 10, 13])
        chord(j, 1.95, 0.72)
    } else if (pulse) for (const j of [2, 6, 10, 14]) chord(j, 1.75, 0.78)
    else {
      chord(0, 6.7, 0.74)
      chord(full ? 7 : 8, 6.8, 0.64)
    }

    const base = nearest(triad[0], 37)
    if (!intro || phase > 1) {
      add(
        'bass',
        0,
        closing ? ending * 0.68 : slow ? 11 : groove ? 5.7 : 3.6,
        0.75,
        {
          m: base,
        },
      )
      if (!closing && !slow && !breakdown) {
        const lows = pulse
          ? [4, 8, 12]
          : groove
            ? [6, 8, 14]
            : chip
              ? [4, 8, 10, 12]
              : [7, 12]
        for (const j of lows)
          add('bass', j, Math.min(j % 4 ? 1.67 : 3.2, 15.8 - j), 0.55, {
            m: j === 8 ? base : base + pick([0, 7, 12]),
          })
      }
    }
    if (closing) add('melody', 0, ending * 0.74, 0.94, { m: tonic })
    else {
      const variationId = full ? 2 : (id + cycle) % motifs.length
      const shape = motifs[variationId]
      let times = pattern[variationId][phase % 2]
      if (intro || phase === 3 || outro) times = times.filter((t) => t < 11)
      const chordStep = (target) =>
        triad
          .map((n) => nearest(n, target))
          .reduce((a, b) =>
            Math.abs(a - target) <= Math.abs(b - target) ? a : b,
          )
      for (let j = 0; j < times.length; j++) {
        const t = times[j],
          final = j === times.length - 1
        let m = pitch(
          shape[(j + (phase % 2) * 3) % shape.length] +
            (full ? 2 : breakdown ? -2 : 0),
        )
        if (t === times[0] || t === 8 || final) m = chordStep(m)
        if (phase === 2 && rng() < 0.28) m = chordStep(m + pick([2, 4, -2]))
        if (Math.abs(m - prev) > 9) m = nearest(m, prev)
        while (m < 55) m += 12
        while (m > 84) m -= 12
        prev = m
        const gap = (times[j + 1] ?? (phase === 3 ? 13 : 16)) - t
        add(
          'melody',
          t,
          gap * (slow ? 0.99 : chip ? 0.77 : 0.9),
          j === 0 ? 0.91 : final ? 0.82 : 0.72,
          { m },
        )
      }
      if (!intro && phase === 3 && i < bars - 2) {
        const next = pitch(paths[id][0])
        add('support', 13, 1.35, 0.72, { m: nearest(triad[2], 67) })
        add('support', 14.7, 1.15, 0.64, { m: nearest(next, 65) })
      } else if (full && phase !== 3)
        add('support', 8, 6.3, 0.57, { m: nearest(triad[1], 60) })
    }
    function hit(kind, t, v) {
      add('drums', t, kind === 'hat' ? 0.52 : 1.18, v, { m: 60, kind })
    }
    if (closing) hit('kick', 0, 0.48)
    else if (!intro && !breakdown && !outro) {
      for (const t of slow
        ? [0]
        : pulse
          ? [0, 4, 8, 12]
          : groove
            ? [0, 6, 8, 14]
            : full
              ? [0, 3, 7, 8, 11]
              : [0, 7, 10])
        hit('kick', t, t === 0 ? 0.82 : 0.63)
      for (const t of slow ? [8] : groove ? [3, 7, 12] : [4, 12])
        hit('snare', t, groove ? 0.42 : 0.58)
      for (
        let t = slow ? 6 : 0;
        t < 16;
        t += slow ? 8 : full || pulse || chip ? 2 : 4
      )
        hit('hat', t, t % 4 ? 0.33 : 0.22)
      if (phase === 3 && !slow)
        for (const t of [14, 15]) hit('snare', t, 0.28 + 0.1 * (t - 14))
    } else if (!slow && i % 2) hit('hat', 6, 0.24)
  }
  return {
    events: events.sort((a, b) => a.t - b.t),
    duration: seconds,
    sections,
  }
}

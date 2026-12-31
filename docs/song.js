import { chordPriors, textures } from './arranger.js'
import { arrangeLine, clamp, estimateKey } from './dsp.js'

const pc = (n) => ((Math.round(n) % 12) + 12) % 12
const major = [0, 2, 4, 5, 7, 9, 11],
  minor = [0, 2, 3, 5, 7, 8, 10]
const end = (e) => e.t + e.d

// Give longer, clearer notes more weight than scoops and consonants.
function cleanLine(line) {
  const keep = []
  for (const e of line) {
    const prev = keep.at(-1)
    if (e.d < 0.079 || (e.d < 0.115 && e.v < 0.46)) continue
    if (
      prev &&
      e.t - end(prev) < 0.07 &&
      Math.abs(e.m - prev.m) < 0.55 &&
      Math.min(e.d, prev.d) < 0.165
    ) {
      prev.d = end(e) - prev.t
      prev.v = Math.max(prev.v, e.v)
    } else keep.push({ ...e, part: 'melody' })
  }
  return keep
}

// Score both local inter-onset intervals and alignment with a common pulse.
// Short passages have a broad tempo prior to avoid half/double-time jumps.
export function pulse(notes) {
  if (notes.length < 2) return 96
  const start = notes[0].t
  let winner = 96,
    top = -Infinity
  for (let bpm = 66; bpm <= 156; bpm++) {
    const beat = 60 / bpm
    let score = 0
    for (let i = 1; i < notes.length; i++) {
      const dt = (notes[i].t - notes[i - 1].t) / beat
      const pos = (notes[i].t - start) / beat
      const error = dt - Math.round(dt * 2) / 2
      const match = Math.exp(-((error / 0.115) ** 2))
      const weight =
        Math.round(dt * 2) === 2
          ? 1.25
          : Math.round(dt * 2) % 2 === 0
            ? 0.94
            : 0.79
      score +=
        weight * match +
        0.3 * Math.cos(pos * 2 * Math.PI) +
        0.18 * Math.cos(4 * Math.PI * pos)
    }
    score = score / (notes.length - 1) - 0.12 * ((bpm - 106) / 45) ** 2
    if (score > top) {
      top = score
      winner = bpm
    }
  }
  return winner
}
export function inferSong(data) {
  const line = cleanLine(
    arrangeLine(data, { mode: 'voice', scale: 'chrom', tune: 1, grid: 0 }),
  )
  const key = estimateKey(data.frames) ?? {
    key: pc(line.at(-1)?.m ?? 0),
    scale: 'major',
  }
  return { ...key, bpm: pulse(line) }
}

function triads(key, mode) {
  const scale = mode === 'minor' ? minor : major
  const list = []
  for (let i = 0; i < 7; i++) {
    const root = pc(key + scale[i]),
      third = pc(scale[(i + 2) % 7] - scale[i])
    if (pc(scale[(i + 4) % 7] - scale[i]) !== 7) continue
    list.push({
      root,
      third,
      degree: i,
      tones: [root, pc(root + third), pc(root + 7)],
    })
  }
  return list
}
function transition(a, b) {
  if (a.root === b.root) return -0.42
  const move = pc(b.root - a.root)
  const common = a.tones.filter((n) => b.tones.includes(n)).length
  return (move === 5 ? 0.48 : move === 7 ? 0.3 : 0.02) + common * 0.11
}
// Find a chord path over the full phrase. Long and accented notes influence
// the chord more than short passing tones. Backtrack to avoid greedy changes.
export function harmonize(blocks, o, variant, learned = true, blend) {
  const priors = learned ? chordPriors(blocks, o, blend) : null
  const candidates = triads(o.key, o.scale)
  const costs = []
  for (const [i, block] of blocks.entries()) {
    const row = candidates.map((c) => {
      let value = 0,
        dissonance = 0
      for (const e of block.notes) {
        const overlap = Math.min(end(e), block.end) - Math.max(e.t, block.t)
        const weight =
          (overlap / (block.end - block.t)) *
          (0.5 + e.v) *
          (e.t <= block.t + 0.09 ? 1.45 : 1)
        const degree = c.tones.indexOf(pc(e.m))
        const rub = c.tones.some((n) => [1, 11].includes(pc(e.m - n)))
        if (degree < 0 && rub && e === block.notes[0] && overlap > 0.115)
          dissonance =
            (4.5 + 2.6 * (priors?.[i].weight ?? 0)) *
            Math.min(1, overlap / 0.24)
        value +=
          weight * (degree === 0 ? 3.3 : degree > 0 ? 3 : rub ? -2.25 : -0.4)
      }
      // Temper the learned prior so sustained notes still veto a dissonant choice.
      if (priors && block.notes.length)
        value =
          0.55 * value +
          0.95 * Math.log(0.014 + priors[i].probabilities[c.degree]) -
          dissonance
      if (c.degree === 0)
        value += i === 0 || i === blocks.length - 1 ? 0.77 : 0.09
      if (variant % 3 === 1 && c.third === 3) value += 0.29
      if (variant % 3 === 2 && c.degree === 3) value += 0.34
      let parent = -1,
        carry = -Infinity
      if (i)
        for (const [j, old] of costs[i - 1].entries()) {
          const s = old.score + transition(candidates[j], c)
          if (s > carry) {
            carry = s
            parent = j
          }
        }
      return { score: value + (i ? carry : 0), parent }
    })
    costs.push(row)
  }
  const last = costs.at(-1)
  let j = last.findIndex(
    (c) => c.score === Math.max(...last.map((v) => v.score)),
  )
  for (let i = blocks.length - 1; i >= 0; i--) {
    blocks[i].chord = candidates[j]
    j = costs[i][j].parent
  }
}
function voicing(chord, previous, block) {
  let best,
    score = Infinity
  for (let bottom = 48; bottom <= 62; bottom++) {
    if (!chord.tones.includes(pc(bottom))) continue
    const notes = chord.tones
      .map((n) => bottom + pc(n - bottom))
      .sort((a, b) => a - b)
    let interference = 0
    for (const e of block?.notes ?? []) {
      const overlap =
        (Math.min(end(e), block.end) - Math.max(e.t, block.t)) /
        (block.end - block.t)
      const distance = Math.min(...notes.map((n) => Math.abs(n - e.m)))
      if (distance < 1.5) interference += overlap * (distance < 0.5 ? 3 : 8)
    }
    const cost =
      interference +
      notes.reduce((v, n, i) => v + Math.abs(n - previous[i]), 0) +
      Math.abs(notes[1] - 60) * 0.62
    if (cost < score) {
      score = cost
      best = notes
    }
  }
  return best
}
function bassRoot(root) {
  return root >= 9 ? 24 + root : 36 + root
}
export function composeSong(data, o, variant = 0) {
  const melody = cleanLine(arrangeLine(data, { ...o, mode: 'voice', grid: 0 }))
  if (!melody.length) return { events: [], duration: data.duration }
  const beat = 60 / o.bpm,
    origin = melody[0].t
  const ambient = o.fx === 'space',
    chip = o.fx === 'chip',
    dance = o.fx === 'echo'
  const pattern = (variant + (dance ? 1 : chip ? 2 : 0)) % 3
  const events = [...melody]
  for (let i = 0; i < melody.length; i++) {
    const e = melody[i],
      step = beat / 4,
      pos = (e.t - origin) / step
    e.t += o.grid * (Math.round(pos) - pos) * step
    if (i) e.t = Math.max(melody[i - 1].t + 0.055, e.t)
    e.v = 0.39 + 0.53 * e.v
    if (i)
      melody[i - 1].d = Math.min(
        melody[i - 1].d,
        Math.max(0.05, e.t - melody[i - 1].t - 0.008),
      )
  }
  const finish = end(melody.at(-1))
  const beats = Math.max(1, Math.ceil((finish - origin) / beat - 0.07))
  const span = beats > 14 && ambient ? 4 : 2
  const blocks = []
  let cursor = 0
  for (let i = 0; i < beats; i += span) {
    const t = origin + i * beat,
      stop = origin + Math.min(i + span, beats) * beat
    while (cursor < melody.length && end(melody[cursor]) <= t) cursor++
    const notes = []
    for (let j = cursor; j < melody.length && melody[j].t < stop; j++)
      notes.push(melody[j])
    blocks.push({ t, end: stop, notes, beat: i })
  }
  harmonize(blocks, o, variant)
  const grooves = textures(blocks, o, variant)
  // Rotate the register and attack pattern while leaving the singer's line intact.
  let previous = [
    [55, 60, 64],
    [59, 64, 67],
    [51, 55, 60],
  ][variant % 3]

  for (const [index, b] of blocks.entries()) {
    const { t, chord, notes } = b
    const length = b.end - t,
      bar = Math.floor(b.beat / 4)
    const gap = !notes.length
    if (
      gap &&
      (!blocks[index - 1]?.notes.length || !blocks[index + 1]?.notes.length)
    )
      continue
    const groove = grooves[index]
    const sparse = ambient || groove === 0
    const sync = groove === 2,
      swing = groove === 3,
      fill = groove === 4
    const energy = gap
      ? 0.42
      : clamp(
          0.17 +
            (0.58 * notes.reduce((s, e) => s + e.v, 0)) / notes.length +
            0.035 * Math.min(notes.length, 4) +
            0.105 * Math.min(1, index / 3) +
            (fill ? 0.05 : 0),
          0.54,
          1,
        )
    const last = index === blocks.length - 1
    const keys = voicing(chord, previous, b)
    previous = keys
    const addChord = (offset, d, voiced, level) =>
      events.push({
        part: 'chords',
        t: t + offset,
        d,
        root: chord.root,
        third: chord.third,
        notes: voiced,
        v: energy * level,
      })
    if ((last || ambient) && !gap && variant !== 0) {
      const order = variant === 1 ? keys : [...keys].reverse()
      for (const [index, note] of order.entries()) {
        const offset = index * length * (variant === 1 ? 0.095 : 0.17)
        addChord(offset, length * 0.96 - offset, [note], 0.67)
      }
    } else if ((sync || swing) && !chip && !ambient && !gap && !last) {
      // Leave room at the downbeat, answer the singer on the offbeat.
      const off = swing ? 0.59 : 0.5
      addChord(0, beat * 0.32, keys.slice(0, 2), 0.53)
      addChord(beat * off, beat * (0.94 - off), keys, 0.67)
      addChord(beat * (1 + off), beat * (0.95 - off), keys.slice(1), 0.58)
    } else if ((chip || pattern === 1 || fill) && !sparse && !last && !gap) {
      const order = pattern === 2 ? [0, 2, 1, 2] : [0, 1, 2, 1]
      for (let j = 0; (j * beat) / 2 < length - 0.01; j++) {
        const at = (j * beat) / 2
        addChord(
          at,
          Math.min(beat * 0.44, length - at),
          [keys[order[j % 4]]],
          j % 2 ? 0.58 : 0.86,
        )
      }
    } else {
      addChord(0, length * (ambient ? 0.99 : 0.89), keys, ambient ? 0.69 : 0.63)
    }
    const bass = bassRoot(chord.root)
    const bassNote = (at, m, d, v) =>
      events.push({
        part: 'bass',
        m,
        t: t + at * beat,
        d: d * beat,
        v: energy * v,
      })
    bassNote(
      0,
      bass,
      sparse
        ? (length / beat) * 0.91
        : last
          ? (length / beat) * 0.9
          : sync
            ? 0.45
            : pattern === 1
              ? 0.68
              : 0.79,
      0.81,
    )
    if (gap) continue
    if (!sparse && !last && length > 1.45 * beat) {
      const next = blocks[index + 1].chord
      const nextRoot = bassRoot(next.root)
      // Walk to the closest tone of this chord before the next bass attack.
      const options = [
        bass + 7,
        bass + chord.third,
        bass - 5,
        bass + 12,
      ].filter((m) => m >= 31 && m <= 51)
      options.sort((a, b) => Math.abs(a - nextRoot) - Math.abs(b - nextRoot))
      const approach = options.find((m) => m !== nextRoot) ?? bass
      if (sync) bassNote(0.75, bass + 12, 0.19, 0.44)
      else if (pattern === 1) bassNote(0.75, bass, 0.19, 0.4)
      if (fill) {
        bassNote(1, bass + chord.third, 0.38, 0.5)
        bassNote(1.5, approach, 0.37, 0.61)
      } else {
        const late = sync || pattern === 2
        bassNote(
          late ? 1.5 : 1,
          pattern === 0 && bar % 2 === 0 && !sync ? bass : approach,
          late ? 0.39 : 0.61,
          0.56,
        )
      }
    }
    const hit = (u, kind, v) => {
      if (u * beat >= length - 0.005) return
      events.push({
        part: 'drums',
        kind,
        t: t + u * beat,
        d: kind === 'hat' ? 0.066 : 0.17,
        m: 60,
        v: v * energy,
      })
    }
    hit(0, 'kick', b.beat % 4 === 0 ? 0.88 : 0.71)
    if (sparse) {
      if (variant === 2) hit(0.5, 'hat', 0.25)
      if (b.beat % 4 === 2) hit(1, 'hat', 0.24)
      continue
    }
    for (let j = 0; j < length / beat - 0.05; j++) {
      if (j % 2) hit(j, 'snare', 0.56)
      if (!last || j === 0) hit(j, 'hat', 0.33)
      if (!last)
        hit(j + (swing ? 0.59 : pattern === 1 ? 0.54 : 0.5), 'hat', 0.22)
    }
    // Accents follow the singer's syncopations rather than doubling every syllable.
    const accent = notes.find(
      (e) => e.v > 0.78 && e.t > t + beat * 0.33 && e.t < t + beat * 0.77,
    )
    if (accent && !last && pattern === 0 && !sync)
      hit((accent.t - t) / beat, 'kick', 0.42)
    if (sync) {
      hit(0.75, 'kick', 0.47)
      hit(1.5, 'kick', 0.56)
    } else if (!last && pattern === 1) hit(1.5, 'kick', 0.54)
    else if (!last && pattern === 2) hit(0.75, 'kick', 0.46)
    if (fill) hit(1.5, 'snare', 0.27)
    if (!last && (fill || b.beat % 8 === 6))
      hit(1.75, 'snare', fill ? 0.44 : 0.31)
  }
  // Land on the tonic after the sung phrase without replacing its final note.
  const resolve = Math.max(finish + 0.035, origin + beats * beat)
  const home = triads(o.key, o.scale)[0]
  events.push(
    {
      part: 'chords',
      t: resolve,
      d: beat * 1.25,
      root: home.root,
      third: home.third,
      notes: voicing(home, previous),
      v: 0.63,
    },
    {
      part: 'bass',
      t: resolve,
      d: beat * 1.16,
      m: bassRoot(home.root),
      v: 0.59,
    },
    { part: 'drums', kind: 'kick', t: resolve, d: 0.16, m: 60, v: 0.5 },
  )
  return {
    events: events.sort((a, b) => a.t - b.t),
    duration: Math.max(data.duration, resolve + beat * 1.35 + 0.44),
  }
}

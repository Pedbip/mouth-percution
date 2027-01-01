import models from './weights.js'
import scores from './score-weights.js'
import focus from './lead-weights.js'
import group from './ensemble-weights.js'
import phrases from './phrase-weights.js'
import timbres from './timbre-weights.js'

// Feed-forward inference. Linear output scores are normalized with softmax.
export function predict(name, input) {
  const network =
    models[name] ||
    scores[name] ||
    focus[name] ||
    group[name] ||
    phrases[name] ||
    timbres[name]
  let values = input
  for (let layer = 0; layer < network.length; layer += 2) {
    const matrix = network[layer],
      out = network[layer + 1].slice()
    for (let i = 0; i < values.length; i++) {
      const value = values[i]
      if (!value) continue
      for (let j = 0; j < out.length; j++) out[j] += value * matrix[i][j]
    }
    values = layer + 2 < network.length ? out.map((x) => Math.max(0, x)) : out
  }
  const top = Math.max(...values)
  const exp = values.map((x) => Math.exp(x - top))
  const total = exp.reduce((s, x) => s + x, 0)
  return exp.map((x) => x / total)
}
const empty = () => Array(12).fill(0)
// Give the song corpus most influence on connected, stepwise singing.
// For detached arpeggios, keep the prior trained on broken chords.
export const songWeight = 0.9
export function chordPriors(blocks, o, blend = songWeight) {
  return chordFeatures(blocks, o).map((input, i) => {
    const a = predict('harmony', input)
    if (!blend) return { probabilities: a, weight: 0 }
    const b = predict('songbook', input)
    const local = blocks
      .slice(Math.max(0, i - 4), i + 5)
      .flatMap((v) => v.notes)
    let connected = 0,
      count = 0
    for (let k = 1; k < local.length; k++) {
      const x = local[k - 1],
        y = local[k]
      if (y.t <= x.t) continue
      count++
      if (Math.abs(Math.round(y.m) - Math.round(x.m)) <= 2) connected++
    }
    const weight =
      blend *
      Math.min(1, Math.max(0, ((connected + 1) / (count + 2) - 0.55) / 0.15))
    return {
      probabilities: a.map((p, i) => p * (1 - weight) + b[i] * weight),
      weight,
    }
  })
}
export function chordFeatures(blocks, o) {
  const pitch = (m) => (Math.round(m) - o.key + 120) % 12
  const chroma = blocks.map((b) => {
    const row = empty()
    let sum = 0
    for (const e of b.notes) {
      const weight =
        (Math.min(e.t + e.d, b.end) - Math.max(e.t, b.t)) * (0.6 + 0.4 * e.v)
      row[pitch(e.m)] += weight
      sum += weight
    }
    return row.map((x) => x / (sum || 1))
  })
  return blocks.map((block, i) => {
    const first = empty()
    if (block.notes.length) first[pitch(block.notes[0].m)] = 1
    return [
      ...(chroma[i - 1] || empty()),
      ...chroma[i],
      ...(chroma[i + 1] || empty()),
      ...first,
      +(o.scale === 'minor'),
      +(i === 0),
      +(i === blocks.length - 1),
      i % 2,
    ]
  })
}

// Pick the texture of each half bar from vocal activity, rests, style and tempo.
// Preserve a groove across nearby phrases when scores are close.
export function textures(blocks, o, variant) {
  const beat = 60 / o.bpm
  let previous = -1
  return blocks.map((b, i) => {
    const attacks = b.notes.filter((e) => e.t >= b.t)
    const last = i === blocks.length - 1
    const tail = b.notes.at(-1)
    const next = blocks[i + 1]?.notes[0]
    const breath = !next || !tail || next.t - (tail.t + tail.d) > 0.42 * beat
    const average = (fn) =>
      b.notes.reduce((s, e) => s + fn(e), 0) / (b.notes.length || 1)
    const sync =
      attacks.filter((e) => {
        const pos = (e.t - b.t) / beat
        return Math.abs(pos - Math.round(pos)) > 0.22
      }).length / (attacks.length || 1)
    const probs = predict('groove', [
      average((e) => e.v),
      Math.min(1, (attacks.length * beat) / (2 * (b.end - b.t))),
      sync,
      average((e) => Math.min(1, e.d / beat)),
      Math.min(1, Math.max(0, (o.bpm - 60) / 100)),
      (i % 8) / 7,
      +last,
      +breath,
      +(o.fx === 'space'),
      +(o.fx === 'chip'),
      +(o.fx === 'echo'),
    ])
    const scores = probs.map(
      (p, k) =>
        Math.log(0.001 + p) +
        (k === previous && k < 4 ? 0.64 : 0) +
        (variant === 1 && (k === 2 || k === 4) ? 0.9 : 0) +
        (variant === 2 && (k === 0 || k === 3) ? 0.9 : 0),
    )
    if (!last) scores[5] = -Infinity
    if (!breath && i % 4 !== 3) scores[4] = -Infinity
    previous = last ? 5 : scores.indexOf(Math.max(...scores))
    return previous
  })
}

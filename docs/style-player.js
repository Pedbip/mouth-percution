// Models are learned from relative pitch and metre. No recordings or
// phrases are stored in the weights. See tools/train_styles.py for the
// matching feature order and the two training objectives.
import bank from './style-weights.js'

const clip = (v) => Math.min(1, Math.max(0, v))
const pitchClass = (n) => ((n % 12) + 12) % 12
const lanes = ['kick', 'snare', 'hat', 'chords', 'bass', 'melody']
const accents = [
  1, 0.16, 0.38, 0.16, 0.68, 0.16, 0.38, 0.16, 0.86, 0.16, 0.38, 0.16, 0.68,
  0.16, 0.38, 0.16,
]

// Reuse the intermediate buffers while considering notes for long songs.
function network(params) {
  const layers = []
  for (let i = 0; i < params.length; i += 2) {
    const bias = new Float32Array(params[i + 1])
    layers.push({
      weights: params[i].map((row) => new Float32Array(row)),
      bias,
      out: new Float32Array(bias.length),
    })
  }
  return (input) => {
    let x = input
    for (let k = 0; k < layers.length; k++) {
      const { weights, bias, out } = layers[k]
      out.set(bias)
      for (let i = 0; i < x.length; i++) {
        const v = x[i]
        if (!v) continue
        const row = weights[i]
        for (let j = 0; j < out.length; j++) out[j] += v * row[j]
      }
      if (k < layers.length - 1)
        for (let j = 0; j < out.length; j++) if (out[j] < 0) out[j] = 0
      x = out
    }
    return x
  }
}
const choose = network(bank.note),
  time = network(bank.rhythm)

export function player(style, bpm) {
  const weights = Float32Array.from(bank.styles, (name) =>
    typeof style === 'string' ? Number(name === style) : (style[name] ?? 0),
  )
  if (!weights.some(Boolean)) throw new Error('Unknown style ' + style)
  const attack = new Float32Array(43),
    note = new Float32Array(36)
  function rhythm(
    part,
    tick,
    bar,
    energy,
    load,
    last = false,
    singer = false,
    accent = false,
    fill = 0,
  ) {
    attack.fill(0)
    attack.set(weights)
    attack[10 + lanes.indexOf(part)] =
      attack[16 + tick] =
      attack[32 + (bar % 4)] =
        1
    attack.set([bpm / 240, energy, load, +last, +singer, +accent, fill], 36)
    const [p, v] = time(attack)
    return { p: clip(p), v: Math.max(0.18, clip(v)) }
  }

  function play(part, candidates, ctx) {
    const {
      previous,
      goal,
      center,
      triad,
      key,
      tick,
      span,
      load,
      resolve = false,
      memory = 0.7,
      full = false,
      neighbor = null,
    } = ctx
    const prev = previous.at(-1) ?? goal
    const last = prev - (previous.at(-2) ?? prev)
    const run =
      1 +
      Number(last === 0 && previous.length >= 2) +
      Number(last === 0 && previous.at(-3) === prev)
    const role = part === 'bass' ? 2 : part === 'support' ? 1 : 0
    note.fill(0)
    note.set(weights)
    note[10 + role] = 1
    note.set(
      [
        accents[tick],
        +(tick % 4 !== 0),
        clip(span / 8),
        bpm / 240,
        load,
        +resolve,
        memory,
        +full,
      ],
      13,
    )
    const chord = triad.map(pitchClass)
    let best = -Infinity,
      winner
    for (const m of candidates) {
      const pc = pitchClass(m)
      const delta = m - prev,
        move = Math.abs(delta)
      const distance =
        neighbor == null ? -1 : pitchClass(Math.abs(m - neighbor))
      note.set(
        [
          +(pc === chord[0]),
          +(pc === chord[1]),
          +(pc === chord[2]),
          +(pc === key),
          +(move > 0 && move <= 2),
          clip(Math.abs(m - goal) / 12),
          clip(Math.abs(m - center) / 12),
          clip(move / 12),
          move ? 0 : run / 3,
          delta * last > 0 ? clip((Math.abs(last) - 3) / 5) : 0,
          +(delta * (goal - prev) < 0),
          clip(Math.abs(m - prev - 2 * Math.sign(goal - prev)) / 12),
          +[1, 6, 11].includes(distance),
          +(distance === 0),
          +[3, 4, 8, 9].includes(distance),
        ],
        21,
      )
      const [score, gate, level] = choose(note)
      if (score > best) {
        best = score
        winner = {
          m,
          gate: Math.min(0.99, Math.max(0.3, gate)),
          v: Math.max(0.23, clip(level)),
        }
      }
    }
    previous.push(winner.m)
    return winner
  }
  return { play, rhythm }
}

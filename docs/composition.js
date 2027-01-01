// Separate streams keep editing and replay stable within one composition.
// Only a new request for a song draws fresh entropy from the browser.
export function newComposition(preview) {
  const [seed, form, harmony, melody, groove] = crypto.getRandomValues(
    new Uint32Array(5),
  )
  return { ...preview, seed, form, harmony, melody, groove }
}

export function random(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let a = Math.imul(seed ^ (seed >>> 15), seed | 1)
    a ^= a + Math.imul(a ^ (a >>> 7), a | 61)
    return ((a ^ (a >>> 14)) >>> 0) / 4294967296
  }
}

export function draw(rng, weights) {
  let u = rng() * weights.reduce((sum, w) => sum + w, 0)
  for (let i = 0; i < weights.length; i++) if ((u -= weights[i]) < 0) return i
  return weights.length - 1
}

// Continuous style inputs to the two networks. They don't specify notes,
// bar counts, chord progressions or attacks.
export function mixStyles(rng, names, guide) {
  const values = names.map(
    (name) => rng() ** 2.5 + (name === guide ? 0.65 : 0.01),
  )
  const sum = values.reduce((x, y) => x + y)
  return Object.fromEntries(names.map((name, i) => [name, values[i] / sum]))
}

function nextDegree(rng, last, minor, tension, ending, hold) {
  // Sample each candidate in context. Adjacent roots, descending fifths
  // and shared notes can all provide a connection to the last chord.
  const weights = Array.from({ length: 7 }, (_, d) => {
    if (d === (minor ? 1 : 6)) return 0
    const distance = (d - last + 7) % 7
    let w = 1
    if (!distance) w = hold
    if (distance === 3) w *= 2.1
    if (distance === 2 || distance === 5) w *= 1.38
    if (d === 0) w *= 2.3 - 1.75 * tension
    if (d === 4 || d === 3) w *= 0.85 + 1.2 * tension
    if (ending) w *= d === 4 ? 4.5 : d === 3 || (minor && d === 6) ? 2.25 : 0.5
    return w
  })
  return draw(rng, weights)
}

// Build phrases of variable length. A repeated section can recall only
// material written earlier in this same song.
export function structure(plan, bars, minor) {
  const form = random(plan.form ?? plan.seed ^ 0x30c579b1)
  const harmony = random(plan.harmony ?? plan.seed ^ 0x7708fe09)
  const names = ['Tema', 'Preparação', 'Refrão', 'Ponte']
  const memories = new Map(),
    seen = [0, 0, 0, 0],
    map = []
  const intro =
    bars >= 8 && form() < 0.65
      ? 1 + Math.floor(form() * Math.min(4, bars / 5))
      : 0
  const returnLength =
    bars >= 10 ? 2 + Math.floor(form() * Math.min(5, bars / 6)) : 0
  const end = bars - 1,
    reprise = end - returnLength
  const hold = (plan.scene === 'boss' ? 1.8 : 0.18) + harmony() * 0.78
  const baseLength = 2.6 + form() * 3.1
  const recall = 0.43 + form() * 0.46
  let id = 0,
    phrase = 0,
    sinceLift = 0,
    sinceBridge = 0
  while (map.length < end) {
    const start = map.length,
      back = start >= reprise
    if (back) id = 0
    else if (phrase) {
      const weights = [
        id === 3 ? 2.5 : 1.3,
        id === 0 ? 1.7 : 0.69,
        (id === 1 ? 3 : 1) + sinceLift * 0.76,
        phrase < 2 ? 0 : sinceBridge * 0.38,
      ]
      weights[id] = 0
      id = sinceLift >= 4 ? 2 : sinceBridge >= 7 ? 3 : draw(form, weights)
    }
    const remaining = (back ? end : reprise) - start
    let size = Math.min(
      remaining,
      Math.max(2, Math.round(baseLength + (form() + form() - 1) * 3)),
    )
    if (back || remaining - size === 1) size = remaining
    const cycle = seen[id]++
    const old = memories.get(id)
    const arc = 0.67 + 0.33 * form()
    const energyBase =
      id === 2 ? 0.98 : id === 3 ? 0.52 + 0.17 * form() : 0.74 + 0.13 * form()
    const line = []
    for (let phase = 0; phase < size; phase++) {
      const i = map.length,
        turn = phase === size - 1
      const prev = map.at(-1)?.degree
      const tension = (phase + 1) / size
      const remembered = old?.[phase]
      let degree
      if (i === 0)
        degree =
          harmony() < 0.71 ? 0 : nextDegree(harmony, 0, minor, 0, false, 0)
      else if (i === end - 1)
        degree = nextDegree(harmony, prev, minor, 1, true, 0)
      else if (
        remembered != null &&
        (back || phase === 0 || harmony() < recall)
      )
        degree = remembered
      else
        degree = nextDegree(
          harmony,
          prev,
          minor,
          tension,
          turn && id !== 2,
          hold,
        )
      if (degree === prev && degree === map.at(-2)?.degree)
        degree = nextDegree(harmony, prev, minor, tension, turn, 0)
      line.push(degree)
      const opening = i < intro
      const section = opening ? 'Introdução' : back ? 'Retorno' : names[id]
      const energy = opening
        ? 0.46 + (0.28 * i) / intro
        : back
          ? 0.87 - 0.18 * tension
          : energyBase * (arc + (1 - arc) * Math.sin(Math.PI * tension))
      map.push({
        id,
        phrase,
        phase,
        cycle,
        turn,
        degree,
        section,
        energy,
        intro: opening,
        back,
        closing: false,
      })
    }
    if (!old) memories.set(id, line)
    sinceLift = id === 2 ? 0 : sinceLift + 1
    sinceBridge = id === 3 ? 0 : sinceBridge + 1
    phrase++
  }
  map.push({
    id: 0,
    phrase,
    phase: 0,
    cycle: 0,
    turn: true,
    degree: 0,
    section: 'Final',
    energy: 0.72,
    closing: true,
  })
  return map
}

// A song-specific accent pattern shared across the band. Some attacks
// reinforce the beat, others anticipate it or fall between beats.
export function pulse(plan) {
  const rng = random(plan.groove ?? plan.seed ^ 0x7b24d503)
  const push = rng(),
    activity = 0.71 + 0.57 * rng(),
    reach = 0.13 + 0.35 * rng()
  const accents = Array.from(
    { length: 16 },
    (_, i) => 0.16 * rng() + (i % 4 === 0 ? 0.32 : i % 2 === 0 ? 0.12 : 0),
  )
  let t = rng() < 0.7 ? 0 : 1 + Math.floor(rng() * 3)
  while (t < 16) {
    accents[t] += 0.36 + 0.42 * rng()
    t += 2 + draw(rng, [1.22 - push, 0.18 + push, 1, 0.25 * push])
  }
  return { accents, push, activity, reach, swing: rng() ** 2 * 0.18 }
}

export function slots(candidates, count, separation, first) {
  const chosen = first == null ? [] : [first]
  candidates.sort((a, b) => b.score - a.score)
  for (const { t } of candidates) {
    if (chosen.length >= count) break
    if (chosen.every((other) => Math.abs(t - other) >= separation))
      chosen.push(t)
  }
  return chosen.sort((a, b) => a - b)
}

// Motifs are built from scratch, including their rhythmic shape. Subsequent
// calls can vary the phrasing without rebuilding the initial melodic idea.
export function motif(rng, net, feel, index, rate, space = false) {
  const start = draw(rng, [2.6, 0.42 * feel.push, 1, 0.34 * feel.push, 0.21])
  const count = Math.max(2, Math.round(rate * feel.activity + rng() * 2 - 1))
  const candidates = []
  for (let t = start; t < 16; t++) {
    const { p } = net.rhythm('melody', t, index, 0.85, 0.4)
    candidates.push({
      t,
      score: p * 0.66 + feel.accents[t] * 0.65 + rng() * 0.92,
    })
  }
  const times = slots(candidates, count, space ? 3 : 2, start)
  let degree = Math.floor(rng() * 7) - 2
  let direction = rng() > 0.5 ? 1 : -1
  const outline = times.map((_, i) => {
    if (i) {
      if (rng() < 0.32 || degree >= 6 || degree <= -4) direction = -direction
      const leap = rng() < feel.reach ? 2 + Math.floor(rng() * 3) : 1
      if (degree + direction * leap > 7 || degree + direction * leap < -5)
        direction = -direction
      degree += direction * leap
    }
    return degree
  })
  return { times, outline }
}

import weights from './part-weights.js'
import tones from './part-tones.js'
import fundamentals from './fundamentals.js'
import { nesFeatures } from './nes.js'
import { families, roles, styles, passages } from './part-features.js'
import { strikeSpec, strokeFor, mapTine } from './kalimba.js'
import { orchestrate, sound, bodyTake, naturalBody } from './orchestra.js'
import { percussion, kitParts } from './routes.js'
import { families as types, familyIds } from './families.js'

const clamp = (x) => Math.max(0, Math.min(1, x))
// Each row suggests a lead, an inner voice, an answering voice and a bass.
// Keep the lead recognizable across short and held notes. The orchestration
// model can still give a role to a different selected device.
const chipPalette = {
  soft: [489, 475, 471, 456],
  platform: [454, 476, 455, 456],
  rush: [488, 455, 454, 496],
  quest: [490, 471, 489, 456],
  boss: [473, 454, 488, 470],
  neon: [485, 493, 476, 496],
  orbit: [489, 476, 461, 462],
}
function stylePatch(l, role) {
  const index = { voice: 0, melody: 0, chords: 1, support: 2, bass: 3 }[role]
  if (index == null || l.fixed) return
  if (l.id === 'chip') return chipPalette[l.scene]?.[index]
  if (l.id === 'pan' && l.scene === 'handpan') return [0, 2, 1, 3][index]
}
// This is regression. A good match can have a dry send and a high level.
export function grade(role, id, fx, context, key) {
  if (types[role])
    role = ['strings', 'wind', 'brass'].includes(role) ? 'support' : 'melody'
  const input = new Float64Array(weights[0].length)
  input[roles.indexOf(role)] = 1
  input[roles.length + families.indexOf(id)] = 1
  input[roles.length + families.length + Math.max(0, styles.indexOf(fx))] = 1
  input.set(context, 24)
  input.set(tones[key], 35)
  let x = input
  for (let k = 0; k < weights.length; k += 2) {
    const matrix = weights[k],
      out = weights[k + 1].slice()
    for (let i = 0; i < x.length; i++) {
      if (!x[i]) continue
      const row = matrix[i]
      for (let j = 0; j < out.length; j++) out[j] += row[j] * x[i]
    }
    if (k + 2 === weights.length) return out.map(clamp)
    for (let j = 0; j < out.length; j++) out[j] = Math.max(0, out[j])
    x = out
  }
}

function assess(l, key, role, c) {
  if (l.id === 'nes') {
    key = nesFeatures(key, l.nes)
    l = { ...l, id: 'chip' }
  }
  if (l.id === 'kal' && !percussion(role)) {
    const m = mapTine(l.model, 24 + 72 * c[0])
    key = strikeSpec(
      key,
      strokeFor(l, { part: role, d: c[1] * 1.25, v: c[5], full: c[6] > 0.5 }),
      m,
    ).key
  }
  const [fit, send, level] = grade(role, l.id, l.fx, c, key)
  const profile = tones[key]
  const source = l.hints?.[role]
  let match = 0
  if (l.scene && l.scene !== 'handpan' && l.id === 'chip') {
    if (role === 'melody') match += 0.36
    if (percussion(role)) match += 0.26
  }
  if (types[role]) {
    const [, , , order, [sustain, center, clarity]] = types[role]
    const rank = order.indexOf(l.id)
    const [attack, tail, bright, pure] = profile
    match +=
      (rank < 0 ? 0 : 0.18 - 0.032 * rank) -
      0.18 * Math.abs(sustain - tail) -
      0.12 * Math.abs(center - bright) -
      0.09 * Math.abs(clarity - pure)
    if (['acoustic', 'plucked'].includes(role)) match -= 0.25 * attack
  }
  if (role === 'support' && l.hints?.support)
    match += 0.09 * profile[1] - 0.12 * profile[2]
  if ((role === 'voice' || role === 'melody') && l.fx !== 'chip') {
    // A conspicuous third harmonic can make even a correctly transposed
    // sample sound a twelfth above the singer. Reward clear fundamentals.
    match += 0.17 * ((fundamentals[key] ?? 0.5) - 0.5)
  }
  if (source?.level > 0.0003) {
    const [, tail, bright, pure, , low] = profile
    match +=
      0.16 -
      0.4 * Math.abs(bright - source.bright) -
      0.13 * Math.abs(low - source.low)
    if (!percussion(role)) match -= 0.094 * Math.abs(tail - source.tail * c[3])
    if (role === 'voice')
      match += 0.08 * pure - 0.15 * Math.max(0, bright - 0.4)
    if (role === 'effects') match += 0.09 * profile[10]
  }
  return { fit: fit + match, send, trim: 0.76 + 0.42 * level, profile }
}

// Penalize two devices with similar attacks and spectral centers in overlapping
// registers. Twins are still allowed when the musician pins a pair explicitly.
function collision(a, b) {
  if (percussion(a.role) || percussion(b.role)) return 0
  const x = a.profile,
    y = b.profile
  const close = clamp(1 - Math.abs(a.context[0] - b.context[0]) * 5)
  const alike = clamp(
    1 -
      2.8 * Math.abs(x[2] - y[2]) -
      Math.abs(x[1] - y[1]) -
      0.4 * Math.abs(x[0] - y[0]),
  )
  return (
    (0.038 + 0.08 * close) * alike * (0.35 + 0.65 * a.context[9]) +
    (a.voice.key === b.voice.key ||
    a.sustain?.key === b.voice.key ||
    b.sustain?.key === a.voice.key
      ? 0.09
      : 0)
  )
}

function pitched(l, role, context, preferred) {
  const pinned = l.fixed || l.model
  const list = []
  function add(spec) {
    const result = assess(l, spec.key, role, context)
    const target = stylePatch(l, role)
    const bias =
      target != null && spec.key === l.id + target
        ? 0.32
        : preferred?.key === spec.key
          ? 0.042
          : 0
    list.push({
      ...result,
      voice: spec,
      context,
      role,
      score: result.fit + bias,
    })
  }
  if (pinned || l.id === 'body' || l.id === 'nes') add(preferred)
  else {
    for (let i = 0; i < l.bank.length; i++) {
      const [, , hit] = l.bank[i]
      const key = l.id + i
      const [attack, tail, , pure, length, , , , , bass] = tones[key]
      if (hit) continue
      if (l.fx === 'chip' && l.id === 'chip' && i < 454) continue
      // A sound effect or a pitched rhythm loop must never replace a vocal.
      if (
        role !== 'effects' &&
        (pure < 0.31 ||
          length < 0.15 ||
          attack > 0.8 ||
          (l.id === 'xy' && i >= 60))
      )
        continue
      if (role === 'bass' && !bass && tones[key][7] > 0.58) continue
      if (
        l.id === 'kal' &&
        tail < 0.095 &&
        !['effects', 'support'].includes(role)
      )
        continue
      add(sound(l, i))
    }
    const target = stylePatch(l, role)
    if (target != null && !list.some((c) => c.voice.key === l.id + target))
      add(sound(l, target))
    if (!list.some((c) => c.voice.key === preferred.key)) add(preferred)
  }
  return list.sort((a, b) => b.score - a.score).slice(0, 5)
}

function rhythm(l, key, contexts) {
  const kinds =
    key === 'drums'
      ? kitParts.map(([k]) => k).filter((k) => contexts[k])
      : [key]
  const hits = { ...l.hits },
    results = []
  for (const kind of kinds) {
    const c = contexts[kind]
    const options = [hits[kind]]
    if (l.fixed && l.hit) options.splice(0, 1, sound(l, l.index))
    else if (l.id === 'body' || l.id === 'chip' || l.id === 'xy') {
      const tag = {
        kick: /bumbo|kick|peito|passo|\bBD/i,
        snare: /caixa|snare|palma|clap|\bSD/i,
        hat: /chimbal|hat|estalo|snap|dedo|\bHH/i,
      }[kind]
      l.bank.forEach(([name, , hit], i) => {
        if (l.id === 'body' && !bodyTake(name)) return
        if (hit && tag.test(name) && tones[l.id + i][4] < 0.38)
          options.push(sound(l, i))
      })
    }
    const ranked = options
      .map((spec) => ({ ...assess(l, spec.key, kind, c), spec }))
      .sort((a, b) => b.fit - a.fit)
    hits[kind] = ranked[0].spec
    results.push(ranked[0])
  }
  const avg = (key) => results.reduce((s, c) => s + c[key], 0) / results.length
  const changed = kinds.some((k) => hits[k].key !== l.hits[k].key)
  return {
    ...l,
    hits,
    dynamics: Object.fromEntries(
      kinds.map((kind, i) => [
        kind,
        { send: results[i].send, trim: results[i].trim },
      ]),
    ),
    contrast: undefined,
    role: key,
    score: avg('fit'),
    send: avg('send'),
    trim: avg('trim'),
    description: changed
      ? kinds.map((k) => hits[k].label).join(' · ')
      : l.description,
  }
}

function options(l, role, contexts) {
  if (percussion(role)) return [rhythm(l, role, contexts)]
  const ctx = contexts[role]
  if (l.id === 'nes') {
    const [voice] = pitched(l, role, ctx, l.voice)
    return [{ ...l, ...voice }]
  }
  const varying =
    !l.scene &&
    contexts[role + 'Short'] &&
    !l.fixed &&
    !l.model &&
    l.id !== 'body'
  const choices = pitched(
    l,
    role,
    varying ? contexts[role + 'Short'] : ctx,
    l.voice,
  )
  const held = varying
    ? pitched(l, role, contexts[role + 'Long'], l.sustain || l.voice)[0]
    : null
  // Preserve a second color for crowded choruses only when the alternative
  // improves the dense passage without sacrificing a held note.
  const dense = ctx.slice()
  dense[6] = 1
  const accent =
    l.contrast && !l.scene && !l.fixed && !l.model && ctx[6] > 0 && ctx[6] < 1
      ? pitched(l, role, dense, l.contrast)[0]
      : null
  return choices.map((choice) => {
    const second =
      held && held.voice.key !== choice.voice.key ? held.voice : null
    const plan = {
      ...l,
      ...choice,
      contrast: undefined,
      sustain: naturalBody(l) ? l.sustain : second,
      boundary: 0.48,
    }
    if (held) {
      for (const key of ['score', 'send', 'trim'])
        plan[key] = choice[key] * (1 - ctx[3]) + held[key] * ctx[3]
      plan.context = ctx
    }
    plan.description = choice.voice.label
    if (plan.sustain) plan.description += ' / ' + plan.sustain.label
    if (
      accent &&
      accent.voice.key !== second?.key &&
      accent.fit > assess(l, choice.voice.key, role, dense).fit + 0.035
    ) {
      plan.contrast = accent.voice
      plan.description += ' / ' + accent.voice.label
    }
    if (l.sweep) plan.description += ' + ' + l.sweep.label
    if (l.id === 'ota' && role === 'chords') plan.description += ' · arpejo'
    return plan
  })
}

// Compare the whole selection before assigning parts. Reuse is allowed,
// but manual destinations and a chosen pair are always hard constraints.
export function conduct(layers, events, overrides = {}, detailed = false) {
  const bpm = layers[0]?.bpm || 100
  const contexts = passages(events, bpm)
  const active = [
    'voice',
    'melody',
    ...familyIds,
    'bass',
    'chords',
    'support',
    'effects',
  ].filter((k) => contexts[k])
  const kinds = kitParts.map(([k]) => k).filter((k) => contexts[k])
  if (kinds.length)
    active.splice(
      active.includes('effects') ? -1 : active.length,
      0,
      ...(detailed ? kinds : ['drums']),
    )
  const pool = {},
    fixed = {}
  for (const key of active) {
    const ids =
      overrides[key] || (percussion(key) ? overrides.drums : undefined)
    const valid = layers.filter((l) => percussion(key) || !l.hit || !l.fixed)
    const picks = ids
      ?.map((id) => valid.find((l) => l.id === id))
      .filter(Boolean)
    if (picks?.length) fixed[key] = picks
    const tonal = valid.filter((l) => !l.hit || l.tunedBody)
    // Preserve the harmony as simultaneous notes when keys or tines are
    // available. Leave a monophonic device free for a separate moving line.
    const poly =
      key === 'chords' && active.length > 1
        ? tonal.filter((l) =>
            ['omni', 'sea', 'kal', 'pan', 'chip', 'live', 'xy', 'nes'].includes(
              l.id,
            ),
          )
        : []
    pool[key] =
      fixed[key] ||
      (poly.length ? poly : !percussion(key) && tonal.length ? tonal : valid)
  }
  const base = orchestrate(pool, events, bpm)
  const candidates = {},
    result = {}
  for (const key of active) {
    candidates[key] = base[key].flatMap((l) => options(l, key, contexts))
    result[key] = []
  }
  // Keep several possible line-ups alive until the bass, harmony and drums
  // have also been heard from. A greedy first pick can waste the only bass.
  const slots = []
  for (const [key, picks] of Object.entries(fixed))
    for (const l of picks)
      slots.push(candidates[key].filter((c) => c.id === l.id))
  for (const key of active) if (!fixed[key]) slots.push(candidates[key])
  const value = (c, chosen) => {
    let score = c.score
    if (c.featured && c.role === (contexts.voice ? 'voice' : 'melody'))
      score += 0.21
    for (const x of chosen) {
      if (x.id === c.id && !(percussion(c.role) && percussion(x.role)))
        score -= 0.2
      score -= collision(c, x)
    }
    return score
  }
  let beam = [{ line: [], total: 0 }]
  for (const choices of slots) {
    if (!choices.length) continue
    const next = []
    for (const { line, total } of beam) {
      const best = new Map()
      for (const c of choices) {
        const score = value(c, line)
        if (!best.has(c.id) || score > best.get(c.id).score)
          best.set(c.id, { c, score })
      }
      for (const { c, score } of best.values())
        next.push({ line: [...line, c], total: total + score })
    }
    beam = next.sort((a, b) => b.total - a.total).slice(0, 24)
  }
  const chosen = beam[0].line
  for (const c of chosen) result[c.role].push(c)
  for (const l of layers) {
    if (chosen.some((c) => c.id === l.id)) continue
    const free = active
      .filter((k) => !fixed[k])
      .flatMap((k) => candidates[k].filter((c) => c.id === l.id))
    // Keep the low end on a single device whenever another job is available.
    const upper = free.filter(
      (c) =>
        !['kick', 'bass', 'drums'].includes(c.role) &&
        !(c.role === 'chords' && result.chords.length >= 2),
    )
    const spare = upper.length ? upper : free
    if (spare.length) {
      const priority = (c) =>
        value(c, chosen) -
        0.2 * result[c.role].length -
        (c.role === 'voice' ? 0.13 : 0)
      const best = spare.reduce((a, b) => (priority(a) >= priority(b) ? a : b))
      chosen.push(best)
      result[best.role].push(best)
    }
  }
  for (const list of Object.values(result))
    for (const [i, l] of list.entries()) {
      if (!fixed[l.role] && list.length > 1)
        l.level = i === 0 ? Math.sqrt(list.length) * 0.9 : 0.46
    }
  return result
}

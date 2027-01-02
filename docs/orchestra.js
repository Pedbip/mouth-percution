import profiles from './profiles.js'
import { nesPlan } from './nes.js'
import { percussion } from './routes.js'
// A family is a palette. A fixed sound is only used on explicit manual selection.
// Numeric references address the existing catalogue. Named ones are additional
// articulations rendered by tools/articulations.py.
const extras = {
  omni: {
    bass: ['Baixo OM-84', 40],
    electric: ['Baixo elétrico', 40],
    organ: ['Órgão OM-84', 60],
    pulse: ['Pulso OM-84', 64],
    trem: ['Trêmolo OM-84', 64],
  },
  body: {
    chest: ['Peito afinado', 40],
    clap: ['Palma afinada', 60],
    snap: ['Estalo afinado', 64],
    tap: ['Dedos afinados', 60],
  },
}
const portuguese = {
  harp: 'Harpa',
  harp27: 'Harpa OM-27',
  flute: 'Flauta',
  strings: 'Cordas',
  jazzorgan: 'Órgão jazz',
  piano: 'Piano',
  celeste: 'Celesta',
  bass: 'Baixo',
  choir: 'Coro',
  cello: 'Violoncelo',
  violin: 'Violino',
  sub: 'Subgrave',
}
// HandMusic's first bank is recorded body percussion. Its other voices model
// surfaces and objects, and are available by explicit selection in Manual.
export const bodyTake = (name) =>
  /^(estalo|forte|palma|resposta|peito|dedos|passo|salto|coxa)-\d+$/.test(name)
export const naturalBody = (l) => l.id === 'body' && !l.tunedBody && !l.fixed
export function sound(layer, ref) {
  const { id, bank } = layer
  if (typeof ref === 'number') {
    const [name, root, hit] = bank[ref]
    return {
      key: id + ref,
      info: [name, root, hit],
      label:
        portuguese[name] ||
        name.replace(/^chip · |^handpan · |^\w\.\d+ · /, ''),
    }
  }
  const [name, root] = extras[id]?.[ref] || [ref, 60]
  return {
    key: id + '-' + ref,
    info: [name, root, !extras[id]?.[ref]],
    label: name,
  }
}

function features(events, bpm, line = 'melody') {
  const step = 60 / bpm
  const lead = events.filter((e) => e.part === line)
  const bass = events.filter((e) => e.part === 'bass')
  const chords = events.filter((e) => e.part === 'chords')
  const avg = (list, key) =>
    list.reduce((sum, e) => sum + e[key], 0) / (list.length || 1)
  const boundary = Math.max(0.31, step * 0.85)
  const held = lead.filter((e) => e.d >= boundary).length
  const short = lead.length - held
  return {
    high: avg(lead, 'm') > 71,
    low: avg(lead, 'm') < 54,
    deep: avg(bass, 'm') < 38,
    moving: avg(bass, 'd') < step * 0.85,
    spacious: avg(chords, 'd') > step * 1.55,
    brisk: bpm >= 119 || avg(lead, 'd') < 0.28,
    short,
    held,
    boundary,
  }
}

function palette(layer, f) {
  const { high, low, deep, moving, spacious, brisk } = f
  const chip = layer.fx === 'chip',
    soft = layer.fx === 'space'
  const vintage = chip || !brisk
  const omKit = vintage ? 'om84' : 'om108'
  // Separate attacks, sustained leads, low register and chord textures.
  switch (layer.id) {
    case 'omni':
      return {
        short: high ? 5 : brisk ? 6 : 4,
        held: high ? 24 : low ? 26 : soft ? 13 : brisk ? 'pulse' : 'trem',
        bass: moving || !vintage ? 'electric' : 'bass',
        pad: spacious && !chip ? 13 : 'organ',
        sweep: spacious ? 4 : 21,
        drums: ['kick', 'snare', 'hat'].map((n) => omKit + '-' + n),
        kitName: vintage ? 'Bateria OM-84' : 'Bateria OM-108',
      }
    case 'pan':
      return {
        short: brisk ? 1 : 4,
        held: high ? 10 : 2,
        bass: deep ? 8 : 3,
        pad: spacious ? 9 : 6,
        drums: ['gu', 'slap', 'chick'],
        kitName: 'Gu, slap e chick',
      }
    case 'sea':
      return {
        short: high ? 11 : 12,
        held: high ? 3 : low ? 1 : 2,
        bass: deep && !moving ? 14 : 18,
        pad: spacious ? 0 : 8,
        drums: [13, 9, 10],
        derived: true,
        kitName: 'Ember, felt e glass',
      }
    case 'sty':
      return {
        short: brisk ? 4 : 8,
        held: high ? 2 : 1,
        bass: deep ? 5 : 0,
        pad: spacious ? 6 : 3,
        drums: [deep ? 0 : 5, 9, 7],
        derived: true,
        kitName: 'Pulso, saw e arp',
      }
    case 'kal':
      return {
        short: high || brisk ? 5 : 0,
        held: high ? 2 : soft ? 6 : 4,
        bass: 7,
        pad: spacious ? 8 : 3,
        drums: [10, 9, 1],
        derived: true,
        kitName: 'Abafada, chocalho e Quênia',
      }
    case 'ota':
      return {
        short: high ? 4 : brisk ? 3 : 15,
        held: high ? (brisk ? 14 : 18) : low ? 1 : soft ? 8 : brisk ? 0 : 16,
        bass: deep ? 13 : moving ? 5 : 17,
        pad: spacious ? 11 : 2,
        drums: [12, 9, 10],
        derived: true,
        kitName: 'Pulso, pato e lata',
      }
    case 'air':
      return {
        short: high ? 30 : 11,
        held: high ? 7 : low ? 8 : 6,
        bass: deep ? 23 : 13,
        pad: spacious ? 26 : 5,
        drums: [14, 19, 27],
        derived: true,
        kitName: 'Serra, metal e aço',
      }
    case 'live':
      return {
        short: brisk ? 68 : 72,
        held: high ? 64 : 104,
        bass: deep ? 1 : 9,
        pad: spacious ? 36 : 50,
        drums: [13, 16, 92],
        derived: true,
        kitName: 'Ferro, cobre e quartzo',
      }
    case 'chip':
      return {
        short: high ? 471 : 469,
        held: high ? 489 : brisk ? 474 : 454,
        bass: deep ? 456 : moving ? 496 : 483,
        pad: spacious ? 477 : 475,
        drums: brisk ? [497, 498, 499] : [457, 458, 459],
        kitName: brisk ? 'Bateria digital' : 'Bateria de pulso',
      }
    case 'xy':
      return {
        short: high ? 6 : 21,
        held: high ? 29 : low ? 27 : 0,
        bass: deep ? 41 : moving ? 43 : 47,
        pad: spacious ? 28 : 21,
        drums: [80, 88, 81],
        kitName: 'BD, Filter Snare e HH',
      }
    case 'body':
      return {
        // Use the rhythm of each line without synthesizing sustained pitches.
        short: layer.tunedBody ? 'snap' : 2,
        held: layer.tunedBody ? 'tap' : 31,
        bass: layer.tunedBody ? 'chest' : 29,
        pad: layer.tunedBody ? 'clap' : 13,
        drums: brisk ? [35, 8, 0] : [23, 16, 30],
        kitName: brisk ? 'Passo, palma e estalo' : 'Peito, palma e dedos',
      }
  }
}
// Choose a contrasting timbre for dense passages. Keep manual pins and
// require a stable fundamental before using a sample for pitched parts.
function contrast(layer, role, plan, f) {
  const drum = percussion(role)
  const target = drum
    ? 11.65
    : role === 'voice'
      ? 8.77
      : role === 'chords'
        ? 8.38
        : f.brisk
          ? 9.35
          : 8.92
  let best = Infinity,
    index
  const used = [
    plan.voice,
    plan.sustain,
    plan.sweep,
    ...Object.values(plan.hits || {}),
  ].map((s) => s?.key)
  profiles[layer.id].forEach(([attack, sustain, bright, tuned, length], i) => {
    const [name, root, hit] = layer.bank[i]
    if (layer.id === 'body' && !bodyTake(name)) return
    if (hit !== drum || used.includes(layer.id + i)) return
    // Very short, noisy plucks work as accents but bury the tune in dense bars.
    if (layer.id === 'kal' && role !== 'support' && sustain < 0.12) return
    if (drum) {
      if (
        attack > 2 ||
        length > 0.45 ||
        bright < 10 ||
        !/hat|chimbal|estalo|snap|dedo|chick|HH/i.test(name)
      )
        return
    } else if (
      tuned < 0.34 ||
      length < 0.36 ||
      attack > 7 ||
      Math.abs(root - 60) > 9
    )
      return
    const targetSustain = drum ? 0.05 : role === 'melody' ? 0.44 : 0.78
    const cost =
      Math.abs(bright - target) +
      1.42 * Math.abs(sustain - targetSustain) +
      attack * 0.035 +
      (drum ? 0 : (1 - tuned) * 0.32)
    if (cost < best) {
      index = i
      best = cost
    }
  })
  if (index != null && best < 1.48) {
    plan.contrast = sound(layer, index)
    plan.description += ' / ' + plan.contrast.label
  }
}
export function orchestrate(groups, events, bpm) {
  const result = {}
  const backing = features(events, bpm)
  const vocal = events.some(
    (e) => e.part === 'voice' && !e.raw && !e.off && !e.audioOnly,
  )
  for (const [role, list] of Object.entries(groups)) {
    const f =
      role === 'voice' || role === 'support'
        ? features(events, bpm, role)
        : backing
    const passage = events.filter((e) => (e.track || e.part) === role)
    const contrastAvailable =
      passage.length >= 8 &&
      passage.some((e) => e.full) &&
      passage.some((e) => e.full === false)
    result[role] = list.map((layer) => {
      if (layer.id === 'nes') return nesPlan(layer, role, vocal)
      const p = palette(layer, f)
      const pick = (ref) => sound(layer, ref)
      const plan = { ...layer }
      if (percussion(role)) {
        const kit = p.drums.map((ref) =>
          pick(layer.fixed && layer.hit ? layer.index : ref),
        )
        plan.hits = { kick: kit[0], snare: kit[1], hat: kit[2] }
        plan.derived = !!p.derived
        plan.description = layer.fixed && layer.hit ? kit[0].label : p.kitName
        if (
          contrastAvailable &&
          !layer.fixed &&
          !p.derived &&
          (role === 'drums' || role === 'hat')
        )
          contrast(layer, role, plan, f)
        return plan
      }
      const key =
        role === 'voice' || role === 'support'
          ? 'held'
          : role === 'melody'
            ? f.held > f.short
              ? 'held'
              : 'short'
            : role === 'bass'
              ? 'bass'
              : 'pad'
      const pinned = layer.fixed || (layer.id === 'kal' && layer.model)
      plan.voice = pick(pinned ? layer.index : p[key])
      plan.description = plan.voice.label
      if (layer.id === 'ota' && role === 'chords')
        plan.description += ' · arpejo'
      if (!pinned && role === 'melody' && f.held && f.short) {
        plan.voice = pick(p.short)
        plan.sustain = pick(p.held)
        plan.boundary = f.boundary
        plan.description = plan.voice.label + ' / ' + plan.sustain.label
      }
      if (
        !layer.fixed &&
        role === 'chords' &&
        p.sweep &&
        events.some(
          (e) => e.part === 'chords' && e.notes?.length > 1 && e.d > 0.28,
        )
      ) {
        plan.sweep = pick(p.sweep)
        plan.description += ' + ' + plan.sweep.label
      }
      if (contrastAvailable && !pinned && role !== 'bass')
        contrast(layer, role, plan, f)
      return plan
    })
  }
  return result
}

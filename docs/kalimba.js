import models from './kalimba-maps.js'

export const strokes = {
  open: 'Aberto',
  nail: 'Unha',
  soft: 'Suave',
  mute: 'Abafado',
  wah: 'Uá',
  buzz: 'Chocalho',
}
const roots = [48, 60, 72, 84]
const tines = new Map(
  Object.entries(models).map(([id, model]) => [
    id,
    [...new Set(model.rows.flat())].sort((a, b) => a - b),
  ]),
)

// Preserve the note name across octaves when the input exceeds the range.
export function mapTine(model, midi) {
  const keys = tines.get(model)
  if (!keys) return midi
  const note = Math.round(midi)
  let best,
    cost = Infinity
  for (const key of keys) {
    const distance = Math.abs(key - note)
    const score = distance + (distance % 12 ? 128 : 0)
    if (score < cost) {
      best = key
      cost = score
    }
  }
  return best
}
export function mappedNotes(model, notes) {
  return [...new Set(notes.map((m) => mapTine(model, m)))]
}
export function strokeFor(layer, e) {
  if (layer.stroke) return layer.stroke
  const part = e.part ?? e.section
  const v = e.touch ?? e.v
  const d = e.held ?? e.d
  if (d == null) return 'open'
  if (d < 0.105 || (part === 'bass' && d < 0.24)) return 'mute'
  if (v < 0.36 || (part === 'chords' && !e.full)) return 'soft'
  if (d > 0.7 && (part === 'voice' || part === 'melody')) return 'wah'
  if (e.full && part === 'support') return 'buzz'
  return v > 0.74 ? 'nail' : 'open'
}
export function strikeSpec(base, stroke, midi) {
  const root = Math.min(84, Math.max(48, Math.round(midi / 12) * 12))
  const key =
    root === 60 && stroke === 'open' ? base : base + '-' + stroke + '-' + root
  return { key, info: ['Kalimba · ' + strokes[stroke], root, false] }
}
// The monitor has no score. Keep one stroke across four registers ready
// for live notes. For a score, fetch just the combinations actually played.
export async function prepareKalimba(layer, events, load) {
  if (layer.id !== 'kal') return layer
  const requests = new Map()
  function need(base, stroke, midi) {
    const spec = strikeSpec(base.key, stroke, midi)
    if (spec.key !== base.key) requests.set(spec.key, spec)
  }
  if (!events) {
    for (const root of roots) need(layer.sample, layer.stroke || 'open', root)
  } else {
    for (const e of events) {
      if (e.kind || e.audioOnly || e.raw) continue
      const base =
        (e.full && layer.color) ||
        (layer.alternate && e.d >= layer.boundary
          ? layer.alternate
          : layer.sample)
      for (const m of e.notes || [e.m])
        need(base, strokeFor(layer, e), mapTine(layer.model, m))
    }
  }
  const strikes = new Map()
  await Promise.all(
    [...requests].map(async ([key, spec]) =>
      strikes.set(key, await load(spec)),
    ),
  )
  return { ...layer, strikes }
}

// Order is shared by the dataset and the browser.
export const roles = [
  'voice',
  'melody',
  'support',
  'bass',
  'chords',
  'kick',
  'snare',
  'hat',
  'effects',
]
export const families = [
  'pan',
  'omni',
  'sea',
  'sty',
  'air',
  'chip',
  'live',
  'xy',
  'ota',
  'body',
  'kal',
]
export const styles = ['clean', 'chip', 'echo', 'space']
const limit = (x) => Math.max(0, Math.min(1, x))
const lane = (e) => e.source || e.kind || e.part
const pitch = (e) =>
  e.notes?.length
    ? e.notes.reduce((a, b) => a + b, 0) / e.notes.length
    : (e.m ?? 60)

// Echo an existing phrase ending only when there is room for it. Never
// treat the response as audio separated from the original recording.
export function responses(events, bpm) {
  const line = events.filter(
    (e) =>
      ['voice', 'melody'].includes(e.part) && !e.raw && !e.off && !e.audioOnly,
  )
  if (
    line.length < 8 ||
    line.at(-1).t - line[0].t < 12 ||
    !events.some((e) => e.part === 'chords')
  )
    return []
  const beat = 60 / bpm,
    out = []
  let last = -Infinity
  for (let i = 1; i < line.length - 1; i++) {
    const e = line[i],
      end = e.t + e.d,
      gap = line[i + 1].t - end
    if (
      gap < Math.max(0.21, beat * 0.38) ||
      gap > beat * 6 ||
      e.d < 0.14 ||
      e.v < 0.4 ||
      end - last < Math.max(6, beat * 12)
    )
      continue
    out.push({
      part: 'effects',
      m: e.m,
      t: end + Math.min(beat * 0.3, gap * 0.32),
      d: Math.min(0.48, gap * 0.48),
      v: e.v * 0.55,
      full: false,
    })
    last = end
  }
  return out
}

// Estimate competing entries in 250 ms bins, counting each lane once.
export function passages(events, bpm) {
  const bins = new Map(),
    lines = {}
  for (const e of events) {
    if (e.off || e.audioOnly) continue
    const key = lane(e)
    if (!e.raw) (lines[key] ??= []).push(e)
    for (let j = Math.floor(e.t * 4); j < Math.ceil((e.t + e.d) * 4); j++) {
      if (!bins.has(j)) bins.set(j, new Map())
      bins.get(j).set(key, pitch(e))
    }
  }
  function describe(key, list) {
    const avg = (f) => list.reduce((s, e) => s + f(e), 0) / list.length
    const span = Math.max(0.4, list.at(-1).t + list.at(-1).d - list[0].t)
    const around = (e) => bins.get(Math.floor(e.t * 4)) || new Map()
    const m = avg(pitch)
    return [
      limit((m - 24) / 72),
      avg((e) => limit(e.d / 1.25)),
      avg((e) => +(e.d < 0.24)),
      avg((e) => +(e.d >= 0.48)),
      limit(list.length / span / 6),
      avg((e) => limit(e.v ?? 0.55)),
      avg((e) => +!!e.full),
      limit(bpm / 200),
      avg((e) => limit((around(e).size - 1) / 5)),
      avg(
        (e) =>
          +[...around(e)].some(
            ([k, n]) =>
              k !== key &&
              !['kick', 'snare', 'hat'].includes(k) &&
              Math.abs(n - pitch(e)) < 7,
          ),
      ),
      avg((e) => limit(Math.abs(pitch(e) - m) / 12)),
    ]
  }
  const contexts = {}
  for (const [key, list] of Object.entries(lines)) {
    contexts[key] = describe(key, list)
    if (key === 'melody' || key === 'voice') {
      const long = list.filter((e) => e.d >= 0.48),
        short = list.filter((e) => e.d < 0.48)
      if (long.length && short.length) {
        contexts[key + 'Long'] = describe(key, long)
        contexts[key + 'Short'] = describe(key, short)
      }
    }
  }
  return contexts
}

// Coordinates are absolute seconds on the song timeline. A saved region
// overrides only the specified lanes. An empty array means silence.
export const laneOf = (e) => e.kind || e.source || e.part || 'melody'
// Keep explicit silences. A lane with no selected player left should inherit
// the current arrangement until the user opts back into the saved players.
export function selectedRegions(regions, selected) {
  return regions.map((region) => {
    const routes = {}
    for (const [lane, ids] of Object.entries(region.routes)) {
      const allowed = ids.filter((id) => selected.has(id))
      if (!ids.length || allowed.length) routes[lane] = allowed
    }
    return { ...region, routes }
  })
}
export function timeLabel(t) {
  const cs = Math.round(t * 100)
  const pad = (n) => String(n).padStart(2, '0')
  return (
    pad(Math.floor(cs / 6000)) +
    ':' +
    pad(Math.floor(cs / 100) % 60) +
    '.' +
    pad(cs % 100)
  )
}
export function parseTime(value) {
  const match = /^(?:(\d+):)?(\d+(?:[.,]\d+)?)$/.exec(value.trim())
  if (!match) return NaN
  const sec = Number(match[2].replace(',', '.'))
  if (match[1] != null && sec >= 60) return NaN
  return Number(match[1] || 0) * 60 + sec
}
export function interval(a, b, length) {
  if (!(length > 0)) return [0, 0]
  const min = Math.min(0.2, length)
  a = Math.min(Math.max(0, a), length - min)
  return [a, Math.min(length, Math.max(a + min, b))]
}
// Keep both unaffected ends when a new section cuts through an older one.
export function replaceRegion(rows, region) {
  const { a, b, routes } = region
  if (!(b > a && a >= 0)) throw new Error('Intervalo inválido')
  const next = []
  for (const item of rows) {
    if (item.b <= a || item.a >= b) next.push(item)
    else {
      if (item.a < a) next.push({ ...item, b: a })
      if (item.b > b) next.push({ ...item, a: b })
    }
  }
  if (Object.keys(routes).length)
    next.push({ a, b, routes: structuredClone(routes) })
  return next.sort((x, y) => x.a - y.a)
}
// A sustain can cross both boundaries. Split it so the previous timbre is
// resumed after B. One-shot hits are assigned only by their attack time.
export function compileRegions(events, regions) {
  const groups = new Map(),
    score = []
  if (!regions.length) return { score: events, groups }
  for (const e of events) {
    const key = laneOf(e)
    const end = e.t + e.d
    let t = e.t
    function emit(until, ids) {
      if (until <= t) return
      if (ids?.length === 0 || (ids && e.audioOnly)) {
        t = until
        return
      }
      const piece = { ...e, t, d: until - t }
      if (e.curve && t > e.t) {
        piece.curve = e.curve
          .filter(([dt]) => dt >= t - e.t)
          .map(([dt, v]) => [dt - (t - e.t), v])
        piece.expression = piece.curve[0]?.[1] ?? e.expression
      }
      if (ids) {
        const track = 'local-' + key + '-' + ids.join('-')
        piece.track = track
        piece.part ??= e.kind ? 'drums' : 'melody'
        piece.raw = false
        piece.off = false
        if (!groups.has(track)) groups.set(track, { key, ids, events: [] })
        groups.get(track).events.push({ ...piece, track: key })
      }
      score.push(piece)
      t = until
    }
    for (const region of regions) {
      if (region.a >= end) break
      const ids = region.routes[key]
      if (!ids || region.b <= t) continue
      if (e.kind) {
        if (region.a <= e.t) emit(end, ids)
        break
      }
      emit(region.a)
      emit(Math.min(end, region.b), ids)
      if (t >= end) break
    }
    if (t === e.t) score.push(e)
    else emit(end)
  }
  return { score: score.sort((x, y) => x.t - y.t), groups }
}

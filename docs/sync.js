import { predict } from './arranger.js'

const parts = ['drums', 'bass', 'chords', 'melody', 'voice']
const oneHot = parts.map((key) => parts.map((other) => +(key === other)))
const weight = (e) =>
  e.kind === 'kick'
    ? 1
    : e.kind === 'snare'
      ? 0.91
      : e.kind === 'hat'
        ? 0.66
        : e.part === 'bass'
          ? 0.74
          : 0.46

// Estimate local grid phase from many attacks. Weight strong nearby markers
// more than distant ones, since a human drummer can speed up and slow down.
export function synchronize(events, options) {
  const amount = options.grid
  if (!amount || events.length < 2) return events
  const unit = 15 / options.bpm
  const span = unit * 14
  const markers = events.filter(
    (e) => !e.audioOnly && (e.kind || e.part === 'bass' || e.part === 'melody'),
  )
  const adjusted = new Map()
  function displacement(e) {
    let low = 0,
      high = markers.length
    while (low < high) {
      const mid = (low + high) >> 1
      if (markers[mid].t < e.t - span) low = mid + 1
      else high = mid
    }
    const cursor = low
    if (!markers.length || e.audioOnly) return 0

    let sin = 0,
      cos = 0,
      total = 0
    const maxDelta = e.part === 'chords' ? 0.109 : Math.min(0.069, unit * 0.58)
    let best = 0,
      shift = 0
    const index = parts.indexOf(e.part)
    const evaluate = (delta, confidence, bias) => {
      const distance = Math.abs(delta)
      if (distance > maxDelta) return
      const chance = predict('sync', [
        distance * 10,
        distance / unit,
        unit * 6,
        confidence,
        ...oneHot[index],
      ])[1]
      const score = chance * confidence * bias
      if (score > best && chance > 0.42) {
        best = score
        shift = delta * Math.min(1, (chance - 0.31) * 1.95)
      }
    }
    for (
      let j = cursor;
      j < markers.length && markers[j].t <= e.t + span;
      j++
    ) {
      const marker = markers[j],
        delta = marker.t - e.t + (e.kind ? 0 : adjusted.get(marker) || 0)
      const importance = weight(marker) * (0.65 + 0.35 * marker.v)
      const w = importance * (1 - Math.abs(delta) / span)
      const angle = (2 * Math.PI * delta) / unit
      sin += w * Math.sin(angle)
      cos += w * Math.cos(angle)
      total += w
      if (
        marker.part !== e.part &&
        (marker.kind || e.part === 'chords' || e.part === 'voice')
      )
        evaluate(
          delta,
          importance,
          e.part === 'chords' && marker.part === 'bass' ? 1.45 : 1.12,
        )
    }
    const confidence = Math.hypot(sin, cos) / (total || 1)
    if (confidence > 0.32) {
      const phase = (unit * Math.atan2(sin, cos)) / (2 * Math.PI)
      // Coarse chord windows should follow clear bass or drum attacks first.
      evaluate(phase, confidence, e.part === 'chords' ? 0.57 : 0.9)
    }
    return shift * amount
  }
  // Use the corrected drum timeline for the other instruments, avoiding two
  // competing reference times for what should be one ensemble attack.
  for (const e of events) if (e.kind) adjusted.set(e, displacement(e))
  for (const e of events)
    if (e.part === 'bass') adjusted.set(e, displacement(e))
  const moves = events.map((e) => adjusted.get(e) ?? displacement(e))
  const lanes = new Map()
  events.forEach((e, i) => {
    if (e.audioOnly) return
    const key = e.kind || e.part
    const prev = lanes.get(key)
    const end = e.t + e.d
    e.t = Math.max(0, e.t + moves[i], prev ? prev.t + 0.018 : 0)
    if (!e.kind) {
      e.d = Math.max(0.035, end - e.t)
      if (prev) {
        const gap = e.t - prev.t - prev.d
        if (gap < 0 || (key === 'chords' && gap < 0.105))
          prev.d = Math.max(0.012, e.t - prev.t - 0.006)
      }
    }
    lanes.set(key, e)
  })
  return events.sort((a, b) => a.t - b.t)
}

// Move complete triads as little as possible between changes. Keep the
// accompaniment under the lead instead of stacking three attacks on top of it.
export function voiceChords(chords, lead) {
  let previous = [52, 57, 62],
    cursor = 0
  for (const chord of chords) {
    if (chord.notes.length !== 3) continue
    while (cursor < lead.length && lead[cursor].t + lead[cursor].d <= chord.t)
      cursor++
    const top = lead[cursor]?.t < chord.t + chord.d ? lead[cursor].m : 72
    let best = Infinity,
      selected = chord.notes
    for (let bottom = 46; bottom <= 58; bottom++) {
      const notes = chord.notes
        .map((m) => m + 12 * Math.ceil((bottom - m) / 12))
        .sort((a, b) => a - b)
      const cost =
        notes.reduce((v, n, i) => v + Math.abs(n - previous[i]) * 0.72, 0) +
        Math.abs(notes[1] - 57) * 0.6 +
        Math.max(0, notes[2] - Math.max(top - 2, 57)) * 0.9
      if (cost < best) {
        best = cost
        selected = notes
      }
    }
    previous = chord.notes = selected
  }
}

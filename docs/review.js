import { predict } from './arranger.js'
import { orchestrateActivity } from './ensemble.js'
import { neighborhood } from './phrase.js'

const clip = (x) => Math.min(1, Math.max(0, x))
const end = (e) => e.t + e.d
const gap = (a, b) => Math.abs(a.m - b.m)
const part = (e) => e.source || e.kind || e.part

// The network judges individual events. A second pass compares three ways
// to play each phrase, penalizing both clutter and loss of the source line.
function assess(line, singers, beat) {
  let lo = 0,
    hi = 0,
    v = 0
  return line.map((e, i) => {
    while (lo < i && line[lo].t < e.t - beat) lo++
    while (hi < line.length && line[hi].t < e.t + beat) hi++
    while (v < singers.length && end(singers[v]) < e.t) v++
    const singer = singers[v]
    const overlap =
      e.part === 'melody' && singer && singer.t < end(e)
        ? clip((Math.min(end(singer), end(e)) - Math.max(singer.t, e.t)) / e.d)
        : 0
    const before = line[i - 1],
      after = line[i + 1]
    const neighbors =
      before && after && end(before) > e.t - 0.18 && after.t < end(e) + 0.18
    const leap =
      neighbors && gap(before, after) < 5
        ? clip(Math.min(gap(e, before), gap(e, after)) / 12)
        : 0
    const duplicate =
      overlap &&
      Math.abs(gap(e, singer) - 12 * Math.round(gap(e, singer) / 12)) < 1.1
    const density = clip((hi - lo - 1) / (e.kind ? 10 : 7))
    const proximity = 1 - 2 * Math.abs(e.t / beat - Math.round(e.t / beat))
    const repeated = before && Math.abs(e.m - before.m) < 0.6
    const duration = e.kind
      ? Math.min(0.5, after ? (after.t - e.t) / beat : 0.5)
      : e.d / beat
    const confidence = predict('review', [
      clip(duration),
      e.v,
      density,
      leap,
      overlap,
      proximity,
      +!!repeated,
      +!!duplicate,
    ])[1]
    const protectedNote =
      e.part === 'voice' || e.d > 0.53 * beat || e.v > 0.82 || line.length < 3
    return {
      e,
      confidence,
      protectedNote,
      duplicate,
      leap,
      overlap,
      before,
      after,
      density,
    }
  })
}

function audition(list, amount, preference) {
  let cost = 0,
    kept = 0
  const events = []
  for (const p of list) {
    const {
      confidence,
      protectedNote,
      duplicate,
      leap,
      overlap,
      before,
      after,
      density,
    } = p
    const e = { ...p.e }
    const crowded =
      density > (preference > 1 ? 0.36 : 0.5) || duplicate || leap > 0.74
    const risk = clip((1 - confidence) * 0.65 + 0.25 * density + 0.25 * overlap)
    const cut =
      !protectedNote &&
      crowded &&
      risk * amount > 0.53 &&
      confidence < (preference > 1 ? 0.53 : 0.32)
    if (cut) {
      cost += 0.18 + confidence + 0.34 * (1 - preference)
      continue
    }
    const level =
      1 -
      amount *
        Math.min(
          0.65,
          risk * (e.part === 'voice' ? 0.18 : 0.47) + (duplicate ? 0.19 : 0),
        )
    cost +=
      risk * level * level * preference + (1 - level) ** 2 * (0.9 + confidence)
    if (
      e.part === 'voice' &&
      leap > 0.84 &&
      before &&
      after &&
      e.d < 0.46 &&
      amount > 0.3
    ) {
      const best = e.m + 12 * Math.round(((before.m + after.m) / 2 - e.m) / 12)
      if (Math.abs(best - before.m) < 4 && Math.abs(best - after.m) < 4)
        e.m = best
    }
    if (e.part === 'melody' && overlap) e.v *= 1 - 0.32 * overlap * amount
    e.v *= level
    events.push(e)
    kept += e.d
  }
  const duration = list.reduce((sum, p) => sum + p.e.d, 0)
  const loss = 1 - kept / (duration || 1)
  cost += Math.max(0, loss - 0.48) * list.length * 1.8
  if (!events.length) cost = Infinity
  return { cost, events }
}
export function cleanLine(line) {
  const out = []
  let joinNext = null
  for (const [i, current] of line.entries()) {
    const e = { ...current }
    const { input, folded, change, before, after } = neighborhood(line, i)
    const [keep, remove, octave] = predict('phrases', input)
    // A doubled singer can briefly win the pitch search, then hand back
    // the same sustained vowel an octave away. Require connected anchors.
    const doubled =
      before &&
      after &&
      e.d < 0.66 &&
      e.t - end(before) < 0.09 &&
      after.t - end(e) < 0.09 &&
      Math.min(Math.abs(before.m - folded), Math.abs(after.m - folded)) <
        0.55 &&
      Math.max(Math.abs(before.m - folded), Math.abs(after.m - folded)) < 3.5
    // Avoid guessing across rests, on a new register or a sustained high note.
    if (doubled) e.m = folded
    else if (
      before &&
      after &&
      change >= 8 &&
      change <= 16 &&
      e.d < 0.48 &&
      Math.abs(before.m - after.m) < 7 &&
      octave > keep &&
      octave > 0.38 &&
      Math.abs(folded - before.m) + Math.abs(folded - after.m) < 9
    )
      e.m = folded
    else if (
      (e.d < 0.065 && keep < 0.42 && (before || after)) ||
      (e.d < 0.19 && change > 6 && remove > 0.56 && keep < 0.3) ||
      (e.d < 0.26 &&
        change > 17 &&
        keep < 0.4 &&
        before &&
        after &&
        Math.abs(before.m - after.m) < 7)
    )
      continue
    const prev = out.at(-1)
    if (
      prev &&
      Math.abs(e.m - prev.m) < 0.45 &&
      e.t - prev.t - prev.d < 0.075 &&
      (doubled ||
        prev === joinNext ||
        Math.min(e.d, prev.d) < 0.18 ||
        e.v < prev.v * 0.72)
    ) {
      prev.d = end(e) - prev.t
      prev.v = Math.max(prev.v, e.v)
      continue
    }
    joinNext = doubled ? e : null
    out.push(e)
  }
  return out
}

export function revise(source, bpm, mode = 'balanced') {
  if (mode === 'off' || !source.length) return source
  const beat = 60 / bpm
  const parts = new Map()
  const singers = source.filter(
    (e) => e.part === 'voice' && !e.audioOnly && !e.off,
  )
  const result = []
  for (const e of source) {
    if (e.audioOnly || e.part === 'chords') {
      result.push({ ...e })
      continue
    }
    const key = part(e)
    if (!parts.has(key)) parts.set(key, [])
    parts.get(key).push(e)
  }
  const preference = mode === 'clean' ? 1.7 : mode === 'faithful' ? 0.4 : 1
  for (const [key, original] of parts) {
    const line =
      mode === 'production' &&
      ['voice', 'melody'].includes(key) &&
      !original[0].raw
        ? cleanLine(original)
        : original
    const proposals = assess(line, singers, beat)
    let first = 0
    while (first < line.length) {
      let i = first + 1
      while (i < line.length && line[i].t < line[first].t + 8 * beat) i++
      const segment = proposals.slice(first, i)
      const versions = [0, 0.47, 1].map((amount) =>
        audition(segment, amount, preference),
      )
      const best = versions.reduce((a, b) => (a.cost <= b.cost ? a : b))
      result.push(...best.events)
      first = i
    }
  }
  result.sort((a, b) => a.t - b.t)
  // Characterize passages from the input, preserving the contrast between
  // exposed vocals and dense refrains without hard-coded section boundaries.
  const bars = new Map()
  for (const e of result) {
    const id = Math.floor(e.t / (beat * 4))
    const bar = bars.get(id) || { weight: 0, count: 0 }
    if (!e.audioOnly && !e.off) {
      bar.weight += e.v * e.v
      bar.count++
    }
    bars.set(id, bar)
  }
  const energies = [...bars.values()].map((b) => b.weight).sort((a, b) => a - b)
  const high = energies[Math.floor(0.8 * energies.length)] || 1
  for (const e of result) {
    const bar = bars.get(Math.floor(e.t / (beat * 4)))
    e.full = bar.weight >= high * 0.83 && bar.count >= 7
    if (e.part === 'chords' && e.full) e.v *= 0.87
  }
  if (mode === 'production') {
    orchestrateActivity(result)
    mixPhrases(result, beat)
  }
  return result
}

// Open space for the lead where it actually sings. Leave instrumental
// responses up front and reduce isolated noisy transients in sparse bars.
function mixPhrases(events, beat) {
  const bins = new Map()
  const slot = (t) => Math.floor(t / (beat * 0.5))
  for (const e of events) {
    if (e.off || e.audioOnly) continue
    const at = slot(e.t)
    if (e.part === 'voice' || e.part === 'melody') {
      for (let j = at; j <= slot(end(e)); j++) {
        const bin = bins.get(j) || {}
        bin.lead = Math.max(bin.lead || 0, e.v)
        bins.set(j, bin)
      }
    } else if (e.kind) {
      for (let j = at - 4; j <= at + 4; j++) {
        const bin = bins.get(j) || {}
        bin.drums = (bin.drums || 0) + 1
        if (e.kind === 'kick') bin.kick = true
        bins.set(j, bin)
      }
    }
  }
  for (const e of events) {
    const { lead = 0, drums = 0, kick } = bins.get(slot(e.t)) || {}
    if (e.part === 'voice' || e.part === 'melody') {
      if (!e.raw && !e.audioOnly)
        e.v = Math.min(1, e.v * (e.full ? 1.16 : 1.08))
    } else if (e.kind) {
      const sparse = !kick && drums < 7
      e.v *= (sparse ? 0.43 : 1) * (1 - 0.31 * lead)
    } else if (e.part === 'bass')
      e.v *= (1 - 0.21 * lead) * (e.d < 0.18 ? 0.63 : 1)
    else if (e.part === 'chords') e.v *= 1 - 0.36 * lead
  }
}

import { readFileSync, writeFileSync } from 'node:fs'
import { analyze, arrange } from '../docs/dsp.js'
import { revise } from '../docs/review.js'
import { soloThreshold } from '../docs/lead.js'
import { reference } from './lead_features.js'
const dir = '.tmp/calibration/'
const items = JSON.parse(readFileSync(dir + 'stems.json'))
const final = process.argv.includes('--final')
const group = final ? 'test' : 'validation'
const result = {
  split: group,
  songs: 0,
  clips: 0,
  frames: 0,
  previous: 0,
  current: 0,
  balanced: 0,
  production: 0,
  solo: 0,
  identified: 0,
  correct: 0,
  byTake: {},
}
const songs = new Set()
const hit = (frame, n) => +(frame.m != null && Math.abs(frame.m - n) < 0.5)
for (const [split, id, take, notes] of items) {
  if (split !== group) continue
  const buf = readFileSync(dir + id + '-' + take + '.pcm')
  const data = analyze(
    new Float32Array(buf.buffer, buf.byteOffset, buf.byteLength / 4),
    22050,
    'mix',
  )
  const events = {}
  for (const review of ['balanced', 'production']) {
    const o = {
      mode: 'mix',
      review,
      tune: 1,
      scale: 'chrom',
      key: 0,
      grid: 0.9,
      bpm: data.bpm || 100,
    }
    events[review] = revise(arrange(data, o), o.bpm, review).filter(
      (e) => e.part === 'melody',
    )
  }
  songs.add(id)
  result.clips++
  const part = (result.byTake[take] ??= { frames: 0, previous: 0, current: 0 })
  for (let i = 0; i < data.frames.length; i += 4) {
    const ref = reference(notes, i * 0.02, take)
    if (!ref) continue
    const lead = data.performance.frames[i]
    const t = i * 0.02
    for (const [review, line] of Object.entries(events)) {
      result[review] += +line.some(
        (e) => e.t <= t && t < e.t + e.d && hit(e, ref.pitch),
      )
    }
    for (const r of [part, result]) {
      r.frames++
      r.previous += hit(data.frames[i], ref.pitch)
      r.current += hit(lead, ref.pitch)
    }
    const solo = lead.solo >= soloThreshold
    result.solo += +ref.solo
    result.identified += +solo
    result.correct += +(solo && ref.solo)
  }
}
result.songs = songs.size
for (const r of [result, ...Object.values(result.byTake)]) {
  r.previousRate = +(r.previous / r.frames).toFixed(4)
  r.currentRate = +(r.current / r.frames).toFixed(4)
}
result.soloPrecision = +(result.correct / result.identified).toFixed(4)
result.soloRecall = +(result.correct / result.solo).toFixed(4)
result.balancedRate = +(result.balanced / result.frames).toFixed(4)
result.productionRate = +(result.production / result.frames).toFixed(4)
console.log(result)
if (final)
  writeFileSync(
    'tools/lead-metrics.json',
    JSON.stringify(
      { fit: JSON.parse(readFileSync(dir + 'lead-fit.json')), result },
      null,
      2,
    ) + '\n',
  )

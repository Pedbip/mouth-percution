// Evaluate the guarded decisions, separately from raw classifier accuracy.
import { readFileSync, writeFileSync } from 'node:fs'
import { cleanLine } from '../docs/review.js'
import { analyze, arrange } from '../docs/dsp.js'
const load = (path) => JSON.parse(readFileSync(path))
const originals = new Set()
const annotated = { segments: 0, observations: 0, before: 0, after: 0 }
const n = Number(process.argv[2] || 1)
for (let k = 0; k < n; k++) {
  for (const { split, id, line } of load(
    '.tmp/calibration/phrase-' + k + '.json',
  )) {
    if (split !== 'test') continue
    originals.add(id)
    annotated.segments++
    const result = cleanLine(line)
    for (const e of line) {
      if (e.expected == null) continue
      const t = e.t + e.d / 2
      annotated.observations++
      annotated.before += Number(Math.abs(e.expected - e.m) < 0.5)
      annotated.after += Number(
        result.some(
          (r) => r.t <= t && t < r.t + r.d && Math.abs(r.m - e.expected) < 0.5,
        ),
      )
    }
  }
}
annotated.scores = originals.size
const archive = { clips: 0, before: 0, after: 0, beforeJumps: 0, afterJumps: 0 }
for (const [split, id] of load('.tmp/parts/tracks.json')) {
  if (split !== 'test') continue
  const b = readFileSync('.tmp/parts/' + id + '.f32')
  const data = analyze(
    new Float32Array(b.buffer, b.byteOffset, b.byteLength / 4),
    11025,
    'mix',
  )
  const events = arrange(data, {
    mode: 'mix',
    review: 'production',
    tune: 1,
    scale: 'chrom',
    key: 0,
    grid: 0.9,
    bpm: data.bpm || 100,
  })
  const before = events.filter((e) => e.part === 'melody')
  archive.clips++
  for (const [key, line] of Object.entries({
    before,
    after: cleanLine(before),
  })) {
    // No isolated ground truth here. These are counts, not error rates.
    archive[key] += line.length
    archive[key + 'Jumps'] += line.filter(
      (e, i) => i && Math.abs(e.m - line[i - 1].m) >= 10,
    ).length
  }
}
console.log({ annotated, archive })
writeFileSync(
  'tools/phrase-evaluation.json',
  JSON.stringify({ annotated, archive }, null, 2) + '\n',
)

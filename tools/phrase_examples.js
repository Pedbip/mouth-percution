// Compare actual pitch-tracker output with the annotated foreground.
import { readFileSync, writeFileSync } from 'node:fs'
import { analyze, arrange } from '../docs/dsp.js'
import { reference } from './lead_features.js'
const dir = '.tmp/calibration/'
const items = JSON.parse(readFileSync(dir + 'stems.json'))
const shard = Number(process.argv[2] || 0),
  count = Number(process.argv[3] || 1)
const examples = []
for (const [i, [split, id, take, notes]] of items.entries()) {
  if (i % count !== shard) continue
  const buf = readFileSync(dir + id + '-' + take + '.pcm')
  const data = analyze(
    new Float32Array(buf.buffer, buf.byteOffset, buf.byteLength / 4),
    22050,
    'mix',
  )
  const o = {
    mode: 'mix',
    review: 'production',
    tune: 1,
    scale: 'chrom',
    key: 0,
    grid: 0.9,
    bpm: data.bpm || 100,
  }
  const line = arrange(data, o)
    .filter((e) => e.part === 'melody')
    .map(({ t, d, m, v }) => {
      const expected = reference(notes, t + d * 0.5, take)?.pitch
      return { t, d, m, v, expected }
    })
  examples.push({ split, id, take, line })
}
writeFileSync(dir + 'phrase-' + shard + '.json', JSON.stringify(examples))

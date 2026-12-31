import { readFileSync, writeFileSync } from 'node:fs'
import { analyzeBand } from '../docs/band.js'
import { reduce } from '../docs/dsp.js'
const dir = '.tmp/calibration/'
const items = JSON.parse(readFileSync(dir + 'references.json'))
const index = Number(process.argv[2] || 0),
  workers = Number(process.argv[3] || 1)
for (const [n, { id, clips }] of items.entries()) {
  if (n % workers !== index) continue
  const output = clips.map((truth, j) => {
    const buf = readFileSync(dir + id + '-' + j + '.pcm')
    const raw = new Float32Array(buf.buffer, buf.byteOffset, buf.byteLength / 4)
    const [x, sr] = reduce(raw, 22050)
    const features = []
    const d = analyzeBand(
      x,
      sr,
      raw,
      22050,
      () => {},
      (f) => features.push(f.map((x) => +x.toFixed(6))),
    )
    if (features.length !== truth.length) throw Error('time grid')
    return { features, baseline: d.chords }
  })
  writeFileSync(dir + id + '.json', JSON.stringify(output))
}

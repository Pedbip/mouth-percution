import { readFileSync, openSync, writeSync, closeSync } from 'node:fs'
import { reduce } from '../docs/dsp.js'
import { peaks } from '../docs/band.js'
import { transform } from '../docs/spectrum.js'
import { candidates } from '../docs/lead.js'
const dir = '.tmp/calibration/'
export function reference(notes, t, take) {
  const sound = notes.filter(
    ([at, d]) => t >= at + 0.028 && t < at + 0.96 * d - 0.026,
  )
  const voice = sound.find((n) => n[3] === 0)
  if (!voice) return null
  return {
    pitch: voice[2],
    solo: take !== 5 && !sound.some((n) => n[3] > 0 && n[2] !== voice[2]),
  }
}
if (process.argv[1]?.endsWith('lead_features.js')) {
  const fft = transform(2048)
  const items = JSON.parse(readFileSync(dir + 'stems.json'))
  for (const group of ['train', 'validation']) {
    const fd = openSync(dir + group + '.f32', 'w')
    let count = 0
    for (const [split, id, take, notes] of items) {
      if (split !== group) continue
      const buf = readFileSync(dir + id + '-' + take + '.pcm')
      const [x, sr] = reduce(
        new Float32Array(buf.buffer, buf.byteOffset, buf.byteLength / 4),
        22050,
      )
      const rows = []
      for (let i = 0; i < 1200; i += 4) {
        const t = i * 0.02
        const ref = reference(notes, t, take)
        if (!ref) continue
        const a = fft(x, Math.round(t * sr))
        const features = candidates(peaks(a, sr / 2048, 30, 1800))
        for (const { x, m } of features) {
          rows.push(
            ...x,
            2 * Number(ref.solo) + Number(Math.abs(m - ref.pitch) < 0.54),
          )
          count++
        }
      }
      writeSync(fd, new Float32Array(rows))
    }
    closeSync(fd)
    console.log(group, count)
  }
}

// Source clips are isolated notes. Split before pitch/level augmentation.
import { readFileSync, writeFileSync } from 'node:fs'
import { familyIds, fingerprint, timbreFeatures } from '../docs/families.js'
import { trajectories } from '../docs/refine.js'
import { transform, peakBin } from '../docs/spectrum.js'
const fft = transform(2048),
  bin = 22050 / 2048
const dir = '.tmp/source24/',
  catalog = JSON.parse(readFileSync(dir + 'notes.json'))
const instruments = [
  ['guitar-acoustic', 'guitar-nylon'],
  ['guitar-electric'],
  ['violin', 'cello', 'contrabass'],
  ['flute', 'clarinet', 'bassoon', 'saxophone'],
  ['trumpet', 'trombone', 'french-horn', 'tuba'],
  ['organ', 'harmonium', 'piano'],
  ['harp', 'xylophone'],
]
const split = [[], [], []],
  counts = {}
let seed = 18471
const random = () =>
  ((seed = Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296
for (const [i, [name, , m]] of catalog.entries()) {
  const id = instruments.findIndex((list) => list.includes(name))
  if (id < 0 || m < 36 || m > 94) continue
  const bytes = readFileSync(dir + i + '.pcm')
  const x = new Float32Array(
    bytes.buffer,
    bytes.byteOffset,
    bytes.byteLength / 4,
  )
  const k = counts[name] ?? 0
  counts[name] = k + 1
  split[k % 7 === 1 ? 1 : k % 7 === 4 ? 2 : 0].push({ id, m, x })
}

for (const [s, notes] of split.entries()) {
  const rows = []
  for (const [id, key] of familyIds.entries()) {
    const pool = notes.filter((n) => n.id === id)
    if (!pool.length) throw Error(key)
    for (let j = 0; j < (s ? 150 : 1250); j++) {
      const { x, m } = pool[j % pool.length],
        shift = 2 ** ((random() - 0.5) * 0.72)
      const f = 440 * 2 ** ((m - 69) / 12) * shift
      const y = notes[Math.floor(random() * notes.length)].x
      const start = Math.floor(random() ** 3 * 4500),
        noise = random() ** 2 * 0.003,
        blend = random() ** 2 * 0.19
      const speed = 0.78 + random() * 0.5
      const size = Math.min(
        Math.floor((x.length - start) / shift),
        2500 + Math.floor(random() ** 1.7 * 23100),
      )
      const wave = Float32Array.from({ length: size }, (_, i) => {
        const u = i * shift + start,
          a = Math.floor(u)
        const clean = x[a] + (u - a) * ((x[a + 1] || 0) - x[a])
        return (
          clean +
          noise * (random() - 0.5) +
          blend * (y[Math.floor(i * speed)] || 0)
        )
      })
      if (!s) {
        const frames = []
        for (let i = 440; i < size - 200; i += 512) {
          const a = fft(wave, i)
          const k = Math.round(f / bin)
          const at = [k - 1, k, k + 1].reduce((v, p) => (a[p] > a[v] ? p : v))
          const est = peakBin(a, at) * bin
          const freq = Math.abs(est - f) < f * 0.027 ? est : f
          const row = fingerprint(a, freq, bin)
          if (row.norm > 0.001)
            frames.push({ ...row, m: 69 + 12 * Math.log2(freq / 440) })
        }
        if (frames.length >= 4) rows.push(...timbreFeatures(frames), id)
      }
      const candidates = trajectories(wave)
        .map((line) => {
          const ratio = (440 * 2 ** ((line[0].m - 69) / 12)) / f
          const harmonic = Math.round(ratio)
          const aligned =
            harmonic > 0 && Math.abs(ratio - harmonic) < 0.04 * harmonic
          return {
            line,
            score:
              (aligned ? 1 : 0) * line.reduce((s, p) => s + p.norm ** 2, 0),
          }
        })
        .sort((a, b) => b.score - a.score)
      if (candidates[0]?.score)
        rows.push(...timbreFeatures(candidates[0].line), id)
    }
  }
  console.log(s, notes.length, rows.length / 37)
  writeFileSync(dir + 'timbres-' + s + '.f32', new Float32Array(rows))
}

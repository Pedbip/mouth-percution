import {
  readFileSync,
  openSync,
  writeSync,
  closeSync,
  writeFileSync,
} from 'node:fs'
import { transform } from '../docs/spectrum.js'
import { pitch } from '../docs/dsp.js'
import { leadRow, traceLead } from '../docs/lead.js'
import { peaks } from '../docs/band.js'
import {
  secondaryFeatures,
  counterline,
  supportingNotes,
} from '../docs/ensemble.js'
const d = '.tmp/real/',
  sr = 11025,
  fft = transform(2048)
const files = JSON.parse(readFileSync(d + 'pairs.json'))
const split = process.argv[2]
const fd = openSync(d + split + '.f32', 'w')
let frame = 0,
  count = 0,
  hits = 0,
  clips = 0
const check = {
  mixtures: 0,
  withSupport: 0,
  distinctTarget: 0,
  covered: 0,
  matches: 0,
}
const spectrum = (x, i) => peaks(fft(x, i), sr / 2048, 30, 1800)
// Isolated calibration tones balance the narrow bandwidth of acoustic discs.
// These simultaneous frequencies are independent examples, never a sequence.
if (split === 'tones') {
  let seed = 1892
  const rng = () =>
    ((seed = Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
  const tone = (m, level) => {
    const f = 440 * 2 ** ((m - 69) / 12)
    const x = new Float32Array(2048)
    const h = 1 + Math.floor(rng() * 8)
    for (let j = 1; j <= h && j * f < 4500; j++) {
      const gain = level * (j === 1 ? 0.55 + 0.45 * rng() : rng() / j ** 0.8),
        phase = rng() * 6.28
      for (let i = 0; i < x.length; i++)
        x[i] += gain * Math.sin(phase + (2 * Math.PI * i * f * j) / sr)
    }
    return x
  }
  for (let j = 0; j < 4600; j++) {
    const m = 46 + 32 * rng(),
      n = m + (rng() < 0.5 ? 1 : -1) * (2 + Math.floor(15 * rng()))
    const x = tone(m, 0.13)
    const solo = j % 5 === 0
    if (!solo) {
      const y = tone(n, 0.04 + 0.09 * rng())
      for (let t = 0; t < x.length; t++) x[t] += y[t]
    }
    const list = spectrum(x, 1024),
      lead = leadRow(list)
    const main = lead.choices[0]
    if (!main) continue
    const other =
      Math.abs(main.m - m) < 0.6 ? n : Math.abs(main.m - n) < 0.6 ? m : null
    if (!other) continue
    for (const q of secondaryFeatures(list, { ...main, solo: lead.solo })) {
      writeSync(
        fd,
        new Float32Array([
          ...q.x,
          +(!solo && Math.abs(q.m - other) < 0.6),
          j,
          q.direct,
          q.m,
          other,
        ]),
      )
      count++
    }
  }
}
function reference(x, i) {
  // Pseudo-label only voiced sections where a period estimate and a
  // separate harmonic estimate agree on the isolated vocal.
  const m = pitch(x.subarray(i - 400, i + 400), sr)
  if (m == null || m < 43 || m > 88) return null
  const n = leadRow(spectrum(x, i)).choices[0]
  if (!n || Math.abs(m - n.m) > 0.52 || n.v < 0.009) return null
  return m
}
for (const [id, [group, role]] of files.entries()) {
  if (group !== split) continue
  const b = readFileSync(d + 'pair-' + id + '.f32')
  const x = new Float32Array(b.buffer, b.byteOffset, b.length / 4)
  const a = x.subarray(0, x.length / 2),
    c = x.subarray(x.length / 2)
  const mix = a.map((v, j) => v + c[j])
  const lists = Array.from({ length: 1600 }, (_, j) =>
    spectrum(mix, Math.round(j * 0.02 * sr)),
  )
  const foreground = traceLead(
    lists.map((list) => leadRow(list)),
    32,
  )
  const notes =
    split === 'test'
      ? supportingNotes(
          counterline(mix, sr, foreground, peaks),
          [],
          [],
          Math.round,
        )
      : []
  if (split === 'test') {
    check.mixtures++
    if (notes.length) check.withSupport++
  }
  let rows = []
  for (let j = 4; j < 1596; j += 4) {
    const i = Math.round(j * 0.02 * sr),
      main = foreground.frames[j]
    const target = reference(a, i)
    if (!main.m || !target) continue
    if (j % 16 === 4) {
      const single = spectrum(a, i)
      const n = leadRow(single)
      for (const q of secondaryFeatures(single, {
        ...n.choices[0],
        solo: n.solo,
      })) {
        rows.push(...q.x, 0, -1 - frame, q.direct, q.m, -1)
        count++
      }
    }
    const dist = Math.abs(main.m - target)
    if (dist < 1.6) continue
    if (split === 'test') {
      check.distinctTarget++
      const n = notes.find((n) => n.t <= j * 0.02 && n.t + n.d > j * 0.02)
      if (n) {
        check.covered++
        if (Math.abs(n.m - target) < 0.6) check.matches++
      }
    }
    const choices = secondaryFeatures(lists[j], main)
    for (const q of choices) {
      const match = Number(Math.abs(q.m - target) < 0.6)
      rows.push(...q.x, match, frame, q.direct, q.m, target)
      count++
      hits += match
    }
    frame++
  }
  writeSync(fd, new Float32Array(rows))
  if (++clips % 40 === 0) console.log(clips, frame, count, hits)
}
closeSync(fd)
if (split === 'test') {
  console.log('temporal check', check)
  writeFileSync(d + 'temporal.json', JSON.stringify(check))
}
console.log(split, clips, frame, count, hits)

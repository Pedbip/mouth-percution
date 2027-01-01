import test from 'node:test'
import assert from 'node:assert/strict'
import {
  pitch,
  reduce,
  arrange,
  analyze,
  hz,
  snap,
  Tracker,
} from '../docs/dsp.js'
const options = {
  scale: 'major',
  key: 0,
  mode: 'voice',
  tune: 1,
  grid: 0,
  bpm: 120,
}
const sr = 48000
function signal(
  notes,
  { rate = sr, pad = false, detune = 0.38, noise = 0.015 } = {},
) {
  const x = new Float32Array((notes.length * rate) / 2)
  let seed = 117,
    phase = 0
  for (let j = 0; j < x.length; j++) {
    const i = Math.floor(j / (rate / 2)),
      t = j / rate - i / 2,
      m = notes[i]
    const drift =
      (i % 2 ? 1 : -1) * detune +
      0.33 * Math.sin(t * 34) -
      0.7 * Math.exp(-t * 31)
    phase += (hz(m + drift) * Math.PI * 2) / rate
    const v = Math.max(0, Math.min(1, t * 50, (0.44 - t) * 45))
    const tone =
      0.27 * Math.sin(phase) +
      0.17 * Math.sin(2 * phase) +
      0.07 * Math.cos(3 * phase)
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
    x[j] =
      v * tone +
      noise * (seed / 4294967296 - 0.5) +
      (pad ? 0.1 * Math.sin((2 * Math.PI * 110 * j) / rate) : 0)
  }
  return x
}
test('YIN across voice range and common device rates', () => {
  let worst = 0
  for (const rate of [24000, 44100, 48000, 96000])
    for (const m of [37, 40, 47, 52, 58, 60, 65, 69, 72, 81, 84]) {
      const x = Float32Array.from(
        { length: Math.round(rate * 0.044) },
        (_, j) => Math.sin((2 * Math.PI * hz(m) * j) / rate),
      )
      const actual = pitch(...reduce(x, rate))
      worst = Math.max(worst, 100 * Math.abs(m - actual))
    }
  console.log('Max error (cents)', worst)
  assert.ok(worst < 10)
})
test('unstable, flat/sharp singing with vibrato, attacks, pauses and noise', () => {
  const notes = [48, 50, 52, 53, 55, 57, 59, 60, 62, 64, 65, 67, 69, 71, 72]
  const data = analyze(signal(notes), sr, 'voice')
  const out = arrange(data, options)
  console.log(
    'Recovered',
    out.map((e) => e.m),
  )
  assert.deepEqual(
    out.map((e) => e.m),
    notes,
  )
  assert.ok(out.every((e) => e.d > 0.32 && e.d < 0.5))
})
test('background bass under a louder voice', () => {
  const notes = [60, 62, 64, 67, 65, 69]
  const out = arrange(
    analyze(signal(notes, { pad: true, detune: 0.1 }), sr, 'mix'),
    options,
  )
  console.log(
    'Mixed',
    out.map((e) => e.m),
  )
  assert.deepEqual(
    out.map((e) => e.m),
    notes,
  )
})
test('silence is not a note or beat', () => {
  for (const mode of ['mix', 'voice', 'beat']) {
    assert.deepEqual(
      arrange(analyze(new Float32Array(sr), sr, mode), { ...options, mode }),
      [],
    )
  }
})
test('repeated percussive attacks and timing correction', () => {
  const x = new Float32Array(sr * 2)
  for (const t of [0.1, 0.49, 0.85, 1.21])
    for (let j = 0; j < 300; j++) x[Math.round(sr * t) + j] = Math.sin(j) * 0.5
  const out = arrange(analyze(x, sr, 'beat'), {
    ...options,
    mode: 'beat',
    grid: 1,
  })
  assert.equal(out.length, 4)
  assert.ok(Math.abs(out[3].t - 1.225) < 0.001)
})
test('live tracker resists an isolated octave jump and releases in silence', () => {
  const track = new Tracker()
  const result = [60.1, 60.3, 60.2, 72, 60.1, 60].map((n) =>
    track.feed(n, options),
  )
  assert.deepEqual(result, [null, 60, 60, 60, 60, 60])
  for (let i = 0; i < 4; i++) track.feed(null, options)
  assert.equal(track.current, null)
  assert.equal(snap(61.1, { ...options, key: 1 }), 61)
})
test('all listed timbres have a unique nonempty sample', async () => {
  const { readFile, stat } = await import('node:fs/promises')
  const catalog = JSON.parse(await readFile('docs/catalog.json'))
  assert.equal(Object.keys(catalog).length, 11)
  assert.equal(Object.values(catalog).flat().length, 1260)
  for (const [k, entries] of Object.entries(catalog))
    for (const i in entries) {
      assert.ok((await stat('docs/bank/' + k + i + '.mp3')).size > 500)
    }
})
test('key estimation and diatonic chords', async () => {
  const { estimateKey, harmonyInterval } = await import('../docs/dsp.js')
  assert.deepEqual(
    estimateKey([60, 64, 67, 62, 60, 65, 71, 60].map((m) => ({ m, v: 0.6 }))),
    { key: 0, scale: 'major' },
  )
  assert.equal(harmonyInterval(60, options, 1), 4)
  assert.equal(harmonyInterval(62, options, 1), 3)
  assert.equal(harmonyInterval(71, options, 2), 6)
})

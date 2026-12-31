import assert from 'node:assert/strict'
import test from 'node:test'
import { analyze, arrange, pitch, reduce, hz, voiceNote } from '../docs/dsp.js'
import { routeParts, intensity, weight } from '../docs/routes.js'
import { mixture } from './fixture.js'
const opts = { mode: 'mix', tune: 1, grid: 0, scale: 'chrom', key: 0, bpm: 120 }
test('independent melody, bass, triads and percussion from a known polyphonic signal', () => {
  const data = analyze(mixture(), 44100, 'mix')
  const events = arrange(data, opts)
  const track = (k) => events.filter((e) => e.part === k)
  assert.deepEqual(
    track('melody').map((e) => e.m),
    [76, 79, 81, 76, 77, 72, 74, 71],
  )
  assert.deepEqual(
    track('bass').map((e) => e.m),
    [36, 33, 41, 43],
  )
  assert.deepEqual(
    track('chords').map((e) => [e.root, e.third]),
    [
      [0, 4],
      [9, 3],
      [5, 4],
      [7, 4],
    ],
  )
  for (const [kind, n] of [
    ['snare', 4],
    ['hat', 16],
    ['kick', 4],
  ]) {
    assert.equal(track('drums').filter((e) => e.kind === kind).length, n)
  }
  assert.equal(data.bpm, 120)
  assert.ok(events.every((e, i) => e.t >= 0 && (!i || e.t >= events[i - 1].t)))
})
test('high whistles and deep voices across common audio device sample rates', () => {
  let worst = 0
  for (const sr of [24000, 44100, 48000, 96000]) {
    for (const n of [
      26, 28, 31, 33, 36, 45, 69, 75, 81, 84, 86, 92, 93, 94, 96, 99, 101, 103,
      105, 107, 108,
    ]) {
      const x = Float32Array.from(
        { length: Math.floor(sr * 0.084) },
        (_, i) => 0.23 * Math.sin((2 * Math.PI * hz(n) * i) / sr),
      )
      const m = pitch(...reduce(x, sr))
      worst = Math.max(worst, Math.abs(m - n) * 100)
      assert.ok(
        Math.abs(m - n) < 0.1,
        'expected ' + n + ' got ' + m + ' at ' + sr,
      )
    }
  }
  console.log('Worst pure-tone error in cents', worst)
})
test('a sustained 1760 Hz note and a bass voice survive the entire analysis', () => {
  for (const n of [28, 33, 40, 84, 93, 104, 108]) {
    const x = Float32Array.from(
      { length: 24000 },
      (_, i) => 0.21 * Math.sin((2 * Math.PI * hz(n) * i) / 48000),
    )
    const events = arrange(analyze(x, 48000, 'voice'), {
      ...opts,
      mode: 'voice',
    })
    assert.deepEqual(
      events.map((e) => e.m),
      [n],
    )
  }
})
test('a loud unvoiced burst only triggers a high pitch in expressive mode', () => {
  let seed = 46
  const x = Float32Array.from({ length: 528 }, () => {
    seed = Math.imul(48271, seed) | 0
    return (seed / 2147483648) * 0.52
  })
  assert.equal(voiceNote(x, 12000, 0.3, 'voice'), null)
  assert.ok(voiceNote(x, 12000, 0.3, 'shout') > 95)
})
test('dynamic crossfade conserves power and maps a held crescendo to multiple voices', () => {
  for (let j = 0; j <= 50; j++) {
    const sum = Array.from(
      { length: 5 },
      (_, i) => weight(j / 50, i, 5) ** 2,
    ).reduce((a, b) => a + b)
    assert.ok(Math.abs(sum - 1) < 1e-6)
  }
  assert.ok(intensity(0.02) < intensity(0.12))
  const x = Float32Array.from(
    { length: 48000 },
    (_, i) =>
      (0.02 + (0.48 * i) / 48000) * Math.sin((2 * Math.PI * 220 * i) / 48000),
  )
  const out = arrange(analyze(x, 48000, 'dynamic'), {
    ...opts,
    mode: 'dynamic',
  })
  assert.ok(out[0].expression < 0.25 && out[0].curve.at(-1)[1] > 0.9)
})
test('selected instruments cover all roles, overrides and one-instrument cases', () => {
  const keys = new Set(['melody', 'bass', 'drums', 'chords'])
  const layers = ['omni', 'sty', 'chip'].map((id) => ({ id }))
  const group = routeParts(layers, keys)
  assert.deepEqual(
    Object.values(group).map((g) => g[0].id),
    ['chip', 'sty', 'omni', 'chip'],
  )
  assert.equal(routeParts(layers, keys, { bass: 'omni' }).bass[0].id, 'omni')
  const single = routeParts([layers[0]], keys)
  assert.equal(Object.keys(single).length, 4)
  assert.ok(Object.values(single).every((g) => g[0].id === 'omni'))
})

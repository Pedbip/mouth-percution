import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { analyze, arrange, reduce } from '../docs/dsp.js'
import { peaks } from '../docs/band.js'
import {
  orchestrateActivity,
  supportingNotes,
  secondaryFeatures,
  counterline,
} from '../docs/ensemble.js'
import { routeParts } from '../docs/routes.js'

import { voices } from './fixture.js'
const options = {
  mode: 'mix',
  review: 'production',
  scale: 'chrom',
  key: 0,
  grid: 0.9,
  bpm: 120,
  tune: 1,
}
test('two singers in a vocal stem do not turn into a phantom low bass note', () => {
  for (const [a, b] of [
    [60, 64],
    [57, 65],
    [60, 67],
    [65, 57],
    [53, 60],
    [60, 63],
  ]) {
    const x = voices(44100, a, b)
    const voice = analyze(x, 44100, 'voice')
    const copy = structuredClone(voice.frames)
    voice.recovered = new Float32Array(voice.frames.length)
    voice.support = counterline(
      ...reduce(x, 44100),
      voice,
      peaks,
      voice.recovered,
    )
    const mix = analyze(new Float32Array(x.length), 44100, 'mix', undefined, {
      trackLead: false,
    })
    mix.voice = voice
    const events = arrange(mix, { ...options, voiceMode: 'notes' })
    assert.ok(events.some((e) => e.part === 'voice' && e.m === a && e.d > 1.6))
    assert.ok(
      events.some((e) => e.part === 'support' && e.m === b && e.d > 1.6),
    )
    for (const voiceMode of ['off', 'raw']) {
      assert.equal(
        arrange(mix, { ...options, voiceMode }).some(
          (e) => e.part === 'support',
        ),
        false,
      )
    }
    assert.deepEqual(voice.frames, copy)
  }
})
test('a sustained second pitch has a dedicated line in production', () => {
  for (const [a, b] of [
    [60, 64],
    [64, 60],
    [57, 65],
    [65, 57],
    [60, 67],
  ]) {
    const data = analyze(voices(44100, a, b), 44100, 'mix')
    const result = arrange(data, options)
    const support = result.filter((e) => e.part === 'support')
    assert.ok(
      support.some((e) => e.m === b && e.d > 0.6),
      [a, b, JSON.stringify(support)].join(' '),
    )
    assert.ok(result.some((e) => e.part === 'melody' && e.m === a))
    assert.ok(
      !arrange(data, { ...options, review: 'balanced' }).some(
        (e) => e.part === 'support',
      ),
    )
    assert.deepEqual(arrange(data, options), result)
  }
})

test('a single complex tone, its harmonics and silence do not create a duet', () => {
  for (const n of [46, 57, 69, 79]) {
    const data = analyze(voices(22050, n), 22050, 'mix')
    assert.equal(
      arrange(data, options).filter((e) => e.part === 'support').length,
      0,
    )
  }
  assert.deepEqual(secondaryFeatures([], { m: 60, v: 0.5 }), [])
})
test('reject short isolated hints and copies of the lead and bass', () => {
  const at = (m, t = 0, d = 0.8) => ({ t, m, d, v: 0.6 })
  const notes = [at(60), at(48, 1), at(61, 2), at(65, 6, 0.2)]
  assert.deepEqual(
    supportingNotes(notes, [at(60)], [at(48, 1)], Math.round).map((e) => e.m),
    [61],
  )
})
test('a new line retains the original bass, harmony and percussion assignments', () => {
  const layers = ['sea', 'omni', 'body', 'pan'].map((id) => ({
    id,
    hit: id === 'body',
  }))
  const roles = new Set(['melody', 'bass', 'chords', 'drums'])
  const base = routeParts(layers, roles)
  const group = routeParts(layers, new Set([...roles, 'support']))
  for (const part of roles) assert.deepEqual(group[part], base[part])
  assert.ok(group.support.length)
  assert.equal(
    routeParts([layers[0]], new Set([...roles, 'support'])).support[0].id,
    'sea',
  )
})
test('context only adjusts backing levels and leaves soloists and rests intact', () => {
  const events = [
    { part: 'melody', m: 63, t: 0.2, d: 1, v: 0.65 },
    { part: 'drums', kind: 'hat', t: 0.3, d: 0.1, v: 0.45 },
    { part: 'support', t: 0.2, d: 0.9, m: 67, v: 0.75 },
  ]
  const before = structuredClone(events)
  orchestrateActivity(events)
  assert.deepEqual(events[0], before[0])
  assert.equal(events.length, before.length)
  for (const [i, e] of events.entries()) {
    assert.ok(e.v > 0 && e.v <= before[i].v)
    assert.deepEqual({ ...e, v: before[i].v }, before[i])
  }
  assert.ok(events[1].v < before[1].v)
})
test('real training and evaluation use disjoint recordings', () => {
  const { jukebox, activity } = JSON.parse(readFileSync('tools/ensembles.json'))
  assert.equal(new Set(jukebox.map((r) => r[1])).size, 216)
  assert.equal(new Set(activity).size, 122)
  assert.ok(jukebox.every((row) => +row[3] <= 1919))
  for (const split of ['train', 'validation', 'test']) {
    const subset = jukebox.filter((r) => r[0] === split)
    assert.equal(new Set(subset.map((r) => r[2])).size, 6)
  }
})

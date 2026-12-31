import { test } from 'node:test'
import assert from 'node:assert/strict'
import { synchronize } from '../docs/sync.js'
import { predict, textures } from '../docs/arranger.js'
import { compare } from '../tools/benchmark.js'
import { analyze, arrange } from '../docs/dsp.js'
import { mixture } from './fixture.js'

test('adaptive sync reduces errors with drift and retains displaced eighth notes', () => {
  const events = []
  let t = 0.07,
    seed = 113187
  const noise = () =>
    (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296 - 0.5
  const add = (part, offset, jitter, kind) =>
    events.push({
      t: t + offset + jitter * noise(),
      target: t + offset,
      part,
      kind,
      v: 0.9,
      d: 0.22,
    })
  for (let i = 0; i < 160; i++) {
    const beat = 0.5 + 0.025 * Math.sin(i / 11)
    add('drums', 0, 0.008, i % 2 ? 'snare' : 'kick')
    add('drums', beat / 2, 0.008, 'hat')
    add('bass', 0, 0.056)
    add('melody', 0, 0.054)
    add('voice', beat / 2, 0.064)
    if (i % 2 === 0) add('chords', 0, 0.14)
    t += beat
  }
  events.sort((a, b) => a.t - b.t)
  const origin = events[0].t,
    unit = 0.125
  const old = events.map((e) => ({
    ...e,
    t: e.t + 0.25 * (Math.round((e.t - origin) / unit) * unit + origin - e.t),
  }))
  const error = (list) =>
    (list.reduce((s, e) => s + Math.abs(e.t - e.target), 0) * 1000) /
    list.length
  const raw = error(events),
    baseline = error(old)
  synchronize(events, { grid: 0.9, bpm: 120 })
  console.log('Mean timing error in ms', {
    raw,
    baseline,
    neural: error(events),
  })
  assert.ok(error(events) < baseline * 0.7)
  assert.ok(events.every((e) => e.d > 0 && Math.abs(e.t - e.target) < 0.09))
})
test('neural harmony improves on the previous fixed score for a second set of drills', () => {
  const score = compare()
  console.log('Harmony drills', score)
  assert.ok(score.learned > score.base && score.newClash < score.oldClash)
})
test('the neural groove responds to changes in delivery with the same tempo', () => {
  const testCase = (notes) =>
    textures(
      [
        { t: 0, end: 1, notes },
        { t: 1, end: 2, notes: [{ t: 1, d: 1, v: 0.9 }] },
      ],
      { fx: 'clean', bpm: 120 },
      0,
    )
  const quiet = testCase([{ t: 0, v: 0.57, d: 1 }])
  const loud = testCase(
    [0, 0.25, 0.625, 0.875].map((t) => ({ t, d: 0.125, v: 0.93 })),
  )
  assert.notEqual(quiet[0], loud[0])
  assert.equal(loud[1], 5)
})
test('major and minor triads in all keys pass the browser model', () => {
  for (let r = 0; r < 12; r++)
    for (const third of [3, 4]) {
      const a = Array(24).fill(0)
      for (const k of [0, third, 7]) a[(r + k) % 12] = 1
      a[r + 12] = 0.86
      const p = predict('chroma', a)
      assert.equal(p.indexOf(Math.max(...p)), 2 * r + 4 - third)
    }
})
test('band timing lines up with the beat and avoids overlapped bass notes', () => {
  const d = analyze(mixture(), 44100, 'mix')
  const events = arrange(d, {
    mode: 'mix',
    scale: 'chrom',
    tune: 1,
    bpm: d.bpm,
    grid: 0.9,
  })
  for (const part of ['melody', 'bass', 'chords']) {
    const lane = events.filter((e) => e.part === part)
    assert.ok(
      lane.every((e, i) => !i || lane[i - 1].t + lane[i - 1].d <= e.t + 0.001),
    )
    assert.ok(
      lane.every((e) => Math.abs(e.t - Math.round(e.t * 2) / 2) < 0.015),
      JSON.stringify(lane),
    )
  }
})

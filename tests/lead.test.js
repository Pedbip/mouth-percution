import test from 'node:test'
import assert from 'node:assert/strict'
import { analyze, arrange, hz } from '../docs/dsp.js'
import { revise } from '../docs/review.js'
import { backgroundFilter, phrasing, traceLead } from '../docs/lead.js'
import { mixture } from './fixture.js'

const options = {
  mode: 'mix',
  review: 'production',
  tune: 1,
  grid: 0.9,
  bpm: 120,
  scale: 'chrom',
  key: 0,
}
const play = (data) => revise(arrange(data, options), 120, 'production')

test('production preserves the band and changes no stored transcription', () => {
  const data = analyze(mixture(), 44100, 'mix')
  const old = () => arrange(data, { ...options, review: 'balanced' })
  const before = old()
  const events = play(data)
  assert.deepEqual(
    events.filter((e) => e.part === 'melody').map((e) => e.m),
    [76, 79, 81, 76, 77, 72, 74, 71],
  )
  assert.deepEqual(
    events.filter((e) => e.part === 'bass').map((e) => e.m),
    [36, 33, 41, 43],
  )
  assert.equal(events.filter((e) => e.part === 'chords').length, 4)
  assert.equal(events.filter((e) => e.part === 'drums').length, 24)
  assert.deepEqual(before, old())
  assert.deepEqual(events, play(data))
})

test('one line from low solo to whistle, without a doubled bass or a kit', () => {
  for (const sr of [22050, 48000]) {
    for (const note of [33, 47, 67, 98, 107]) {
      const x = Float32Array.from(
        { length: sr },
        (_, i) =>
          (0.08 + (0.26 * i) / sr) *
          Math.sin((2 * Math.PI * hz(note) * i) / sr),
      )
      const events = play(analyze(x, sr, 'mix'))
      assert.deepEqual(
        events.map((e) => [e.part, e.m]),
        [['melody', note]],
      )
      const shape = events[0].shape
      assert.ok(shape.length > 2 && shape.length <= 24)
      assert.ok(shape.at(-2)[1] > shape[1][1])
      assert.ok(
        shape.every(
          ([t, v, cents]) =>
            t >= 0 && t <= 1 && v > 0 && v <= 1 && Math.abs(cents) < 19,
        ),
      )
    }
  }
})

test('a brief octave overtone loses to a sustained note but a rest resets the path', () => {
  const note = (m, score = 0) => ({ m, v: 0.4, score, confidence: 0.9 })
  const rows = [
    [note(60)],
    [note(72), note(60, -1)],
    [note(60)],
    [],
    [note(72)],
  ]
  const path = traceLead(
    rows.map((choices) => ({ choices, solo: 1 })),
    0.1,
  )
  assert.deepEqual(
    path.frames.map((f) => f.m),
    [60, 60, 60, null, 72],
  )
  assert.ok(path.frames.every((f) => !('parent' in f)))
})

test('ignore a noisy solo attack, keep the entrance and an isolated drum break', () => {
  const frames = Array.from({ length: 150 }, (_, i) => ({
    m: i < 100 ? 53 : null,
    solo: i < 50 && i !== 22 ? 0.87 : 0.08,
  }))
  const keep = backgroundFilter({ frames })
  const drum = { part: 'drums', d: 0.14 }
  assert.equal(keep({ ...drum, t: 0.4 }), false)
  assert.equal(keep({ ...drum, t: 1.3 }), true)
  assert.equal(keep({ ...drum, t: 2.4 }), true)
  assert.equal(keep({ part: 'bass', t: 1.3, d: 0.4, m: 53 }), false)
  assert.equal(keep({ part: 'bass', t: 1.3, d: 0.4, m: 41 }), true)
})

test('a pitch wobble rejoins a held vowel, retaining its original end', () => {
  const frames = Array.from({ length: 50 }, (_, i) => ({
    t: i * 0.02,
    v: 0.4,
    m: 60,
  }))
  const line = [
    { t: 0, d: 0.4, m: 60, v: 0.6 },
    { t: 0.4, d: 0.1, m: 61, v: 0.4 },
    { t: 0.5, d: 0.5, m: 60, v: 0.6 },
  ]
  const output = phrasing(line, { frames })
  assert.equal(output.length, 1)
  assert.equal(output[0].d, 1)
})

test('silence does not create a foreground or an accompaniment', () => {
  assert.deepEqual(play(analyze(new Float32Array(44100), 44100, 'mix')), [])
})

test('separated backing skips the foreground search and keeps its own tracks', () => {
  const data = analyze(mixture(), 44100, 'mix', undefined, { trackLead: false })
  assert.equal(data.performance, undefined)
  const events = play(data)
  assert.equal(new Set(events.map((e) => e.part)).size, 4)
})

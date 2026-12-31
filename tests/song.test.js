import test from 'node:test'
import assert from 'node:assert/strict'
import { composeSong, inferSong } from '../docs/song.js'
import { analyze, hz } from '../docs/dsp.js'
function recording(notes, bpm = 120) {
  const sr = 24000,
    beat = 60 / bpm
  const x = Float32Array.from(
    { length: Math.ceil(notes.length * sr * beat) },
    (_, i) => {
      const t = i / sr,
        pos = t / beat,
        k = Math.floor(pos),
        n = notes[k]
      if (!n || pos - k > 0.83) return 0
      return 0.25 * Math.sin(2 * Math.PI * t * hz(n) + 0.38 * Math.sin(t * 31))
    },
  )
  return analyze(x, sr, 'song')
}
function make(data, variant = 0, fx = 'clean') {
  return composeSong(
    data,
    { ...inferSong(data), mode: 'song', grid: 0.58, tune: 1, fx },
    variant,
  )
}
const sample = [60, 64, 67, 64, 62, 65, 67, 60]
test('song keeps the vocal line, estimates pulse and resolves on its key', () => {
  const data = recording(sample)
  const { events, duration } = make(data)
  assert.ok(Math.abs(inferSong(data).bpm - 120) <= 1)
  assert.deepEqual(
    events.filter((e) => e.part === 'melody').map((e) => e.m),
    sample,
  )
  assert.equal(new Set(events.map((e) => e.part)).size, 4)
  assert.equal(events.filter((e) => e.part === 'chords').at(-1).root, 0)
  assert.ok(duration > data.duration)
  assert.ok(events.every((e) => e.d > 0 && e.t >= 0 && e.t + e.d <= duration))
})
test('accompaniment follows the notes, timing and style', () => {
  const a = recording(sample, 90),
    b = recording(
      sample.map((n) => n + 2),
      90,
    )
  assert.ok(Math.abs(inferSong(a).bpm - 90) <= 1)
  const collect = (r, k) => r.events.filter((e) => e.part === k)
  const first = make(a),
    other = make(a, 1)
  assert.deepEqual(collect(first, 'melody'), collect(other, 'melody'))
  assert.notDeepEqual(collect(first, 'drums'), collect(other, 'drums'))
  assert.notDeepEqual(collect(first, 'bass'), collect(make(b), 'bass'))
  assert.notDeepEqual(
    collect(first, 'chords'),
    collect(make(a, 0, 'chip'), 'chords'),
  )
  const airy = make(a, 0, 'space')
  assert.ok(collect(first, 'drums').length > collect(airy, 'drums').length)
})
test('rests do not start a backing track and long pauses breathe', () => {
  assert.deepEqual(make(recording([0, 0, 0, 0])).events, [])
  const { events } = make(
    recording([0, 0, 60, 64, 67, 60, ...Array(14).fill(0), 62, 60]),
  )
  assert.ok(events[0].t > 0.9)
  assert.ok(!events.some((e) => e.t > 5 && e.t < 8))
})
test('short phrases and all supported styles produce finite audio events', () => {
  for (const notes of [[53], [93, 93], [45, 48, 50]])
    for (const fx of ['clean', 'space', 'echo', 'chip'])
      for (let v = 0; v < 3; v++) {
        const { events, duration } = make(recording(notes), v, fx)
        assert.ok(events.length > 3)
        for (const e of events)
          assert.ok(
            [e.t, e.d, e.v, ...(e.notes || [e.m])].every(Number.isFinite) &&
              e.t < duration,
          )
      }
})
test('a single sustained note gets three distinct accompaniments in every style', () => {
  const phrase = recording([55])
  for (const fx of ['clean', 'space', 'echo', 'chip']) {
    const arrangements = [0, 1, 2].map((v) =>
      JSON.stringify(make(phrase, v, fx).events),
    )
    assert.equal(new Set(arrangements).size, 3)
  }
})

import test from 'node:test'
import assert from 'node:assert/strict'
import { idea, composeIdea, styles } from '../docs/generator.js'

test('original compositions fill the requested time and finish on the tonic', () => {
  for (const style of Object.keys(styles))
    for (const seconds of [15, 30, 127, 600]) {
      const song = idea(4759, seconds, style, ['kal'])
      const { events, sections, duration } = composeIdea(song, song)
      assert.equal(duration, seconds)
      assert.equal(sections.at(-1).section, 'Final')
      assert.ok(
        events.every(
          (e, i) =>
            e.t >= 0 &&
            e.d > 0 &&
            e.t + e.d <= seconds &&
            e.v > 0 &&
            e.v <= 1 &&
            (!i || events[i - 1].t <= e.t),
        ),
      )
      assert.equal(events.findLast((e) => e.part === 'melody').m % 12, song.key)
      const ending = events.findLast((e) => e.part === 'chords')
      assert.ok(ending.t + ending.d >= seconds - (60 / song.bpm) * 1.21)
      if (seconds === 600) {
        assert.ok(sections.length > 20)
        assert.ok(sections.some((s) => s.section === 'Ponte'))
        assert.ok(sections.filter((s) => s.section === 'Refrão').length > 2)
        assert.deepEqual(
          new Set(events.map((e) => e.part)),
          new Set(['melody', 'support', 'bass', 'chords', 'drums']),
        )
      }
    }
})
test('exact BPM on every downbeat even when the duration ends mid-bar', () => {
  const plan = idea(7862, 31, 'pop', ['omni'])
  for (const bpm of [40, 71, 98, 120, 137, 240]) {
    for (const seconds of [15, 31, 79, 600]) {
      const { events, duration, sections } = composeIdea(
        { ...plan, seconds },
        { ...plan, bpm },
      )
      assert.equal(duration, seconds)
      const bars = Math.round((seconds * bpm) / 240)
      const chords = events.filter(
        (e) =>
          e.part === 'chords' &&
          Math.abs((e.t * bpm) / 240 - Math.round((e.t * bpm) / 240)) < 1e-8,
      )
      assert.equal(chords.length, bars)
      chords.forEach((chord, i) =>
        assert.ok(Math.abs(chord.t - (i * 240) / bpm) < 1e-8),
      )
      assert.equal(sections.at(-1).t, chords.at(-1).t)
      assert.ok(
        events.every((e) => e.t >= 0 && e.d > 0 && e.t + e.d <= seconds),
      )
    }
  }
})
test('selection guides style, seed reproduces a song and variations keep its structure', () => {
  const song = idea(432, 74, 'auto', ['kal', 'sea'])
  assert.equal(song.mood, 'brisa')
  assert.equal(idea(432, 74, 'auto', ['chip']).mood, 'chip')
  const a = composeIdea(song, song)
  const b = composeIdea(song, song, 1)
  assert.deepEqual(composeIdea(song, song), a)
  assert.deepEqual(b.sections, a.sections)
  assert.notDeepEqual(
    b.events.filter((e) => e.part === 'melody').map((e) => e.t),
    a.events.filter((e) => e.part === 'melody').map((e) => e.t),
  )
  assert.notDeepEqual(
    composeIdea({ ...song, seed: 999 }, song).events,
    a.events,
  )
})

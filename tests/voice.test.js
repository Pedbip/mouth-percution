import { test } from 'node:test'
import assert from 'node:assert/strict'
import { routeParts } from '../docs/routes.js'
import { analyze, arrange } from '../docs/dsp.js'
import { singing } from './singer.js'

test('Independent vocal pitches and instrumental lead, even with scoops', () => {
  const { signal, voice } = singing(44100)
  const track = analyze(
    signal.map((x, i) => x - voice[i]),
    44100,
    'mix',
  )
  track.voice = analyze(voice, 44100, 'voice')
  const notes = arrange(track, {
    mode: 'mix',
    scale: 'chrom',
    tune: 1,
    grid: 0,
  })
  const line = (part) =>
    notes.filter((e) => e.part === part && e.d > 0.32).map((e) => e.m)
  assert.deepEqual(line('voice'), [54, 57, 59, 56])
  assert.deepEqual(line('melody'), [76, 79, 81, 78])
})
test('Each lane can pin a different pair, with stable order and no duplicates', () => {
  const pool = ['chip', 'pan', 'sty', 'omni'].map((id) => ({ id }))
  const lanes = new Set(['voice', 'melody', 'drums', 'bass', 'chords'])
  const plan = routeParts(pool, lanes, {
    voice: ['omni', 'sty'],
    melody: ['chip', 'pan'],
    bass: ['chip', 'chip'],
    drums: ['bad', 'sty'],
  })
  for (const [key, ids] of Object.entries({
    voice: ['omni', 'sty'],
    melody: ['chip', 'pan'],
    bass: ['chip'],
    drums: ['sty'],
  }))
    assert.deepEqual(
      plan[key].map((l) => l.id),
      ids,
    )
  assert.ok(plan.chords.length)
})

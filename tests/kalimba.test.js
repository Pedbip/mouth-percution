import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, statSync } from 'node:fs'
import models from '../docs/kalimba-maps.js'
import {
  mapTine,
  mappedNotes,
  strokeFor,
  strokes,
  strikeSpec,
  prepareKalimba,
} from '../docs/kalimba.js'

const bank = JSON.parse(readFileSync('docs/catalog.json')).kal
test('each model reaches only its own tines, folding octaves and merging collisions', () => {
  assert.equal(Object.keys(models).length, 57)
  for (const [key, model] of Object.entries(models)) {
    assert.ok(bank[model.voice])
    const available = model.rows.flat()
    for (let m = 21; m <= 108; m++)
      assert.ok(available.includes(mapTine(key, m)))
    for (const m of available) assert.equal(mapTine(key, m), m)
  }
  assert.equal(mapTine('', 56.23), 56.23)
  assert.deepEqual(mappedNotes('c17', [36, 60, 61, 64, 67]), [60, 64, 67])
})
test('every color and stroke has a playable sample at each of four registers', () => {
  const samples = new Set()
  for (const i in bank)
    for (const stroke in strokes)
      for (const m of [48, 60, 72, 84]) {
        const spec = strikeSpec('kal' + i, stroke, m)
        assert.equal(spec.info[1], m)
        assert.ok(statSync('docs/bank/' + spec.key + '.mp3').size > 500)
        samples.add(spec.key)
      }
  assert.equal(samples.size, 264)
})
test('preloading follows the score, preserves manual touches and bounds live loading', async () => {
  const layer = {
    id: 'kal',
    sample: { key: 'kal1' },
    alternate: { key: 'kal2' },
    color: { key: 'kal3' },
    boundary: 0.4,
  }
  const note = { part: 'melody', m: 74, d: 0.24, v: 0.52 }
  const held = { ...note, d: 0.9 }
  const score = [
    note,
    note,
    held,
    { ...note, full: true, v: 0.88 },
    { ...note, raw: true, m: 86 },
  ]
  const load = async (spec) => spec
  const plan = await prepareKalimba(layer, score, load)
  assert.deepEqual([...plan.strikes.keys()].sort(), [
    'kal1-open-72',
    'kal2-wah-72',
    'kal3-nail-72',
  ])
  assert.equal(strokeFor({}, { ...note, part: 'chords' }), 'soft')
  assert.equal(strokeFor({}, { ...note, d: 0.07 }), 'mute')
  assert.equal(strokeFor({}, { ...note, part: 'support', full: true }), 'buzz')
  const live = await prepareKalimba({ ...layer, stroke: 'nail' }, null, load)
  assert.equal(live.strikes.size, 4)
  assert.ok([...live.strikes.keys()].every((k) => k.includes('-nail-')))
})

import test from 'node:test'
import assert from 'node:assert/strict'
import { articulate } from '../docs/otamatone.js'
import { routeParts } from '../docs/routes.js'
import { orchestrate } from '../docs/orchestra.js'
import { readFileSync } from 'node:fs'
const catalog = JSON.parse(readFileSync('docs/catalog.json'))
const layer = (id) => ({ id, bank: catalog[id], hit: id === 'body' })
test('Otamatone learns four gestures and leaves unrelated lanes alone', () => {
  const events = [
    { t: 0, d: 0.09, v: 0.4, m: 60 },
    { t: 0.4, d: 0.3, v: 0.95, m: 60 },
    { t: 0.48, d: 0.2, v: 0.7, m: 44, part: 'bass' },
    { t: 0.71, d: 0.35, v: 0.5, m: 62 },
    { t: 0.75, d: 0.32, v: 0.45, m: 61, part: 'voice' },
    { t: 1.8, d: 1.2, v: 0.6, m: 62 },
  ]
  articulate(events, 100, true)
  assert.deepEqual(
    events.map((e) => e.ota?.gesture),
    [0, 1, undefined, 3, 0, 2],
  )
  assert.equal(events[3].ota.distance, -2)
  articulate(events, 100, false)
  assert.ok(events.every((e) => !e.ota))
})
test('Otamatone takes the lead, respects fixed sounds and delegates chords', () => {
  const roles = new Set(['voice', 'melody', 'chords', 'bass', 'drums'])
  const band = ['omni', 'body', 'ota', 'sty', 'pan'].map(layer)
  const groups = routeParts(band, roles)
  assert.equal(groups.voice[0].id, 'ota')
  assert.equal(groups.melody[0].id, 'pan')
  assert.equal(groups.chords[0].id, 'omni')
  const events = [
    { part: 'voice', m: 82, d: 1.4 },
    { part: 'melody', m: 70, d: 0.22 },
  ]
  const auto = orchestrate(groups, events, 100)
  assert.equal(auto.voice[0].voice.key, 'ota18')
  assert.equal(orchestrate(groups, events, 132).voice[0].voice.key, 'ota14')
  assert.equal(catalog.ota.length, 19)
  for (let i = 0; i < catalog.ota.length; i++) {
    const manual = orchestrate(
      { voice: [{ ...layer('ota'), fixed: true, index: i }] },
      events,
      100,
    )
    assert.equal(manual.voice[0].voice.key, 'ota' + i)
  }
})

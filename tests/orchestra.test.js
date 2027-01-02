import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
import { orchestrate } from '../docs/orchestra.js'
import { routeParts } from '../docs/routes.js'
const catalog = JSON.parse(readFileSync('docs/catalog.json'))
const ids = Object.keys(catalog)
const roles = new Set(['melody', 'bass', 'chords', 'drums'])
const selection = (keys) =>
  keys.map((id) => ({ id, bank: catalog[id], hit: id === 'body' }))
const score = [
  { part: 'melody', m: 76, d: 0.17 },
  { part: 'melody', m: 77, d: 0.9 },
  { part: 'bass', m: 40, d: 0.21 },
  { part: 'chords', notes: [60, 64, 67], d: 1.8 },
  { part: 'drums', kind: 'kick', d: 0.2 },
]
test('each complete family can cover melody, chords, bass and three percussion voices alone', () => {
  for (const id of ids)
    for (const bpm of [85, 135]) {
      const plan = orchestrate(routeParts(selection([id]), roles), score, bpm)
      const samples = [
        plan.melody[0].voice,
        plan.melody[0].sustain,
        plan.bass[0].voice,
        plan.chords[0].voice,
        ...Object.values(plan.drums[0].hits),
      ]
      if (plan.chords[0].sweep) samples.push(plan.chords[0].sweep)
      for (const s of samples) {
        assert.ok(s.key.startsWith(id))
        assert.ok(existsSync('docs/bank/' + s.key + '.mp3'), s.key)
      }
      assert.equal(new Set(samples.map((x) => x.key)).size, samples.length, id)
      if (id === 'body') {
        assert.ok(
          samples.every(
            (s) =>
              s.info[2] &&
              /^body\d+$/.test(s.key) &&
              !s.info[0].startsWith('synth'),
          ),
        )
      } else assert.ok(samples.slice(0, 4).every((s) => !s.info[2]))
    }
})
test('all 2047 possible non-empty family sets stay within the selection and include every chosen instrument', () => {
  for (let mask = 1; mask < 1 << ids.length; mask++) {
    const selected = ids.filter((_, i) => mask & (1 << i))
    const plan = orchestrate(routeParts(selection(selected), roles), score, 110)
    const used = new Set(
      Object.values(plan)
        .flat()
        .map((l) => l.id),
    )
    assert.deepEqual(used, new Set(selected))
    assert.ok(Object.values(plan).every((group) => group.length))
    if (selected.length > 1)
      assert.ok(!plan.melody.some((l) => l.id === 'body'))
  }
})
test('Omnichord adapts to a faster track, includes a separate strum and respects manual pins', () => {
  const routed = routeParts(selection(['omni']), roles)
  const slow = orchestrate(routed, score, 86)
  const fast = orchestrate(routed, score, 138)
  assert.equal(slow.melody[0].voice.label, 'Celesta')
  assert.notEqual(slow.drums[0].hits.kick.key, fast.drums[0].hits.kick.key)
  assert.ok(slow.chords[0].sweep)
  const [omni] = selection(['omni'])
  const pinned = orchestrate(
    routeParts([{ ...omni, fixed: true, index: 4 }], roles),
    score,
    130,
  )
  for (const role of ['melody', 'chords', 'bass'])
    assert.equal(pinned[role][0].voice.key, 'omni4')
  assert.equal(pinned.chords[0].sweep, undefined)
})

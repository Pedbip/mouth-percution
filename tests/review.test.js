import { test } from 'node:test'
import assert from 'node:assert/strict'
import { revise } from '../docs/review.js'
import { orchestrate } from '../docs/orchestra.js'
import profiles from '../docs/profiles.js'
import { readFileSync, existsSync } from 'node:fs'
const catalog = JSON.parse(readFileSync('docs/catalog.json'))

test('review preserves the source, sustained singing and corrects isolated octave flips', () => {
  const line = [60, 72, 60, 63, 65].map((m, i) => ({
    t: i * 0.21,
    part: 'voice',
    m,
    d: 0.2,
    v: 0.57,
  }))
  const source = structuredClone(line)
  const result = revise(line, 95)
  assert.deepEqual(line, source)
  assert.equal(result.length, line.length)
  assert.equal(result[1].m, 60)
  assert.equal(revise(line, 95, 'off'), line)
})
test('a crowded passage is thinned without losing its vocal or erasing the accompaniment', () => {
  const line = [{ part: 'voice', t: 0, d: 2, v: 0.8, m: 67 }]
  for (let i = 0; i < 24; i++)
    line.push({
      t: i * 0.081,
      part: 'melody',
      m: i % 2 ? 55 : 67,
      d: 0.076,
      v: i % 8 ? 0.34 : 0.87,
    })
  const clean = revise(line, 90, 'clean')
  assert.ok(clean.length > 1 && clean.length < line.length)
  assert.equal(clean[0].part, 'voice')
  assert.ok(clean.every((e) => Number.isFinite(e.v) && e.v > 0))
})
test('the adaptive palette only selects measured, compatible sounds in the requested family', () => {
  for (const [id, bank] of Object.entries(catalog)) {
    assert.equal(profiles[id].length, bank.length)
    const layer = { id, bank, index: 0 }
    const events = Array.from({ length: 24 }, (_, i) => ({
      part: 'melody',
      t: i * 0.25,
      m: 60 + (i % 5),
      d: 0.24,
      full: i > 11,
    }))
    const plan = orchestrate({ melody: [layer] }, events, 112).melody[0]
    if (plan.contrast) {
      assert.ok(plan.contrast.key.startsWith(id))
      assert.ok(existsSync('docs/bank/' + plan.contrast.key + '.mp3'))
      assert.ok(!plan.contrast.info[2])
    }
    const fixed = orchestrate(
      { melody: [{ ...layer, fixed: true }] },
      events,
      112,
    ).melody[0]
    assert.ok(!fixed.contrast)
  }
})

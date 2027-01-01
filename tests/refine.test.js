import test from 'node:test'
import assert from 'node:assert/strict'
import { refine } from '../docs/refine.js'
import { voices } from './fixture.js'

const lead = {
  peak: 0.4,
  recovered: [],
  frames: Array.from({ length: 101 }, (_, i) => ({
    t: i * 0.02,
    m: 60,
    v: 0.4,
  })),
}
const sr = 22050
const power = (x) => x.reduce((s, v) => s + v * v, 0)

test('a second vocal line can be extracted without treating lead harmonics as a duet', () => {
  const single = voices(sr, 60)
  assert.deepEqual(refine(single, lead).waves, {})
  const duet = voices(sr, 60, 64)
  const { waves, events } = refine(duet, lead)
  assert.equal(waves.choir.length, duet.length)
  assert.ok(events.some((e) => Math.abs(e.m - 64) < 0.25 && e.d > 1.8))
  const before = Float32Array.from(duet, (v, i) => v - single[i])
  const after = Float32Array.from(before, (v, i) => v - waves.choir[i])
  assert.ok(power(after) < power(before) * 0.22)
})
test('silence and a centered solo do not create spurious instrument or support lanes', () => {
  assert.deepEqual(refine(new Float32Array(sr)).waves, {})
  const single = voices(sr, 60)
  const width = new Uint8Array(Math.ceil(single.length / 512) * 1024)
  assert.deepEqual(refine(single, lead, width).waves, {})
  assert.deepEqual(refine(single, lead, width.fill(100)).waves, {})
})

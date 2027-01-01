import test from 'node:test'
import assert from 'node:assert/strict'
import {
  readSources,
  describeSource,
  followSource,
  textureEvents,
} from '../docs/sources.js'
import { cleanLine } from '../docs/review.js'
import { arrange } from '../docs/dsp.js'
import { singing } from './singer.js'

const rate = 22050
const sine = (f) =>
  Float32Array.from(
    { length: rate * 4 },
    (_, i) => 0.19 * Math.sin((2 * Math.PI * f * i) / rate),
  )
const note = (m, t, d) => ({ m, t, d, v: 0.85, part: 'voice' })

test('Source roles stay independent, including empty drums and a simultaneous lead', () => {
  const silence = new Float32Array(rate * 4)
  const data = readSources(
    {
      vocals: singing(rate).voice,
      drums: silence,
      piano: silence,
      bass: sine(110),
      other: sine(660),
      effects: silence,
    },
    () => {},
  )
  const events = arrange(data, {
    tune: 1,
    key: 0,
    grid: 0.9,
    bpm: 100,
    mode: 'mix',
    scale: 'chrom',
    review: 'production',
    voiceMode: 'notes',
  })
  const line = (part) =>
    events.filter((e) => e.part === part && e.d > 0.32).map((e) => e.m)
  assert.deepEqual(line('voice'), [54, 57, 59, 56])
  assert.deepEqual(line('melody'), [76])
  assert.deepEqual(line('bass'), [45])
  assert.equal(data.drums.length, 0)
  assert.equal(data.hints.effects.level, 0)
  assert.ok(data.hints.bass.low > 0.9)
  assert.ok(describeSource(sine(2400)).bright > data.hints.melody.bright)
})
test('A short octave switch merges into the vowel but a sustained leap survives', () => {
  const out = cleanLine([
    note(55, 0, 0.22),
    note(65, 0.23, 0.49),
    note(53, 0.73, 0.38),
    note(77, 1.2, 0.9),
    note(79, 2.15, 0.56),
  ])
  assert.deepEqual(
    out.map((e) => e.m),
    [55, 53, 77, 79],
  )
  assert.ok(out[1].d > 0.85)
})
test('Soft entrances keep their level while bleed and silent tails do not trigger events', () => {
  const energy = {
    reference: 1,
    values: [
      ...Array(12).fill(0.2),
      ...Array(12).fill(1),
      ...Array(12).fill(0),
    ],
  }
  const out = followSource(
    [note(53, 0, 0.25), note(53, 1.8, 0.25), note(51, 3, 0.1)],
    energy,
  )
  assert.equal(out.length, 2)
  assert.ok(out[0].v < 0.6 * out[1].v)
  assert.equal(
    followSource([note(57, 1.8, 0.4)], energy, {
      voice: { values: energy.values.map((v) => v * 0.008), reference: 0.008 },
    }).length,
    0,
  )
})
test('Residual swells use a nearby real pitch and silence never invents one', () => {
  const floor = { values: new Array(42).fill(0.001), reference: 0.001 }
  const levels = {
    melody: floor,
    drums: floor,
    effects: { ...floor, values: floor.values.slice() },
  }
  const line = [note(52, 0.2, 1)]
  assert.deepEqual(textureEvents(line, levels), [])
  levels.effects.values[9] = 0.1
  const events = textureEvents(line, levels)
  assert.equal(events.length, 1)
  assert.equal(events[0].m, 52)
  assert.deepEqual(textureEvents([], levels), [])
})

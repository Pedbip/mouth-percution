import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { conduct, grade } from '../docs/conductor.js'
import { families, passages, responses, roles } from '../docs/part-features.js'
import tones from '../docs/part-tones.js'
import fundamentals from '../docs/fundamentals.js'
import { routing } from '../docs/panel.js'
import { familyIds } from '../docs/families.js'
import { idea, composeIdea } from '../docs/generator.js'

const catalog = JSON.parse(readFileSync('docs/catalog.json'))
const layers = families.map((id) => ({
  id,
  bank: catalog[id],
  index: 0,
  hit: catalog[id][0][2],
  fx: 'clean',
  bpm: 102,
  learn: true,
}))
const phrase = (part, m, d, n = 8) =>
  Array.from({ length: n }, (_, i) => ({
    part,
    m,
    d,
    t: (d + 0.03) * i,
    v: 0.72,
  }))
const song = [
  ...phrase('melody', 65, 0.16),
  ...phrase('bass', 40, 0.6),
  ...phrase('voice', 69, 0.8),
  ...phrase('chords', 54, 1).map((e) => ({ ...e, notes: [55, 59, 62] })),
  ...phrase('effects', 75, 0.31, 1),
  ...phrase('support', 70, 0.3, 3),
  ...['kick', 'snare', 'hat'].map((kind, i) => ({
    kind,
    part: 'drums',
    m: 60,
    t: i,
    d: 0.15,
    v: 0.7,
  })),
].sort((a, b) => a.t - b.t)
test('all bank samples and all nine neural jobs have valid inputs and bounded outputs', () => {
  const ctx = passages(song, 102)
  assert.deepEqual(new Set(Object.keys(ctx)), new Set(roles))
  assert.equal(Object.keys(tones).length, 1531)
  for (const file of readdirSync('docs/bank').filter((f) =>
    f.endsWith('.mp3'),
  )) {
    const key = file.slice(0, -4)
    assert.equal(tones[key].length, 11)
    const id = key.match(/^[a-z]+/)[0]
    for (const role of roles) {
      const v = grade(role, id, 'space', ctx[role], key)
      assert.equal(v.length, 3)
      assert.ok(v.every((x) => x >= 0 && x <= 1))
    }
  }
})
test('each recognized source is orchestrated independently, including a manual pair', () => {
  const extra = familyIds.flatMap((source, i) =>
    phrase('melody', 54 + i * 3, 0.12 + i * 0.1).map((e) => ({ ...e, source })),
  )
  const plan = conduct(
    layers,
    [...song, ...extra].sort((a, b) => a.t - b.t),
    { acoustic: ['omni', 'kal'] },
  )
  for (const source of familyIds)
    assert.ok(
      plan[source].length &&
        plan[source].every((l) => Number.isFinite(l.score)),
    )
  assert.deepEqual(
    plan.acoustic.map((l) => l.id),
    ['omni', 'kal'],
  )
})
test('generated scores use exactly the selected devices', () => {
  for (const band of [layers, layers.slice(1, 3), ...layers.map((l) => [l])]) {
    const ids = band.map((l) => l.id)
    const draft = idea(248, 60, 'auto', ids)
    const plan = conduct(band, composeIdea(draft, draft).events)
    assert.deepEqual(
      new Set(
        Object.values(plan)
          .flat()
          .map((l) => l.id),
      ),
      new Set(ids),
    )
  }
})
test('each of the eleven families can render the full set of jobs by itself', () => {
  for (const layer of layers) {
    const plan = conduct([layer], song, {}, true)
    for (const key of roles) {
      const [job] = plan[key]
      assert.equal(job.id, layer.id)
      assert.ok(Number.isFinite(job.trim) && Number.isFinite(job.send))
      assert.ok(tones[(job.voice || job.hits[key]).key])
    }
  }
})
test('HandMusic defaults to recorded gestures in every role and never auto-selects surface synths', () => {
  const body = layers.find((l) => l.id === 'body')
  for (const detailed of [true, false]) {
    const jobs = Object.values(conduct([body], song, {}, detailed)).flat()
    for (const part of jobs) {
      const samples = [
        part.voice,
        part.sustain,
        part.sweep,
        part.contrast,
        ...Object.values(part.hits || {}),
      ].filter(Boolean)
      assert.ok(samples.length)
      assert.ok(
        samples.every(
          (s) =>
            /^body\d+$/.test(s.key) && Number(s.key.slice(4)) < 56 && s.info[2],
        ),
      )
    }
  }
  const tuned = conduct([{ ...body, tunedBody: true }], song)
  assert.equal(tuned.bass[0].voice.key, 'body-chest')
  assert.equal(tuned.chords[0].voice.key, 'body-clap')
  const fixed = conduct([{ ...body, fixed: true, index: 76 }], song)
  assert.ok(Object.values(fixed.drums[0].hits).every((s) => s.key === 'body76'))
})
test('the band covers every selected instrument, protecting the low end and respecting fixed pairs', () => {
  const plan = conduct(layers, song, {}, true)
  assert.deepEqual(
    new Set(
      Object.values(plan)
        .flat()
        .map((l) => l.id),
    ),
    new Set(families),
  )
  assert.equal(plan.bass.length, 1)
  assert.equal(plan.kick.length, 1)
  assert.ok(plan.kick[0].send < plan.effects[0].send)
  const selected = layers.map((l) =>
    l.id === 'kal' ? { ...l, index: 9, fixed: true } : l,
  )
  const manual = conduct(
    selected,
    song,
    { voice: ['kal', 'ota'], bass: ['xy', 'sea'], hat: ['omni'] },
    true,
  )
  assert.deepEqual(
    manual.voice.map((l) => l.id),
    ['kal', 'ota'],
  )
  assert.equal(manual.voice[0].voice.key, 'kal9')
  assert.equal(manual.voice[0].sustain, null)
  assert.deepEqual(
    manual.bass.map((l) => l.id),
    ['xy', 'sea'],
  )
  assert.deepEqual(
    manual.hat.map((l) => l.id),
    ['omni'],
  )
})
test('fast plucks and held singing get different timbres, while selecting off restores the old engine', () => {
  const fast = phrase('melody', 70, 0.12),
    slow = phrase('melody', 60, 1.12)
  const subset = layers.filter((l) => ['kal', 'ota'].includes(l.id))
  assert.equal(routing(subset, fast).melody[0].id, 'kal')
  const held = routing(subset, slow).melody[0]
  assert.equal(held.id, 'ota')
  assert.ok(fundamentals[held.voice.key] > 0.7)
  assert.ok(fundamentals[held.voice.key] > fundamentals.ota16)
  assert.equal(
    routing([{ ...held, fixed: true, index: 16 }], slow).melody[0].voice.key,
    'ota16',
  )
  const off = routing(
    subset.map((l) => ({ ...l, learn: false })),
    fast,
  )
  assert.equal(off.melody[0].id, 'ota')
  assert.equal(off.melody[0].send, undefined)
  assert.equal(
    conduct(
      layers,
      song.map((e) => (e.part === 'voice' ? { ...e, raw: true } : e)),
    ).voice,
    undefined,
  )
})
test('FX notes repeat a source pitch inside an actual gap and do not alter the transcription', () => {
  const line = phrase('voice', 65, 0.41, 20).map((e, i) => ({
    ...e,
    t: i,
    m: 58 + (i % 7),
  }))
  const score = [
    ...line,
    { part: 'chords', notes: [60, 64, 67], t: 0, v: 0.7, d: 1 },
  ]
  const saved = structuredClone(score)
  const echo = responses(score, 110)
  assert.ok(echo.length > 0 && echo.length < 5)
  for (const e of echo) {
    const before = line.findLast((n) => n.t < e.t)
    assert.equal(e.m, before.m)
    assert.ok(e.t > before.t + before.d && e.t + e.d < before.t + 1)
    assert.ok(e.v < before.v)
  }
  assert.deepEqual(score, saved)
  assert.deepEqual(responses(song, 110), [])
})

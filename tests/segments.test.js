import test from 'node:test'
import assert from 'node:assert/strict'
import {
  compileRegions,
  interval,
  parseTime,
  timeLabel,
  replaceRegion,
  selectedRegions,
} from '../docs/segments.js'

test('switching the ensemble preserves mutes and never adds an unselected player from a saved section', () => {
  const routes = { melody: ['kal', 'omni'], bass: ['sea'], chords: [] }
  const rows = [{ a: 0, b: 1, routes }]
  assert.deepEqual(selectedRegions(rows, new Set(['kal']))[0].routes, {
    melody: ['kal'],
    chords: [],
  })
  assert.deepEqual(selectedRegions(rows, new Set(['body']))[0].routes, {
    chords: [],
  })
  assert.deepEqual(rows[0].routes.melody, ['kal', 'omni'])
})

test('A–B accepts comma or dot, carries hundredths and clamps to the song', () => {
  assert.equal(parseTime('01:05,15'), 65.15)
  assert.equal(parseTime('65.15'), 65.15)
  assert.equal(timeLabel(59.999), '01:00.00')
  assert.ok(Number.isNaN(parseTime('2:63')))
  assert.ok(Number.isNaN(parseTime('-7')))
  assert.deepEqual(interval(-1, 7, 5), [0, 5])
  assert.deepEqual(interval(4, 4, 5), [4, 4.2])
  assert.deepEqual(interval(0, 1, 0.1), [0, 0.1])
})

test('later sections replace only the selected interval and undo leaves originals intact', () => {
  const one = { a: 2, b: 9, routes: { bass: ['pan'] } }
  const original = [one]
  const next = replaceRegion(original, {
    a: 4,
    b: 7,
    routes: { melody: ['chip', 'kal'] },
  })
  assert.deepEqual(
    next.map((r) => [r.a, r.b]),
    [
      [2, 4],
      [4, 7],
      [7, 9],
    ],
  )
  assert.deepEqual(next[1].routes, { melody: ['chip', 'kal'] })
  assert.deepEqual(replaceRegion(next, { a: 3, b: 8, routes: {} }), [
    { ...one, b: 3 },
    { ...one, a: 8 },
  ])
  assert.deepEqual([one.a, one.b], [2, 9])
})

test('sustains change patches and return, kit hits stay single, separated voices can be replaced', () => {
  const events = [
    { part: 'voice', m: 61, t: 0, d: 9, raw: true },
    { part: 'drums', kind: 'kick', t: 1.9, d: 0.4 },
    { part: 'bass', m: 38, t: 2, d: 3 },
    { part: 'melody', source: 'guitar', m: 64, t: 2, d: 4 },
    { part: 'drums', kind: 'kick', t: 3, d: 0.5 },
    { part: 'drums', kind: 'hat', t: 3, d: 0.2 },
    { part: 'drums', kind: 'kick', t: 5, d: 0.4 },
  ]
  const before = structuredClone(events)
  const { score, groups } = compileRegions(events, [
    {
      a: 2,
      b: 5,
      routes: {
        voice: ['pan', 'omni'],
        bass: [],
        guitar: ['sty'],
        kick: ['chip'],
      },
    },
  ])
  assert.deepEqual(events, before)
  assert.deepEqual(
    score.filter((e) => e.part === 'voice').map((e) => [e.t, e.d, e.raw]),
    [
      [0, 2, true],
      [2, 3, false],
      [5, 4, true],
    ],
  )
  assert.deepEqual(groups.get('local-voice-pan-omni').ids, ['pan', 'omni'])
  assert.equal(groups.get('local-guitar-sty').events[0].d, 3)
  assert.equal(score.filter((e) => e.kind === 'kick').length, 3)
  assert.equal(groups.get('local-kick-chip').events.length, 1)
  assert.equal(score.find((e) => e.kind === 'hat').track, undefined)
  assert.ok(!score.some((e) => e.part === 'bass'))
})

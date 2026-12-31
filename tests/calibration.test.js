import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { chordEvidence, chooseChords } from '../docs/band.js'
import { balanceChords } from '../docs/sync.js'
import { chordPriors } from '../docs/arranger.js'
import { analyze, arrange } from '../docs/dsp.js'
import { mixture } from './fixture.js'

test('the reference split is by complete work, before timbre and key changes', () => {
  const songs = JSON.parse(readFileSync('tools/repertoire.json'))
  assert.equal(new Set(songs.map((row) => row[1])).size, 149)
  assert.equal(new Set(songs.map((row) => row[3])).size, 149)
  assert.deepEqual(
    ['train', 'validation', 'test'].map(
      (split) => songs.filter((s) => s[0] === split).length,
    ),
    [100, 19, 30],
  )
})
test('chord evidence rotates with the music and silence stays empty', () => {
  const reference = Array.from({ length: 48 }, (_, i) => ((i * 29) % 43) / 43)
  const original = chordEvidence(reference)
  for (let step = 1; step < 12; step++) {
    const shifted = reference.map(
      (_, i) => reference[i - (i % 12) + (((i % 12) + 12 - step) % 12)],
    )
    const results = chordEvidence(shifted)
    for (let k = 0; k < 24; k++)
      assert.equal(results[(k + 2 * step) % 24], original[k])
  }
  const blank = chordEvidence(Array(48).fill(0))
  assert.deepEqual(chooseChords([blank, blank, blank], 0.6), [])
})
test('a passing hint of harmony needs support before it becomes a chord', () => {
  const row = (p) => [p, ...Array(23).fill(0)]
  const isolated = [0, 0, 0.56, 0.56, 0, 0].map(row)
  assert.equal(chooseChords(isolated, 1.2).length, 0)
  const clear = [0, 0, 0.98, 0.98, 0, 0].map(row)
  assert.equal(chooseChords(clear, 1.2).length, 1)
})
test('off restores the initial estimate, with all review modes sharing one analysis', () => {
  const data = analyze(mixture(), 44100, 'mix')
  const opts = {
    mode: 'mix',
    tune: 1,
    grid: 0,
    bpm: 120,
    key: 0,
    scale: 'chrom',
  }
  const original = structuredClone(data.chords)
  for (const review of ['balanced', 'clean', 'faithful']) {
    const chosen = arrange(data, { ...opts, review }).filter(
      (e) => e.part === 'chords',
    )
    assert.deepEqual(
      chosen.map((e) => e.root),
      [0, 9, 5, 7],
    )
  }
  const noEvidence = { ...data, harmony: { balanced: [] } }
  assert.equal(
    arrange(noEvidence, opts).filter((e) => e.part === 'chords').length,
    0,
  )
  assert.equal(
    arrange(noEvidence, { ...opts, review: 'off' }).filter(
      (e) => e.part === 'chords',
    ).length,
    original.length,
  )
  assert.deepEqual(data.chords, original)
})
test('inversions preserve each triad and take sustained notes after the onset into account', () => {
  const chords = [{ t: 0, d: 2, notes: [60, 64, 67] }]
  const bass = [{ t: 0, d: 2, v: 1, m: 40 }]
  const lead = [
    { t: 0, d: 0.08, v: 0.65, m: 78 },
    { t: 0.09, d: 1.89, v: 1, m: 61 },
  ]
  balanceChords(chords, lead, bass)
  const notes = chords[0].notes
  assert.deepEqual(
    notes.map((m) => m % 12).sort((a, b) => a - b),
    [0, 4, 7],
  )
  assert.ok(notes.every((m) => Math.abs(m - 61) > 1))
})
test('stepwise singing calls on the songbook, broken chords keep the previous model', () => {
  const get = (notes) =>
    chordPriors(
      notes.map((m, t) => ({
        t,
        end: t + 1,
        notes: [{ t, m, d: 0.9, v: 0.7 }],
      })),
      { key: 0, scale: 'major' },
    )
  const smooth = get([60, 62, 64, 65, 67, 69])
  assert.ok(smooth[2].weight > 0.8)
  for (const b of get([60, 64, 67, 60, 64, 67])) assert.equal(b.weight, 0)
})

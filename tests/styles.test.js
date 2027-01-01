import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { idea, composeIdea } from '../docs/generator.js'
import { scenes, chipBacking } from '../docs/scoring.js'
import { player } from '../docs/style-player.js'
import { conduct } from '../docs/conductor.js'
import profile from '../docs/reference-weights.js'
import weights from '../docs/style-weights.js'
import balances from '../docs/style-mix.js'

const catalog = JSON.parse(readFileSync('docs/catalog.json'))
const names = Object.keys(scenes)
const band = (scene, ids) =>
  ids.map((id) => ({
    id,
    bank: catalog[id],
    index: id === 'chip' ? 454 : 0,
    scene,
    fx: 'chip',
    bpm: 121,
    learn: true,
    hit: false,
  }))

test('each 8-bit scene has a distinct rhythm, respects the three pitched lines, and resolves', () => {
  const textures = new Set()
  for (const scene of names) {
    const plan = idea(18703, 78, 'chip', ['chip'], 'chip', scene)
    assert.equal(plan.scene, scene)
    const piece = composeIdea(plan, plan)
    const lanes = {}
    for (const e of piece.events) {
      const key = e.part === 'support' ? 'chords' : e.part
      const prev = lanes[key]
      if (prev && !e.kind)
        assert.ok(e.t >= prev.t + prev.d - 0.00001, scene + ' ' + key)
      lanes[key] = e
      if (e.notes) assert.equal(e.notes.length, 1)
      if (e.part === 'support')
        assert.ok(
          !piece.events.some(
            (m) => m.part === 'melody' && m.t < e.t + e.d && e.t < m.t + m.d,
          ),
        )
    }
    assert.ok(piece.events.some((e) => e.part === 'support'))
    assert.equal(lanes.melody.m % 12, plan.key)
    textures.add(
      piece.events
        .filter((e) => e.part === 'melody')
        .slice(0, 16)
        .map((e) => Math.round(e.t * 100))
        .join(','),
    )
    assert.deepEqual(composeIdea(plan, plan), piece)
    const alt = composeIdea(plan, plan, 1)
    assert.deepEqual(alt.sections, piece.sections)
    assert.notDeepEqual(alt.events, piece.events)
  }
  assert.equal(textures.size, names.length)
})

test('automatic orchestration preserves the selected devices, manual patch and pulse timbre', () => {
  for (const scene of names) {
    const o = idea(1642, 58, 'chip', ['chip'], 'chip', scene)
    const { events } = composeIdea(o, o)
    const [solo] = band(scene, ['chip'])
    const mix = conduct([solo], events)
    assert.equal(mix.melody[0].id, 'chip')
    assert.ok(!mix.melody[0].sustain && !mix.melody[0].contrast)
    const pinned = conduct([{ ...solo, fixed: true, index: 471 }], events)
    assert.equal(pinned.melody[0].voice.key, 'chip471')
    const trio = ['sty', 'omni', 'chip']
    assert.deepEqual(
      new Set(
        Object.values(conduct(band(scene, trio), events))
          .flat()
          .map((l) => l.id),
      ),
      new Set(trio),
    )
  }
})

test('handpan leaves space for the prior hit and keeps its ringing tail until the next strike', () => {
  assert.equal(idea(54, 40, 'auto', ['pan']).mood, 'handpan')
  const o = idea(57439, 100, 'handpan', ['pan'])
  const { events } = composeIdea(o, o)
  assert.ok(events.some((e) => e.d > 0.55 && e.bloom))
  assert.ok(
    events.filter((e) => e.part === 'drums').length < events.length * 0.11,
  )
  const strikes = new Map()
  for (const e of events) {
    if (e.kind) continue
    const k = e.m ?? e.notes[0]
    assert.ok(e.t >= (strikes.get(k) ?? 0))
    strikes.set(k, e.t + e.d)
  }
})

test('a recorded vocal and its bass are unchanged by chip chord playback', () => {
  const voice = { part: 'voice', t: 0, m: 68.1, v: 0.83, d: 1.3 }
  const bass = { part: 'bass', t: 0, m: 37, d: 1, v: 0.72 }
  const chord = { part: 'chords', notes: [56, 60, 64], d: 2, t: 0.2, v: 0.75 }
  const events = [voice, bass, chord],
    before = structuredClone(events)
  const result = chipBacking(events, 123)
  assert.deepEqual(events, before)
  assert.deepEqual(result.slice(0, 2), [voice, bass])
  const notes = result.filter((e) => e.broken)
  assert.ok(notes.length >= 3)
  assert.ok(
    notes.every(
      (e) =>
        e.notes.length === 1 &&
        chord.notes.includes(e.notes[0]) &&
        e.t + e.d <= 2.2,
    ),
  )
})

test('model inputs match the exercise dimensions and aggregate profiles', () => {
  assert.deepEqual(
    weights.styles,
    Object.keys(JSON.parse(readFileSync('tools/style_patterns.json'))),
  )
  assert.equal(weights.note[0].length, 36)
  assert.equal(weights.rhythm[0].length, 43)
  for (const style of weights.styles) {
    const net = player(style, 110)
    for (const part of ['melody', 'bass', 'chords', 'kick', 'snare', 'hat']) {
      const row = net.rhythm(part, 6, 2, 0.9, 0.5, true, false, false, 0.1)
      assert.ok(row.p >= 0 && row.p <= 1 && row.v > 0 && row.v <= 1)
    }
  }
  for (const family of [profile.chip, profile.pan]) {
    assert.equal(family.length, 4)
    assert.ok(Math.abs(family.reduce((s, p) => s + p.weight, 0) - 1) < 0.001)
    assert.ok(family.every((p) => Object.values(p).every(Number.isFinite)))
  }
  for (const key of [...names, 'handpan']) assert.equal(balances[key].length, 8)
})

test('texture changes have full, normalized coverage and keep the beat during long songs', () => {
  for (const kind of ['chip', 'pan']) {
    assert.equal(profile.changes[kind].length, 4)
    for (const row of profile.changes[kind]) {
      assert.equal(row.length, 4)
      assert.ok(row.every((p) => p > 0 && p < 1))
      assert.ok(Math.abs(row.reduce((s, p) => s + p, 0) - 1) < 0.00001)
    }
  }
  for (const scene of ['soft', 'handpan']) {
    const mood = scene === 'soft' ? 'chip' : scene
    const o = idea(984532, 600, mood, [], null, scene)
    const timing = { ...o, bpm: 119 }
    const { events, sections, duration } = composeIdea(o, timing)
    const alt = composeIdea(o, timing, 1)
    assert.equal(duration, 600)
    assert.deepEqual(alt.sections, sections)
    assert.ok(
      sections.every(
        (s) =>
          Math.abs((s.t * 119) / 240 - Math.round((s.t * 119) / 240)) < 0.00001,
      ),
    )
    assert.ok(events.every((e) => e.t >= 0 && e.t + e.d <= 600))
    const lows = events.filter((e) => e.part === 'bass')
    for (let i = 0; i < Math.round((600 * 119) / 240); i++)
      assert.ok(lows.some((e) => Math.abs(e.t - (i * 240) / 119) < 0.00001))
  }
})

// Reproducible whole-score audit. These are structural checks, not listener ratings.
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { idea, composeIdea } from '../docs/generator.js'
import { scenes } from '../docs/scoring.js'
const report = {}
const count = +(process.argv[2] ?? 120)
assert.ok(Number.isInteger(count) && count > 0)
mkdirSync('.tmp/chip25', { recursive: true })
const sum = (x) => x.reduce((s, n) => s + n, 0)
const avg = (x) => Math.round((sum(x) * 1000) / x.length) / 1000
for (const scene of [
  ...Object.keys(scenes),
  'handpan',
  'brisa',
  'space',
  'dance',
  'pop',
]) {
  const chip = Object.hasOwn(scenes, scene)
  const jumps = [],
    repeats = [],
    pace = [],
    unique = new Set(),
    contours = new Set(),
    ratios = [],
    total = []
  let middleConflicts = 0,
    rests = 0,
    collisions = 0,
    replies = 0
  for (let n = 0; n < count; n++) {
    const seed = Math.imul(0x9e3779b1, n + 1) >>> 0
    const seconds = [15, 31, 65, 129, 60, 43, 91, 30, 75, 60][n % 10]
    const plan = idea(seed, seconds, chip ? 'chip' : scene, [], null, scene)
    const bpm = n % 10 === 0 ? 40 : n % 10 === 1 ? 240 : plan.bpm
    const { events, duration } = composeIdea(plan, { ...plan, bpm }, n % 3)
    assert.equal(duration, seconds)
    const keys = new Set(['melody', 'bass', 'chords'])
    let end = 0,
      mid = -1
    for (const e of events) {
      assert.ok(
        e.t >= 0 &&
          e.d > 0.02 &&
          e.t + e.d <= seconds + 0.0001 &&
          e.v > 0 &&
          e.v <= 1,
        JSON.stringify([scene, n, e]),
      )
      assert.ok(
        (e.notes || [e.m]).every(
          (m) => m >= 24 && m <= 96 && Number.isInteger(m),
        ),
      )
      keys.delete(e.part)
      if (chip && ['support', 'chords'].includes(e.part)) {
        if (e.t < mid - 0.0001) middleConflicts++
        mid = e.t + e.d
      }
      if (e.t - end > Math.max(2.5, 210 / bpm)) rests++
      end = Math.max(end, e.t + e.d)
    }
    assert.deepEqual([...keys], [], scene + ' ' + n)
    const lead = events.filter((e) => e.part === 'melody')
    const first = lead
      .slice(0, 12)
      .map((e) => [e.m, Math.round(e.t * 100)])
      .flat()
      .join(',')
    unique.add(first)
    contours.add(
      lead
        .slice(0, 12)
        .map((e) => e.m - lead[0].m)
        .join(','),
    )
    const steps = lead.slice(1).map((e, i) => Math.abs(e.m - lead[i].m))
    jumps.push(steps.filter((k) => k > 9).length / Math.max(1, steps.length))
    repeats.push(
      steps.filter((k) => k === 0).length / Math.max(1, steps.length),
    )
    pace.push(lead.length / seconds)
    total.push(events.length)
    let until = 0,
      audible = 0
    for (const e of lead) {
      audible += Math.max(0, e.t + e.d - Math.max(e.t, until))
      until = Math.max(until, e.t + e.d)
    }
    ratios.push(audible / seconds)
    const support = events.filter((e) => e.part === 'support')
    collisions += support.filter((e) =>
      lead.some((a) => a.t < e.t + e.d && a.t + a.d > e.t + 0.001),
    ).length
    replies += support.length
  }
  report[scene] = {
    scores: count,
    distinct_openings: unique.size,
    distinct_contours: contours.size,
    events: sum(total),
    large_jumps: avg(jumps),
    same_note: avg(repeats),
    notes_per_second: avg(pace),
    lead_duty: avg(ratios),
    support_notes: replies,
    support_under_lead: collisions,
    middle_conflicts: chip ? middleConflicts : null,
    extended_rests: rests,
  }
  if (chip) {
    assert.equal(middleConflicts, 0, scene)
    assert.equal(collisions, 0, scene)
  }
  console.log(scene, JSON.stringify(report[scene]))
}
writeFileSync(
  '.tmp/chip25/structure.json',
  JSON.stringify(report, null, 2) + '\n',
)

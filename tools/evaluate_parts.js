// Paired comparison on exactly the same notes. No generated FX on either side.
import { readFileSync, writeFileSync } from 'node:fs'
import { routeParts } from '../docs/routes.js'
import { orchestrate } from '../docs/orchestra.js'
import { conduct } from '../docs/conductor.js'
import { passages, styles } from '../docs/part-features.js'
import { strikeSpec, strokeFor } from '../docs/kalimba.js'
const base = '.tmp/parts/'
const read = (file) => JSON.parse(readFileSync(file))
const bank = read('docs/catalog.json')
const groups = [
  ['clean', Object.keys(bank)],
  ['clean', ['pan', 'omni', 'sea', 'body']],
  ['chip', ['chip', 'sty', 'omni']],
  ['space', ['kal', 'sea', 'omni', 'body']],
  ['echo', ['xy', 'air', 'live', 'ota']],
  ['clean', ['ota', 'kal']],
  ['clean', ['kal']],
]
const comparisons = []
for (const [split, id] of read(base + 'tracks.json')) {
  if (split !== 'test') continue
  const { bpm, events } = read(base + id + '.json')
  const context = passages(events, bpm)
  const parts = new Set(events.map((e) => e.part))
  for (const [fx, ids] of groups) {
    const layers = ids.map((id) => ({
      id,
      bpm,
      bank: bank[id],
      hit: bank[id][0][2],
      fx,
      index: 0,
    }))
    const old = orchestrate(routeParts(layers, parts), events, bpm)
    const neural = conduct(layers, events)
    const indices = styles.indexOf(fx)
    for (const [version, plan] of [old, neural].entries()) {
      for (const e of events) {
        const key = e.kind || e.part
        const line = plan[e.part]
        for (const l of line) {
          const base =
            (e.full && (!e.kind || e.kind === 'hat') && l.contrast) ||
            l.hits?.[e.kind] ||
            (l.sustain && e.d >= l.boundary ? l.sustain : l.voice)
          const patch =
            l.id === 'kal' && !e.kind
              ? strikeSpec(base.key, strokeFor(l, e), e.m ?? e.notes[0]).key
              : base.key
          comparisons.push([
            id,
            version,
            key,
            indices,
            context[key],
            l.id,
            patch,
            1 / line.length,
          ])
        }
      }
    }
  }
}
writeFileSync(base + 'comparisons.json', JSON.stringify(comparisons))
console.log(comparisons.length, 'event/device evaluations')

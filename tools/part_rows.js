import { readFileSync, writeFileSync } from 'node:fs'
import { passages, responses } from '../docs/part-features.js'
const base = '.tmp/parts/'
const rows = []
for (const [split, id] of JSON.parse(readFileSync(base + 'tracks.json'))) {
  const { events, bpm } = JSON.parse(readFileSync(base + id + '.json'))
  const complete = events
    .concat(responses(events, bpm))
    .sort((a, b) => a.t - b.t)
  for (const start of [-1, 0, 8, 16, 24]) {
    const excerpt =
      start === -1
        ? complete
        : complete.filter((e) => e.t >= start && e.t < start + 8)
    const parts = passages(excerpt, bpm)
    for (const [key, values] of Object.entries(parts))
      rows.push([split, id, key.replace(/Short|Long/g, ''), values])
  }
}
writeFileSync(base + 'rows.json', JSON.stringify(rows))
console.log(rows.length, 'passages')

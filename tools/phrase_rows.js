import { readFileSync, writeFileSync } from 'node:fs'
import { neighborhood } from '../docs/phrase.js'
const dir = '.tmp/calibration/'
const rows = { train: [], validation: [], test: [] }
const n = Number(process.argv[2] || 1)
for (let k = 0; k < n; k++) {
  for (const { line, split } of JSON.parse(
    readFileSync(dir + 'phrase-' + k + '.json'),
  )) {
    for (const [i, e] of line.entries()) {
      if (e.expected == null) continue
      const { input, folded } = neighborhood(line, i)
      const label =
        Math.abs(e.m - e.expected) < 0.5
          ? 0
          : Math.abs(folded - e.expected) < 0.5
            ? 2
            : 1
      rows[split].push(...input, label)
    }
  }
}
for (const [name, list] of Object.entries(rows))
  writeFileSync(dir + 'phrases-' + name + '.f32', new Float32Array(list))

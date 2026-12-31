import { readFileSync, writeFileSync } from 'node:fs'
import { estimateKey } from '../docs/dsp.js'
import { chordFeatures } from '../docs/arranger.js'
const dir = '.tmp/calibration/'
const items = JSON.parse(readFileSync(dir + 'references.json'))
// Match key estimation from a sung line. Do not expose the accompaniment or
// score key signature as inputs when the app only has the user's voice.
export function phrases(item) {
  const notes = item.voice.map(([t, d, m]) => ({
    t: t * 0.5,
    d: d * 0.5,
    m,
    v: 0.75,
  }))
  const o = estimateKey(notes.map((e) => ({ ...e, v: e.d ** 2 })))
  if (!o) return []
  const minor = o.scale === 'minor'
  const steps = minor ? [0, 2, 3, 5, 7, 8, 10] : [0, 2, 4, 5, 7, 9, 11]
  const codes = steps.map((x, i) => {
    if ((steps[(i + 4) % 7] + 12 - x) % 12 !== 7) return -1
    const third = (steps[(i + 2) % 7] + 12 - x) % 12
    return ((x + o.key) % 12) * 2 + 4 - third
  })
  return item.blocks.map(([span, labels]) => {
    const blocks = labels.map((label, i) => {
      const t = notes[0].t + i * span * 0.5,
        end = t + span * 0.5
      return { t, end, notes: notes.filter((e) => e.t < end && e.t + e.d > t) }
    })
    return {
      o,
      blocks,
      truth: labels.map((c, i) =>
        c < 0 || !blocks[i].notes.length ? -1 : codes.indexOf(c),
      ),
    }
  })
}
if (process.argv[1]?.endsWith('examples.js')) {
  const rows = []
  for (const item of items) {
    if (item.split === 'test') continue
    for (const { o, blocks, truth } of phrases(item)) {
      const x = chordFeatures(blocks, o)
      truth.forEach((d, i) => {
        if (d >= 0) rows.push([item.split, x[i], d])
      })
    }
  }
  console.log('phrase windows', rows.length)
  writeFileSync(dir + 'lead.json', JSON.stringify(rows))
}

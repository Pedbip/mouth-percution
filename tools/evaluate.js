import { readFileSync, writeFileSync } from 'node:fs'
import { chordEvidence, chooseChords, chordThreshold } from '../docs/band.js'
import { songWeight } from '../docs/arranger.js'
import { harmonize } from '../docs/song.js'
import { phrases } from './examples.js'
const dir = '.tmp/calibration/'
const split = process.argv.includes('--final') ? 'test' : 'validation'
const songs = JSON.parse(readFileSync(dir + 'references.json')).filter(
  (s) => s.split === split,
)
const evidence = []
const melodies = []
for (const song of songs) {
  const files = JSON.parse(readFileSync(dir + song.id + '.json'))
  song.clips.forEach((truth, i) =>
    evidence.push({
      truth,
      baseline: files[i].baseline,
      windows: files[i].features.map(chordEvidence),
    }),
  )
  melodies.push(...phrases(song))
}
function recognize(threshold) {
  let correct = 0,
    wrong = 0,
    total = 0,
    falseAlarm = 0,
    solo = 0,
    ambiguous = 0,
    extra = 0,
    changes = 0
  for (const { truth, baseline, windows } of evidence) {
    const track =
      threshold === null ? baseline : chooseChords(windows, 24, threshold)
    changes += track.length
    for (const [i, y] of truth.entries()) {
      const t = i * 0.2 + 0.1
      const e = track.find((e) => e.t <= t && e.t + e.d > t)
      if (y === -1) {
        ambiguous++
        if (e) extra++
        continue
      }
      if (y === 24) {
        solo++
        if (e) falseAlarm++
        continue
      }
      total++
      if (e && e.root * 2 + 4 - e.third === y) correct++
      else if (e) wrong++
    }
  }
  return {
    threshold,
    total,
    correct,
    wrong,
    solo,
    falseAlarm,
    ambiguous,
    extra,
    changes,
  }
}
function sing(blend) {
  let correct = 0,
    total = 0,
    clash = 0,
    all = 0
  for (const { blocks, o, truth } of melodies) {
    harmonize(blocks, o, 0, true, blend)
    for (const [i, b] of blocks.entries()) {
      if (truth[i] >= 0) {
        total++
        if (b.chord.degree === truth[i]) correct++
      }
      if (b.notes.length) {
        all++
        const pc = b.notes[0].m % 12
        if (
          !b.chord.tones.includes(pc) &&
          b.chord.tones.some((n) => [1, 11].includes((n - pc + 12) % 12))
        )
          clash++
      }
    }
  }
  return { blend, correct, total, clash, all }
}
const final = split === 'test'
const report = {
  split,
  works: songs.length,
  clips: evidence.length,
  audio: (final
    ? [null, chordThreshold]
    : [null, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9]
  ).map(recognize),
  melody: (final
    ? [0, songWeight]
    : [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1]
  ).map(sing),
}
console.table(report.audio)
console.table(report.melody)
writeFileSync(dir + split + '.json', JSON.stringify(report, null, 2) + '\n')

if (final)
  writeFileSync(
    'tools/calibration.json',
    JSON.stringify(
      {
        fitting: JSON.parse(readFileSync(dir + 'fit.json')),
        evaluation: report,
      },
      null,
      2,
    ) + '\n',
  )

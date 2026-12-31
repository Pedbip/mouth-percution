// Out-of-generator evaluation. Short original harmony drills, all 12 keys,
// moving attacks, passing tones, uneven dynamics and pitch errors.
import { harmonize } from '../docs/song.js'
const exercises = [
  ['major', [0, 3, 2, 5, 1, 4, 5, 3, 0]],
  ['major', [2, 3, 4, 5, 0, 1, 4, 0]],
  ['major', [0, 5, 4, 1, 3, 5, 4, 0]],
  ['major', [1, 2, 3, 5, 0, 0, 1, 4, 0]],
  ['minor', [0, 2, 3, 6, 5, 4, 3, 0]],
  ['minor', [5, 3, 0, 4, 2, 6, 4, 0]],
  ['minor', [0, 4, 5, 6, 3, 0, 5, 4]],
  ['minor', [0, 6, 2, 4, 0, 3, 6, 5, 0]],
]
export function compare() {
  let seed = 94003
  const rnd = () =>
    (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
  let total = 0,
    base = 0,
    learned = 0,
    oldClash = 0,
    newClash = 0
  for (const [scale, degrees] of exercises) {
    const steps =
      scale === 'major' ? [0, 2, 4, 5, 7, 9, 11] : [0, 2, 3, 5, 7, 8, 10]
    for (let key = 0; key < 12; key++)
      for (let run = 0; run < 20; run++) {
        let last = -1
        const blocks = degrees.map((d, i) => {
          const count = 1 + Math.floor(rnd() * 3),
            notes = []
          for (let j = 0; j < count; j++) {
            let member = Math.floor(rnd() * 3)
            if (last === member) member = (member + 1) % 3
            last = member
            const passing = j > 0 && rnd() < 0.25
            const degree = (d + member * 2 + (passing ? 1 : 0)) % 7
            notes.push({
              t: i + j / count,
              d: (passing ? 0.48 : 0.92) / count,
              m: 55 + key + 5 + steps[degree] + (rnd() - 0.5) * 1.16,
              v: 0.5 + rnd() * 0.5,
            })
          }
          return { t: i, end: i + 1, notes }
        })
        const match = (ml) => {
          harmonize(blocks, { scale, key }, 0, ml)
          let correct = 0,
            clashes = 0
          for (const [i, b] of blocks.entries()) {
            if (b.chord.degree === degrees[i]) correct++
            const m = Math.round(b.notes[0].m)
            if (
              !b.chord.tones.includes(m % 12) &&
              b.chord.tones.some((t) => [1, 11].includes((m - t) % 12))
            )
              clashes++
          }
          if (ml) newClash += clashes
          else oldClash += clashes
          return correct
        }
        total += blocks.length
        base += match(false)
        learned += match(true)
      }
  }
  return { total, base, learned, oldClash, newClash }
}
if (process.argv[1]?.endsWith('benchmark.js')) console.log(compare())

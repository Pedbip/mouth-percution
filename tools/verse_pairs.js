// Run after verse_sources.py. Only numeric descriptors reach the optimizer.
import { readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { pairFeatures, verseShape } from '../docs/verse-features.js'
const path = '.tmp/verse/'
const works = JSON.parse(readFileSync(path + 'lines.json'))
let seed = 20270102
const rand = () =>
  (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
const sample = (a) => a[Math.floor(rand() * a.length)]
const data = { train: [], validation: [], test: [] }
const testSources = []
const stats = {},
  seen = new Set()
const indices = (a) => Array.from(a.keys())
const split = (id) => {
  // Keep translations of the same chapter in the same split.
  const x = createHash('sha256').update(id).digest()[0]
  return x < 40 ? 'test' : x < 76 ? 'validation' : 'train'
}
const totals = {}
for (const [lang] of works) totals[lang] = (totals[lang] || 0) + 1
for (const [lang, id, , lines] of works) {
  const ancient = /^(PSA|SNG)\d+$/.test(id)
  const group = !ancient && totals[lang] < 5 ? 'train' : split(id)
  const verses = lines
    .map((line) =>
      line
        .trim()
        .replace(/\p{N}+/gu, '')
        .normalize('NFC'),
    )
    .filter((x) => x.length >= 3 && x.length <= 180 && !/[\\<>=]/u.test(x))
    .map(verseShape)
    .filter((x) => x.text.length > 2)
  const key = verses.map((x) => x.text).join(' ')
  if (verses.length < 3 || seen.has(key)) continue
  seen.add(key)
  const order = indices(verses).slice(0, -1),
    pairs = []
  while (order.length && pairs.length < (ancient ? 6 : 48)) {
    const i = order.splice(Math.floor(rand() * order.length), 1)[0]
    const a = verses[i],
      b = verses[i + 1]
    if (a.text === b.text) continue
    const others = verses.filter(
      (x, k) => Math.abs(i - k) > 1 && a.text !== x.text && b.text !== x.text,
    )
    if (!others.length) continue
    let negative = sample(others)
    let before = a
    // Some misses reflect a breath in the wrong place, others an unrelated line.
    if (rand() < 0.42 && a.words.length > 2 && b.words.length > 2) {
      const w = a.words.concat(b.words)
      const k =
        a.words.length +
        (rand() > 0.5 ? 1 : -1) *
          Math.ceil(
            rand() * Math.min(3, Math.min(a.words.length, b.words.length) - 1),
          )
      before = verseShape(w.slice(0, k).join(' ') + (a.stop ? '.' : ''))
      negative = verseShape(w.slice(k).join(' ') + (b.stop ? '.' : ''))
    }
    pairs.push([pairFeatures(a, b), 1], [pairFeatures(before, negative), 0])
  }
  if (!pairs.length) continue
  data[group].push(pairs)
  if (group === 'test') testSources.push(ancient ? 'ancient' : 'songs')
  const entry = (stats[lang] ??= {
    train: 0,
    validation: 0,
    test: 0,
    songs: 0,
    chapters: 0,
  })
  entry[group] += pairs.length / 2
  entry[ancient ? 'chapters' : 'songs']++
}
console.table(stats)
writeFileSync(path + 'test-sources.json', JSON.stringify(testSources))
writeFileSync(path + 'pair-examples.json', JSON.stringify(data))
writeFileSync(path + 'stats.json', JSON.stringify(stats, null, 2))

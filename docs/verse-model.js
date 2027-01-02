import pairs from './verse-pairs.js?v=2100'
import prosody from './verse-prosody.js?v=2100'
import { pairFeatures, verseShape } from './verse-features.js?v=2100'

// Same row-major layout, tanh and softmax as tools/learn_verses.py.
// Average probabilities, not logits, across song-level bootstrap models.
function classify(models, features) {
  const total = new Float64Array(models[0][3].length)
  for (const [w, b, u, c] of models) {
    const logits = c.slice()
    for (let j = 0; j < b.length; j++) {
      let z = b[j]
      for (let i = 0; i < features.length; i++)
        z += features[i] * w[i * b.length + j]
      const h = Math.tanh(z)
      for (let i = 0; i < c.length; i++) logits[i] += h * u[j * c.length + i]
    }
    const max = Math.max(...logits)
    let sum = 0
    for (let i = 0; i < c.length; i++) {
      logits[i] = Math.exp(logits[i] - max)
      sum += logits[i]
    }
    for (let i = 0; i < c.length; i++)
      total[i] += logits[i] / (models.length * sum)
  }
  return total
}

// Only original phrases from the app's themed vocabulary are cached.
// Custom lyrics never enter the generator's candidate search.
const phrases = new Map(),
  scores = new Map()
function original(line) {
  if (!phrases.has(line)) phrases.set(line, verseShape(line))
  return phrases.get(line)
}
export function phraseAffinity(left, right) {
  const key = left + '\n' + right
  if (!scores.has(key))
    scores.set(
      key,
      classify(pairs, pairFeatures(original(left), original(right)))[1],
    )
  return scores.get(key)
}
export function gradeDraft(lines, seconds) {
  let total = 0
  const budget = Math.max(4, 2.8 * (seconds / lines.length - 0.56))
  for (let i = 0; i < lines.length; i++) {
    const extra = Math.max(0, original(lines[i]).load - budget)
    total -= 0.034 * extra ** 2
    if (i % 2)
      total += Math.log(Math.max(0.001, phraseAffinity(lines[i - 1], lines[i])))
  }
  return total / lines.length
}

// Approximate the written syllable shape with phonemes at inference. This
// avoids assuming that whitespace or a Latin spelling marks every syllable.
export function syllableShape(symbols, nuclei, i) {
  const q = nuclei[i],
    next = nuclei[i + 1]
  const start = symbols.lastIndexOf(' ', q.phone) + 1
  const space = symbols.indexOf(' ', q.phone)
  const end = space < 0 ? symbols.length : space
  const left = q.word ? start : Math.ceil((nuclei[i - 1].phone + q.phone) / 2)
  const right = !next || next.word ? end : Math.ceil((next.phone + q.phone) / 2)
  const part = symbols
    .slice(left, right)
    .replace(/[ˈˌː]/gu, '')
    .replace(/[^\p{L}]/gu, '')
  const vowel = symbols[q.phone]
  return [
    Number(q.word),
    Math.min(1, part.length / 5),
    Number(/[aeiouyɑɐɒæɔəɚɛɜɨɪɯøœʊʌɤAIOQWYᵻ]$/.test(part)),
    Number(/[aouɑɐɒɔʊʌɤIOQW]/.test(vowel)),
  ]
}
export function durationChances(syllables, j, accent) {
  const last = syllables.length - 1
  const f = [
    Number(!j),
    Number(j === last),
    j / Math.max(last, 1),
    Math.min(1, (last + 1) / 16),
    Number(accent >= 1),
    Number(accent >= 0.5),
  ]
  for (let a = j - 2; a <= j + 2; a++)
    f.push(...(syllables[a]?.shape ?? [0, 0, 0, 0]))
  return classify(prosody, f)
}

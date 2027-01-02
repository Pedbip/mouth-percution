// The classifiers see structure only. No word IDs, token dictionary or text corpus.
const units =
  /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]|[\p{L}\p{M}]+/gu
const vowels = /[aeiouyœæаеиоуыэюяєиіїαεηιουω]+/gu
const letters = /[\p{L}\p{M}]/u
const dense =
  /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u
export function verseShape(line) {
  const plain = line.toLowerCase().normalize('NFC')
  const parts = plain.match(units) || []
  const words = parts.flatMap((s) => (dense.test(s) ? [...s] : [s]))
  const text = words.join('').normalize('NFD').replace(/\p{M}/gu, '')
  const sounds = text.match(vowels) || []
  return {
    words,
    // A rough vocal load only, never used for timing synthesis. Timing is
    // computed from the actual phonemes once the singer has the final words.
    load: dense.test(plain)
      ? words.length
      : sounds.length || Math.max(words.length, text.length / 3),
    text,
    sounds,
    stop: !letters.test(line.trim().at(-1)),
  }
}
function shared(a, b) {
  const set = new Set(b)
  return a.filter((x) => set.has(x)).length / Math.max(1, a.length)
}
const diff = (a, b) => Math.abs(a - b) / Math.max(1, a, b)
const same = (a, b) => Number(!!a && a === b)
export function pairFeatures(a, b) {
  return [
    diff(a.words.length, b.words.length),
    diff(a.load, b.load),
    diff(a.text.length, b.text.length),
    diff(a.words[0]?.length || 0, b.words[0]?.length || 0),
    diff(a.words.at(-1)?.length || 0, b.words.at(-1)?.length || 0),
    same(a.sounds.at(-1), b.sounds.at(-1)),
    same(a.sounds.at(-2), b.sounds.at(-2)),
    same(a.words[0], b.words[0]),
    same(a.words.at(-1), b.words.at(-1)),
    same(a.words.at(-1), b.words[0]),
    same(a.text[0], b.text[0]),
    same(a.text.at(-1), b.text.at(-1)),
    same(a.text.slice(-2), b.text.slice(-2)),
    same(a.text.slice(-3), b.text.slice(-3)),
    shared(a.words, b.words),
    shared(b.words, a.words),
    shared([...a.text], [...b.text]),
    shared([...b.text], [...a.text]),
    Number(a.stop),
    Number(b.stop),
  ]
}

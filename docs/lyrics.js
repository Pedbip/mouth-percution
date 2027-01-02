import { gradeDraft } from './verse-model.js?v=2100'
import { texts } from './lyric-lines.js'

export const baseLanguage = (lang) => lang.split('-')[0]
export function lyricLanguage(lang) {
  const base = baseLanguage(lang)
  return texts[base] ? base : null
}
export const topics = ['Voltar pra casa', 'Dançar a dois', 'Recomeçar']
const choose = (pool, rng) => pool[Math.floor(pool.length * rng())]
// One pair at a time. Leave space for breaths, replies and an ending.
// Clamp the density at the extremes so fast tracks remain singable.
export function lyricCount(seconds, bpm = 100) {
  if (seconds < 10) return seconds < 4 ? 1 : 2
  const pulse = 60 / Math.max(40, Math.min(240, bpm))
  const line = Math.min(5.9, Math.max(3.55, 4.45 * (pulse / 0.6) ** 0.39))
  const space = seconds - Math.min(seconds * 0.085, pulse * 8)
  const pairs = Math.round(space / line / 2)
  return Math.min(120, Math.max(4, pairs * 2))
}
export function writeLyrics(options) {
  if (!lyricLanguage(options.lang)) return ''
  // Search complete drafts so neither rhymes nor line length can split
  // clauses or swap a chorus for an unrelated topic. No user text is scored.
  let seed = options.seed >>> 0,
    best,
    high = -Infinity
  const seen = new Set()
  for (let trial = 0; trial < 9; trial++) {
    const candidate = draft({ ...options, seed })
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    if (seen.has(candidate)) continue
    seen.add(candidate)
    const fit = gradeDraft(candidate.split('\n'), options.seconds)
    // Retain variety among equally singable verses.
    const cost = fit + 0.047 * (seed / 4294967296)
    if (cost > high) {
      best = candidate
      high = cost
    }
  }
  return best
}
function draft({ lang, topic, seed, seconds, bpm }) {
  const code = lyricLanguage(lang)
  if (!code) return ''
  let state = seed >>> 0
  const rng = () =>
    (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296
  const bank = texts[code][topic].split('|').map((s) => s.split('/'))
  const count = lyricCount(seconds, bpm)
  const first = bank.map((group) => choose(group, rng))
  const linePair = (a, b) => [first[a], first[b]]
  const chorus = linePair(4, 5)
  if (count <= 2) return chorus.slice(0, count).join('\n')
  if (count === 4)
    return [
      ...choose([linePair(0, 2), linePair(1, 3), linePair(0, 3)], rng),
      ...chorus,
    ].join('\n')
  const result = [...linePair(0, 1), ...linePair(2, 3), ...chorus]
  const previous = first.slice()
  function variation(i) {
    const other = bank[i].filter((x) => x !== previous[i])
    return (previous[i] = choose(other.length ? other : bank[i], rng))
  }
  // Introduce new images in the verses. Keep the hook recognizable.
  let order = [],
    turn = 0
  while (result.length < count - 2) {
    if (turn % 3 === 2) {
      result.push(...chorus)
      turn++
      continue
    }
    if (!order.length) {
      order = Array.from(
        { length: Math.floor((bank.length - 8) / 2) },
        (_, i) => 8 + i * 2,
      )
      for (let i = order.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1))
        ;[order[i], order[j]] = [order[j], order[i]]
      }
    }
    const extra = order.pop()
    const pair = extra ?? (turn % 3 === 0 ? 0 : 2)
    if (pair >= 8 || bank[0].length > 1)
      result.push(variation(pair), variation(pair + 1))
    else {
      const [a, b] = choose(
        pair === 0
          ? [
              [0, 2],
              [1, 3],
              [0, 1],
            ]
          : [
              [2, 3],
              [1, 2],
              [0, 3],
            ],
        rng,
      )
      result.push(...linePair(a, b))
    }
    turn++
  }
  if (result.length < count) result.push(...linePair(6, 7))
  return result.join('\n')
}
const scripts = {
  ar: /\p{Script=Arabic}/u,
  fa: /\p{Script=Arabic}/u,
  ur: /\p{Script=Arabic}/u,
  ko: /\p{Script=Hangul}/u,
  cmn: /\p{Script=Han}/u,
  yue: /\p{Script=Han}/u,
  ja: /[\p{Script=Hiragana}\p{Script=Katakana}]/u,
  ru: /\p{Script=Cyrillic}/u,
  hi: /\p{Script=Devanagari}/u,
  el: /\p{Script=Greek}/u,
  he: /\p{Script=Hebrew}/u,
}
const latin = /\p{Script=Latin}/u
export function validateLyrics(text, lang, seconds) {
  const lines = text
    .normalize('NFC')
    .split(/\r?\n/)
    .map((s) => s.trim().replace(/\s+/gu, ' '))
    .filter(Boolean)
  const language = baseLanguage(lang)
  const script = scripts[language] || (lyricLanguage(lang) ? latin : null)
  if (!lines.length) throw Error('Escreva uma letra ou peça uma ao Aprendiz.')
  if (lines.length > 120 || text.length > 9600)
    throw Error('Use até 120 versos e 9.600 caracteres.')
  if (lines.length * 1.5 > seconds)
    throw Error('Há versos demais. Aumente a duração ou encurte a letra.')
  const unique = new Set()
  for (const [i, line] of lines.entries()) {
    const fail = (message) => {
      throw Error('Verso ' + (i + 1) + ' · ' + message)
    }
    if (line.length > 105) fail('divida em versos mais curtos.')
    const words = line.toLowerCase().match(/[\p{L}\p{M}]+/gu) || []
    const letters = words.join('')
    if (
      !letters ||
      /[^\p{L}\p{M}\p{Zs}.,!?;:…'’—¿¡。，、。「」！？؟،।\-]/u.test(line)
    )
      fail('use palavras e pontuação. Escreva os números por extenso.')
    if (language === 'ja' && /\p{Script=Han}/u.test(line))
      fail('escreva em hiragana ou katakana para evitar leituras erradas.')
    if (script && !script.test(letters)) fail('confira o idioma escolhido.')
    if (
      /(\p{L})\1{4,}|(.{2,4})\2{4,}/u.test(letters) ||
      words.some((w, j) => j > 1 && w === words[j - 1] && w === words[j - 2])
    )
      fail('evite repetições sem sentido.')
    if (script === latin) {
      const plain = letters.normalize('NFD').replace(/\p{M}/gu, '')
      if (
        !/[aeiouyœæ]/i.test(plain) ||
        /[bcdfghjklmnpqrstvwxz]{8}/i.test(plain) ||
        /qwerty|asdf|zxcv|loremipsum|blahblah/i.test(plain)
      )
        fail('não reconheci palavras cantáveis.')
    }
    if (i >= 2 && line === lines[i - 1] && line === lines[i - 2])
      fail('varie o texto antes de repetir o refrão.')
    unique.add(letters)
  }
  if (lines.length > 1 && unique.size === 1)
    throw Error('Escreva pelo menos dois versos diferentes.')
  return lines
}

export function singingScore(events) {
  const eligible = events.filter(
    (e) =>
      !e.raw &&
      !e.off &&
      !e.audioOnly &&
      !e.kind &&
      e.d > 0.04 &&
      (Number.isFinite(e.m) || e.notes?.length),
  )
  const line =
    ['voice', 'melody', 'support', 'chords', 'bass']
      .map((key) => eligible.filter((e) => (e.part ?? 'melody') === key))
      .find((notes) => notes.length > 1) || eligible
  return line
    .map((e) => ({ t: e.t, d: e.d, m: e.m ?? e.notes.at(-1), v: e.v ?? 0.62 }))
    .sort((a, b) => a.t - b.t)
}

export { placeLines } from './vocal-plan.js?v=2100'

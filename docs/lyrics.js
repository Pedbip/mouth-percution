import { texts } from './lyric-lines.js'

export const baseLanguage = (lang) => lang.split('-')[0]
export function lyricLanguage(lang) {
  const base = baseLanguage(lang)
  return texts[base] ? base : null
}
export const topics = ['Voltar pra casa', 'Dançar a dois', 'Recomeçar']
const choose = (pool, rng) => pool[Math.floor(pool.length * rng())]
const plans = {
  short: [
    [0, 2, 4, 5],
    [1, 3, 4, 5],
    [4, 5, 6, 7],
    [0, 3, 4, 5],
  ],
  middle: [
    [0, 1, 2, 3, 4, 5],
    [0, 1, 4, 5, 6, 7],
    [0, 2, 4, 5, 6, 7],
  ],
  full: [
    [0, 1, 2, 3, 4, 5, 6, 7, 4, 5],
    [0, 1, 4, 5, 2, 3, 4, 5, 6, 7],
    [4, 5, 0, 1, 2, 3, 4, 5, 6, 7],
  ],
}
export function writeLyrics({ lang, topic, seed, seconds }) {
  const code = lyricLanguage(lang)
  if (!code) return ''
  let state = seed >>> 0
  const rng = () =>
    (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296
  const bank = texts[code][topic].split('|').map((s) => s.split('/'))
  const lines = bank.map((alternatives) => choose(alternatives, rng))
  if (seconds < 10) return lines.slice(4, seconds < 4 ? 5 : 6).join('\n')
  const order = choose(
    seconds < 22 ? plans.short : seconds < 36 ? plans.middle : plans.full,
    rng,
  ).slice()
  if (seconds >= 55 && bank[0].length > 1) {
    const another = [0, 1, 2, 3].map((i) =>
      choose(
        bank[i].filter((s) => s !== lines[i]),
        rng,
      ),
    )
    lines.push(...another)
    order.splice(0, order.length, 0, 1, 2, 3, 4, 5, 8, 9, 10, 11, 4, 5, 6, 7)
  }
  return order.map((i) => lines[i]).join('\n')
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
  if (lines.length > 80 || text.length > 4200)
    throw Error('Use até 80 versos e 4.200 caracteres.')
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

export function placeLines(score, lines, seconds, bpm, gender, repeat) {
  if (!score.length)
    throw Error(
      'Preciso de uma faixa com notas para cantar. Escolha uma música com melodia.',
    )
  const beat = 60 / bpm
  const start = Math.min(
    seconds * 0.095,
    Math.max(0.15, score[0].t, seconds > 24 ? beat * 2 : beat * 0.5),
  )
  const available = seconds - start - 0.28
  const natural = lines.reduce((s, x) => s + x.frames, 0) / 40
  if (available < natural * 0.79)
    throw Error(
      'Falta espaço para cantar com clareza. Use menos palavras ou uma duração maior.',
    )
  const cycles = repeat
    ? Math.min(
        3,
        Math.max(1, Math.floor(available / Math.max(18, natural * 1.8))),
      )
    : 1
  const gap = available / cycles
  const setDuration = Math.min(
    gap,
    Math.max(natural * 1.85, lines.length * 3.7),
  )
  const out = []
  const center = gender === 'female' ? 63 : 52
  const register =
    12 *
    Math.round(
      (center - score.reduce((sum, e) => sum + e.m, 0) / score.length) / 12,
    )
  function pitch(m) {
    m += register
    while (m > center + 11) m -= 12
    while (m < center - 10) m += 12
    return m
  }
  for (let cycle = 0; cycle < cycles; cycle++) {
    const origin = start + cycle * gap
    const total = lines.reduce((s, x) => s + Math.max(32, x.frames) ** 0.72, 0)
    let until = origin
    for (const [index, line] of lines.entries()) {
      const space = (setDuration * Math.max(32, line.frames) ** 0.72) / total
      const end = until + space
      const t = Math.max(
        start,
        Math.min(
          until + 0.12,
          Math.max(until - 0.12, Math.round(until / beat) * beat),
        ),
      )
      until = end
      const d = Math.min(
        5.5,
        Math.max(0.48, end - t - Math.min(0.18, space * 0.06)),
        line.frames * 0.025,
      )
      if (d < line.frames * 0.016)
        throw Error(
          'O verso ' +
            (index + 1) +
            ' está longo demais para esta melodia. Divida a frase ou aumente a duração.',
        )
      let notes = score.filter((e) => e.t < t + d && e.t + e.d > t)
      if (!notes.length)
        notes = [
          score.reduce((a, b) =>
            Math.abs(a.t - t) < Math.abs(b.t - t) ? a : b,
          ),
        ]
      notes = notes.map((e) => ({
        ...e,
        t: Math.max(0, e.t - t),
        m: pitch(e.m),
      }))
      notes[0].t = 0
      out.push({ t, index, frames: Math.round(d * 40), notes })
    }
  }
  return out
}

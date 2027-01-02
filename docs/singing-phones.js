// The map belongs to the acoustic singer. Kokoro's tokenizer only provides
// the positions of vowels and stresses. No speech waveform is retimed here.
const base = {
  ɡ: 'g',
  ɛ: 'eh',
  ʃ: 'sh',
  ʧ: 'ch',
  ʤ: 'dj',
  ɾ: 'r',
  ɲ: 'nh',
  ʎ: 'lh',
  j: 'y',
  ɪ: 'i',
  ʊ: 'u',
  ɔ: 'oh',
  ɐ: 'a',
  ə: 'a',
  ŋ: 'n',
}
const phones = {
  pt: {
    ...base,
    ɐ: 'ax',
    ə: 'ax',
    ʒ: 'j',
    r: 'h',
    x: 'h',
    ɹ: 'rh',
    ɨ: 'i0',
    ŋ: 'ng',
  },
  en: {
    ...base,
    h: 'hh',
    ɑ: 'aa',
    ɒ: 'aa',
    ɔ: 'ao',
    ə: 'ax',
    ɐ: 'ah',
    ʌ: 'ah',
    ɚ: 'er',
    ɜ: 'er',
    æ: 'ae',
    ʊ: 'uh',
    ɪ: 'ih',
    ᵻ: 'ih',
    i: 'iy',
    u: 'uw',
    a: 'aa',
    e: 'eh',
    o: 'ao',
    A: 'ey',
    I: 'ay',
    Q: 'ow',
    O: 'ow',
    W: 'aw',
    Y: 'oy',
    ɹ: 'r',
    ɾ: 'dx',
    ŋ: 'ng',
    ʤ: 'jh',
    θ: 'th',
    ð: 'dh',
    ʒ: 'zh',
  },
  es: {
    ...base,
    ɛ: 'e',
    ɔ: 'o',
    β: 'B',
    ð: 'D',
    ɣ: 'G',
    ʝ: 'y',
    θ: 'T',
    ɲ: 'nJ',
    r: 'rr',
    ʒ: 'zh',
  },
  it: {
    ...base,
    ɔ: 'o',
    ɲ: 'gn',
    ʎ: 'gl',
    ʒ: 'j',
    ʤ: 'j',
    ʣ: 'dz',
    ʦ: 'ts',
    r: 'rr',
    j: 'Y',
  },
}
export function acousticLanguage(lang, gender, preview) {
  const code = lang.split('-')[0]
  return !preview && gender === 'female' && Object.hasOwn(phones, code)
    ? code
    : null
}

const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x))
const fps = 44100 / 512
const frame = (t) => Math.round(t * fps)
const nasal = {
  a: 'an',
  ax: 'an',
  e: 'en',
  i: 'in',
  o: 'on',
  u: 'un',
  oh: 'on',
  eh: 'en',
}
function vowel(symbols, at, code) {
  const c = symbols[at]
  const phone = phones[code][c] ?? c
  if (code === 'pt' && symbols[at + 1] === '̃') return nasal[phone] ?? phone
  return phone
}
function link(symbols, code) {
  const path = []
  const text = symbols.replace(/tʃ/g, 'ʧ').replace(/dʒ/g, 'ʤ')
  for (const c of text) {
    if (!/\p{L}/u.test(c) || 'ˈˌː'.includes(c)) continue
    if (c === 'ŋ' && code === 'pt' && text.includes('̃')) continue
    const x =
      code === 'pt' && c === 'r' && path.length ? 'r' : (phones[code][c] ?? c)
    let token = x
    if (code === 'pt' && /[ʊɪ]/.test(c)) token = c === 'ʊ' ? 'u' : 'i'
    else if (/[ʊu]/.test(c)) token = 'w'
    else if (/[ɪi]/.test(c)) token = code === 'it' ? 'Y' : 'y'
    const ticks = /^(sh|zh|ch|s|z|f|h|th|x|v|k|t|p|u|i)$/.test(token)
      ? 8
      : token === 'r'
        ? 4
        : 6
    path.push({ token, ticks })
  }
  return path
}
// Keep at least one frame per consonant. Scale the whole cluster if a fast
// syllable leaves less space, without moving the next vowel off its note.
function fit(path, limit) {
  const desired = path.reduce((sum, p) => sum + p.ticks, 0)
  const budget = Math.min(limit, desired)
  let left = budget
  if (path.length > budget)
    throw Error(
      'Muitas consoantes na mesma nota. Encurte o verso ou use a prévia rápida.',
    )
  return path.map(({ token, ticks }, i) => {
    const n =
      i === path.length - 1
        ? left
        : clamp(
            Math.round((ticks * budget) / desired),
            1,
            left - (path.length - i - 1),
          )
    left -= n
    return { token, ticks: n }
  })
}
function count(a) {
  return a.reduce((s, p) => s + p.ticks, 0)
}
export function voicePlan(line, slot, code, bank) {
  const { symbols, nuclei } = line
  const { notes } = slot
  const ids = [],
    languages = [],
    durations = []
  const add = (key, ticks) => {
    if (!ticks) return
    const shared = key === 'SP' || key === 'AP' || key === 'hh'
    const id = bank.tokens[shared ? key : code + '/' + key]
    if (!id)
      throw Error(
        'Pronúncia indisponível para “' + key + '”. Tente a prévia rápida.',
      )
    ids.push(id)
    languages.push(shared ? 0 : bank.languages[code])
    durations.push(ticks)
  }
  const head = Math.min(frame(0.27), Math.floor(slot.t * fps))
  const first = fit(link(symbols.slice(1, nuclei[0].phone), code), head - 4)
  // Leave time for a short inhalation after an intermittent phrase break.
  const inhale = slot.index % 3 === 1 && head - count(first) >= 14
  add('SP', inhale ? 3 : head - count(first))
  if (inhale) add('AP', head - count(first) - 3)
  for (const x of first) add(x.token, x.ticks)
  const end = head + frame(slot.until - slot.t)
  const starts = notes.map((n) => head + frame(n.t - slot.t))
  const marks = []
  for (const [i, q] of nuclei.entries()) {
    const width = (starts[i + 1] ?? end) - starts[i]
    const bridge = link(
      symbols.slice(q.phone + 1, nuclei[i + 1]?.phone ?? -2),
      code,
    )
    const tail = fit(
      bridge,
      Math.min(width - 2, Math.max(bridge.length, Math.round(width * 0.57))),
    )
    add(vowel(symbols, q.phone, code), width - count(tail))
    for (const x of tail) add(x.token, x.ticks)
    // Begin moving toward the next pitch during the consonant, before
    // the next vowel. A glide within a word stays on the current note.
    marks.push(
      starts[i] -
        (i ? Math.min(4, Math.floor((starts[i] - starts[i - 1]) * 0.24)) : 0),
    )
  }
  const post = 16
  add('SP', post)
  const frames = end + post
  const noteDur = marks.map((m, i) => (marks[i + 1] ?? end) - m)
  const pitches = notes.map((n) => n.m)
  const grid = new Float32Array(frames)
  let j = 0
  for (let k = 0; k < frames; k++) {
    while (j + 1 < marks.length && k >= marks[j + 1]) j++
    grid[k] = pitches[j]
  }
  const headSamples = Math.round((head * 512 * 24000) / 44100)
  return {
    ids,
    languages,
    durations,
    frames,
    grid,
    breathEnd: inhale
      ? Math.round(((head - count(first)) * 512 * 24000) / 44100)
      : 0,
    noteMidi: [pitches[0], ...pitches, pitches.at(-1)],
    noteDur: [marks[0], ...noteDur, post],
    length: Math.round((slot.until - slot.t) * 24000) + headSamples,
    t: slot.t - headSamples / 24000,
  }
}

function smoothCurve(grid, width) {
  const half = Math.ceil(width * 3)
  const kernel = Array.from({ length: half * 2 + 1 }, (_, i) =>
    Math.exp(-0.5 * ((i - half) / width) ** 2),
  )
  const sum = kernel.reduce((s, x) => s + x, 0)
  return grid.map(
    (_, i) =>
      kernel.reduce(
        (s, x, k) => s + x * grid[clamp(i + k - half, 0, grid.length - 1)],
        0,
      ) / sum,
  )
}
export function shapePitch(grid, generated, tuning) {
  const width =
    { off: 3.1, natural: 2.75, soft: 2, hyperpop: 0.68 }[tuning] ?? 2.75
  const amount =
    { off: 1, natural: 0.82, soft: 0.46, hyperpop: 0.11 }[tuning] ?? 0.82
  const guide = smoothCurve(grid, width)
  if (!generated) return guide
  return guide.map((m, i) => {
    const diff = generated[i] - m
    const limit = Math.abs(guide[i] - grid[i]) > 0.12 ? 2.4 : 1.4
    return m + clamp(diff, -limit, limit) * amount
  })
}

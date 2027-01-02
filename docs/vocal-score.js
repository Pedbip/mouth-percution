// Musical control between Kokoro's phonetic encoder and its neural vocoder.
// One 25 ms articulation frame corresponds to two pitch and energy frames.
const clamp = (x, a, b) => Math.max(a, Math.min(b, x))
const vowel = /[aeiouyɑɐɒæɔəɚɛɜɨɪɯøœʊʌɤAIOQWYᵻ]/
export function tempoCurve(s, room) {
  const speed = clamp((s.length * 0.062) / room, 0.83, 1.3)
  return Float32Array.from(s, (c, i) => {
    if (vowel.test(c)) return speed * (/[ˈˌ]/.test(s[i - 1]) ? 0.61 : 0.78)
    if (c === ' ' || c === '$' || c === '.') return 0.92
    return Math.max(1, speed)
  })
}
export function phoneticLine(ipa, lang, vocab) {
  if (!ipa || /\([a-z-]+\)/i.test(ipa))
    throw Error('há uma palavra que muda de idioma. Tente outra grafia.')
  let phones = ipa
    .trim()
    .normalize('NFD')
    .replaceAll('_', '')
    .replace(/\s+/g, ' ')
    .replace(/[0-9^\-\u0300-\u0302\u0304-\u036fˤ]/gu, '')
    .replace(/ɫ/g, 'l')
    .replace(/ʏ/g, 'y')
    .replace(/ɭ/g, 'l')
    .replace(/ɵ/g, 'ø')
    .replace(/ʑ/g, 'ʒ')
    .replace(/ħ/g, 'h')
    .replace(/ʕ/g, 'ʔ')
    .replace(/ʍ/g, 'w')
    .replace(/ɦ/g, 'h')
    .replace(/ɳ/g, 'n')
  if (lang.startsWith('en'))
    phones = phones
      .replace(/eɪ/g, 'A')
      .replace(/aɪ/g, 'I')
      .replace(/ɔɪ/g, 'Y')
      .replace(/oʊ/g, 'O')
      .replace(/əʊ/g, 'Q')
      .replace(/aʊ/g, 'W')
      .replace(/tʃ/g, 'ʧ')
      .replace(/dʒ/g, 'ʤ')
  if (lang.startsWith('pt')) phones = phones.replace(/æ/g, 'ɐ')
  const good = [...phones].filter((c) => Object.hasOwn(vocab, c)).join('')
  if (good.length < phones.length * 0.88 || !vowel.test(good))
    throw Error('pronúncia incerta. Verifique a grafia e o idioma.')
  if (good.length > 155) throw Error('divida este verso em dois.')
  return '$' + good.replace(/[.,;:!?]+$/, '') + '.$'
}
export function describeLine(symbols, lengths, energy) {
  const bounds = [0]
  for (const n of lengths) bounds.push(bounds.at(-1) + Number(n))
  const first = energy.findIndex((x) => x > -4)
  const last = energy.findLastIndex((x) => x > -4)
  if (first < 0 || last <= first)
    throw Error('pronúncia vazia. Revise o texto.')
  const start = 0
  const stop = bounds.at(-1)
  const nuclei = []
  for (let i = 0; i < symbols.length; i++) {
    if (!vowel.test(symbols[i])) continue
    if (vowel.test(symbols[i - 1]) && nuclei.length) continue
    const a = clamp(bounds[i], start, stop - 1)
    if (nuclei.length && a <= nuclei.at(-1).a) continue
    nuclei.push({
      a,
      b: Math.min(stop, bounds[i + 1]),
      strong: /[ˈˌ]/.test(symbols[i - 1]),
    })
  }
  if (!nuclei.length) throw Error('não encontrei vogais claras.')
  return { start, stop, nuclei, frames: stop - start }
}
function stretch(line, frames, notes) {
  const { nuclei, start, stop } = line
  const lengths = Array.from({ length: stop - start }, () => 0.04)
  // Let stressed vowels carry extra beats. Keep stops and sibilants brief.
  for (const { a, b, strong } of nuclei)
    for (let j = a; j < b; j++)
      lengths[j - start] =
        (strong ? 1.45 : 1) *
        (0.55 + Math.sin((Math.PI * (j - a + 0.5)) / (b - a)))
  const total = lengths.reduce((s, v) => s + v, 0)
  const map = [0]
  for (const v of lengths)
    map.push(
      map.at(-1) +
        (frames > lengths.length
          ? 1 + ((frames - lengths.length) * v) / total
          : frames / lengths.length),
    )
  // Pull syllable attacks towards note onsets without reversing phonemes.
  let offset = 0
  for (const { a, b, strong } of nuclei) {
    const aim = map[a - start]
    const hit = notes.reduce(
      (best, e) =>
        Math.abs(e.t * 40 - aim) < Math.abs(best - aim) ? e.t * 40 : best,
      Infinity,
    )
    if (Math.abs(hit - aim) > (strong ? 3 : 1.5) || a === start || b >= stop)
      continue
    const shift = clamp(
      hit - aim,
      -(aim - map[offset]) * 0.12,
      (map[b - start] - aim) * 0.17,
    )
    for (let j = offset + 1; j < a - start; j++)
      map[j] += (shift * (j - offset)) / (a - start - offset)
    for (let j = a - start; j < b - start; j++)
      map[j] += (shift * (b - start - j)) / (b - a)
    offset = b - start
  }
  const indexes = []
  let k = 0
  for (let j = 0; j < frames; j++) {
    while (k < map.length - 2 && map[k + 1] < j + 0.5) k++
    indexes.push(start + k + (j + 0.5 - map[k]) / (map[k + 1] - map[k]) - 0.5)
  }
  return indexes
}
export function conductVoice(line, slot, gender) {
  const { notes, frames } = slot
  const indexes =
    frames === line.frames
      ? Array.from({ length: frames }, (_, i) => i)
      : stretch(line, frames, notes)
  const f0 = new Float32Array(frames * 2),
    energy = new Float32Array(frames * 2)
  const art = new Float32Array(512 * frames)
  const span = line.pitch.length / 2
  const voiceFloor = gender === 'female' ? 94 : 60
  let current = 0
  for (let j = 0; j < frames; j++) {
    const src = clamp(indexes[j], 0, span - 1)
    const left = Math.floor(src),
      right = Math.min(span - 1, left + 1),
      blend = src - left
    for (let c = 0; c < 512; c++) {
      const p = c * span
      art[c * frames + j] =
        line.articulation[p + left] * (1 - blend) +
        line.articulation[p + right] * blend
    }
    for (let h = 0; h < 2; h++) {
      const k = 2 * j + h,
        t = k / 80
      while (current + 1 < notes.length && notes[current + 1].t <= t) current++
      const note = notes[current],
        age = t - note.t
      const before = notes[current - 1]
      const last = notes[current + 1]?.t ?? frames / 40
      const bend = before
        ? clamp(before.m - note.m, -4, 4) * Math.exp(-age * 53)
        : -0.42 * Math.exp(-t * 17)
      const vibrato =
        clamp((age - 0.17) * 4, 0, 1) * 0.13 * Math.sin(t * 2 * Math.PI * 5.25)
      const release = 0.24 * clamp(1 - (last - t) / 0.07, 0, 1)
      const index = 2 * left + h
      const f =
        line.pitch[index] * (1 - blend) + line.pitch[2 * right + h] * blend
      const amp =
        line.energy[index] * (1 - blend) + line.energy[2 * right + h] * blend
      // Preserve breath, consonants, and the model's voicing decisions.
      const voiced =
        clamp((f - voiceFloor * 0.43) / (voiceFloor * 0.57), 0, 1) *
        clamp((amp + 2) / 4, 0, 1)
      const inflection = clamp(
        Math.log2(Math.max(1, f) / (voiceFloor * 2)) * 0.2,
        -0.16,
        0.16,
      )
      const hz =
        440 * 2 ** ((note.m + bend + vibrato - release + inflection - 69) / 12)
      f0[k] = f + (hz - f) * voiced
      energy[k] =
        amp + voiced * ((note.v - 0.65) * 1.1 + 0.13 * Math.cos(age * 8))
    }
  }
  return { pitch: f0, energy, articulation: art }
}
export function masterVocal(pcm) {
  let sq = 0,
    peak = 0,
    mean = 0
  for (let i = 0; i < pcm.length; i++) {
    mean += 0.018 * (pcm[i] - mean)
    pcm[i] -= mean
    sq += pcm[i] ** 2
    peak = Math.max(peak, Math.abs(pcm[i]))
  }
  if (!Number.isFinite(sq) || peak < 0.001)
    throw Error('Não consegui formar uma voz audível. Revise o verso.')
  const gain = Math.min(0.155 / Math.sqrt(sq / pcm.length), 1.48 / peak)
  for (let i = 0; i < pcm.length; i++) {
    const fade = clamp(Math.min(i / 180, (pcm.length - 1 - i) / 520), 0, 1)
    pcm[i] = Math.tanh(pcm[i] * gain) * fade
  }
  return pcm
}

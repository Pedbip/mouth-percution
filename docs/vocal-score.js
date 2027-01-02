import { syllableShape } from './verse-model.js?v=2100'
import profile from './vocal-profile.js?v=291'
// Musical control between Kokoro's phonetic encoder and its neural vocoder.
// One 25 ms articulation frame corresponds to two pitch and energy frames.
const clamp = (x, a, b) => Math.max(a, Math.min(b, x))
const vowel = /[aeiouyɑɐɒæɔəɚɛɜɨɪɯøœʊʌɤAIOQWYᵻ]/
export function tempoCurve(s, room) {
  const speed = clamp((s.length * 0.06) / room, 0.86, 1.16)
  return Float32Array.from(s, (c, i) => {
    if (vowel.test(c)) return speed * (/[ˈˌ]/.test(s[i - 1]) ? 0.7 : 0.83)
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
  if (lang.startsWith('pt'))
    phones = phones
      .replace(/æ/g, 'ɐ')
      .replace(/y/g, 'i')
      .replace(/ɾə(?=[tdks])/g, 'ɾ')
  if (lang === 'pt-BR') {
    // In Brazilian Portuguese the final nasal glide belongs to the vowel.
    // Stretching a separate velar closure produces a spurious extra consonant.
    phones = phones
      .replace(/eɪŋ(?= |$)/g, 'ẽɪ̃')
      .replace(/eɪ(?=[mŋ])/g, 'ẽ')
      .replace(/iŋ(?=[dt])/g, 'ĩ')
  }
  const good = [...phones].filter((c) => Object.hasOwn(vocab, c)).join('')
  if (good.length < phones.length * 0.88 || !vowel.test(good))
    throw Error('pronúncia incerta. Verifique a grafia e o idioma.')
  if (good.length > 155) throw Error('divida este verso em dois.')
  return '$' + good.replace(/[.,;:!?]+$/, '') + ',$'
}
export function describeLine(symbols, lengths, energy) {
  const bounds = [0]
  for (const n of lengths) bounds.push(bounds.at(-1) + Number(n))
  if (!energy.some((x) => x > -4))
    throw Error('Pronúncia vazia. Revise o texto.')
  const nuclei = []
  let word = true
  for (let i = 1; i < symbols.length - 1; i++) {
    const c = symbols[i]
    if (c === ' ') word = true
    if (!vowel.test(c)) continue
    const previous = /[̃ː]/.test(symbols[i - 1])
      ? symbols[i - 2]
      : symbols[i - 1]
    if (nuclei.length && vowel.test(previous)) continue
    const stress = /[ˈˌ]/.test(symbols[i - 1])
    const a = bounds[i - (stress ? 1 : 0)]
    const b = bounds[i + 1]
    // Coarticulation starts before the nominal vowel token.
    const center = clamp(a + (b - a) * 0.29 - 1.28, 1, bounds.at(-1) - 1)
    nuclei.push({ center, strong: stress, word, phone: i })
    word = false
  }
  if (!nuclei.length) throw Error('Não encontrei vogais claras.')
  for (const [i, q] of nuclei.entries()) {
    // A decaying speech cadence may have already lost its pitch at the
    // predicted final nucleus. Find the last usable vowel before the release.
    if (i === nuclei.length - 1) {
      const min = Math.max((nuclei[i - 1]?.center ?? 0) + 2, q.center - 3.2)
      while (q.center > min && energy[Math.floor(q.center * 2)] < 3.35)
        q.center -= 0.25
    }
    q.shape = syllableShape(symbols, nuclei, i)
    const length = (nuclei[i + 1]?.center ?? bounds.at(-1) - 4) - q.center
    q.minimum = clamp(length * 0.018, 0.125, 0.32)
  }
  return { symbols, nuclei, frames: bounds.at(-1) }
}

// The two stages share the score as the tuning reference. A small residual
// preserves vocal gestures, while "snap" controls how fast the note locks in.
const tuning = {
  natural: { residual: 0.8, snap: 0.13 },
  hyperpop: { residual: 0.11, snap: 0.025, bright: true },
  soft: { residual: 0.47, snap: 0.094 },
  off: { residual: 1, snap: 0.155 },
}
export const tuningFor = (mode) =>
  Object.hasOwn(tuning, mode) ? tuning[mode] : tuning.natural

export function conductVoice(line, slot, gender, mode) {
  const { residual } = tuningFor(mode)
  const { notes } = slot
  const { pitch, energy, articulation, nuclei } = line
  const f0 = new Float32Array(pitch.length),
    power = new Float32Array(energy.length)
  const floor = gender === 'female' ? 86 : 58
  const tune = profile.voice
  const times = nuclei.map((q) => q.center / 40)
  const changes = times.map((t, i) =>
    i ? t - Math.min(0.072, (t - times[i - 1]) * 0.42) : 0,
  )
  let current = 0
  for (let j = 0; j < pitch.length; j++) {
    const t = j / 80
    while (current + 1 < changes.length && t >= changes[current + 1]) current++
    const note = notes[current]
    const next = notes[current + 1]
    const mix = next
      ? clamp((t - changes[current + 1] + 0.028) / 0.056, 0, 1)
      : 0
    const m = note.m + (next ? next.m - note.m : 0) * mix * mix * (3 - 2 * mix)
    const voiced =
      clamp((pitch[j] - floor * 0.47) / (0.44 * floor), 0, 1) *
      clamp((energy[j] + 1) / 3, 0, 1)
    const bend = clamp(
      Math.log2(Math.max(1, pitch[j]) / (floor * 2)) * 0.115,
      -0.08,
      0.09,
    )
    const attack =
      current === 0
        ? tune.attack * 1.5 * Math.exp(-Math.max(0, t - times[0] + 0.06) * 24)
        : 0
    const target = 440 * 2 ** ((m + (bend - attack) * residual - 69) / 12)
    f0[j] = pitch[j] + (target - pitch[j]) * voiced
    power[j] =
      energy[j] + voiced * (0.15 * (6.3 - energy[j]) + (note.v - 0.65) * 0.8)
  }
  return { pitch: f0, energy: power, articulation }
}

const rate = 24000
const noteHz = (m) => 440 * 2 ** ((m - 69) / 12)
const sample = (t) => Math.round(t * rate)

// Find a periodic, energetic part of the actual decoded vowel. Sibilants
// and noisy breaths are poor candidates even when the model marks them voiced.
function locate(pcm, centers, notes, j) {
  const center = centers[j]
  const prev = centers[j - 1] ?? 0,
    next = centers[j + 1] ?? pcm.length
  const low = Math.max(
    center - (j === notes.length - 1 ? 780 : 1512),
    center - (center - prev) * 0.43,
    900,
  )
  const high = Math.min(
    center + 1224,
    center + (next - center) * 0.4,
    pcm.length - 900,
  )
  const target = rate / noteHz(notes[j].m)
  let best = -Infinity,
    result = { at: Math.round(center), period: target, confidence: 0 }
  for (let k = Math.ceil(low); k <= high; k += 60) {
    for (
      let period = Math.round(target * 0.94);
      period <= target * 1.06;
      period += 1
    ) {
      let a = 1e-8,
        b = 1e-8,
        c = 0
      for (let i = k - 260; i < k + 260; i += 3) {
        const x = pcm[i],
          y = pcm[i + period]
        a += x * x
        b += y * y
        c += x * y
      }
      const confidence = c / Math.sqrt(a * b)
      const quality =
        confidence +
        0.108 * Math.log(0.002 + Math.min(a, b)) -
        ((j === notes.length - 1 ? 0.35 : 0.13) * Math.abs(k - center)) / 1400 -
        0.5 * Math.abs(period / target - 1)
      if (quality > best) {
        best = quality
        result = { at: k, period, confidence }
      }
    }
  }
  return result
}

// Build a short sequence of phase-aligned, real neighbouring glottal
// cycles. Blend the changing formants instead of freezing a single period.
function cycles(pcm, origin, period, mark) {
  const bank = [origin]
  const size = Math.round(period * 0.85)
  for (const direction of [-1, 1]) {
    const limit = direction < 0 ? mark.at - mark.left : mark.at + mark.right
    let last = origin
    for (let j = 0; j < 12; j++) {
      const guess = last + direction * mark.period
      if ((guess - limit) * direction > 0) break
      const reach = Math.ceil(0.16 * period)
      let score = -1,
        peak = 0
      for (let k = Math.round(guess) - reach; k <= guess + reach; k++) {
        let a = 1e-9,
          b = 1e-9,
          c = 0,
          d = 0
        for (let h = -size; h <= size; h += 2) {
          const x = pcm[origin + h],
            y = pcm[k + h]
          a += x * x
          b += y * y
          c += x * y
          d += y * pcm[last + h]
        }
        if (b < a * 0.29 || b > a * 3.2) continue
        const strength = (0.74 * c + 0.26 * d) / Math.sqrt(a * b)
        if (strength > score) {
          score = strength
          peak = k
        }
      }
      if (score < 0.52) break
      if (direction < 0) bank.unshift(peak)
      else bank.push(peak)
      last = peak
    }
  }
  return bank
}

// The two clocks meet on each sung syllable. Marks are measured in guide
// samples and positions in destination samples, both at 24 kHz.
export function syllableMap(pcm, line, slot) {
  const { notes } = slot
  const centers = line.nuclei.map((q) => q.center * 600)
  const marks = notes.map((_, j) => locate(pcm, centers, notes, j))
  const first = marks[0].at
  const head = Math.min(first, sample(0.29), sample(slot.t))
  let tail = Math.min(pcm.length - marks.at(-1).at, sample(0.235))
  // Open endings have no fricative. Stop at the end of periodic energy
  // instead of stretching the speech model's noise after the last vowel.
  const ending = line.symbols.slice(0, -2).replace(/[̃ː]+$/, '').at(-1)
  if (vowel.test(ending) || /[rɾ]/.test(ending)) {
    const mark = marks.at(-1)
    const lag = Math.round(mark.period)
    let last = 0
    for (let i = 0; i < tail - 480; i += 120) {
      let a = 1e-7,
        b = 1e-7,
        c = 0
      for (let k = mark.at + i; k < mark.at + i + 260; k++) {
        const x = pcm[k],
          y = pcm[k + lag]
        a += x * x
        b += y * y
        c += x * y
      }
      if (c / Math.sqrt(a * b) > 0.46 && a > 0.016) last = i
      if (i - last > 700) break
    }
    tail = Math.min(tail, last + (/[rɾ]/.test(ending) ? 735 : 465))
  }
  const length = sample(slot.until - slot.t) + head
  const positions = notes.map((n) => head + sample(n.t - slot.t))
  const info = marks.map((p, i) => {
    const prev = marks[i - 1]?.at ?? first - head,
      next = marks[i + 1]?.at ?? p.at + tail
    const extra = p.confidence > 0.8 ? line.nuclei[i].extra || 0 : 0
    const left = Math.min(
      p.confidence > 0.8 ? 500 + extra * 175 : 280,
      (p.at - prev) * (extra ? 0.39 : 0.24),
    )
    const right = Math.min(
      p.confidence > 0.8 ? 645 + extra * 195 : 310,
      (next - p.at) * (extra ? 0.4 : 0.29),
    )
    const span = (positions[i + 1] ?? length) - positions[i]
    const transition = Math.min(span * 0.68, Math.max(0, next - p.at - right))
    return { ...p, left, right, span, transition }
  })
  return { info, positions, first, tail, head, length }
}

// Pitch-synchronous overlap-add. Keep one continuously moving source window
// per vowel. The intervals between windows carry the original consonants.
// Source and destination clocks meet again on every syllable.
export function sustain(pcm, line, slot, mode) {
  const { residual } = tuningFor(mode)
  const { notes } = slot
  const { info, positions, first, tail, head, length } = syllableMap(
    pcm,
    line,
    slot,
  )
  const out = new Float32Array(length),
    scale = new Float32Array(length)
  const tune = profile.voice
  let j = 0,
    time = 0,
    source = -Infinity,
    prior = 0
  while (time < length + 420) {
    if (j + 1 < positions.length && time >= positions[j + 1]) j++
    const note = notes[j],
      p = info[j],
      age = time - positions[j]
    const next = info[j + 1] ? info[j + 1].at - info[j + 1].left : p.at + tail
    const held = p.span - p.transition
    const edge = Math.min(held * 0.31, sample(0.046))
    const progress =
      0.5 * (clamp(age / edge, 0, 1) + clamp((age - held + edge) / edge, 0, 1))
    const voiced = age >= 0 && age < held
    const ideal =
      age < 0
        ? first - p.left + age
        : voiced
          ? p.at - p.left * (1 - progress) + p.right * progress
          : p.at +
            p.right +
            ((next - p.at - p.right) * (age - held)) / Math.max(1, p.transition)
    const beat = rate / noteHz(note.m)
    const hop = beat
    const radius = Math.round(beat * 1.28)
    const dst = Math.round(time)
    let src = Math.round(ideal)
    // During a sustain, preserve glottal phase. A rolling search against a
    // changing pitch will otherwise follow speech intonation on the vowel.
    const steady = voiced && age >= edge && age < held - edge
    if (steady && p.pulse !== undefined) src = p.pulse
    else if (source !== -Infinity) {
      // Search for the same glottal phase around the predicted source time.
      const follow = source + Math.round(time - prior)
      if (Math.abs(follow - ideal) < beat * 0.26) src = follow
      else {
        let best = -Infinity
        const margin = Math.round(beat * 0.65)
        const stride = Math.max(1, Math.floor(beat / 58))
        const score = (idx) => {
          let a = 1e-9,
            b = 1e-9,
            c = 0
          for (let h = -radius; h < 0; h += 3) {
            const x = pcm[idx + h] || 0,
              y = pcm[follow + h] || 0
            a += x * x
            b += y * y
            c += x * y
          }
          const affinity =
            c / Math.sqrt(a * b) - 0.065 * ((idx - ideal) / beat) ** 2
          if (affinity > best) {
            best = affinity
            src = idx
          }
        }
        for (
          let a = Math.round(ideal) - margin;
          a <= ideal + margin;
          a += stride
        )
          score(a)
        const near = src
        for (let a = near - stride + 1; a < near + stride; a++) score(a)
      }
    }
    if (steady && p.pulse === undefined) {
      p.pulse = src
      p.bank = cycles(pcm, src, beat, p)
    }
    const phase = age / held
    const color = steady
      ? clamp((age - edge) / Math.max(1, held - 2 * edge), 0, 1)
      : 0
    const position = steady
      ? (p.bank.length - 1) * (0.5 - 0.5 * Math.cos(Math.PI * color))
      : 0
    const floor = Math.floor(position)
    const start = steady ? p.bank[floor] : src
    const end = steady ? (p.bank[floor + 1] ?? start) : start
    const blend = position - floor
    const fraction = dst - time
    const direction = Math.sign(fraction)
    const expression = voiced ? Math.sin(Math.PI * phase) : 0
    const shade =
      1 +
      0.037 * Math.sin((time / rate) * 14.1 + j) +
      0.034 * Math.sin((time / rate) * 26.7)
    const swell = clamp(age / sample(0.095), 0, 1)
    const accent = line.nuclei[j].strong ? 1.08 : 0.97
    const decay =
      1 - (1 - tune.decay) * clamp((age / rate - 0.23) * 1.02, 0, 0.76)
    const gain =
      (0.57 + 0.58 * note.v) *
      accent *
      decay *
      shade *
      (0.86 + 0.14 * swell + 0.085 * expression) *
      (1 - (1 - tune.decay) * clamp(1 - (length - time) / sample(0.18), 0, 1))
    for (let i = -radius; i <= radius; i++) {
      const k = dst + i
      if (k < 0 || k >= length) continue
      const w = 0.5 + 0.5 * Math.cos((Math.PI * i) / radius)
      const value =
        (pcm[start + i] || 0) * (1 - blend) + (pcm[end + i] || 0) * blend
      const adjacent =
        (pcm[start + i + direction] || 0) * (1 - blend) +
        (pcm[end + i + direction] || 0) * blend
      out[k] += (value + (adjacent - value) * Math.abs(fraction)) * w * gain
      scale[k] += w
    }
    prior = time
    source = blend > 0.5 ? end : start
    time += hop
  }
  for (let i = 0; i < length; i++) out[i] /= Math.max(0.05, scale[i])
  // Apply the calibrated drift inside vowels. Displacement returns to zero
  // across the transition, keeping consonants and beat positions intact.
  for (const [i, p] of info.entries()) {
    const duration = p.span / rate
    if (duration < 0.23) continue
    const hz = tune.hz * (1 + 0.057 * Math.sin(i * 2.5))
    const direction = i ? clamp((notes[i - 1].m - notes[i].m) / 4, -1, 1) : -1
    const slide = rate * (2 ** ((direction * tune.attack * 2.1) / 12) - 1)
    const release = rate * (2 ** ((tune.release * 1.8) / 12) - 1)
    const depth =
      (rate * (2 ** ((tune.vibrato * 1.62) / 12) - 1)) / (Math.PI * 2 * hz)
    const segment = out.slice(positions[i], positions[i] + p.span)
    for (let j = 1; j < p.span - 1; j++) {
      const seconds = j / rate
      const enter = clamp((seconds - 0.11) / 0.22, 0, 1)
      const exit = clamp((duration - seconds) / 0.105, 0, 1)
      const wave =
        -depth *
        enter *
        exit *
        Math.cos(
          Math.PI *
            2 *
            (seconds * hz + i * 0.29 + 0.03 * Math.sin(12 * seconds + i)),
        )
      // Approach a leap from the previous note and relax at the end of the line.
      const onset = slide * seconds * Math.exp(-seconds / 0.059) * exit
      const remaining = duration - seconds
      const endBend =
        i === notes.length - 1
          ? release * remaining * Math.exp(-remaining / 0.063) * enter
          : 0
      const drift =
        rate *
        0.00034 *
        Math.sin((Math.PI * seconds) / duration) *
        Math.sin(14 * seconds + i * 1.75)
      const pos = clamp(
        j + (wave + drift + onset + endBend) * residual,
        0,
        segment.length - 1.01,
      )
      const k = Math.floor(pos)
      out[positions[i] + j] =
        segment[k] + (pos - k) * (segment[k + 1] - segment[k])
    }
  }
  return { pcm: masterVocal(out), t: slot.t - head / rate }
}

export function masterVocal(pcm) {
  let sq = 0,
    peak = 0,
    mean = 0
  for (let i = 0; i < pcm.length; i++) {
    mean += 0.012 * (pcm[i] - mean)
    pcm[i] -= mean
    sq += pcm[i] ** 2
    peak = Math.max(peak, Math.abs(pcm[i]))
  }
  if (!Number.isFinite(sq) || peak < 0.001)
    throw Error('Não consegui formar uma voz audível. Revise o verso.')
  const gain = Math.min(0.13 / Math.sqrt(sq / pcm.length), 1.2 / peak)
  for (let i = 0; i < pcm.length; i++) {
    const fade = clamp(Math.min(i / 180, (pcm.length - 1 - i) / 620), 0, 1)
    pcm[i] = Math.tanh(pcm[i] * gain) * fade
  }
  return pcm
}

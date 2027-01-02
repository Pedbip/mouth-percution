import { transform } from './spectrum.js'
import {
  tuningFor,
  conductVoice,
  syllableMap,
  masterVocal,
} from './vocal-score.js?v=2120'
import expression from './vocal-expression.js?v=2100'
import profile from './vocal-profile.js?v=291'

const rate = 44100,
  guideRate = 24000,
  hop = 512,
  size = 2048,
  bands = 128
const clamp = (x, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, x))
const smooth = (x) => clamp(x) ** 2 * (3 - 2 * clamp(x))
const hz = (m) => 440 * 2 ** ((m - 69) / 12)
const tau = 2 * Math.PI

// Windowed sinc in both directions. Filter before decimation so fricatives
// above the app's Nyquist frequency do not fold back into the vocal.
function resampler(input, output) {
  const radius = 20
  const fc = Math.min(1, output / input) * 0.96
  const phases = Array.from({ length: output / 300 }, (_, p) => {
    const row = Float32Array.from({ length: radius * 2 }, (_, i) => {
      const x = i - radius + 1 - p / (output / 300)
      const w =
        0.42 +
        0.5 * Math.cos((Math.PI * x) / radius) +
        0.08 * Math.cos((tau * x) / radius)
      return w * (x === 0 ? fc : Math.sin(Math.PI * x * fc) / (Math.PI * x))
    })
    const sum = row.reduce((a, b) => a + b)
    return row.map((w) => w / sum)
  })
  return function (
    samples,
    length = Math.round((samples.length * output) / input),
  ) {
    const out = new Float32Array(length)
    for (let i = 0; i < length; i++) {
      const index = i * (input / 300),
        p = index % phases.length
      const start = (index - p) / phases.length - radius + 1
      const w = phases[p]
      let y = 0
      for (
        let j = Math.max(0, -start),
          n = Math.min(w.length, samples.length - start);
        j < n;
        j++
      )
        y += samples[start + j] * w[j]
      out[i] = y
    }
    return out
  }
}
const up = resampler(guideRate, rate),
  down = resampler(rate, guideRate)

// Slaney mel spacing, area-normalized triangular filters. Chiaki expects
// natural-log magnitude with the scale of an unnormalized Hann STFT.
const fft = transform(size)
const logStep = Math.log(6.4) / 27
const mel = (f) => (f < 1000 ? f * 0.015 : 15 + Math.log(f / 1000) / logStep)
const frequency = (m) =>
  m < 15 ? m / 0.015 : 1000 * Math.exp((m - 15) * logStep)
const edges = Array.from({ length: bands + 2 }, (_, k) =>
  frequency(mel(40) + (k * (mel(16000) - mel(40))) / (bands + 1)),
)
const filters = edges.slice(1, -1).map((center, k) => {
  const a = edges[k],
    b = edges[k + 2]
  const start = Math.ceil((a * size) / rate),
    stop = Math.ceil((b * size) / rate)
  const weights = Float32Array.from({ length: stop - start }, (_, i) => {
    const f = ((i + start) * rate) / size
    return (
      (size *
        Math.max(0, Math.min((f - a) / (center - a), (b - f) / (b - center)))) /
      (b - a)
    )
  })
  return { start, weights }
})
function spectrum(samples, offset, ratio) {
  const raw = fft(samples, offset)
  // Slide the guide's harmonic ridges with a bend. Keep fricatives and
  // high formants in place rather than shifting the apparent vocal tract.
  const mag = new Float32Array(raw.length)
  for (let i = 0; i < raw.length; i++) {
    const source = i * (1 + (1 / ratio - 1) * (1 - smooth((i - 100) / 190)))
    const j = Math.floor(source)
    mag[i] = raw[j] + (source - j) * ((raw[j + 1] ?? 0) - raw[j])
  }
  return Float32Array.from(filters, ({ start, weights }) => {
    let energy = 0
    for (let k = 0; k < weights.length; k++)
      energy += mag[k + start] * weights[k]
    return Math.log(Math.max(1e-5, energy))
  })
}

// Each row describes pitch relative to a note, log-level and spectral tilt.
// Sample them together to keep their natural correlation. Seed by the score,
// so changing the effects or exporting a WAV never changes a performance.
function gesture(note) {
  let seed =
    (Math.round(note.t * 1e5) ^ Math.round(note.d * 1e6) ^ note.m) >>> 0
  function draw() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
  const curve = Float32Array.from(expression.mean)
  for (const mode of expression.modes) {
    const weight = clamp((draw() + draw() + draw() - 1.5) * 2, -1.75, 1.75)
    for (let i = 0; i < curve.length; i++) curve[i] += weight * mode[i]
  }
  const width = curve.length / 3
  return (at, track) => {
    const x = clamp(at) * (width - 1)
    const k = Math.min(Math.floor(x), width - 2)
    const i = track * width + k
    return curve[i] + (curve[i + 1] - curve[i]) * (x - k)
  }
}

// Give the timbre decoder room to shape sustained vowels at its native
// frame rate. Hold the vowel in phonetic space, before there is a waveform.
export function performanceGuide(line, slot, gender, mode) {
  let pad = 0
  const nuclei = line.nuclei.map((q, i) => {
    const gap = (line.nuclei[i + 1]?.center ?? line.frames - 4) - q.center
    const room = Math.min(gap, q.center - (line.nuclei[i - 1]?.center ?? 0))
    const extra =
      room < 3
        ? 0
        : clamp(
            Math.round((slot.notes[i].d * 40 - gap - 2) * 0.37),
            0,
            q.strong ? 5 : 3,
          )
    const center = q.center + pad + extra * 0.5
    pad += extra
    return { ...q, center, extra }
  })
  if (!pad) return { ...conductVoice(line, slot, gender, mode), line }
  const frames = line.frames + pad
  function stretch(input, channels, step) {
    const size = frames * step
    const output = new Float32Array(size * channels)
    const stride = line.frames * step
    let idx = 0,
      shift = 0
    for (let j = 0; j < size; j++) {
      const x = j / step
      while (
        idx < nuclei.length &&
        x > nuclei[idx].center + nuclei[idx].extra / 2 + 1.5
      ) {
        shift += nuclei[idx++].extra
      }
      const q = nuclei[idx]
      const pos = q
        ? x - shift - q.extra * clamp((x - q.center) / (q.extra + 3) + 0.5)
        : x - shift
      const src = clamp(pos * step, 0, stride - 1)
      const a = Math.floor(src),
        b = Math.min(a + 1, stride - 1)
      for (let k = 0; k < channels; k++) {
        const y = input[k * stride + a]
        output[k * size + j] = y + (input[k * stride + b] - y) * (src - a)
      }
    }
    return output
  }
  const expanded = {
    ...line,
    frames,
    nuclei,
    energy: stretch(line.energy, 1, 2),
    pitch: stretch(line.pitch, 1, 2),
    articulation: stretch(line.articulation, 512, 1),
  }
  return { ...conductVoice(expanded, slot, gender, mode), line: expanded }
}

function contour(notes, i, age, duration, seconds, drift, tuning) {
  const note = notes[i],
    before = notes[i - 1],
    after = notes[i + 1]
  const remaining = duration - age
  const { attack, release, vibrato, hz: rate } = profile.voice
  // Maintain a continuous pitch through a slur. Start approaching the next
  // note shortly before its attack, without moving the consonant off the beat.
  const { snap, residual } = tuning
  const edge = (other) => Math.min(snap, Math.min(other.d, duration) * 0.77)
  const entry = before
    ? (before.m - note.m) * (1 - smooth(age / edge(before) + 0.57))
    : -residual * attack * 3 * Math.exp(-Math.max(0, age) / 0.065)
  const exit = after
    ? (after.m - note.m) * smooth(0.57 - remaining / edge(after))
    : -residual * release * 2 * (1 - smooth(remaining / 0.14))
  const amount =
    vibrato *
    (2.72 + 0.7 * Math.cos(seconds * 2.8)) *
    smooth((age - 0.07) / 0.22) *
    smooth(remaining / 0.07)
  const lfo = Math.sin(
    tau *
      (seconds * rate +
        0.065 * Math.sin(7 * seconds) +
        0.03 * Math.sin(14 * seconds)),
  )
  const scoop = before
    ? before.m === note.m
      ? -0.24
      : clamp((before.m - note.m) * 0.112, -0.53, 0.34)
    : -0.45
  const lift = scoop * Math.exp(-Math.abs(age) / 0.082)
  const fall = after ? 0 : -1.12 * (1 - smooth(remaining / 0.22))
  return hz(
    note.m +
      entry +
      exit +
      residual *
        (amount * lfo +
          lift +
          fall +
          drift +
          0.17 * Math.sin(seconds * 9.7) +
          0.064 * Math.sin(seconds * 21)),
  )
}

// No waveform looping. Traverse the guide's vowel slowly, passing through
// stops, sibilants and consonant transitions close to their original speed.
export function singingInputs(guide, line, slot, mode = 'natural') {
  const tuning = tuningFor(mode)
  const bright = tuning.bright
  const expressive = mode === 'natural'
  const notes = slot.notes
  const { info, positions, first, tail, head, length } = syllableMap(
    guide,
    line,
    slot,
  )
  const samples = up(guide),
    scale = rate / guideRate
  const frames = Math.ceil((length * scale) / hop)
  const envelope = new Float32Array(frames * bands),
    f0 = new Float32Array(frames)
  const curves = notes.map(gesture)
  let index = 0
  for (let k = 0; k < frames; k++) {
    const time = ((k + 0.5) * hop) / scale
    while (index + 1 < notes.length && time >= positions[index + 1]) index++
    const mark = info[index],
      note = notes[index]
    const elapsed = time - positions[index],
      age = elapsed / guideRate
    const duration = mark.span / guideRate
    const next = info[index + 1],
      end = next ? next.at - next.left : mark.at + tail
    const transition = Math.min(
      mark.span * 0.74,
      Math.max(0, end - mark.at - mark.right),
    )
    const held = mark.span - transition
    const progress = clamp(elapsed / held)
    const source =
      elapsed < 0
        ? first - mark.left + elapsed
        : elapsed < held
          ? mark.at - mark.left + (mark.left + mark.right) * progress
          : mark.at +
            mark.right +
            ((end - mark.at - mark.right) * (elapsed - held)) /
              Math.max(1, transition)
    const shape = curves[index]
    const life = clamp(age / duration)
    const weight =
      smooth((age + 0.018) / 0.08) * smooth((duration - age + 0.012) / 0.08)
    const drift = clamp(shape(life, 0) * 1.03, -0.57, 0.57) * weight
    const dynamic = clamp(shape(life, 1) * 0.68, -0.45, 0.35) * weight
    const shade = clamp(shape(life, 2) * 1.7, -0.49, 0.4) * weight
    const sec = slot.t + (time - head) / guideRate
    // Follow the direction of the original articulatory pitch, bounded
    // relative to this vowel. Never borrow pitch from a sibilant.
    const clock = clamp(Math.round(source / 300), 0, line.pitch.length - 1)
    const origin = line.pitch[Math.round(mark.at / 300)]
    let detail = 0
    if (expressive && origin > 65 && line.pitch[clock] > 65) {
      detail =
        clamp(12 * Math.log2(line.pitch[clock] / origin) * 0.26, -0.48, 0.48) *
        weight
    }
    // The start of the sung gesture anticipates its vowel. Keep the
    // transition through a voiced consonant short and continuous.
    const advance = expressive ? 0.026 : 0
    const v = contour(
      notes,
      index,
      age + advance,
      duration,
      sec,
      drift + detail,
      tuning,
    )
    const voiced = (elapsed >= 0 && elapsed < held) || line.pitch[clock] > 58
    f0[k] = voiced ? v : 0
    const observed =
      mark.confidence > 0.84 ? guideRate / mark.period : hz(note.m)
    const pitch = voiced ? clamp(v / observed, 0.955, 1.048) : 1
    const color = spectrum(
      samples,
      Math.round(source * scale),
      1 + (pitch - 1) * weight,
    )
    const swell = Math.sin(Math.PI * progress)
    const gain =
      (0.69 + 0.48 * note.v) *
      (0.91 + 0.17 * swell) *
      (1 - 0.18 * smooth((age - 0.15) / 0.73)) *
      (line.nuclei[index].strong ? 1.08 : 0.98)
    const release = next
      ? 1
      : 0.13 + 0.87 * smooth((duration - age) / Math.min(0.22, duration * 0.55))
    const emphasis = 1 + 0.09 * Math.sin(sec * 5.3) + 0.035 * Math.sin(19 * sec)
    const tilt = clamp((sec - slot.t) / (slot.until - slot.t))
    const phrase =
      0.87 +
      0.19 * Math.sin(tilt * Math.PI) -
      0.18 * smooth((tilt - 0.79) / 0.21)
    const fade = expressive
      ? 0.51 * smooth((age - 0.14) / 0.52) + 0.27 * smooth((life - 0.65) / 0.35)
      : 0
    const level =
      Math.log(gain * release * emphasis * phrase) + dynamic * 1.18 - fade
    const open = smooth(age / 0.05) * smooth((duration - age) / 0.06)
    const air = voiced ? 0.17 + 0.24 * (1 - open) + 0.1 * Math.sin(7 * sec) : 0
    for (let m = 0; m < bands; m++) {
      // Bring out aspiration at the onset and release without adding a
      // second audio track. The vocoder synthesizes the aperiodic component.
      let band = color[m]
      if (air && m > 22 && m + 1 < bands)
        band += air * clamp((color[m - 1] + color[m + 1]) * 0.5 - band, 0, 2.5)
      if (expressive && voiced) {
        const noise = smooth((m - 20) / 50)
        const width = Math.min(4, m, bands - m - 1)
        let mean = 0
        for (let h = -width; h <= width; h++) mean += color[m + h]
        mean /= width * 2 + 1
        const blend = weight * (0.4 + 0.25 * noise + 0.18 * fade)
        band += blend * clamp(mean - band, -1.5, 3.5)
        band += noise * (0.46 + 0.46 * fade)
        if (m > 6 && m < 85) {
          // Loosen the formants during a held vowel, without moving the
          // harmonics. The motion follows energy and brightness together.
          const shift =
            (0.29 * shade + 0.42 * dynamic + 0.25 * (swell - 0.4)) * weight
          band += clamp(
            (color[m - 4] - color[m + 4]) * 0.5 * shift,
            -0.48,
            0.48,
          )
        }
      }
      if (bright && voiced) {
        const presence = smooth((m - 29) / 44)
        band += 0.35 * presence - 0.13 * (1 - presence)
        if (m > 29 && m < 110) {
          // Lighten the spectral envelope without shifting the harmonics.
          const width = 5
          let slope = 0
          for (let h = 1; h <= width; h++) slope += color[m - h] - color[m + h]
          band += clamp(slope * 0.05, -0.52, 0.52) * presence * open
        }
      }
      envelope[k * bands + m] =
        band + level + (0.095 * swell * m) / bands + shade * (m / bands - 0.24)
    }
  }
  return { mel: envelope, f0, frames, length, t: slot.t - head / guideRate }
}
export function singingOutput(waveform, plan) {
  if (waveform.length !== plan.frames * hop)
    throw Error('Duração inesperada da voz neural.')
  const pcm = down(waveform, plan.length)
  // Model breaths can be as loud as voiced phonemes. Fade back to full
  // level before the first consonant, without gating the vowel.
  if (plan.breathEnd) {
    for (let i = 0; i < plan.breathEnd; i++)
      pcm[i] *= 0.36 + 0.64 * smooth(1 - (plan.breathEnd - i) / 600)
  }
  return { pcm: masterVocal(pcm), t: plan.t }
}

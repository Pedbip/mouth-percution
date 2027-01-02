import { transform } from './spectrum.js'
import { syllableMap, masterVocal } from './vocal-score.js?v=2100'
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

function contour(notes, i, age, duration, seconds, drift) {
  const note = notes[i],
    before = notes[i - 1],
    after = notes[i + 1]
  const remaining = duration - age
  const { attack, release, vibrato, hz: rate } = profile.voice
  // Maintain a continuous pitch through a slur. Start approaching the next
  // note shortly before its attack, without moving the consonant off the beat.
  const entry = before
    ? (before.m - note.m) * (1 - smooth((age + 0.088) / 0.155))
    : -attack * 3 * Math.exp(-Math.max(0, age) / 0.065)
  const exit = after
    ? (after.m - note.m) * smooth((0.088 - remaining) / 0.155)
    : -release * 2 * (1 - smooth(remaining / 0.14))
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
      amount * lfo +
      lift +
      fall +
      drift +
      0.17 * Math.sin(seconds * 9.7) +
      0.064 * Math.sin(seconds * 21),
  )
}

// No waveform looping. Traverse the guide's vowel slowly, passing through
// stops, sibilants and consonant transitions close to their original speed.
export function singingInputs(guide, line, slot) {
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
    const v = contour(notes, index, age, duration, sec, drift)
    const voiced =
      (elapsed >= 0 && elapsed < held) ||
      line.pitch[clamp(Math.round(source / 300), 0, line.pitch.length - 1)] > 58
    f0[k] = voiced ? v : 0
    const pitch = voiced ? clamp(v / hz(note.m), 0.962, 1.04) : 1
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
    const level = Math.log(gain * release * emphasis * phrase) + dynamic * 1.18
    const open = smooth(age / 0.05) * smooth((duration - age) / 0.06)
    const air = voiced ? 0.17 + 0.24 * (1 - open) + 0.1 * Math.sin(7 * sec) : 0
    for (let m = 0; m < bands; m++) {
      // Bring out aspiration at the onset and release without adding a
      // second audio track. The vocoder synthesizes the aperiodic component.
      let band = color[m]
      if (air && m > 22 && m + 1 < bands)
        band += air * clamp((color[m - 1] + color[m + 1]) * 0.5 - band, 0, 2.5)
      envelope[k * bands + m] =
        band + level + (0.095 * swell * m) / bands + shade * (m / bands - 0.24)
    }
  }
  return { mel: envelope, f0, frames, length, t: slot.t - head / guideRate }
}
export function singingOutput(waveform, plan) {
  if (waveform.length !== plan.frames * hop)
    throw Error('Duração inesperada da voz neural.')
  return { pcm: masterVocal(down(waveform, plan.length)), t: plan.t }
}

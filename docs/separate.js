import * as ort from './separation/ort.wasm.min.mjs'
import { fftKernel } from './spectrum.js'
import { analyze, rms, reduce } from './dsp.js'
import { peaks } from './band.js'
import { counterline } from './ensemble.js'
import { vocalPath } from './sources.js'

// Spleeter 2stems. Each network estimates magnitudes for both channels.
// Process a fixed-size tile at a time, keeping context across tile boundaries.
const RATE = 44100,
  N = 4096,
  HOP = 1024,
  BINS = 1024,
  FRAMES = 512
const plane = FRAMES * BINS
const window = Float32Array.from(
  { length: N },
  (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N),
)

function sample(x, pos) {
  const i = Math.floor(pos)
  if (i < 0 || i >= x.length) return 0
  return x[i] + (pos - i) * ((x[i + 1] || 0) - x[i])
}

export async function separate(left, right, rate, update) {
  ort.env.wasm.numThreads = 1
  const root = new URL('./separation/', import.meta.url).href
  ort.env.wasm.wasmPaths = root
  const open = (name) =>
    ort.InferenceSession.create(root + name + '.fp16.onnx', {
      executionProviders: ['wasm'],
    })
  update('Carregando separador…')
  const vocals = await open('vocals')
  const band = await open('accompaniment')
  const { r, im, rev, run } = fftKernel(N)
  const channels = right ? [left, right] : [left]
  const output = new Float32Array(Math.ceil((left.length * RATE) / rate))
  const count = Math.ceil(output.length / HOP) + 3
  const mag = new Float32Array(2 * plane),
    re = new Float32Array(2 * plane),
    imag = new Float32Array(2 * plane)
  const input = new ort.Tensor('float32', mag, [2, 1, FRAMES, BINS])
  const margin = 24
  for (let start = 0; start < count; start += FRAMES - 2 * margin) {
    const end = Math.min(start + FRAMES - 2 * margin, count)
    update('Separando voz · ' + Math.round((start / count) * 100) + '%')
    mag.fill(0)
    for (let c = 0; c < channels.length; c++) {
      for (let j = 0; j < FRAMES; j++) {
        const frame = start + j - margin
        if (frame < 0 || frame >= count) continue
        const offset = (frame - 3) * HOP
        im.fill(0)
        for (let k = 0; k < N; k++)
          r[rev[k]] =
            window[k] * sample(channels[c], ((offset + k) * rate) / RATE)
        run()
        const base = c * plane + j * BINS
        for (let k = 0; k < BINS; k++) {
          re[base + k] = r[k]
          imag[base + k] = im[k]
          mag[base + k] = Math.sqrt(r[k] * r[k] + im[k] * im[k])
        }
      }
    }
    if (!right) mag.copyWithin(plane, 0, plane)
    const v = (await vocals.run({ x: input })).y
    const a = (await band.run({ x: input })).y
    const vs = v.data,
      as = a.data
    for (let frame = start; frame < end; frame++) {
      const base = (frame - start + margin) * BINS
      r.fill(0)
      im.fill(0)
      for (let k = 0; k < BINS; k++) {
        let real = 0,
          imaginary = 0
        for (let c = 0; c < 2; c++) {
          const idx = c * plane + base + k
          const vv = vs[idx] ** 2,
            aa = as[idx] ** 2
          const mask = vv / (vv + aa + 1e-10)
          const src = right ? idx : base + k
          real += mask * re[src] * 0.5
          imaginary += mask * imag[src] * 0.5
        }
        // Conjugate, mirror and run the forward transform for the real inverse.
        r[rev[k]] = real
        im[rev[k]] = -imaginary
        if (k) {
          r[rev[N - k]] = real
          im[rev[N - k]] = imaginary
        }
      }
      run()
      const offset = (frame - 3) * HOP
      // Four overlapping squared Hann windows sum to 1.5.
      for (
        let k = Math.max(0, -offset);
        k < Math.min(N, output.length - offset);
        k++
      )
        output[offset + k] += (window[k] * r[k]) / (1.5 * N)
    }
    v.dispose()
    a.dispose()
  }
  await vocals.release()
  await band.release()
  update('Lendo notas da voz…')
  const voice = analyze(output, RATE, 'voice')
  // Reject very low-level bleed between phrases before estimating pitch events.
  for (const f of voice.frames) if (f.v < 0.055 * voice.peak) f.m = null
  // Run the compact pitch search after the two separation models have
  // released their buffers. Leave the original vocal waveform intact.
  update('Procurando uma segunda voz…')
  voice.recovered = new Float32Array(voice.frames.length)
  voice.support = counterline(
    ...reduce(output, RATE),
    voice,
    peaks,
    voice.recovered,
  )
  vocalPath(...reduce(output, RATE), voice)
  const strength = rms(output) / Math.max(0.0001, rms(left))
  for (let i = 0; i < left.length; i++) {
    const mid = right ? (left[i] + right[i]) * 0.5 : left[i]
    left[i] = mid - sample(output, (i * RATE) / rate)
  }
  // The vocal stem already carries the foreground. Don't allocate a second
  // melodic path or classify isolated backing instruments as exposed vocals.
  const result = analyze(
    left,
    rate,
    'mix',
    (p) => update('Lendo banda · ' + p + '%'),
    { trackLead: false },
  )
  result.voice = voice
  return { result, audio: output, rate: RATE, strength }
}

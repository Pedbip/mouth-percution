import { fftKernel } from './spectrum.js'

// The networks cover 0–11.025 kHz, so the isolated signal fits at half rate.
const RATE = 44100,
  N = 4096,
  HOP = 1024,
  BINS = 1024,
  FRAMES = 128
const plane = FRAMES * BINS
const window = Float32Array.from(
  { length: N },
  (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N),
)

async function neural() {
  const ort = await import('./separation/ort.wasm.min.mjs')
  ort.env.wasm.numThreads = 1
  const root = new URL('./separation/', import.meta.url).href
  ort.env.wasm.wasmPaths = root
  const open = (name) =>
    ort.InferenceSession.create(root + name + '.128.onnx', {
      executionProviders: ['wasm'],
    })
  // Serial loading avoids holding two downloads and both graph conversions at once.
  const vocals = await open('vocals')
  const band = await open('accompaniment')
  return async (mag) => {
    const input = new ort.Tensor('float32', mag, [2, 1, FRAMES, BINS])
    const v = (await vocals.run({ x: input })).y
    const a = (await band.run({ x: input })).y
    const vs = v.data,
      as = a.data
    for (let i = 0; i < mag.length; i++) {
      const vv = vs[i] ** 2
      mag[i] = vv / (vv + as[i] ** 2 + 1e-10)
    }
    v.dispose()
    a.dispose()
  }
}

// Low-memory alternative. Favor centered, sustained energy in the singing range.
// A centered instrument may leak through, particularly on mono recordings.
export function centerMask(mag, re, imag, stereo) {
  const history = new Float32Array(BINS)
  for (let j = 0; j < FRAMES; j++) {
    const base = j * BINS
    for (let k = 0; k < BINS; k++) {
      const i = base + k,
        b = i + plane
      const energy = mag[i] ** 2 + mag[b] ** 2
      const center = stereo
        ? ((re[i] + re[b]) ** 2 + (imag[i] + imag[b]) ** 2) /
          (2 * energy + 1e-12)
        : 1
      const local = Math.sqrt(energy)
      history[k] += 0.35 * (local - history[k])
      const tone = Math.min(1, (1.4 * history[k]) / (local + 1e-8))
      const band = Math.max(0, Math.min(1, (k - 6) / 8, (860 - k) / 420))
      mag[i] = mag[b] = band * tone * Math.max(0, 2 * center - 1) ** 1.5
    }
  }
}
function sample(x, pos) {
  const i = Math.floor(pos)
  if (i < 0 || i >= x.length) return 0
  return x[i] + (pos - i) * ((x[i + 1] || 0) - x[i])
}

export async function separate({ length, stereo, sr, light }, read, update) {
  update(light ? 'Preparando separação leve…' : 'Carregando separador…')
  const mask = light ? centerMask : await neural()
  const { r, im, rev, run } = fftKernel(N)
  const output = new Float32Array(Math.ceil((length * RATE) / (2 * sr)))
  const mix = new Float32Array(output.length)
  const count = Math.ceil((output.length * 2) / HOP) + 3
  const mag = new Float32Array(2 * plane),
    re = new Float32Array(2 * plane),
    imag = new Float32Array(2 * plane)
  const margin = 16
  const ratio = sr / RATE
  for (let start = 0; start < count; start += FRAMES - 2 * margin) {
    const end = Math.min(start + FRAMES - 2 * margin, count)
    update(
      (light ? 'Separação leve · ' : 'Separando voz · ') +
        Math.round((start / count) * 100) +
        '%',
    )
    const from = Math.max(0, Math.floor((start - margin - 3) * HOP * ratio))
    const to = Math.min(
      length,
      Math.ceil((start - margin + FRAMES) * HOP * ratio) + 2,
    )
    const channels = await read(from, to)
    for (
      let i = (start * HOP) / 2;
      i < Math.min(mix.length, (end * HOP) / 2);
      i++
    ) {
      const p = i * 2 * ratio - from
      let sum = 0
      for (const x of channels) sum += sample(x, p) + sample(x, p + ratio)
      mix[i] = sum / (channels.length * 2)
    }
    mag.fill(0)
    for (let c = 0; c < channels.length; c++) {
      for (let j = 0; j < FRAMES; j++) {
        const frame = start + j - margin
        if (frame < 0 || frame >= count) continue
        const offset = (frame - 3) * HOP
        im.fill(0)
        for (let k = 0; k < N; k++)
          r[rev[k]] =
            window[k] * sample(channels[c], (offset + k) * ratio - from)
        run()
        const base = c * plane + j * BINS
        for (let k = 0; k < BINS; k++) {
          re[base + k] = r[k]
          imag[base + k] = im[k]
          mag[base + k] = Math.sqrt(r[k] * r[k] + im[k] * im[k])
        }
      }
    }
    if (!stereo) mag.copyWithin(plane, 0, plane)
    await mask(mag, re, imag, stereo)
    for (let frame = start; frame < end; frame++) {
      const base = (frame - start + margin) * BINS
      r.fill(0)
      im.fill(0)
      for (let k = 0; k < BINS; k++) {
        let real = 0,
          imaginary = 0
        for (let c = 0; c < 2; c++) {
          const idx = c * plane + base + k
          const src = stereo ? idx : base + k
          real += mag[idx] * re[src] * 0.5
          imaginary += mag[idx] * imag[src] * 0.5
        }
        r[rev[k]] = real
        im[rev[k]] = -imaginary
        if (k) {
          r[rev[N - k]] = real
          im[rev[N - k]] = imaginary
        }
      }
      run()
      const offset = (frame - 3) * HOP
      // Four overlapping squared Hann windows sum to 1.5. Match mix phase.
      for (
        let k = Math.max(0, -offset);
        k < Math.min(N, output.length * 2 - offset);
        k += 2
      )
        output[(offset + k) / 2] +=
          (window[k] * r[k] + window[k + 1] * r[k + 1]) / (3 * N)
    }
  }
  return { mix, audio: output, rate: RATE / 2 }
}

import { fftKernel } from './spectrum.js'

const N = 4096,
  hop = 1024,
  bins = 1024,
  rate = 44100
const frames = (globalThis.navigator?.deviceMemory || 8) <= 4 ? 128 : 192,
  margin = 32,
  step = frames - margin * 2
const plane = frames * bins
const window = Float32Array.from(
  { length: N },
  (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N),
)
const names = ['vocals', 'piano', 'drums', 'bass', 'other']
const labels = ['Voz', 'Piano', 'Bateria', 'Baixo', 'Outros instrumentos']
const limit = (x) => Math.min(1, Math.max(0, x))

// Both input channels in one complex FFT. Recover the two real spectra by
// conjugate symmetry. Never allocate a full-track floating point spectrogram.
function spectrum(left, right, sr) {
  const { r, im, rev, run } = fftKernel(N)
  return (frame, mag, base) => {
    let pos = ((frame - 3) * hop * sr) / rate
    for (let k = 0; k < N; k++, pos += sr / rate) {
      const i = Math.floor(pos),
        j = rev[k],
        f = pos - i
      if (i < 0 || i >= left.length) {
        r[j] = im[j] = 0
        continue
      }
      const a = left[i] + f * ((left[i + 1] || 0) - left[i])
      r[j] = window[k] * a
      im[j] = right
        ? window[k] * (right[i] + f * ((right[i + 1] || 0) - right[i]))
        : r[j]
    }
    run()
    for (let k = 0; k < bins; k++) {
      const j = (N - k) % N
      const a = (r[k] + r[j]) / 2,
        b = (im[k] - im[j]) / 2
      const c = (im[k] + im[j]) / 2,
        d = (r[j] - r[k]) / 2
      if (mag) {
        mag[base + k] = Math.sqrt(a * a + b * b)
        mag[base + k + plane] = Math.sqrt(c * c + d * d)
      } else {
        midR[k] = (a + c) / 2
        midI[k] = (b + d) / 2
        side[k] =
          ((a - c) ** 2 + (b - d) ** 2) /
          (2 * (a * a + b * b + c * c + d * d) + 1e-12)
      }
    }
  }
}
const midR = new Float32Array(bins),
  midI = new Float32Array(bins),
  side = new Float32Array(bins)

// Spleeter 5stems uses a joint softmax, then squared Wiener masks. Keep
// logit differences relative to the running maximum, not clipped logits.
function store(scores, maximum, id, offset, output, base, length) {
  for (let j = 0; j < length; j++) {
    const i = offset + j,
      p = base + j
    const value = Math.min(
      32767,
      Math.max(-32768, Math.round(8 * (output[p] + output[p + plane]))),
    )
    if (!id) maximum[i] = value
    const delta = value - maximum[i]
    if (delta > 0) {
      for (let k = 0; k < id; k++)
        scores[k][i] = Math.min(255, scores[k][i] + delta)
      maximum[i] = value
    }
    scores[id][i] = Math.min(255, Math.max(0, -delta))
  }
}

async function predict(read, count, update) {
  const root = new URL('./separation/', import.meta.url).href
  const scores = [],
    maximum = new Int16Array(count * bins)
  let mag = new Float32Array(plane * 2)
  for (const [id, name] of names.entries()) {
    update('Carregando ' + labels[id].toLowerCase() + ' · ' + (id + 1) + '/5')
    const worker = new Worker(new URL('./stem-model.js', import.meta.url), {
      type: 'module',
    })
    const run = (message, transfer = []) =>
      new Promise((resolve, reject) => {
        worker.onerror = worker.onmessageerror = () =>
          reject(Error('Falha ao carregar a rede.'))
        worker.onmessage = ({ data }) =>
          data.error ? reject(Error(data.error)) : resolve(data)
        worker.postMessage(message, transfer)
      })
    scores.push(new Uint8Array(count * bins))
    try {
      await run({ model: root + 'five-' + name + '.onnx' })
      for (let start = 0; start < count; start += step) {
        update(
          labels[id] +
            ' · ' +
            (id + 1) +
            '/5 · ' +
            Math.floor((start / count) * 100) +
            '%',
        )
        for (let c = 0; c < 2; c++) {
          const base = c * plane
          if (start) mag.copyWithin(base, base + step * bins, base + plane)
          mag.fill(0, base + (start ? 2 * margin * bins : 0), base + plane)
        }
        for (let j = start ? 2 * margin : margin; j < frames; j++) {
          const frame = start + j - margin
          if (frame >= count) break
          read(frame, mag, j * bins)
        }
        const result = await run({ mag, frames }, [mag.buffer])
        mag = result.mag
        store(
          scores,
          maximum,
          id,
          start * bins,
          result.logits,
          margin * bins,
          Math.min(step, count - start) * bins,
        )
      }
    } finally {
      worker.terminate()
    }
  }
  return scores
}

function synthesize(read, count, length, scores) {
  const result = Object.fromEntries(
    [...names, 'effects'].map((key) => [key, new Float32Array(length)]),
  )
  const waves = Object.values(result)
  // Coarse spatial evidence for backing vocals. Store only one byte per
  // time/frequency cell, and release it before returning audio to the UI.
  const width = new Uint8Array(count * bins)
  const weights = Array.from({ length: 6 }, () => new Float32Array(bins))
  const exp = Float32Array.from({ length: 256 }, (_, d) => Math.exp(-d / 8))
  const amp = new Float32Array(bins),
    prev = new Float32Array(bins)
  const size = N / 2,
    { r, im, rev, run } = fftKernel(size)
  for (let frame = 0; frame < count; frame++) {
    read(frame)
    for (let k = 0; k < bins; k++) {
      let sum = 0
      for (let j = 0; j < 5; j++)
        sum += weights[j][k] = exp[scores[j][frame * bins + k]]
      for (let j = 0; j < 5; j++) weights[j][k] /= sum
      if (frame > 0)
        width[(frame - 1) * bins + k] = Math.round(
          255 * limit(side[k]) * weights[0][k],
        )
      amp[k] = weights[4][k] * Math.sqrt(midR[k] ** 2 + midI[k] ** 2)
    }
    // Diffuse, wide or decaying energy only from "other". Keep stable
    // partials in the instrument stem. The complementary masks sum to one.
    for (let k = 0; k < bins; k++) {
      const around =
        (amp[k - 3] || 0) +
        (amp[k + 3] || 0) +
        (amp[k - 6] || 0) +
        (amp[k + 6] || 0)
      const noise = limit(around / (amp[k] * 3 + 1e-6))
      const tail = limit((prev[k] - amp[k]) / (prev[k] + 1e-6))
      const fx =
        limit((k - 18) / 65) * noise * limit(0.22 + side[k] * 0.95 + tail * 0.5)
      prev[k] = Math.max(amp[k], prev[k] * 0.82)
      weights[5][k] = weights[4][k] * fx
      weights[4][k] -= weights[5][k]
    }
    // Two real, band-limited inverse transforms per complex FFT. Four
    // overlapped Hann windows give a squared-window sum of 1.5.
    const offset = ((frame - 3) * hop) / 2
    for (let j = 0; j < 6; j += 2) {
      r[rev[bins]] = im[rev[bins]] = 0
      for (let k = 0; k < bins; k++) {
        const a = weights[j][k],
          b = weights[j + 1][k],
          x = midR[k],
          y = midI[k]
        r[rev[k]] = a * x + b * y
        im[rev[k]] = b * x - a * y
        if (k) {
          r[rev[size - k]] = a * x - b * y
          im[rev[size - k]] = b * x + a * y
        }
      }
      run()
      for (
        let k = Math.max(0, -offset);
        k < Math.min(size, length - offset);
        k++
      ) {
        const scale = window[k * 2] / (1.5 * N)
        waves[j][offset + k] += scale * r[k]
        waves[j + 1][offset + k] += scale * im[k]
      }
    }
  }
  return { ...result, width }
}

export async function separateTracks(left, right, sr, update) {
  const length = Math.ceil((left.length * rate) / sr / 2)
  const count = Math.ceil(length / (hop / 2)) + 3
  const read = spectrum(left, right, sr)
  const scores = await predict(read, count, update)
  update('Reconstruindo as seis ondas…')
  return synthesize(read, count, length, scores)
}

// Reusable Hann windows and radix-2 FFTs. Each transform returns a fresh magnitude array.
export function fftKernel(size) {
  const cos = Float64Array.from({ length: size }, (_, i) =>
    Math.cos((i * 2 * Math.PI) / size),
  )
  const sin = cos.map((_, i) => Math.sin((i * 2 * Math.PI) / size))
  const rev = cos.map((_, i) =>
    parseInt(
      i.toString(2).padStart(Math.log2(size), '0').split('').reverse().join(''),
      2,
    ),
  )
  const r = new Float64Array(size),
    im = new Float64Array(size)
  function run() {
    for (let step = 1; step < size; step *= 2) {
      for (let start = 0; start < size; start += 2 * step)
        for (let i = 0; i < step; i++) {
          const a = start + i,
            b = a + step,
            k = (i * size) / (2 * step)
          const re = r[b] * cos[k] + im[b] * sin[k],
            q = im[b] * cos[k] - r[b] * sin[k]
          r[b] = r[a] - re
          im[b] = im[a] - q
          r[a] += re
          im[a] += q
        }
    }
  }
  return { r, im, rev, run }
}
export function transform(size) {
  const { r, im, rev, run } = fftKernel(size)
  const windows = new Map()
  return (x, center = x.length >> 1, width = size) => {
    const begin = center - (width >> 1)
    if (!windows.has(width))
      windows.set(
        width,
        Float32Array.from(
          { length: width },
          (_, i) => 1 - Math.cos((2 * Math.PI * i) / width),
        ),
      )
    const w = windows.get(width)
    im.fill(0)
    r.fill(0)
    for (
      let i = Math.max(0, -begin);
      i < Math.min(width, x.length - begin);
      i++
    )
      r[rev[i]] = x[i + begin] * w[i]
    run()
    const out = new Float32Array(size / 2)
    for (let i = 0; i < out.length; i++)
      out[i] = Math.sqrt(r[i] ** 2 + im[i] ** 2) / width
    return out
  }
}
export function peakBin(a, i) {
  const l = Math.log(a[i - 1] + 1e-10),
    c = Math.log(a[i] + 1e-10),
    r = Math.log(a[i + 1] + 1e-10)
  return (
    i + Math.max(-0.5, Math.min(0.5, (0.5 * (l - r)) / (l - 2 * c + r || 1)))
  )
}
const voiceFFT = transform(1024)
// Validate high fundamentals against subharmonics. YIN alone can lock to a multiple
// of the true period when only a handful of samples represent one cycle.
export function treble(x, sr, low) {
  const a = voiceFFT(x, x.length >> 1, Math.min(x.length, 1024)),
    bin = sr / 1024
  let max = 0,
    index = 0,
    total = 0
  for (let i = 5; i < a.length - 1; i++) {
    total += a[i] * a[i]
    if (a[i] > max) {
      max = a[i]
      index = i
    }
  }
  if (!index || index * bin < 800 || max * max < total * 0.047) return low
  const f = peakBin(a, index) * bin
  if (low && Math.abs(f / low - 1) < 0.06) return f
  for (let h = 6; h >= 2; h--) {
    const k = Math.round(f / bin / h)
    const power = Math.max(a[k - 1], a[k], a[k + 1])
    if (power > 0.19 * max && low && Math.abs((low * h) / f - 1) < 0.07)
      return low
  }
  if (f > 4200) return low
  return f
}

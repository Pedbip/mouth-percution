import { hz } from '../docs/dsp.js'
// Deterministic calibration signals for estimating cross-talk between parts.
export function mixture(rate = 44100) {
  const x = new Float32Array(rate * 4)
  let seed = 19
  const tone = (n, t) => Math.sin(2 * Math.PI * t * hz(n))
  const noise = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 2147483648 - 1
  }
  for (let i = 0; i < x.length; i++) {
    const t = i / rate,
      q = t % 1,
      m = Math.floor(t)
    const chord = [
      [60, 64, 67],
      [57, 60, 64],
      [53, 57, 60],
      [55, 59, 62],
    ][m]
    const bass = [36, 33, 41, 43][m]
    const lead = [76, 79, 81, 76, 77, 72, 74, 71][Math.floor(t * 2)]
    const gate = Math.min(1, (q % 0.5) * 110, (0.5 - (q % 0.5)) * 90)
    const v = 0.145 * tone(lead, t) + 0.052 * tone(lead + 12, t)
    const h = chord.reduce((s, n) => s + 0.074 * tone(n, t), 0)
    const b = 0.18 * tone(bass, t) + 0.045 * tone(bass + 12, t)
    const k =
      0.4 *
      Math.sin(2 * Math.PI * (48 * q + 2 * (1 - Math.exp(-q * 46)))) *
      Math.exp(-q * 26)
    const sn = q > 0.5 ? 0.22 * noise() * Math.exp(-28 * (q - 0.5)) : 0
    const hat = 0.16 * (noise() - noise()) * Math.exp(-(q % 0.25) * 95)
    x[i] = gate * v + h + b + k + sn + hat
  }
  return x
}

export function voices(rate, a, b) {
  const tone = (m, t) => {
    const phase = 2 * Math.PI * hz(m) * t + 0.28 * Math.sin(m * 0.5 * t)
    return (
      Math.sin(phase) +
      0.61 * Math.sin(2 * phase) +
      0.4 * Math.sin(3 * phase) +
      0.22 * Math.sin(4 * phase)
    )
  }
  return Float32Array.from(
    { length: rate * 2 },
    (_, i) => 0.2 * tone(a, i / rate) + (b ? 0.14 * tone(b, i / rate) : 0),
  )
}

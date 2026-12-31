// Synthesized vowel exercise with pitch slides, vibrato and independent backing.
export function singing(rate) {
  const voice = new Float32Array(4 * rate),
    signal = voice.slice()
  let phase = 0
  for (let i = 0; i < voice.length; i++) {
    const t = i / rate,
      n = Math.floor(t),
      u = t % 1,
      a = Math.PI * 2
    const freq =
      [185, 220, 247, 207.65][n] *
      (1 + 0.018 * Math.sin(33 * t) - 0.132 * Math.exp(-24 * u))
    phase += (a * freq) / rate
    const formant = (f, c, w) => Math.exp(-(((f - c) / w) ** 2))
    for (let h = 1; h <= 25; h++) {
      const f = freq * h
      voice[i] +=
        Math.sin(phase * h) *
        (0.11 / h +
          0.115 * formant(f, 720, 140) +
          0.059 * formant(f, 1150, 145) +
          0.035 * formant(f, 2650, 280))
    }
    voice[i] *=
      Math.min(1, 14 * u, Math.max(0, (0.89 - u) * 7)) *
      (0.86 + 0.13 * Math.sin(15 * t))
    const melody = Math.sin(a * t * [660, 784, 880, 740][n])
    const bass = Math.sin(a * t * [82, 110, 123, 98][n])
    const pad = [330, 392, 494].reduce((s, f) => s + Math.sin(a * f * t), 0)
    signal[i] =
      voice[i] +
      0.091 * melody +
      0.17 * bass +
      0.032 * pad +
      0.23 * Math.sin(a * 55 * t) * Math.exp(-27 * (u % 0.5))
  }
  return { signal, voice }
}

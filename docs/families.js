// A label describes a plausible family, not a model or a particular player.
export const families = {
  acoustic: [
    'Violão',
    'Ataques de cordas de aço ou náilon que perdem força depois do toque.',
    '#f8b878',
    ['kal', 'omni', 'pan', 'sea', 'xy'],
    [0.24, 0.34, 0.58],
  ],
  electric: [
    'Guitarra',
    'Cordas amplificadas, com harmônicos mais fortes e notas que podem se prolongar.',
    '#ff8d71',
    ['sty', 'sea', 'chip', 'xy', 'ota'],
    [0.6, 0.49, 0.5],
  ],
  strings: [
    'Cordas de arco',
    'Notas ligadas e sustentadas, como as de violino e violoncelo.',
    '#b89cff',
    ['sea', 'live', 'omni', 'air', 'ota'],
    [0.84, 0.42, 0.42],
  ],
  wind: [
    'Sopros',
    'Notas com sopro e pequenas mudanças de altura, como flauta, clarinete ou sax.',
    '#8adcca',
    ['air', 'ota', 'sea', 'sty', 'xy'],
    [0.74, 0.32, 0.75],
  ],
  brass: [
    'Metais',
    'Sopros de ataque marcado e som brilhante, como trompete e trombone.',
    '#ffcc63',
    ['sty', 'ota', 'chip', 'xy', 'sea'],
    [0.57, 0.56, 0.52],
  ],
  keys: [
    'Teclas',
    'Som de órgão, harmônio ou piano que ficou no acompanhamento.',
    '#97c6ff',
    ['omni', 'sea', 'live', 'chip', 'kal'],
    [0.62, 0.34, 0.66],
  ],
  plucked: [
    'Harpa e lâminas',
    'Som curto e ressonante, como o de uma harpa ou xilofone.',
    '#edafde',
    ['kal', 'pan', 'omni', 'chip', 'xy'],
    [0.17, 0.46, 0.72],
  ],
}
export const familyIds = Object.keys(families)

// Features are identical during training and browser inference. Sample
// harmonics relative to f0 instead of classifying by the loudest FFT bin.
export function fingerprint(a, f, bin) {
  const h = new Float32Array(12)
  let norm = 0,
    off = 0
  for (let i = 0; i < h.length; i++) {
    const j = Math.round((f * (i + 1)) / bin)
    if (j >= a.length - 2) break
    const power = Math.max(a[j - 1], a[j], a[j + 1])
    h[i] = power
    norm += power * power
    off += (a[Math.round((f * (i + 0.5)) / bin)] || 0) ** 2
  }
  norm = Math.sqrt(norm) || 1e-9
  for (let i = 0; i < h.length; i++) h[i] = Math.sqrt(h[i] / norm)
  return { h, norm, noise: Math.min(1, Math.sqrt(off) / norm) }
}

export function timbreFeatures(frames) {
  const sums = Array(12).fill(0),
    early = sums.slice(),
    late = sums.slice()
  let max = 0,
    total = 0,
    diff = 0,
    noise = 0,
    displace = 0,
    peak = 0
  const n = frames.length
  for (let i = 0; i < n; i++) {
    const { h, norm, m } = frames[i]
    if (norm > max) {
      max = norm
      peak = i
    }
    total += norm
    noise += frames[i].noise
    if (i) {
      displace += Math.min(1, Math.abs(m - frames[i - 1].m))
      diff += Math.abs(norm - frames[i - 1].norm)
    }
    for (let k = 0; k < 12; k++) {
      sums[k] += h[k] / n
      if (i < Math.ceil(n / 3)) early[k] += h[k] / Math.ceil(n / 3)
      if (i >= n - Math.ceil(n / 3)) late[k] += h[k] / Math.ceil(n / 3)
    }
  }
  const contour = Array.from({ length: 6 }, (_, j) => {
    const a = Math.floor((n * j) / 6),
      b = Math.max(a + 1, Math.floor((n * (j + 1)) / 6))
    let sum = 0
    for (let i = a; i < b; i++) sum += frames[i].norm
    return sum / ((b - a) * max || 1)
  })
  return [
    ...sums,
    ...early.map((v, i) => v - late[i]),
    ...contour,
    peak / n,
    diff / (total || 1),
    noise / n,
    displace / n,
    Math.min(1, n / 32),
    (frames[0].m - 60) / 36,
  ]
}

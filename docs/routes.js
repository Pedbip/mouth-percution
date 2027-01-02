import { families } from './families.js'
export const parts = [
  [
    'voice',
    'Voz',
    '#ff92cb',
    [
      'ota',
      'kal',
      'sea',
      'air',
      'sty',
      'omni',
      'chip',
      'nes',
      'live',
      'xy',
      'pan',
    ],
  ],
  [
    'melody',
    'Melodia',
    '#ff895e',
    [
      'ota',
      'kal',
      'pan',
      'air',
      'xy',
      'chip',
      'nes',
      'sty',
      'sea',
      'omni',
      'live',
    ],
  ],
  ...Object.entries(families).map(([id, [label, , color, order]]) => [
    id,
    label,
    color,
    order,
  ]),
  [
    'bass',
    'Baixo',
    '#72d7c4',
    [
      'sty',
      'sea',
      'nes',
      'chip',
      'xy',
      'live',
      'omni',
      'kal',
      'pan',
      'air',
      'ota',
    ],
  ],
  [
    'chords',
    'Acordes',
    '#c0a1ff',
    [
      'omni',
      'kal',
      'live',
      'sea',
      'pan',
      'xy',
      'chip',
      'nes',
      'sty',
      'air',
      'ota',
    ],
  ],
  [
    'drums',
    'Bateria',
    '#f9c36d',
    [
      'body',
      'nes',
      'chip',
      'omni',
      'xy',
      'pan',
      'kal',
      'sty',
      'sea',
      'live',
      'air',
      'ota',
    ],
  ],
  // Allocate this optional layer after the core band so its presence
  // never steals a dedicated bass, chord or percussion instrument.
  [
    'support',
    '2ª melodia',
    '#c7da75',
    [
      'kal',
      'sea',
      'omni',
      'sty',
      'air',
      'ota',
      'xy',
      'pan',
      'live',
      'chip',
      'nes',
    ],
  ],
  [
    'effects',
    'Efeitos',
    '#9ecaff',
    [
      'xy',
      'live',
      'air',
      'kal',
      'omni',
      'pan',
      'chip',
      'nes',
      'sea',
      'sty',
      'ota',
    ],
  ],
]
export const kitParts = [
  ['kick', 'Bumbo', '#ffb674'],
  ['snare', 'Caixa', '#ffd68b'],
  ['hat', 'Chimbal', '#f2e7aa'],
]
export const percussion = (key) =>
  key === 'drums' || kitParts.some(([kind]) => key === kind)
// Prefer dedicated instruments. If the selection is small a voice can play
// several roles. With extra voices, distribute them across compatible roles.
export function routeParts(layers, available, overrides = {}) {
  const result = {},
    used = new Set()
  const tonal = layers.filter((l) => !l.hit)
  const pool = tonal.length ? tonal : layers
  const eligible = parts.filter(([k]) => available.has(k))
  for (const [key] of eligible) {
    const ids = new Set([overrides[key]].flat())
    const picks = [...ids]
      .map((id) => layers.find((l) => l.id === id))
      .filter((l) => l && (key === 'drums' || !l.hit || !l.fixed))
    if (picks.length) {
      result[key] = picks
      for (const pick of picks) used.add(pick.id)
    }
  }
  const automatic = eligible.filter(([k]) => !result[k])
  for (const [key, , , prefs] of automatic) {
    const candidates = (key === 'drums' ? layers : pool).slice()
    const rank = (l) =>
      (used.has(l.id) ? 12 : 0) +
      (key === 'drums' && l.hit
        ? -20
        : prefs.indexOf(l.id) < 0
          ? prefs.length
          : prefs.indexOf(l.id))
    candidates.sort((a, b) => rank(a) - rank(b))
    if (!candidates.length) continue
    result[key] = [candidates[0]]
    used.add(candidates[0].id)
  }
  for (const l of layers) {
    if (used.has(l.id)) continue
    const options = automatic.filter(([k]) =>
      l.hit ? k === 'drums' : k !== 'drums' || automatic.length === 1,
    )
    const cost = ([key, , , prefs]) =>
      result[key].length * 3 + Math.max(0, prefs.indexOf(l.id))
    options.sort((a, b) => cost(a) - cost(b))
    if (options.length) result[options[0][0]].push(l)
  }
  return result
}
export function intensity(level) {
  return Math.max(
    0,
    Math.min(1, (20 * Math.log10(Math.max(0.001, level)) + 38) / 26),
  )
}
export function weight(value, index, count) {
  return Math.cos(
    (Math.min(1, Math.abs(value * (count - 1) - index)) * Math.PI) / 2,
  )
}

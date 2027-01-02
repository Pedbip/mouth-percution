// The five channels are a single shared instrument, not five sample players.
export const nesBank = [
  ['Pulso 1', 60, false],
  ['Pulso 2', 60, false],
  ['Triângulo', 48, false],
  ['Ruído · caixa', 60, true],
  ['DPCM · bumbo', 48, true],
  ['Ruído · chimbal', 60, true],
]
export function nesPlan(layer, role, voice) {
  const settings = layer.nes || {}
  function patch(index) {
    const info = nesBank[index]
    let label = info[0]
    if (index < 2) {
      const duty =
        (index === 0 ? settings.pulse1 : settings.pulse2) ?? index + 1
      label += ' · ' + ['12,5', '25', '50', '75'][duty] + '%'
    }
    if (index === 4 && settings.bytes) label = 'DPCM · amostra pessoal'
    if (settings.muted?.[Math.min(4, index === 5 ? 3 : index)])
      label += ' (mudo)'
    return { key: 'nes' + index, label, info }
  }
  if (['drums', 'kick', 'snare', 'hat'].includes(role)) {
    const hits = { kick: patch(4), snare: patch(3), hat: patch(5) }
    return { ...layer, hits, description: hits[role]?.label || 'DPCM + ruído' }
  }
  const lead = role === 'voice' || role === 'melody'
  const index =
    lead && layer.fixed
      ? layer.index
      : role === 'bass'
        ? 2
        : role === 'voice' || (role === 'melody' && !voice)
          ? 0
          : 1
  const sound = patch(index)
  return {
    ...layer,
    voice: sound,
    description: sound.label + (role === 'chords' ? ' · arpejo' : ''),
  }
}

// The current neural network has no separate NES input. Use only spectral
// descriptors of related chip waves for ranking. The audio path always uses
// the APU, never loads the corresponding bank files.
export function nesFeatures(key, settings = {}) {
  const index = Number(key.slice(3))
  if (index <= 1) {
    const duty = (index === 0 ? settings.pulse1 : settings.pulse2) ?? index + 1
    return ['chip455', 'chip454', 'chip488', 'chip454'][duty]
  }
  return { 2: 'chip456', 3: 'chip458', 4: 'chip497', 5: 'chip459' }[index]
}

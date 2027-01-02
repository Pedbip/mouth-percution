// All pitches here are fractional MIDI notes. A reference describes central
// pitch, not vocal range, gender or a formal singing classification.
const median = (values) => {
  const sorted = [...values].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return (sorted[mid] + sorted[(sorted.length - 1) >> 1]) / 2
}
export const speakingPitch = (m) => Number.isFinite(m) && m >= 29 && m <= 74
export const usesRegister = (mode) =>
  ['song', 'voice', 'dynamic'].includes(mode)

// Only adjacent voiced frames contribute. A cough, silence, or whistle
// cannot drag the reference down or up. The caller freezes the result.
export class VoiceReference {
  #previous = null
  #frames = []
  feed(m) {
    if (
      speakingPitch(m) &&
      this.#previous !== null &&
      Math.abs(m - this.#previous) < 2.5
    ) {
      this.#frames.push(m)
      if (this.#frames.length > 400) this.#frames.shift()
    }
    this.#previous = speakingPitch(m) ? m : null
  }
  estimate(minimum) {
    if (this.#frames.length < minimum) return null
    const center = median(this.#frames)
    const core = this.#frames.filter((m) => Math.abs(m - center) <= 6)
    return core.length >= minimum * 0.65 ? median(core) : null
  }
}

export function estimateReference(frames) {
  const reference = new VoiceReference()
  // Offline frames arrive at 20 ms, twice the microphone's 10 ms interval.
  for (const { m } of frames) {
    reference.feed(m)
    const center = reference.estimate(20)
    if (center != null) return center
  }
  return reference.estimate(5)
}

export function registerShift(center, withVoice = false) {
  if (!speakingPitch(center)) return 0
  const shift = 60 - Math.round(center)
  return withVoice ? 12 * Math.round(shift / 12) : shift
}

export function relativeNote(m, shift, withVoice = false) {
  if (m == null || !shift || m >= 84) return m
  // Keep intervals around the speaking pitch. Leave the top two octaves
  // available for whistles without a downward jump at the crossover.
  if (!withVoice) {
    const edge = Math.min(76, 72 - shift)
    if (m > edge) return m + (shift * (84 - m)) / (84 - edge)
  }
  return Math.max(24, m + shift)
}

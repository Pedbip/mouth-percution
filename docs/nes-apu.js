// Musical model of the base RP2A03 / RP2A07. No ROM, CPU bus or cartridge.
// Timing tables and DAC transfer functions: https://www.nesdev.org/wiki/APU
export const clocks = {
  ntsc: {
    hz: 1789773,
    frame: [7457, 14913, 22371, 29829, 37281],
    noise: [
      4, 8, 16, 32, 64, 96, 128, 160, 202, 254, 380, 508, 762, 1016, 2034, 4068,
    ],
    dmc: [
      428, 380, 340, 320, 286, 254, 226, 214, 190, 160, 142, 128, 106, 84, 72,
      54,
    ],
  },
  pal: {
    hz: 1662607,
    frame: [8313, 16627, 24939, 33253, 41565],
    noise: [
      4, 8, 14, 30, 60, 88, 118, 148, 188, 236, 354, 472, 708, 944, 1890, 3778,
    ],
    dmc: [
      398, 354, 316, 298, 276, 236, 210, 198, 176, 148, 132, 118, 98, 78, 66,
      50,
    ],
  },
}
export const pulses = [0b00000010, 0b00000110, 0b00011110, 0b11111001]
export const triangle = Array.from({ length: 32 }, (_, i) =>
  i < 16 ? 15 - i : i - 16,
)
const lengths = [
  10, 254, 20, 2, 40, 4, 80, 6, 160, 8, 60, 10, 14, 12, 26, 14, 12, 16, 24, 18,
  48, 20, 96, 22, 192, 24, 72, 26, 16, 28, 32, 30,
]

export function period(hz, tri, clock = clocks.ntsc) {
  // Move notes outside the dividers' range by octaves instead of clipping them.
  let divider = clock.hz / ((tri ? 32 : 16) * hz)
  if (!Number.isFinite(divider) || divider <= 0) return 2047
  while (divider > 2048.5) divider /= 2
  while (divider < (tri ? 2.5 : 8.5)) divider *= 2
  return Math.min(2047, Math.round(divider) - 1)
}

export function delta(level, bit) {
  return bit
    ? level <= 125
      ? level + 2
      : level
    : level >= 2
      ? level - 2
      : level
}

// Original bass drum encoded into an NES sample, LSB first, 16n+1 bytes.
function drumSample() {
  const bytes = new Uint8Array(369)
  let level = 64,
    phase = 0
  for (let i = 0; i < bytes.length * 8; i++) {
    const t = (i * 106) / clocks.ntsc.hz
    phase +=
      (2 * Math.PI * (58 + 235 * Math.exp(-t * 64)) * 106) / clocks.ntsc.hz
    const bit = level < 64 + Math.sin(phase) * 54 * Math.exp(-t * 18)
    if (bit) bytes[i >> 3] |= 1 << (i & 7)
    level = delta(level, bit)
  }
  return bytes
}
export const kickSample = drumSample()
export function mixDac(a, b, t, n, d) {
  const p = a + b,
    x = t / 8227 + n / 12241 + d / 22638
  return (95.88 * p) / (8128 + 100 * p) + (159.79 * x) / (1 + 100 * x)
}
export function noiseStep(reg, short) {
  return (reg >> 1) | (((reg ^ (reg >> (short ? 6 : 1))) & 1) << 14)
}
function unit() {
  return {
    timer: 0,
    steps: 0,
    left: 0,
    length: 0,
    control: 0,
    restart: false,
    decay: 0,
    divider: 0,
    sweep: 0,
    sweepDivider: 0,
    reload: false,
    gain: 1,
  }
}
function volume(u) {
  return (u.control & 16 ? u.control & 15 : u.decay) * u.gain
}
function sweepTarget(u, index) {
  const shift = u.timer >> (u.sweep & 7)
  return u.timer + (u.sweep & 8 ? -shift - (index === 0 ? 1 : 0) : shift)
}
function pulse(u, index, cycles) {
  u.left -= cycles
  if (u.left <= 0) {
    const duration = 2 * (u.timer + 1)
    const steps = 1 + Math.floor(-u.left / duration)
    u.left += steps * duration
    u.steps = (u.steps + steps) & 7
  }
  if (!u.length || u.timer < 8 || sweepTarget(u, index) > 2047) return 0
  return (pulses[u.control >> 6] >> u.steps) & 1 ? volume(u) : 0
}

export class NesAPU {
  constructor(rate, region = 'ntsc') {
    this.clock = clocks[region] || clocks.ntsc
    this.units = Array.from({ length: 5 }, unit)
    this.register = 1
    this.linear = 0
    this.dac = 64
    this.bytes = kickSample
    this.bit = 0
    this.playing = false
    this.enabled = 0
    this.frame = 0
    this.time = 0
    this.five = false
    this.frac = 0
    // Two substeps reduce aliasing of the sharp pulses and fast noise.
    this.cycles = this.clock.hz / (2 * rate)
    const alpha = (f) => 1 - Math.exp((-Math.PI * f) / rate)
    this.high = alpha(90)
    this.mid = alpha(440)
    this.low = alpha(14000)
    this.h1 = mixDac(0, 0, 0, 0, 64)
    this.h2 = this.out = 0
    this.units[2].steps = 15
  }

  // Audio registers. Sample bytes are supplied directly in place of CPU memory.
  write(addr, v) {
    v &= 255
    if (addr === 0x4015) {
      this.enabled = v
      for (let i = 0; i < 4; i++) if (!(v & (1 << i))) this.units[i].length = 0
      if (!(v & 16)) this.playing = false
      else if (!this.playing) {
        this.bit = 0
        this.playing = true
      }
      return
    }
    if (addr === 0x4017) {
      this.five = !!(v & 128)
      this.time = this.frame = 0
      if (this.five) this.tick(true)
      return
    }
    const i = (addr - 0x4000) >> 2,
      field = addr & 3,
      u = this.units[i]
    if (!u) return
    if (i === 4) {
      if (!field) u.control = v
      if (field === 1) this.dac = v & 127
      return
    }
    if (field === 0) u.control = v
    if (field === 1 && i < 2) {
      u.sweep = v
      u.reload = true
    }
    if (field === 2) u.timer = i === 3 ? v : (u.timer & 1792) | v
    if (field === 3) {
      if (this.enabled & (1 << i)) u.length = lengths[v >> 3]
      if (i !== 3) u.timer = (u.timer & 255) | ((v & 7) << 8)
      if (i < 2) u.steps = 0
      u.restart = true
    }
  }

  tick(half) {
    for (let i = 0; i < 4; i++) {
      const u = this.units[i]
      const halt = u.control & (i === 2 ? 128 : 32)
      if (half && !halt && u.length) u.length--
      if (i === 2) {
        if (u.restart) this.linear = u.control & 127
        else if (this.linear) this.linear--
        if (!halt) u.restart = false
        continue
      }
      if (u.restart) {
        u.restart = false
        u.decay = 15
        u.divider = u.control & 15
      } else if (u.divider) u.divider--
      else {
        u.divider = u.control & 15
        if (u.decay) u.decay--
        else if (halt) u.decay = 15
      }
      if (half && i < 2) {
        const target = sweepTarget(u, i)
        if (
          !u.sweepDivider &&
          u.sweep & 128 &&
          u.sweep & 7 &&
          u.timer >= 8 &&
          target <= 2047
        )
          u.timer = target
        if (!u.sweepDivider || u.reload) {
          u.sweepDivider = (u.sweep >> 4) & 7
          u.reload = false
        } else u.sweepDivider--
      }
    }
  }
  sample() {
    let sum = 0
    const [a, b, t, n, d] = this.units
    for (let j = 0; j < 2; j++) {
      this.frac += this.cycles
      const cycles = this.frac | 0
      this.frac -= cycles
      this.time += cycles
      const frame = this.frame
      if (this.time >= this.clock.frame[frame]) {
        if (!this.five || frame !== 3) this.tick(frame === 1 || frame >= 3)
        if (frame === (this.five ? 4 : 3)) {
          this.frame = 0
          this.time -= this.clock.frame[frame] + 1
        } else this.frame++
      }
      if (t.length && this.linear) {
        t.left -= cycles
        if (t.left <= 0) {
          const steps = 1 + Math.floor(-t.left / (t.timer + 1))
          t.left += steps * (t.timer + 1)
          t.steps = (t.steps + steps) & 31
        }
      }
      n.left -= cycles
      while (n.left <= 0) {
        n.left += this.clock.noise[n.timer & 15]
        this.register = noiseStep(this.register, !!(n.timer & 128))
      }
      if (this.playing) {
        d.left -= cycles
        while (d.left <= 0 && this.playing) {
          d.left += this.clock.dmc[d.control & 15]
          const bit = (this.bytes[this.bit >> 3] >> (this.bit & 7)) & 1
          this.dac = delta(this.dac, bit)
          if (++this.bit === this.bytes.length * 8) {
            if (d.control & 64) this.bit = 0
            else this.playing = false
          }
        }
      }
      const x = mixDac(
        pulse(a, 0, cycles),
        pulse(b, 1, cycles),
        triangle[t.steps] * t.gain,
        n.length && !(this.register & 1) ? volume(n) : 0,
        64 + (this.dac - 64) * d.gain,
      )
      this.h1 += this.high * (x - this.h1)
      this.h2 += this.mid * (x - this.h1 - this.h2)
      this.out += this.low * (x - this.h1 - this.h2 - this.out)
      sum += this.out
    }
    return sum * 1.9
  }
}

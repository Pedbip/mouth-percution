import { NesAPU, period, kickSample } from './nes-apu.js?v=280'

// One player per mix, including overlapping sections. A note can interrupt a
// lower-priority line and release the channel back to it before that line ends.
export class NesPlayer {
  constructor(rate, settings = {}) {
    this.apu = new NesAPU(rate, settings.region)
    this.rate = rate
    this.config = settings
    this.apu.bytes = settings.bytes || kickSample
    this.apu.write(0x4015, 15)
    this.apu.write(0x4017, settings.five ? 128 : 0)
    this.queue = []
    this.head = 0
    this.channels = Array.from({ length: 5 }, () => ({
      current: null,
      stack: [],
      change: Infinity,
    }))
    this.next = Infinity
  }
  push(e) {
    if (this.head && this.head * 2 >= this.queue.length) {
      this.queue.splice(0, this.head)
      this.head = 0
    }
    let i = this.queue.length
    while (i > this.head && this.queue[i - 1].at > e.at) i--
    this.queue.splice(i, 0, e)
    this.next = Math.min(this.next, e.at)
  }
  tune(i, m) {
    const a = this.apu
    a.units[i].timer = period(440 * 2 ** ((m - 69) / 12), i === 2, a.clock)
  }
  play(i, e, frame) {
    const a = this.apu,
      u = a.units[i],
      cfg = this.config
    u.gain = e.level
    if (i < 3) {
      const n = Math.floor((frame - e.at) / e.step)
      this.tune(i, e.notes[n % e.notes.length])
      const base = 0x4000 + i * 4
      if (i === 2) a.write(base, cfg.linear ?? 0xff)
      else {
        const duty = i === 0 ? (cfg.pulse1 ?? 1) : (cfg.pulse2 ?? 2)
        // A held voice uses constant volume. Staccato uses the hardware
        // decay without looping; the player gates its tail at note-off.
        const decay = i === 0 ? cfg.decay1 : cfg.decay2
        a.write(base, (duty << 6) | (decay >= 0 ? decay : 0x3f))
        a.write(base + 1, i === 0 ? (cfg.sweep1 ?? 8) : (cfg.sweep2 ?? 8))
      }
      a.write(base + 3, 8 | (u.timer >> 8))
    } else if (i === 3) {
      a.write(0x400c, e.hat ? 0 : 2)
      a.write(
        0x400e,
        ((cfg.short ? 1 : 0) << 7) |
          (e.hat ? (cfg.hat ?? 2) : (cfg.snare ?? 7)),
      )
      a.write(0x400f, 8)
    } else {
      a.write(0x4015, 15)
      a.write(0x4010, cfg.rate ?? 12)
      a.write(0x4011, 64)
      u.left = 0
      a.write(0x4015, 31)
    }
  }
  update(frame) {
    while (this.head < this.queue.length && this.queue[this.head].at <= frame) {
      const e = this.queue[this.head++],
        lane = this.channels[e.channel]
      if (e.op === 'note') {
        if (e.until <= frame) continue
        if (e.channel >= 3) {
          const last = lane.stack.at(-1)
          if (last?.at === e.at && last.priority > e.priority) continue
          lane.stack.length = 0
        }
        lane.stack.push(e)
      } else {
        const note = lane.stack.find((x) => x.id === e.id)
        if (!note) continue
        if (e.op === 'stop') note.until = frame
        if (e.op === 'bend') {
          note.notes[0] = e.m
          if (note === lane.current && e.channel < 3) this.tune(e.channel, e.m)
        }
        if (e.op === 'volume') {
          note.level = e.level
          if (note === lane.current) this.apu.units[e.channel].gain = e.level
        }
      }
      lane.change = frame
    }
    this.next = this.queue[this.head]?.at ?? Infinity
    for (let i = 0; i < 5; i++) {
      const lane = this.channels[i]
      if (frame >= lane.change) {
        let best = null
        lane.change = Infinity
        for (let j = lane.stack.length - 1; j >= 0; j--) {
          const x = lane.stack[j]
          if (x.until <= frame) lane.stack.splice(j, 1)
          else if (!best || x.priority > best.priority) best = x
        }
        if (best !== lane.current) {
          if (best) this.play(i, best, frame)
          else if (i === 4) this.apu.write(0x4015, 15)
          else this.apu.units[i].length = 0
          lane.current = best
        }
        if (best) {
          lane.change = best.until
          if (best.notes.length > 1 && i < 3) {
            const k = Math.floor((frame - best.at) / best.step)
            this.tune(i, best.notes[k % best.notes.length])
            lane.change = Math.min(lane.change, best.at + (k + 1) * best.step)
          }
        }
      }
      this.next = Math.min(this.next, lane.change)
    }
  }
  fill(out, first) {
    for (let j = 0; j < out.length; j++) {
      if (first + j >= this.next) this.update(first + j)
      out[j] = this.apu.sample()
    }
  }
}

if (typeof registerProcessor === 'function') {
  class ConsoleProcessor extends AudioWorkletProcessor {
    constructor(options) {
      super()
      this.player = new NesPlayer(sampleRate, options.processorOptions)
      this.port.onmessage = ({ data }) => {
        if (data === null) this.player = null
        else this.player?.push(data)
      }
    }
    process(inputs, outputs) {
      if (!this.player) return false
      this.player.fill(outputs[0][0], currentFrame)
      return true
    }
  }
  registerProcessor('nes-apu', ConsoleProcessor)
}

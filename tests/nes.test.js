import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  NesAPU,
  pulses,
  triangle,
  noiseStep,
  clocks,
  delta,
  kickSample,
  mixDac,
  period,
} from '../docs/nes-apu.js'
import { NesPlayer } from '../docs/nes-stream.js'
import { nesBank } from '../docs/nes.js'
import { conduct } from '../docs/conductor.js'
import { orchestrate } from '../docs/orchestra.js'

const rate = 48000
function note(channel, id = 1, changes = {}) {
  return {
    op: 'note',
    at: 0,
    notes: [69],
    id,
    channel,
    until: rate,
    step: 2400,
    level: 0.7,
    priority: 6,
    ...changes,
  }
}

test('NES pulse duty, stepped triangle and both 15-bit shift register periods', () => {
  assert.deepEqual(
    pulses.map((x) => x.toString(2).replaceAll('0', '').length),
    [1, 2, 4, 6],
  )
  assert.deepEqual(triangle.slice(0, 16), triangle.slice(16).reverse())
  assert.equal(new Set(triangle).size, 16)
  for (const short of [false, true]) {
    let value = 1,
      count = 0
    do {
      value = noiseStep(value, short)
      count++
    } while (value !== 1 && count < 32768)
    assert.equal(count, short ? 93 : 32767)
  }
})
test('NES actual audio stays tuned at both regional clocks', () => {
  for (const region of ['pal', 'ntsc']) {
    const clock = clocks[region]
    assert.equal(clock.dmc.length, 16)
    assert.equal(clock.noise.length, 16)
    for (const channel of [0, 1, 2]) {
      const p = new NesPlayer(rate, { region })
      p.push(note(channel))
      const x = new Float32Array(rate)
      p.fill(x, 0)
      const divider = period(440, channel === 2, clock)
      const f = clock.hz / ((channel === 2 ? 32 : 16) * (divider + 1))
      assert.ok(Math.abs(f - 440) < 2)
      let energy = 0,
        cos = 0,
        sin = 0
      for (let i = 4800; i < x.length; i++) {
        const angle = (2 * Math.PI * i * f) / rate
        cos += x[i] * Math.cos(angle)
        sin += x[i] * Math.sin(angle)
        energy += x[i] * x[i]
      }
      assert.ok(energy > 4)
      assert.ok((sin * sin + cos * cos) / ((rate - 4800) * energy) > 0.09)
    }
  }
})
test('NES sweeps differ by one tick, envelopes decay and triangle gates on its linear counter', () => {
  const apu = new NesAPU(rate)
  apu.write(0x4015, 15)
  for (const addr of [0x4000, 0x4004]) {
    apu.write(addr, 0)
    apu.write(addr + 1, 0x89)
    apu.write(addr + 2, 100)
    apu.write(addr + 3, 0)
  }
  apu.write(0x4008, 2)
  apu.write(0x400b, 0)
  apu.tick(true)
  assert.deepEqual(
    apu.units.slice(0, 2).map((x) => x.timer),
    [49, 50],
  )
  assert.equal(apu.units[0].length, 9)
  assert.equal(apu.units[0].decay, 15)
  assert.equal(apu.linear, 2)
  apu.tick(false)
  apu.tick(false)
  assert.equal(apu.linear, 0)
  assert.equal(apu.units[0].decay, 13)
  apu.write(0x4015, 0)
  assert.ok(apu.units.every((u) => !u.length))
})
test('DMC plays LSB first, holds the last DAC level, clamps and loops without overflow', () => {
  assert.equal(kickSample.length % 16, 1)
  assert.equal(delta(126, 1), 126)
  assert.equal(delta(1, 0), 1)
  const a = new NesAPU(rate)
  a.bytes = Uint8Array.of(1)
  a.write(0x4010, 0)
  a.write(0x4015, 16)
  a.sample()
  assert.equal(a.dac, 66)
  for (let i = 0; i < 200; i++) a.sample()
  assert.equal(a.dac, 52)
  assert.equal(a.playing, false)
  a.write(0x4010, 64)
  a.write(0x4015, 16)
  for (let i = 0; i < 400; i++) a.sample()
  assert.equal(a.playing, true)
  a.write(0x4015, 0)
  assert.equal(a.playing, false)
  assert.equal(mixDac(0, 0, 0, 0, 0), 0)
  assert.ok(mixDac(15, 15, 0, 0, 0) < 2 * mixDac(15, 0, 0, 0, 0))
  assert.ok(
    mixDac(0, 0, 15, 0, 110) - mixDac(0, 0, 0, 0, 110) < mixDac(0, 0, 15, 0, 0),
  )
})
test('Five shared hardware slots, interruptible arpeggios, snare priority and live note ownership', () => {
  const p = new NesPlayer(rate)
  for (let i = 0; i < 5; i++)
    p.push(note(i, i + 1, { notes: i === 1 ? [60, 64, 67] : [69] }))
  p.push(note(3, 7, { priority: 1, hat: true }))
  p.push(note(1, 9, { at: 1600, priority: 10, until: 4000 }))
  p.update(0)
  assert.deepEqual(
    p.channels.map((x) => x.current.id),
    [1, 2, 3, 4, 5],
  )
  assert.equal(p.apu.units[1].timer, period(261.63, false))
  p.update(1600)
  assert.equal(p.channels[1].current.id, 9)
  p.push({ op: 'stop', at: 2000, channel: 1, id: 99 })
  p.update(2000)
  assert.equal(p.channels[1].current.id, 9)
  p.update(4000)
  assert.equal(p.channels[1].current.id, 2)
  assert.equal(p.apu.units[1].timer, period(329.63, false))
  p.update(rate)
  assert.ok(p.channels.every((x) => !x.current))
})
test('The live and offline NES share a continuous clock across rendering blocks', () => {
  const signals = []
  for (const block of [128, 48000]) {
    const p = new NesPlayer(rate, {
      region: 'pal',
      five: true,
      decay2: 5,
      short: true,
    })
    for (let i = 0; i < 5; i++)
      p.push(note(i, i + 1, { at: 121 * i, notes: [48, 52, 56] }))
    p.push({ op: 'bend', channel: 0, id: 1, at: 11000, m: 65 })
    const x = new Float32Array(rate)
    for (let i = 0; i < rate; i += block) p.fill(x.subarray(i, i + block), i)
    signals.push(x)
  }
  assert.deepEqual(signals[0], signals[1])
})
test('Automatic, manual and paired routing only use NES voices for the NES device', () => {
  const nes = {
    id: 'nes',
    bank: nesBank,
    index: 0,
    fx: 'chip',
    bpm: 120,
    nes: { pulse1: 0 },
  }
  const events = [
    'voice',
    'melody',
    'bass',
    'chords',
    'kick',
    'snare',
    'hat',
  ].map((key, i) => ({
    part: i >= 4 ? 'drums' : key,
    kind: i >= 4 ? key : undefined,
    m: 60,
    t: 0,
    d: 0.42,
    v: 0.8,
    notes: key === 'chords' ? [60, 64, 67] : undefined,
  }))
  const roles = ['voice', 'melody', 'bass', 'chords', 'drums']
  for (const result of [
    conduct([nes], events),
    orchestrate(Object.fromEntries(roles.map((r) => [r, [nes]])), events, 120),
  ]) {
    assert.deepEqual(
      roles.slice(0, 4).map((r) => result[r][0].voice.key),
      ['nes0', 'nes1', 'nes2', 'nes1'],
    )
    assert.deepEqual(
      Object.values(result.drums[0].hits).map((h) => h.key),
      ['nes4', 'nes3', 'nes5'],
    )
    assert.match(result.voice[0].description, /12,5%/)
  }
  const pinned = conduct([{ ...nes, fixed: true, index: 1 }], events, {}, true)
  assert.equal(pinned.voice[0].voice.key, 'nes1')
  assert.equal(pinned.bass[0].voice.key, 'nes2')
  assert.ok(pinned.kick[0].hits.kick.key === 'nes4')
})

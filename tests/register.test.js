import test from 'node:test'
import assert from 'node:assert/strict'
import { analyze, arrangeLine, midi } from '../docs/dsp.js'
import {
  VoiceReference,
  estimateReference,
  registerShift,
  relativeNote,
  usesRegister,
} from '../docs/voice-register.js'

test('different starting registers produce the same relative melody from audio', () => {
  const sr = 24000
  for (const freq of [
    65.4, 82.4, 98, 110, 146.83, 196, 220, 293.66, 349.23, 440,
  ]) {
    const input = new Float32Array(sr * 3)
    for (let i = 0; i < input.length; i++) {
      const t = i / sr
      const degree = [0, -5, 7][Math.floor(t)]
      const phase = 2 * Math.PI * freq * (t % 1) * 2 ** (degree / 12)
      if (t % 1 > 0.08 && t % 1 < 0.92)
        input[i] =
          (0.18 + 0.03 * Math.sin(10 * t)) *
          (Math.sin(phase) +
            0.35 * Math.sin(2 * phase) +
            0.19 * Math.sin(3 * phase))
    }
    const data = analyze(input, sr, 'song')
    const center = estimateReference(data.frames)
    assert.ok(
      Math.abs(center - midi(freq)) < 0.3,
      freq + ' Hz measured as MIDI ' + center,
    )
    const shift = registerShift(center)
    const frames = data.frames.map((f) => ({
      ...f,
      m: relativeNote(f.m, shift),
    }))
    const score = arrangeLine(
      { ...data, frames },
      { mode: 'voice', scale: 'chrom', grid: 0, tune: 1 },
    )
    assert.deepEqual(
      score.filter((e) => e.d > 0.3).map((e) => e.m),
      [60, 55, 67],
      String(freq),
    )
  }
})
test('silent frames, whistles and octave errors cannot set the speaking pitch', () => {
  const detector = new VoiceReference()
  for (let i = 0; i < 120; i++) detector.feed(i % 2 ? null : midi(1760))
  assert.equal(detector.estimate(5), null)
  for (let i = 0; i < 150; i++)
    detector.feed(i < 15 ? 57 : 45 + 0.14 * Math.sin(i))
  assert.ok(Math.abs(detector.estimate(60) - 45) < 0.1)
  assert.equal(relativeNote(null, 15), null)
  assert.equal(relativeNote(midi(1760), 15), midi(1760))
  assert.equal(registerShift(null), 0)
  for (const mode of ['mix', 'beat', 'shout', 'create'])
    assert.equal(usesRegister(mode), false)
})
test('mixing the dry voice only moves the accompaniment by octaves', () => {
  for (const ref of [32, 41, 47, 55, 60, 63, 70]) {
    const shift = registerShift(ref, true)
    assert.equal(Math.abs(shift % 12), 0)
    assert.ok(Math.abs(relativeNote(ref, shift, true) - 60) <= 6)
    for (let n = 32; n < 100; n++)
      assert.ok(
        relativeNote(n, registerShift(ref)) <=
          relativeNote(n + 1, registerShift(ref)),
      )
  }
})

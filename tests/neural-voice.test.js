import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import {
  performanceGuide,
  singingInputs,
  singingOutput,
} from '../docs/singing-dsp.js'
import { describeLine, phoneticLine } from '../docs/vocal-score.js'
import { writeLyrics, validateLyrics } from '../docs/lyrics.js'
import { texts } from '../docs/lyric-lines.js'
import { phraseAffinity, durationChances } from '../docs/verse-model.js'
import { verseShape, pairFeatures } from '../docs/verse-features.js'

test('unchanged Apache-2.0 singing vocoder has attribution and release digest', () => {
  const folder = 'docs/singing/chiaki/'
  const network = readFileSync(folder + 'chiaki_vocoder_2026.12.2.onnx')
  assert.equal(
    createHash('sha256').update(network).digest('hex'),
    '9f322589d0cd2c7094764098702a0b948276bc7b6fc7eab6c5b3abea8c09d0d4',
  )
  assert.match(readFileSync(folder + 'NOTICE.txt', 'utf8'), /Chiaki\.C/)
  assert.match(readFileSync(folder + 'LICENSE', 'utf8'), /Apache License/)
})
test('multilingual verse search stays in the song topic and can produce alternatives', () => {
  for (const lang of Object.keys(texts)) {
    const variations = new Set()
    for (let seed = 87; seed < 106; seed++) {
      const opts = { lang, topic: 1, seed, bpm: 103, seconds: 15 }
      const text = writeLyrics(opts)
      assert.equal(writeLyrics(opts), text)
      const lines = validateLyrics(text, lang, 15)
      const [a, b] = lines
      const p = phraseAffinity(a, b)
      assert.ok(p > 0 && p < 1, lang)
      const features = pairFeatures(verseShape(a), verseShape(b))
      assert.equal(features.length, 20)
      assert.ok(features.every((x) => x >= 0 && x <= 1))
      for (const line of lines)
        assert.ok(texts[lang][1].split(/[|/]/).includes(line))
      variations.add(text)
    }
    assert.ok(variations.size >= 3, lang)
  }
})
test('learned note lengths use syllable context and downbeats', () => {
  const s = '$bˈa nɐ nɐ,$'
  const line = describeLine(
    s,
    Array(s.length).fill(3),
    new Float32Array(6 * s.length).fill(4),
  )
  assert.equal(line.nuclei.length, 3)
  const off = durationChances(line.nuclei, 1, 0)
  const on = durationChances(line.nuclei, 1, 1)
  assert.ok(Math.abs(on.reduce((a, b) => a + b, 0) - 1) < 1e-6)
  assert.ok(off[0] > on[0])
  assert.ok(on.every(Number.isFinite))
  const vocab = JSON.parse(readFileSync('docs/singing/vocab.json'))
  assert.ok(!phoneticLine('t_eɪ_ŋ', 'pt-BR', vocab).includes('ŋ'))
})
test('singing guide retains the score clock and evolves between repeated notes', () => {
  const hz = 220
  const guide = Float32Array.from(
    { length: 24000 },
    (_, k) => Math.sin((2 * Math.PI * hz * k) / 24000) * 0.11,
  )
  const line = {
    nuclei: [{ center: 8, strong: true }, { center: 24 }],
    symbols: '$a a,$',
    pitch: new Float32Array(80).fill(hz),
  }
  const slot = {
    t: 1,
    until: 2.43,
    notes: [
      { m: 57, t: 1, d: 0.65, v: 0.8 },
      { m: 57, t: 1.65, d: 0.78, v: 0.72 },
    ],
  }
  const plan = singingInputs(guide, line, slot)
  assert.equal(plan.mel.length, 128 * plan.frames)
  assert.equal(plan.f0.length, plan.frames)
  assert.ok(plan.mel.every(Number.isFinite))
  assert.ok(plan.f0.every((x) => x > 190 && x < 240))
  const mid = plan.f0.slice(32, 54)
  assert.ok(Math.max(...mid) - Math.min(...mid) > 1)
  assert.deepEqual(plan.f0, singingInputs(guide, line, slot).f0)
  const wave = Float32Array.from(
    { length: plan.frames * 512 },
    (_, i) => 0.1 * Math.sin((2 * Math.PI * i * hz) / 44100),
  )
  const out = singingOutput(wave, plan)
  assert.ok(out.pcm.every((x) => Number.isFinite(x) && Math.abs(x) < 1))
  assert.ok(Math.abs(out.t + out.pcm.length / 24000 - slot.until) < 1 / 24000)
  assert.throws(() => singingOutput(wave.slice(1), plan))
})

test('vowels get extra decoder frames without changing consonants or cached verses', () => {
  const frames = 48
  const line = {
    frames,
    nuclei: [{ center: 9, strong: true }, { center: 25 }, { center: 36 }],
    pitch: new Float32Array(frames * 2).fill(170),
    energy: new Float32Array(frames * 2).fill(6),
    articulation: Float32Array.from({ length: 512 * frames }, (_, i) => i),
  }
  line.pitch.fill(0, 0, 8)
  const orig = structuredClone(line)
  const slot = {
    notes: [
      { m: 60, d: 1, v: 0.7 },
      { m: 62, d: 0.15, v: 0.6 },
      { m: 64, d: 0.55, v: 0.6 },
    ],
  }
  const guide = performanceGuide(line, slot, 'female', 'soft')
  const n = guide.line.frames
  assert.deepEqual(line, orig)
  assert.ok(n > frames && n <= frames + 8)
  assert.equal(guide.line.nuclei[1].extra, 0)
  assert.equal(guide.articulation.length, n * 512)
  assert.equal(guide.pitch.length, n * 2)
  assert.equal(guide.energy.length, n * 2)
  assert.ok(guide.pitch.every(Number.isFinite))
  assert.ok(guide.pitch.slice(0, 8).every((x) => x === 0))
  for (const c of [0, 11, 511]) {
    const a = guide.articulation.slice(c * n, (c + 1) * n)
    assert.equal(a[0], c * frames)
    assert.equal(a.at(-1), (c + 1) * frames - 1)
    for (let i = 1; i < n; i++)
      assert.ok(a[i] > a[i - 1] && a[i] - a[i - 1] <= 1.001)
  }
})

test('Hyperpop locks to the score before synthesis, preserving time and voiceless gaps', () => {
  const guide = Float32Array.from(
    { length: 24000 },
    (_, i) => 0.15 * Math.sin((2 * Math.PI * 220 * i) / 24000),
  )
  const line = {
    nuclei: [{ center: 8, strong: true }, { center: 23 }],
    symbols: '$a a,$',
    pitch: new Float32Array(80).fill(220),
  }
  line.pitch.fill(0, 0, 10)
  const slot = {
    t: 1,
    until: 2.45,
    notes: [
      { t: 1, m: 57, d: 0.7, v: 0.74 },
      { t: 1.7, m: 62, d: 0.75, v: 0.64 },
    ],
  }
  const [pop, soft, off] = ['hyperpop', 'soft', 'off'].map((mode) =>
    singingInputs(guide, line, slot, mode),
  )
  const natural = singingInputs(guide, line, slot, 'natural')
  assert.deepEqual(natural.f0, singingInputs(guide, line, slot).f0)
  assert.notDeepEqual(natural.f0, pop.f0)
  const err = (plan) =>
    plan.f0.reduce((sum, x, i) => {
      const age = plan.t + ((i + 0.5) * 512) / 44100 - 1
      if (!x || age < 0.1 || age > 0.56) return sum
      return sum + Math.abs(Math.log2(x / 220))
    }, 0)
  assert.ok(err(pop) < err(soft) && err(soft) < err(off))
  assert.ok(pop.f0.includes(0))
  const after = Math.ceil(((1.72 - pop.t) * 44100) / 512)
  assert.ok(Math.abs(pop.f0[after] - 293.665) < 3)
  for (const plan of [soft, off]) {
    assert.equal(plan.length, pop.length)
    assert.equal(plan.t, pop.t)
    assert.deepEqual(
      plan.f0.map((x) => Number(x > 0)),
      pop.f0.map((x) => Number(x > 0)),
    )
  }
})

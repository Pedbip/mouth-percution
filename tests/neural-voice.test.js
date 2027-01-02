import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { singingInputs, singingOutput } from '../docs/singing-dsp.js'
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

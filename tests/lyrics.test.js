import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import {
  writeLyrics,
  validateLyrics,
  singingScore,
  placeLines,
  lyricLanguage,
} from '../docs/lyrics.js'
import { texts } from '../docs/lyric-lines.js'
import {
  conductVoice,
  masterVocal,
  phoneticLine,
  tempoCurve,
} from '../docs/vocal-score.js'

test('all lyric plans use complete lines in a single language and topic', () => {
  const list = JSON.parse(readFileSync('docs/singing/languages.json'))
  assert.equal(new Set(list.map((x) => x[0])).size, 131)
  assert.equal(Object.keys(texts).length, 14)
  for (const [lang, topics] of Object.entries(texts)) {
    assert.ok(
      list.some(([id]) => lyricLanguage(id) === lang),
      lang,
    )
    assert.equal(topics.length, 3)
    for (const [topic, bank] of topics.entries()) {
      const lines = bank.split(/[|/]/)
      for (const line of lines) validateLyrics(line, lang, 15)
      for (const seconds of [5, 15, 25, 45, 60, 600]) {
        for (let seed = 0; seed < 12; seed++) {
          const text = writeLyrics({ lang, topic, seed, seconds })
          for (const line of validateLyrics(text, lang, seconds))
            assert.ok(lines.includes(line))
        }
      }
    }
  }
  assert.equal(writeLyrics({ lang: 'fi', topic: 0, seed: 0, seconds: 60 }), '')
})
test('refuse noise, repetition, bad scripts, ambiguous readings and oversized input', () => {
  for (const sample of [
    '',
    '12',
    'bcdfgh',
    'asdfasdf',
    'vento vento vento',
    'a\nb\nb\nb',
    'a'.repeat(130),
    'lala'.repeat(8),
    'مرحبا',
  ]) {
    assert.throws(() => validateLyrics(sample, 'pt-BR', 40))
  }
  assert.throws(() => validateLyrics('窓', 'ja', 60))
  assert.throws(() => validateLyrics('Sol\nLua', 'pt', 2))
  assert.throws(() => phoneticLine('(en) read (fr)', 'fr', {}))
  assert.throws(() => masterVocal(new Float32Array(500)))
})
test('lead takes priority, registers adapt by octave, phrases stay within song', () => {
  const score = singingScore([
    { kind: 'kick', m: 1, d: 1, t: 0 },
    { part: 'bass', m: 24, d: 2, t: 0 },
    ...Array.from({ length: 30 }, (_, i) => ({
      t: i,
      d: 1,
      m: 60 + (i % 4),
      part: 'voice',
    })),
    { raw: true, t: 0, m: 9, d: 3, part: 'voice' },
  ])
  assert.equal(score.length, 30)
  for (const gender of ['female', 'male']) {
    const slots = placeLines(
      score,
      [{ frames: 90 }, { frames: 60 }],
      120,
      96,
      gender,
      true,
    )
    assert.ok(slots.length > 2)
    let last = 0
    for (const slot of slots) {
      assert.ok(slot.t >= last)
      last = slot.t + slot.frames / 40
      assert.ok(last <= 120)
      assert.ok(
        slot.notes.every(
          (e) =>
            e.m >= (gender === 'male' ? 48 : 60) &&
            e.m <= (gender === 'male' ? 51 : 63),
        ),
      )
    }
  }
  assert.throws(() => placeLines([], [], 15, 90, 'female', false))
  assert.throws(() =>
    placeLines(score, [{ frames: 450 }], 3, 90, 'male', false),
  )
})
test('pitch follows guide notes, unvoiced consonants remain unpitched', () => {
  const timing = tempoCurve('$kˈa.$', 4)
  assert.ok(timing[3] < timing[1])
  const line = {
    frames: 40,
    pitch: new Float32Array(80).fill(182),
    energy: new Float32Array(80).fill(3),
    articulation: new Float32Array(40 * 512),
  }
  line.pitch[0] = 0
  const { pitch } = conductVoice(
    line,
    {
      frames: 40,
      notes: [
        { t: 0, m: 60, v: 0.5 },
        { t: 0.5, m: 67, v: 0.7 },
      ],
    },
    'female',
  )
  assert.equal(pitch[0], 0)
  assert.ok(Math.abs(pitch[24] - 261.63) < 7)
  assert.ok(Math.abs(pitch[66] - 392) < 10)
})

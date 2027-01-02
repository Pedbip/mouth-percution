import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import {
  writeLyrics,
  validateLyrics,
  singingScore,
  placeLines,
  lyricLanguage,
  lyricCount,
} from '../docs/lyrics.js'
import { texts } from '../docs/lyric-lines.js'
import { accompany } from '../docs/vocal-plan.js'
import { composeIdea, idea } from '../docs/generator.js'
import {
  conductVoice,
  describeLine,
  sustain,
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
      [phrase(8), phrase(5)],
      120,
      96,
      gender,
      true,
    )
    assert.equal(slots.length, 2, 'only sing the text shown in the editor')
    let last = 0
    for (const slot of slots) {
      assert.ok(slot.t >= last)
      last = slot.until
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
  assert.throws(() => placeLines(score, [phrase(40)], 3, 90, 'male', false))
})
test('pitch follows guide notes, unvoiced consonants remain unpitched', () => {
  const timing = tempoCurve('$kˈa.$', 4)
  assert.ok(timing[3] < timing[1])
  const line = {
    frames: 40,
    nuclei: [{ center: 2 }, { center: 22 }],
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

function phrase(n) {
  const s = '$' + 'ta '.repeat(n) + '$'
  return describeLine(
    s,
    Array.from(s, () => 3),
    [6],
  )
}
test('automatic lyrics cover the requested time once, leaving room for an ending', () => {
  for (const bpm of [40, 100, 160, 240]) {
    let previous = 0
    for (const seconds of [15, 30, 60, 120, 300, 600]) {
      const text = writeLyrics({
        lang: 'pt-BR',
        topic: 0,
        seed: 874,
        seconds,
        bpm,
      })
      const lines = validateLyrics(text, 'pt-BR', seconds)
      assert.equal(lines.length, lyricCount(seconds, bpm))
      assert.ok(lines.length >= previous)
      previous = lines.length
      const score = Array.from(
        { length: Math.ceil((seconds * bpm) / 60) },
        (_, i) => ({ m: 60 + (i % 5), t: (i * 60) / bpm, d: 0.4, v: 0.7 }),
      )
      const clips = placeLines(
        score,
        lines.map((x, i) => phrase(6 + (i % 4))),
        seconds,
        bpm,
        'male',
        true,
      )
      assert.equal(clips.length, lines.length)
      assert.ok(
        clips.at(-1).until >= seconds - 6 && clips.at(-1).until <= seconds,
      )
      assert.ok(clips.every((c, i) => !i || c.t - clips[i - 1].until >= 0.29))
    }
  }
  assert.ok(lyricCount(120, 160) > lyricCount(120, 60))
})

test('syllables anchor to a single clock for all generated styles, including extreme tempos', () => {
  for (const style of ['pop', 'brisa', 'chip', 'handpan', 'space', 'dance']) {
    for (const bpm of [40, 76, 100, 145, 240]) {
      const plan = idea(19, 15, style, ['omni'], 'clean')
      const { events, form } = composeIdea(plan, { ...plan, bpm })
      const score = singingScore(events)
      const words = [phrase(8), phrase(9), phrase(6), phrase(6)]
      const clips = placeLines(score, words, 15, bpm, 'female', true, form)
      assert.equal(clips.length, 4)
      let end = 0
      const paired = accompany(events, { clips, gain: 0.8 })
      for (const clip of clips) {
        assert.ok(clip.t >= end + 0.285 && clip.until <= 15, style + ' ' + bpm)
        assert.ok(
          Math.abs(
            ((clip.t * bpm) / 60) * 2 - Math.round(((clip.t * bpm) / 60) * 2),
          ) < 0.001,
        )
        end = clip.until
        assert.equal(clip.notes.length, words[clip.index].nuclei.length)
        for (const n of clip.notes) {
          assert.ok(n.d >= 0.105 && n.m >= 54 && n.m <= 72)
          if (n.hit)
            assert.ok(
              score.some(
                (e) => Math.abs(e.t - n.t) < 0.07 && (e.m - n.m) % 12 === 0,
              ),
            )
          assert.ok(
            paired.some(
              (e) =>
                e.part === 'melody' && e.t === n.t && (e.m - n.m) % 12 === 0,
            ),
          )
        }
      }
      assert.deepEqual(
        paired.filter((e) => e.part === 'bass' || e.part === 'drums'),
        events.filter((e) => e.part === 'bass' || e.part === 'drums'),
      )
      assert.equal(accompany(events, null), events)
      assert.equal(accompany(events, { gain: 0, clips }), events)
    }
  }
})

test('vowels hold to the score and the clip stops exactly on the musical release', () => {
  const s = '$mˈaɪ nˈa.$'
  const line = describeLine(
    s,
    Array.from(s, () => 3),
    [5],
  )
  assert.equal(line.nuclei.length, 2)
  const pcm = Float32Array.from(
    { length: line.frames * 600 },
    (_, i) => 0.13 * Math.sin((i * 2 * Math.PI * 220) / 24000),
  )
  const notes = [
    { t: 1, d: 0.44, m: 57, v: 0.8 },
    { t: 1.44, d: 0.9, m: 57, v: 0.7 },
  ]
  const result = sustain(pcm, line, { t: 1, until: 2.34, notes })
  assert.ok(Math.abs(result.t + result.pcm.length / 24000 - 2.34) < 1 / 24000)
  assert.ok(result.pcm.every(Number.isFinite))
  const held = result.pcm.slice(-10560, -4320)
  assert.ok(held.some((x) => Math.abs(x) > 0.04))
  let count = 0
  for (let j = 1; j < held.length; j++)
    if (held[j - 1] < 0 && held[j] >= 0) count++
  assert.ok(Math.abs((count * 24000) / held.length - 220) < 8)
})

test('on a held chord the vocal gives stress space and avoids mechanical alternation', () => {
  const chord = { triad: [60, 64, 67] }
  const line = {
    symbols: 'x',
    frames: 50,
    nuclei: Array.from({ length: 8 }, (_, i) => ({
      word: i % 2 === 0,
      strong: i % 2 === 0,
      minimum: 0.13,
    })),
  }
  const [slot] = placeLines(
    [{ t: 0.6, m: 60, d: 6, v: 0.68 }],
    [line],
    5,
    100,
    'female',
    false,
    [chord, chord],
  )
  const notes = slot.notes
  assert.equal(notes[0].m, 60)
  assert.ok(notes.every((n) => chord.triad.includes(n.m)))
  const strong = notes
    .filter((_, i) => i % 2 === 0)
    .reduce((s, n) => s + n.d, 0)
  assert.ok(strong > 0.55 * (slot.until - slot.t))
  assert.ok(new Set(notes.map((n) => n.m)).size > 1)
  assert.ok(notes.some((n, i) => i >= 2 && n.m !== notes[i - 2].m))
})

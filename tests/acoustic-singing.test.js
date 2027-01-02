import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, statSync } from 'node:fs'
import { createHash } from 'node:crypto'
import {
  acousticLanguage,
  shapePitch,
  voicePlan,
} from '../docs/singing-phones.js'
import { describeLine } from '../docs/vocal-score.js'

const dir = 'docs/singing/voice-183/'
const bank = JSON.parse(readFileSync(dir + 'map.json', 'utf8'))
const sum = (xs) => xs.reduce((a, b) => a + b, 0)
test('the local singer has its credits, terms and all browser model assets', () => {
  assert.match(readFileSync(dir + 'terms.txt', 'utf8'), /Credit the voicebank/)
  assert.match(
    readFileSync('docs/index.html', 'utf8'),
    /Vocal: CHiAKi \(DiffSinger\)/,
  )
  for (const spec of Object.values(bank.files)) {
    let bytes = 0
    for (const [name, hash] of spec.parts) {
      const path = dir + name
      bytes += statSync(path).size
      assert.equal(
        'sha384-' +
          createHash('sha384').update(readFileSync(path)).digest('base64'),
        hash,
      )
    }
    assert.equal(bytes, sum(spec.lengths))
    assert.equal(spec.lengths.at(-1), 384 * 4)
  }
})
test('use the acoustic model only for full performances in supported languages', () => {
  for (const tag of ['pt-BR', 'pt', 'it', 'en-US', 'en-GB', 'es']) {
    assert.equal(acousticLanguage(tag, 'female', false), tag.split('-')[0])
    assert.equal(acousticLanguage(tag, 'male', false), null)
    assert.equal(acousticLanguage(tag, 'female', true), null)
  }
  assert.equal(acousticLanguage('ja', 'female', false), null)
})
test('consonants, breathing space, score and waveform clocks agree at different tempi', () => {
  for (const [code, s] of [
    ['pt', '$ʊ poɾtˈɐ̃ʊ̃ xˈɐ̃ŋʒi bˌaɪʃˈiɲʊ,$'],
    ['pt', '$eʊ vowtˈeɪ pra fikˈar,$'],
    ['en', '$ðə dɹˈʌmz ɑːɹ kˈɔːlɪŋ ˌʌs,$'],
    ['es', '$la kˈaʎe wˈele a ʎˈuβja,$'],
    ['it', '$il tˌʊo zɡwˈardo mɪ kjˈama,$'],
  ]) {
    const line = describeLine(
      s,
      Array(s.length).fill(3),
      new Float32Array(s.length * 6).fill(6),
    )
    for (const d of [0.106, 0.41, 0.83]) {
      const t = 0.32
      const notes = line.nuclei.map((q, i) => ({ m: 60 + i, t: t + i * d, d }))
      const until = t + notes.length * d
      const plan = voicePlan(line, { index: 1, notes, t, until }, code, bank)
      assert.equal(plan.ids.length, plan.durations.length)
      assert.equal(plan.ids.length, plan.languages.length)
      assert.ok(plan.durations.every((n) => n > 0 && Number.isInteger(n)))
      assert.ok(plan.noteDur.every((n) => n > 0))
      assert.equal(sum(plan.durations), plan.frames)
      assert.equal(sum(plan.noteDur), plan.frames)
      assert.equal(plan.grid.length, plan.frames)
      assert.equal(plan.noteDur.length, plan.noteMidi.length)
      assert.ok(Math.abs(plan.t + plan.length / 24000 - until) < 1 / 24000)
      assert.ok(plan.t >= 0)
      if (code === 'pt')
        assert.ok(
          plan.ids.includes(bank.tokens[s.includes('̃') ? 'pt/an' : 'pt/r']),
        )
    }
  }
})
test('the natural performance follows predicted phrasing more closely than Hyperpop', () => {
  const grid = new Float32Array(80).fill(60)
  grid.fill(65, 40)
  const predicted = grid.map((m, i) => m + 0.5 * Math.sin(0.6 * i))
  // Simulate a singer sliding through the step between the two notes.
  predicted.set([60.5, 61.4, 62, 63, 63.6, 64.5], 37)
  const natural = shapePitch(grid, predicted, 'natural')
  const pop = shapePitch(grid, predicted, 'hyperpop')
  assert.ok(Math.abs(pop[14] - 60) < 0.08)
  assert.ok(Math.abs(natural[14] - 60) > 0.25)
  assert.ok(natural[39] > pop[39] && natural[40] < pop[40])
  predicted[12] = 110
  assert.ok(shapePitch(grid, predicted, 'natural')[12] < 62)
})

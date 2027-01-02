import { chromium } from 'playwright'
import { host } from '../tools/server.js'
import { readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'

// Estimate the pitch from the exported, dry waveform without using the
// intended pitch as a search prior. Ignore consonants with no stable period.
function checkTuning(wav, phrases) {
  const rate = wav.readUInt32LE(24)
  const measured = []
  for (const { t, d, m } of phrases.flatMap((p) => p.notes)) {
    if (d < 0.19) continue
    const notes = []
    for (
      let offset = 0.025;
      offset < Math.min(0.21, d * 0.57);
      offset += 0.02
    ) {
      const at = Math.round((t + offset) * rate)
      const x = Float64Array.from({ length: 550 }, (_, i) =>
        wav.readInt16LE(44 + 4 * (at + 4 * i)),
      )
      const corr = Array.from({ length: 130 }, (_, lag) => {
        let sum = 0
        for (let i = lag; i < x.length; i++) sum += x[i] * x[i - lag]
        return sum
      })
      const peaks = corr
        .map((_, i) => i)
        .filter(
          (i) =>
            i > 15 &&
            corr[i] > corr[0] * 0.5 &&
            corr[i] > corr[i - 1] &&
            corr[i] >= corr[i + 1],
        )
      if (!peaks.length) continue
      const high = Math.max(...peaks.map((i) => corr[i]))
      const k = peaks.find((i) => corr[i] >= high * 0.92)
      const p =
        k +
        (0.5 * (corr[k - 1] - corr[k + 1])) /
          (corr[k - 1] + corr[k + 1] - 2 * corr[k])
      notes.push(69 + 12 * Math.log2(rate / 4 / p / 440))
    }
    if (notes.length >= 2) {
      notes.sort((a, b) => a - b)
      measured.push(Math.abs(notes[Math.floor(notes.length / 2)] - m))
    }
  }
  measured.sort((a, b) => a - b)
  const median = measured[Math.floor(measured.length / 2)]
  assert.ok(
    measured.length >= 12 && median < 0.45,
    'vocal pitch no longer follows score',
  )
  console.log(
    'Dry WAV',
    measured.length,
    'notes measured, median absolute pitch error',
    Math.round(median * 100),
    'cents',
  )
}

const b = await chromium.launch()
const s = process.env.TEST_URL ? null : host(4307)
try {
  const p = await b.newPage({ viewport: { width: 360, height: 860 } })
  await p.addInitScript(() => {
    window.vocalPhrases = []
    window.Worker = class extends Worker {
      constructor(...args) {
        super(...args)
        this.addEventListener('message', ({ data }) => {
          if (data?.notes && data?.pcm)
            window.vocalPhrases.push({
              notes: data.notes,
              t: data.t,
              until: data.until,
              frames: data.pcm.length,
            })
        })
      }
    }
  })
  const errors = []
  const requests = []
  p.on('pageerror', (e) => errors.push(e.message))
  p.on('request', (r) => requests.push(r.url()))
  const tap = (id) => p.click('#' + id)
  const status = () => p.textContent('#lyricStatus')
  const wav = async () => {
    const download = p.waitForEvent('download', { timeout: 60000 })
    await tap('save')
    const buf = await readFile(await (await download).path())
    assert.equal(buf.toString('ascii', 0, 4), 'RIFF')
    let peak = 0,
      sq = 0
    assert.equal(buf.readUInt32LE(4) + 8, buf.length)
    const bytes = buf.readUInt32LE(40)
    for (let i = 44; i < 44 + bytes; i += 2) {
      const y = buf.readInt16LE(i) / 32768
      peak = Math.max(peak, Math.abs(y))
      sq += y * y
    }
    const rms = Math.sqrt(sq / (bytes / 2))
    console.log('WAV', buf.length, peak, rms)
    assert.ok(peak > 0.05 && peak < 1 && rms > 0.003)
    return buf
  }
  await p.goto(process.env.TEST_URL || 'http://127.0.0.1:4307')
  await p.waitForSelector('#play:enabled')
  await p.waitForFunction(
    () => document.querySelector('#lyricLang').options.length === 131,
  )
  assert.equal(await p.inputValue('#songSinger'), 'none')
  assert.ok(await p.isHidden('#singer'))
  assert.equal(
    requests.some((x) => x.includes('.onnx')),
    false,
  )
  await tap('create')
  await p.fill('#genBpm', '100')
  await p.press('#genBpm', 'Enter')
  await p.fill('#genSeconds', '15')
  await p.selectOption('#songSinger', 'female')
  assert.match(await p.textContent('#generate'), /Gerar e cantar/)
  assert.equal(await p.inputValue('#vocalTune'), 'natural')
  assert.ok(await p.isVisible('#singCredit'))
  assert.match(await p.textContent('#voiceNatural'), /DiffSinger/)
  assert.equal(await p.textContent('#singSize'), '320')
  await p.selectOption('#vocalTune', 'hyperpop')
  assert.match(await p.textContent('#tuneHint'), /trocas rápidas/)
  await p.selectOption('#vocalTune', 'natural')
  assert.ok(
    await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  )
  assert.ok(!(await p.isChecked('#quickVocal')))
  assert.equal(
    await p.evaluate(() => document.documentElement.scrollWidth),
    360,
  )
  const draft = () => p.inputValue('#lyricText')
  assert.equal((await draft()).split('\n').length, 4)
  await p.fill('#genSeconds', '60')
  assert.equal((await draft()).split('\n').length, 12)
  await p.fill('#genSeconds', '600')
  assert.equal((await draft()).split('\n').length, 120)
  await p.fill('#genSeconds', '60')
  await p.fill('#genBpm', '60')
  await p.press('#genBpm', 'Enter')
  assert.ok((await draft()).split('\n').length < 12)
  await p.fill('#genBpm', '100')
  await p.press('#genBpm', 'Enter')
  assert.match(await p.textContent('#lyricSize'), /12 versos · 1:00 · 100 BPM/)
  await p.selectOption('#lyricLang', 'es')
  assert.ok((await draft()).length > 50)
  await p.selectOption('#lyricLang', 'pt-BR')
  await p.fill('#lyricText', 'aaaaargh')
  await tap('lyricApply')
  assert.match(await status(), /repeti/)
  const song =
    'O portão range baixinho\nA chave ainda dá a volta\nGuarda o meu lugar\nEu voltei pra ficar'
  await p.fill('#lyricText', song)
  await p.fill('#genSeconds', '15')
  assert.equal(await draft(), song)
  await tap('lyricApply')
  assert.match(await status(), /confirme/)
  await tap('lyricRead')
  await tap('lyricApply')
  await p.waitForSelector('#lyricStop:visible')
  await tap('lyricStop')
  await p.waitForFunction(() =>
    document.querySelector('#lyricStatus').textContent.includes('cancelada'),
  )
  await tap('lyricApply')
  await p.waitForFunction(
    () =>
      document
        .querySelector('#lyricStatus')
        .innerText.startsWith('Voz pronta') ||
      document.querySelector('#lyricStatus').classList.contains('error'),
    null,
    { timeout: 240000 },
  )
  console.log(await status())
  assert.match(await status(), /^Voz pronta · 4/)
  await p.waitForSelector('#play[aria-label="Pausar"]')
  await p.waitForFunction(
    () =>
      document.querySelector('#karaoke').textContent.includes('portão') &&
      document.querySelector('#sungPitch').textContent,
  )
  const phrases = await p.evaluate(() => window.vocalPhrases)
  assert.deepEqual(
    phrases.map((c) => c.notes.length),
    [8, 9, 6, 6],
  )
  for (const phrase of phrases) {
    assert.ok(
      Math.abs(phrase.t + phrase.frames / 24000 - phrase.until) < 1 / 24000,
    )
    const first = phrase.notes[0].t / 0.6
    assert.ok(Math.abs(first - Math.round(first)) < 0.001)
  }
  await tap('play')
  const workers = () =>
    requests.filter((x) => x.includes('singer-worker.js')).length
  const vocoders = () =>
    requests.filter((x) => x.endsWith('/chiaki_vocoder_2026.12.2.onnx')).length
  const count = workers()
  assert.equal(vocoders(), 1)
  assert.ok(requests.some((x) => x.endsWith('/voice-183/vowels1.bin')))
  assert.ok(!requests.some((x) => x.endsWith('/sing.onnx')))
  const mix = await wav()
  await tap('onlyVocal')
  const dry = await wav()
  for (const file of [mix, dry]) {
    assert.equal(file.readUInt32LE(40), 15 * 44100 * 4)
    const info = file.subarray(44 + file.readUInt32LE(40))
    assert.equal(info.toString('ascii', 0, 4), 'LIST')
    assert.match(info.toString('ascii', 20), /Vocal: CHiAKi/)
  }
  assert.ok(!mix.equals(dry))
  checkTuning(dry, phrases)
  await p.selectOption('#vocalFx', 'echo')
  const echo = await wav()
  assert.ok(!echo.equals(dry))
  assert.equal(count, workers())

  // Preview keeps the melody and editor, skips the singing vocoder and
  // must never replace a cached full-quality render under the same key.
  await p.selectOption('#vocalFx', 'dry')
  await p.selectOption('#vocalTune', 'off')
  assert.match(await p.textContent('#tuneHint'), /livres/)
  await p.selectOption('#vocalTune', 'soft')
  assert.match(await p.textContent('#tuneHint'), /transições suaves/)
  assert.ok(await p.isChecked('#lyricRead'))
  await tap('quickVocal')
  assert.ok(await p.isHidden('#singCredit'))
  assert.equal(await draft(), song)
  await tap('lyricApply')
  await p.waitForFunction(
    () =>
      document
        .querySelector('#lyricStatus')
        .textContent.startsWith('Prévia pronta') ||
      document.querySelector('#lyricStatus').classList.contains('error'),
    null,
    { timeout: 240000 },
  )
  assert.match(await status(), /^Prévia pronta · 4/)
  await p.waitForSelector('#play[aria-label="Pausar"]')
  await tap('play')
  assert.equal(vocoders(), 1)
  assert.equal(workers(), count + 1)
  const preview = await wav()
  assert.ok(!preview.equals(dry))
  assert.ok(!preview.includes('CHiAKi'))
  const beforeImport = workers()
  await tap('returnTrack')
  assert.equal(await p.inputValue('#vocalTune'), 'natural')
  assert.ok(!(await p.isChecked('#quickVocal')))
  assert.ok(await p.isHidden('#singer'))
  assert.equal(await p.inputValue('#songSinger'), 'none')
  assert.ok(await p.isHidden('#lyricFields'))
  await p.setInputFiles('#file', 'tests/band.mp3')
  await p.waitForFunction(
    () => document.querySelector('#track').textContent === 'band.mp3',
  )
  await p.waitForSelector('#play:enabled')
  assert.ok(await p.isHidden('#singer'))
  await tap('create')
  await p.selectOption('#songSinger', 'male')
  await wav()
  assert.equal(
    beforeImport,
    workers(),
    'An imported MP3 must never start the generated singer',
  )
  await tap('returnTrack')
  assert.equal(await p.inputValue('#songSinger'), 'none')
  assert.deepEqual(errors, [])
  console.log(
    'Singing, cancellation, lyric review, karaoke, cached dry and FX export OK',
  )
} finally {
  await b.close()
  s?.close()
}

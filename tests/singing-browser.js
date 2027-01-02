import { chromium } from 'playwright'
import { host } from '../tools/server.js'
import { readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'

const b = await chromium.launch()
const s = process.env.TEST_URL ? null : host(4307)
try {
  const p = await b.newPage({ viewport: { width: 360, height: 860 } })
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
    for (let i = 44; i < buf.length; i += 2) {
      const y = buf.readInt16LE(i) / 32768
      peak = Math.max(peak, Math.abs(y))
      sq += y * y
    }
    const rms = Math.sqrt(sq / ((buf.length - 44) / 2))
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
  assert.equal(
    requests.some((x) => x.includes('.onnx')),
    false,
  )
  await tap('create')
  await p.fill('#genSeconds', '15')
  await p.selectOption('#songSinger', 'female')
  assert.equal(
    await p.evaluate(() => document.documentElement.scrollWidth),
    360,
  )
  const draft = () => p.inputValue('#lyricText')
  assert.equal((await draft()).split('\n').length, 4)
  await p.fill('#genSeconds', '60')
  assert.equal((await draft()).split('\n').length, 14)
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
  await p.waitForFunction(() =>
    document.querySelector('#karaoke').textContent.includes('portão'),
  )
  await tap('play')
  const workers = () =>
    requests.filter((x) => x.includes('singer-worker.js')).length
  const count = workers()
  const mix = await wav()
  await tap('onlyVocal')
  const dry = await wav()
  assert.ok(!mix.equals(dry))
  await p.selectOption('#vocalFx', 'echo')
  const echo = await wav()
  assert.ok(!echo.equals(dry))
  assert.equal(count, workers())
  await p.selectOption('#songSinger', 'none')
  assert.ok(await p.isHidden('#lyricFields'))
  assert.deepEqual(errors, [])
  console.log(
    'Singing, cancellation, lyric review, karaoke, cached dry and FX export OK',
  )
} finally {
  await b.close()
  s?.close()
}

import { chromium } from 'playwright'
import { mkdir, writeFile, readFile } from 'node:fs/promises'
import path from 'node:path'
import assert from 'node:assert/strict'
import { host } from '../tools/server.js'
import { wav } from '../docs/audio.js'

const sr = 48000
await mkdir('.tmp', { recursive: true })
const micFile = path.resolve('.tmp/nes-microphone.wav')
const audio = Float32Array.from(
  { length: sr * 4 },
  (_, i) => 0.26 * Math.sin((220 * i * 2 * Math.PI) / sr),
)
await writeFile(
  micFile,
  new Uint8Array(
    await wav({
      numberOfChannels: 1,
      sampleRate: sr,
      length: audio.length,
      getChannelData: () => audio,
    }).arrayBuffer(),
  ),
)
const browser = await chromium.launch({
  args: [
    '--use-fake-ui-for-media-stream',
    '--use-fake-device-for-media-stream',
    '--use-file-for-fake-audio-capture=' + micFile,
  ],
})
const server = process.env.TEST_URL ? null : host(4293)
try {
  const p = await browser.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  })
  p.setDefaultTimeout(14000)
  const errors = [],
    banks = []
  p.on('pageerror', (err) => errors.push(err.message))
  p.on('request', (r) => {
    if (r.url().includes('/bank/')) banks.push(r.url())
  })
  await p.addInitScript(() => {
    const connect = AudioNode.prototype.connect
    window.meters = []
    AudioNode.prototype.connect = function (dest, ...args) {
      if (this instanceof AudioWorkletNode && this.numberOfInputs === 0) {
        const analyser = this.context.createAnalyser()
        analyser.fftSize = 2048
        connect.call(this, analyser)
        window.meters.push(analyser)
        this.onprocessorerror = () => {
          window.failed = true
        }
      }
      return connect.call(this, dest, ...args)
    }
    window.audible = (after) => {
      const x = new Float32Array(2048)
      for (const meter of window.meters.slice(after)) {
        meter.getFloatTimeDomainData(x)
        if (x.some((v) => Math.abs(v) > 0.003)) return true
      }
      return false
    }
  })
  await p.goto(process.env.TEST_URL || 'http://127.0.0.1:4293/')
  const click = (id) => p.tap('#' + id)
  const ready = () => p.waitForSelector('#play:enabled')
  const hear = async (id) => {
    const prev = await p.evaluate(() => meters.length)
    await click(id)
    await p.waitForFunction((after) => audible(after), prev, { timeout: 7000 })
  }
  const save = async () => {
    const download = p.waitForEvent('download')
    await click('save')
    const buf = await readFile(await (await download).path())
    await ready()
    assert.equal(buf.toString('ascii', 0, 4), 'RIFF')
    return buf
  }
  await ready()
  await click('pickInstruments')
  await click('nes')
  await p.waitForSelector('#nesSettings:visible')
  for (let i = 0; i < 5; i++) await hear('nesTry' + i)
  console.log('NES · 5 audible channels')
  await hear('play')
  await click('play')
  await p.tap('#nesSettings summary')
  for (const width of [320, 390, 1280]) {
    await p.setViewportSize({ width, height: 850 })
    assert.ok(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    )
  }
  assert.equal(await p.locator('#nes-rate option').count(), 16)
  assert.equal(await p.locator('#nes-hat option').count(), 16)
  const dry = await save()
  await p.selectOption('#nes-region', 'pal')
  await p.selectOption('#nes-pulse1', '0')
  await p.selectOption('#nes-five', '1')
  await p.selectOption('#nes-sweep1', '191')
  await p.selectOption('#nes-linear', '18')
  await p.selectOption('#nes-short', '1')
  await click('nesOn1')
  await p.setInputFiles('#nesFile', {
    name: 'test.dmc',
    mimeType: 'application/octet-stream',
    buffer: Buffer.alloc(78, 0xf0),
  })
  await p.waitForFunction(
    () => document.querySelector('#nesSampleName').textContent === 'test.dmc',
  )
  const altered = await save()
  assert.ok(!altered.equals(dry))
  await click('nesReset')
  assert.ok(await p.isChecked('#nesOn1'))
  assert.ok((await save()).equals(dry))
  await click('manual')
  await p.selectOption('#nes + select', '2')
  await hear('monitor')
  await click('monitor')
  await ready()
  await click('auto')
  await click('create')
  await p.fill('#genSeconds', '31')
  await p.selectOption('#genStyle', 'chip')
  await hear('generate')
  await click('play')
  const data = await save()
  assert.equal(data.length, 44 + 44100 * 31 * 4)
  for (let s = 1; s < 29; s += 4) {
    let sum = 0
    for (let i = 0; i < 44100 * 4; i++)
      sum += data.readInt16LE(44 + 4 * (s * 44100 + i)) ** 2
    assert.ok(Math.sqrt(sum / (44100 * 4)) > 8, 'silent block starting at ' + s)
  }
  assert.deepEqual(banks, [])
  assert.deepEqual(errors, [])
  assert.ok(!(await p.evaluate(() => window.failed)))
  // The first note ends before the second block's pre-roll. Its triangle
  // phase must not introduce an abrupt discontinuity at the 24 s join.
  const seam = await p.evaluate(async () => {
    const { renderIdea } = await import('./audio.js')
    const layers = [
      { id: 'nes', sample: { key: 'nes2', channel: 2, hit: false }, pan: 0 },
    ]
    const score = [
      { m: 47, t: 1, d: 1.11, v: 0.8 },
      { m: 45, t: 20, d: 5, v: 0.8 },
    ]
    const buf = await (
      await renderIdea(score, layers, 'clean', 25, () => {})
    ).arrayBuffer()
    const view = new DataView(buf)
    const at = 44 + 4 * 24 * 44100
    const sample = (i) => view.getInt16(at + i * 4, true) / 32768
    const around = Array.from({ length: 800 }, (_, i) =>
      Math.abs(sample(i - 400)),
    )
    return [
      buf.byteLength,
      Math.max(...around),
      Math.abs(sample(0) - sample(-1)),
    ]
  })
  assert.equal(seam[0], 44 + 25 * 44100 * 4)
  assert.ok(seam[1] > 0.025 && seam[2] < 0.03, 'NES block join ' + seam)
  await click('pickInstruments')
  await click('combine')
  await click('kal')
  await save()
  assert.ok(banks.length > 0 && banks.every((x) => x.includes('/bank/kal')))
  console.log('NES · switches, DPCM, live input, generated WAV, pairing OK')
} finally {
  await browser.close()
  server?.close()
}

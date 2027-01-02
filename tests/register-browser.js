import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { host } from '../tools/server.js'
import { wav } from '../docs/audio.js'
import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
const server = process.env.TEST_URL ? null : host(4292)
try {
  await mkdir('.tmp', { recursive: true })
  for (const freq of [98, 330]) {
    const rate = 48000,
      n = rate * 5
    const x = Float32Array.from({ length: n }, (_, i) => {
      const t = i / rate,
        a = 2 * Math.PI * freq * t
      return (
        0.21 * Math.sin(a) + 0.07 * Math.sin(a * 2) + 0.045 * Math.sin(a * 3)
      )
    })
    const micFile = path.resolve('.tmp/register-' + freq + '.wav')
    const w = wav({
      numberOfChannels: 1,
      sampleRate: rate,
      length: n,
      getChannelData: () => x,
    })
    await writeFile(micFile, new Uint8Array(await w.arrayBuffer()))
    const b = await chromium.launch({
      args: [
        '--use-fake-ui-for-media-stream',
        '--use-fake-device-for-media-stream',
        '--use-file-for-fake-audio-capture=' + micFile,
      ],
    })
    const p = await b.newPage({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
    })
    p.setDefaultTimeout(8500)
    const errors = []
    p.on('pageerror', (e) => errors.push(e.message))
    const click = (id) => p.tap('#' + id)
    try {
      await p.goto(process.env.TEST_URL || 'http://127.0.0.1:4292/')
      await p.waitForSelector('#play:enabled')
      await click('profileToggle')
      await click('measureVoice')
      await p.waitForFunction(() =>
        document.getElementById('voiceCenter').textContent.includes('medida'),
      )
      const ref = await p.textContent('#voiceCenter')
      console.log(freq, ref)
      assert.ok(ref.includes(freq + ' Hz'))
      assert.ok(ref.includes(freq < 150 ? 'grave' : 'aguda'))
      assert.ok(
        await p.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      )
      await p.reload()
      await p.waitForSelector('#play:enabled')
      await click('profileToggle')
      assert.equal(await p.textContent('#voiceCenter'), ref)
      await click('monitor')
      await p.waitForFunction(() =>
        document.querySelector('#note').textContent.includes('Dó4'),
      )
      console.log(await p.textContent('#note'))
      await click('record')
      await p.waitForTimeout(1000)
      await click('record')
      await p.waitForSelector('#play[aria-label="Pausar"]')
      await click('play')
      const key = await p.inputValue('#key')
      await click('relativePitch')
      assert.match(await p.textContent('#voiceCenter'), /original/)
      assert.notEqual(await p.inputValue('#key'), key)
      await click('relativePitch')
      assert.equal(await p.inputValue('#key'), key)
      await click('withVoice')
      assert.notEqual(await p.inputValue('#key'), key)
      await click('withVoice')
      assert.equal(await p.inputValue('#key'), key)
      await click('forgetVoice')
      assert.equal(
        await p.evaluate(() =>
          localStorage.getItem('mouth-percution.voice-center'),
        ),
        null,
      )
      await click('monitor')
      await p.waitForFunction(() =>
        document
          .querySelector('#voiceCenter')
          .textContent.includes('automática'),
      )
      console.log(await p.textContent('#voiceCenter'))
      await click('monitor')
      assert.deepEqual(errors, [])
    } finally {
      await b.close()
    }
  }
} finally {
  server?.close()
}

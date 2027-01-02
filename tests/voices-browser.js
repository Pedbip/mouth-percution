// Extended end-to-end smoke test, intentionally separate from the fast suite.
// Generates one short original phrase in all native lyric languages per timbre.
import { chromium } from 'playwright'
import { host } from '../tools/server.js'
import { texts } from '../docs/lyric-lines.js'
import { writeLyrics, singingScore } from '../docs/lyrics.js'
import { idea, composeIdea } from '../docs/generator.js'
import assert from 'node:assert/strict'
import { writeFile, mkdir } from 'node:fs/promises'

const browser = await chromium.launch()
const server = host(4367)
const errors = []
const selected = process.argv.slice(2)
try {
  const page = await browser.newPage()
  await page.goto('http://127.0.0.1:4367/')
  const keep = process.env.KEEP_VOCAL_TESTS === '1'
  if (keep) await mkdir('.tmp/verse/voices', { recursive: true })
  let passed = 0
  for (const [i, code] of Object.keys(texts).entries()) {
    if (selected.length && !selected.includes(code)) continue
    const lang = { pt: 'pt-BR', en: 'en-US' }[code] || code
    const bpm = [89, 102, 118][i % 3]
    const opts = idea(3700 + i, 15, 'pop', ['omni'], 'clean')
    const { events, form } = composeIdea(opts, { ...opts, bpm })
    const score = singingScore(events)
    const text = writeLyrics({
      lang,
      seed: 2750 + i,
      topic: i % 3,
      seconds: 15,
      bpm,
    }).split('\n')[0]
    for (const gender of ['female', 'male']) {
      const id = lang + '-' + gender
      try {
        const result = await page.evaluate(
          ({ params, keep }) =>
            new Promise((resolve, reject) => {
              const worker = new Worker('./singer-worker.js', {
                type: 'module',
              })
              const timer = setTimeout(() => end('timeout'), 180000)
              let phrase
              function end(error) {
                clearTimeout(timer)
                worker.terminate()
                if (error) reject(new Error(error))
                else resolve(phrase)
              }
              worker.onerror = (e) => end(e.message)
              worker.onmessage = ({ data }) => {
                if (data.error) end(data.error)
                if (data.pcm) {
                  let sum = 0,
                    peak = 0
                  for (const y of data.pcm) {
                    sum += y * y
                    peak = Math.max(peak, Math.abs(y))
                  }
                  phrase = {
                    t: data.t,
                    until: data.until,
                    notes: data.notes.length,
                    frames: data.pcm.length,
                    peak,
                    rms: Math.sqrt(sum / data.pcm.length),
                    samples: keep
                      ? Array.from(data.pcm, (x) => Math.round(x * 32767))
                      : null,
                  }
                }
                if (data.done) end()
              }
              worker.postMessage(params)
            }),
          {
            params: {
              lang,
              gender,
              text,
              bpm,
              form,
              score,
              seconds: 5,
              automatic: true,
            },
            keep,
          },
        )
        assert.ok(result.notes > 0 && result.peak < 1 && result.rms > 0.01)
        assert.ok(
          Math.abs(result.until - result.t - result.frames / 24000) < 1 / 24000,
        )
        assert.ok(result.t >= 0 && result.until <= 5)
        if (keep)
          await writeFile(
            '.tmp/verse/voices/' + id + '.pcm',
            Buffer.from(Int16Array.from(result.samples).buffer),
          )
        console.log(
          'OK',
          id,
          result.notes,
          'notes',
          Math.round(result.rms * 1000) / 1000,
          'RMS',
        )
        passed++
      } catch (error) {
        errors.push(id + ': ' + error.message.slice(0, 170))
        console.error(errors.at(-1))
      }
    }
  }
  assert.deepEqual(errors, [])
  assert.ok(passed > 0)
  console.log(passed, 'performances with the neural singing model')
} finally {
  await browser.close()
  server.close()
}

import { chromium } from 'playwright'
import { host } from '../tools/server.js'
import assert from 'node:assert/strict'
const server = process.env.TEST_URL ? null : host(4291),
  b = await chromium.launch({
    args: ['--autoplay-policy=no-user-gesture-required'],
  })
const p = await b.newPage(),
  errors = []
p.on('pageerror', (e) => errors.push(e.message))
p.setDefaultTimeout(12000)
await p.addInitScript(() => {
  const names = new WeakMap(),
    get = Response.prototype.arrayBuffer,
    decode = BaseAudioContext.prototype.decodeAudioData,
    start = AudioBufferSourceNode.prototype.start
  Response.prototype.arrayBuffer = async function () {
    const a = await get.call(this)
    const name = this.url.match(/\/bank\/([^/?]+)\.mp3/)
    if (name) names.set(a, name[1])
    return a
  }
  BaseAudioContext.prototype.decodeAudioData = async function (a, ...args) {
    const buffer = await decode.call(this, a, ...args)
    names.set(buffer, names.get(a) || 'ORIGINAL')
    return buffer
  }
  window.keys = []
  window.nesFrames = new WeakSet()
  AudioBufferSourceNode.prototype.start = function (...args) {
    window.keys.push(
      names.get(this.buffer) ||
        (window.nesFrames.has(this.buffer.getChannelData(0).buffer)
          ? 'nes'
          : 'EXTRA'),
    )
    return start.apply(this, args)
  }
})
const click = (id) => p.click('#' + id)
const ready = () => p.waitForSelector('#play:enabled')
const reset = () => p.evaluate(() => (window.keys = []))
const sources = () => p.evaluate(() => [...new Set(window.keys)].sort())
const selected = () =>
  p
    .locator('#cards button[aria-pressed=true]')
    .evaluateAll((nodes) => nodes.map((n) => n.id))
async function check(label, extra = [], tuned = false) {
  const ids = [...(await selected()), ...extra]
  await reset()
  const save = p.waitForEvent('download')
  await click('save')
  await (await save).path()
  const keys = await sources()
  assert.ok(keys.length > 0, label + ' had no sources')
  for (const k of keys) {
    assert.ok(
      ids.includes(k.match(/^[a-z]+/)?.[0]),
      label + ' used ' + k + ' outside ' + ids,
    )
    if (k.startsWith('body') && !tuned)
      assert.ok(
        /^body\d+$/.test(k) && Number(k.slice(4)) < 56,
        label + ' used ' + k,
      )
  }
  await ready()
  return keys
}
async function everySelection(label) {
  await click('pickInstruments')
  const ids = await p
    .locator('#cards button')
    .evaluateAll((nodes) => nodes.map((n) => n.id))
  for (const id of ids) {
    await click(id)
    assert.deepEqual(await selected(), [id])
    await check(label + ' ' + id)
  }
  await click('pickStyles')
  const ensembles = await p.evaluate(async () =>
    (await import('./panel.js')).presets.map((s) => Object.keys(s[2])),
  )
  for (const [i, allowed] of ensembles.entries()) {
    await click('preset' + i)
    assert.deepEqual(new Set(await selected()), new Set(allowed))
    const used = await check(label + ' preset' + i)
    if (allowed.includes('nes')) {
      assert.ok(used.includes('nes'), label + ' missing NES')
      assert.ok(
        used.some((k) => k.startsWith('omni')),
        label + ' missing Omnichord',
      )
    }
  }
  console.log(
    label,
    ids.length,
    'solo instruments and',
    ensembles.length,
    'ensembles OK',
  )
}
try {
  await p.goto(process.env.TEST_URL || 'http://127.0.0.1:4291')
  await p.evaluate(async () => {
    const { NesPlayer } = await import('./nes-stream.js?v=280')
    const fill = NesPlayer.prototype.fill
    NesPlayer.prototype.fill = function (out, first) {
      window.nesFrames.add(out.buffer)
      fill.call(this, out, first)
    }
  })
  await ready()
  await p.setInputFiles('#file', 'tests/band.mp3')
  await p.waitForFunction(
    () => document.querySelector('#track').textContent === 'band.mp3',
  )
  await ready()
  await everySelection('MP3')
  await click('pickInstruments')
  await click('body')
  await click('manual')
  await p.selectOption('#body + select', 'tuned')
  assert.ok(
    (await check('explicit tuned HandMusic', [], true)).includes('body-chest'),
  )
  await click('auto')
  await check('back to automatic percussion')
  await click('editRange')
  await click('editParts')
  await p.selectOption(
    '#rangeParts [data-key=melody] select:first-of-type',
    'omni',
  )
  await click('saveRegion')
  assert.equal(await p.isChecked('#useRegionSounds'), true)
  assert.ok(
    (await check('local choice', ['omni'])).some((k) => k.startsWith('omni')),
  )
  await click('kal')
  assert.equal(await p.isChecked('#useRegionSounds'), false)
  await check('solo after a saved section')
  await click('useRegionSounds')
  assert.ok(
    (await check('opt back in', ['omni'])).some((k) => k.startsWith('omni')),
  )
  await click('pickStyles')
  await click('preset2')
  assert.equal(await p.isChecked('#useRegionSounds'), false)
  await check('ensemble after a saved section')
  await click('undoRegion')
  await click('editRange')
  await click('original')
  await click('play')
  await p.waitForSelector('#play[aria-label="Pausar"]')
  await click('pickInstruments')
  await reset()
  await click('body')
  await p.waitForSelector('#play[aria-label="Pausar"]')
  await p.waitForFunction(() => window.keys.length > 0)
  assert.equal(await p.getAttribute('#original', 'aria-pressed'), 'false')
  assert.ok((await sources()).every((k) => /^body\d+$/.test(k)))
  await click('play')
  await click('create')
  await p.fill('#genSeconds', '15')
  await p.selectOption('#genStyle', 'chip')
  await click('generate')
  await p.waitForSelector('#play[aria-label="Pausar"]')
  await click('play')
  await everySelection('Generated 8-bit')
  assert.deepEqual(errors, [])
} finally {
  await b.close()
  server?.close()
}

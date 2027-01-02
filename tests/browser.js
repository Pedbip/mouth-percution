import { chromium } from 'playwright'
import { mkdir, writeFile, readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import path from 'node:path'
import { host } from '../tools/server.js'
import { wav } from '../docs/audio.js'
import { voices } from './fixture.js'
const sr = 48000
const x = Float32Array.from({ length: sr * 4 }, (_, i) => {
  const t = i / sr,
    n = Math.floor(t * 2)
  return t % 0.5 > 0.44
    ? 0
    : 0.28 *
        Math.sin(
          2 * Math.PI * t * [197, 226, 1760, 325][n % 4] +
            0.4 * Math.sin(30 * t),
        )
})
await mkdir('.tmp', { recursive: true })
const voice = wav({
  numberOfChannels: 1,
  sampleRate: sr,
  length: x.length,
  getChannelData: () => x,
})
const micFile = path.resolve('.tmp/testmic.wav')
await writeFile(micFile, new Uint8Array(await voice.arrayBuffer()))
const browser = await chromium.launch({
  args: [
    '--use-fake-ui-for-media-stream',
    '--use-fake-device-for-media-stream',
    '--use-file-for-fake-audio-capture=' + micFile,
  ],
})
const server = process.env.TEST_URL ? null : host(4182)
try {
  const p = await browser.newPage({ viewport: { width: 1280, height: 900 } })
  p.setDefaultTimeout(12000)
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  p.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  p.on('request', (r) => {
    if (r.method() !== 'GET') errors.push(r.method() + ' ' + r.url())
  })
  // Inspect the actual instrument output without using a hardware input or speaker.
  await p.addInitScript(() => {
    const connect = AudioNode.prototype.connect
    AudioNode.prototype.connect = function (dest, ...args) {
      if (
        dest === this.context.destination &&
        this instanceof GainNode &&
        this.context instanceof AudioContext
      ) {
        window.meter = this.context.createAnalyser()
        connect.call(this, window.meter)
      }
      return connect.call(this, dest, ...args)
    }
    window.audible = () => {
      const data = new Float32Array(2048)
      meter.getFloatTimeDomainData(data)
      return data.some((v) => Math.abs(v) > 0.002)
    }
  })
  await p.goto(process.env.TEST_URL || 'http://127.0.0.1:4182')
  const click = (id) => p.click('#' + id)
  const ready = () => p.waitForSelector('#play:enabled')
  await ready()
  assert.equal(await p.textContent('#lane-melody small'), '12 notas')
  assert.equal(await p.inputValue('#mode'), 'song')
  assert.equal(await p.textContent('#count'), '4 partes')
  const ensembles = await p.locator('#presets button small').allTextContents()
  assert.equal(ensembles.length, 9)
  assert.equal(ensembles[4], 'NES · Omnichord')
  assert.ok(ensembles.every((names) => names.split(' · ').length >= 2))
  assert.equal(await p.locator('#cards button').count(), 12)
  await p.hover('#scope')
  assert.match(await p.textContent('#hoverTime'), /^00:0[45]$/)
  await p.keyboard.press('ArrowRight')
  assert.equal(await p.textContent('#time'), '00:05')
  await p.keyboard.press('ArrowLeft')
  assert.equal(await p.textContent('#time'), '00:00')
  await p.keyboard.press('Space')
  await p.waitForSelector('#play[aria-label="Pausar"]')
  await p.keyboard.press('Space')
  await p.waitForSelector('#play[aria-label="Reproduzir"]')
  await click('restart')
  await click('help')
  await p.locator('#tips summary').first().click()
  assert.ok(await p.isVisible('#tips details[open] p'))
  await p.keyboard.press('Escape')

  const touch = await browser.newPage({
    viewport: { width: 390, height: 750 },
    hasTouch: true,
    isMobile: true,
  })
  touch.setDefaultTimeout(10000)
  touch.on('pageerror', (e) => errors.push(e.message))
  await touch.goto(p.url())
  await touch.waitForSelector('#play:enabled')
  await touch.tap('#create')
  await touch.tap('#editSounds')
  await touch.tap('#pickInstruments')
  await touch.tap('#omni')
  await touch.tap('#combine')
  await touch.tap('#kal')
  assert.match(await touch.textContent('#genSelection'), /Omnichord.*Kalimba/)
  await touch.tap('#toGenerator')
  assert.ok(
    await touch
      .locator('#generate')
      .evaluate((el) => el.getBoundingClientRect().bottom <= innerHeight),
  )
  await touch.tap('#toTracks')
  await touch.waitForSelector('.transport.docked')
  assert.equal(
    await touch
      .locator('#transport')
      .evaluate((el) => el.getBoundingClientRect().top),
    0,
  )
  await touch.tap('#editTracks')
  assert.equal(await touch.getAttribute('#manual', 'aria-pressed'), 'true')
  await touch.tap('#goSounds')
  await touch.tap('#toWave')
  await touch.tap('#editRange')
  await touch.tap('#editParts')
  await touch.fill('#timeA', '1')
  await touch.press('#timeA', 'Enter')
  await touch.fill('#timeB', '3.50')
  await touch.press('#timeB', 'Enter')
  assert.equal(await touch.textContent('#rangeDuration'), '00:02.50')
  for (const width of [320, 360, 390, 768, 1024, 1440]) {
    await touch.setViewportSize({ width, height: 750 })
    const fits = await touch.evaluate(
      () =>
        document.documentElement.scrollWidth <= innerWidth &&
        [
          ...document.querySelectorAll('.rangeLine,.transport,.actions,button'),
        ].every((el) => el.scrollWidth <= el.clientWidth + 1),
    )
    assert.ok(fits, 'Studio controls fit at ' + width + ' px')
  }
  await touch.close()
  console.log('Studio navigation, shortcuts and touch editing OK')
  const oldTempo = await p.inputValue('#bpm')
  await click('create')
  assert.equal(await p.getAttribute('#genAuto', 'aria-pressed'), 'true')
  const initialTempo = await p.inputValue('#genBpm')
  await p.press('#genBpm', 'Enter')
  assert.equal(await p.getAttribute('#genAuto', 'aria-pressed'), 'false')
  await click('genAuto')
  await p.fill('#genBpm', '')
  await p.fill('#genBpm', initialTempo)
  await p.press('#genBpm', 'Tab')
  assert.equal(await p.getAttribute('#genAuto', 'aria-pressed'), 'false')
  assert.equal(await p.inputValue('#genSpeed'), initialTempo)
  await click('genAuto')
  assert.equal(await p.getAttribute('#genAuto', 'aria-pressed'), 'true')
  await p.fill('#genBpm', '137')
  await p.press('#genBpm', 'Enter')
  assert.equal(await p.inputValue('#genSpeed'), '137')
  assert.equal(await p.getAttribute('#genAuto', 'aria-pressed'), 'false')
  await p.click('[data-seconds="600"]')
  assert.equal(await p.textContent('#genClock'), '10:00')
  await click('generate')
  await p.waitForSelector('#play[aria-label="Pausar"]')
  await p.waitForFunction(() => window.audible())
  assert.equal(await p.textContent('#total'), '10:00')
  await click('create')
  assert.equal(await p.inputValue('#mode'), 'create')
  assert.equal(await p.inputValue('#bpm'), '137')
  await p.press('#genSpeed', 'ArrowRight')
  assert.equal(await p.inputValue('#bpm'), '138')
  assert.match(await p.textContent('#genInfo'), /138 BPM/)
  await p.waitForSelector('#play[aria-label="Pausar"]')
  await click('play')
  await p.click('[data-seconds="30"]')
  await p.selectOption('#genStyle', 'chip')
  await p.waitForSelector('#chipControls:visible')
  assert.equal(await p.locator('#chipStyle option').count(), 8)
  await p.selectOption('#chipStyle', 'soft')
  await click('generate')
  await p.waitForSelector('#play[aria-label="Pausar"]')
  await click('play')
  await click('vary')
  await ready()
  assert.equal(await p.inputValue('#bpm'), '138')
  await click('genAuto')
  const suggested = Number(await p.inputValue('#genBpm'))
  assert.match(await p.textContent('#genInfo'), /Suave/)
  assert.ok(suggested >= 100 && suggested <= 130)
  assert.equal(Number(await p.inputValue('#bpm')), suggested)
  await p.fill('#genBpm', '91')
  await p.press('#genBpm', 'Enter')
  assert.equal(await p.inputValue('#bpm'), '91')
  assert.equal(await p.textContent('#total'), '00:30')
  const generated = p.waitForEvent('download', { timeout: 60000 })
  await click('save')
  const music = await readFile(await (await generated).path())
  assert.equal(music.readUInt32LE(40), 30 * 44100 * 4)
  assert.ok(music.subarray(44).some((x) => x !== 0))
  await click('returnTrack')
  await ready()
  assert.equal(await p.inputValue('#bpm'), oldTempo)
  await click('pickInstruments')
  await click('pan')
  assert.equal(await p.getAttribute('#single', 'aria-pressed'), 'true')
  await click('create')
  await p.selectOption('#genStyle', 'auto')
  assert.ok(await p.locator('#chipControls').isHidden())
  await click('generate')
  await p.waitForSelector('#play[aria-label="Pausar"]')
  assert.match(await p.textContent('#genInfo'), /Handpan/)
  assert.match(await p.textContent('#lane-melody'), /Handpan/)
  await p.waitForFunction(() => window.audible())
  await click('returnTrack')
  await click('pickStyles')
  await click('preset0')
  assert.equal(await p.inputValue('#mode'), 'song')
  assert.equal(await p.textContent('#lane-melody small'), '12 notas')
  await click('play')
  await p.waitForFunction(() => window.audible())
  await click('play')
  assert.equal(await p.locator('#cards').isVisible(), false)
  await click('preset1')
  await p.setInputFiles('#file', 'tests/band.mp3')
  await p.waitForSelector('#lane-melody')
  await ready()
  const marks = await p.locator('#ruler span').allTextContents()
  assert.ok(marks.length >= 3 && marks.length === new Set(marks).size)
  console.log(await p.textContent('#tracks'))
  assert.equal(await p.textContent('#count'), '4 partes')
  assert.match(await p.textContent('#audit'), /acordes estimados/)
  assert.equal(await p.inputValue('#review'), 'production')
  assert.match(await p.textContent('#audit'), /notas com expressão/)
  await p.selectOption('#review', 'balanced')
  assert.doesNotMatch(await p.textContent('#audit'), /com expressão/)
  await p.selectOption('#review', 'production')
  assert.match(await p.textContent('#lane-bass'), /Stylophone/)
  assert.match(await p.textContent('#lane-melody'), /Chiptune/)
  assert.match(await p.textContent('#lane-chords'), /Omnichord/)
  assert.match(await p.textContent('#lane-drums'), /Chiptune/)
  await p.click('#lane-drums .hear')
  await p.selectOption('#detailPart', 'snare')
  await p.waitForSelector('#detailRows .soundRow:nth-child(2)')
  assert.match(await p.textContent('#explain'), /palma/)
  await p.selectOption('#zoom', '1')
  await p.waitForSelector('#detailRows .soundRow:nth-child(2)')
  await click('nextNote')
  assert.match(await p.textContent('#eventInfo'), /Tá/)
  await p.click('#detailRows .soundRow:nth-child(2) button')
  await p.waitForFunction(() => window.audible())
  await click('detailClose')
  await save('trio')
  await click('manual')
  await p.setViewportSize({ width: 390, height: 900 })
  await p.screenshot({ path: '.tmp/band.png', fullPage: true })
  await p.setViewportSize({ width: 1280, height: 900 })
  for (const key of ['melody', 'bass', 'chords', 'drums']) {
    await p
      .locator('#lane-' + key + ' button')
      .last()
      .click()
    await save(key)
  }
  await p.locator('#lane-drums button').last().click()
  await click('detailDrums')
  for (const key of ['kick', 'snare', 'hat']) {
    await p
      .locator('#lane-' + key + ' button')
      .last()
      .click()
    await save(key)
  }
  await p.locator('#lane-hat button').last().click()
  await click('detailDrums')
  await p.selectOption('#lane-melody select', 'sty')
  await click('auto')
  await click('pickStyles')
  await click('preset0')
  await save('studio')
  await click('preset8')
  assert.match(await p.textContent('#lane-melody'), /Kalimba/)
  assert.match(await p.textContent('#lane-bass'), /Seaboard/)
  await save('kal-band')
  await click('pickInstruments')
  await click('kal')
  assert.equal(await p.locator('#cards [aria-pressed=true]').count(), 1)
  await save('kal-solo')
  await click('pickStyles')
  await click('preset7')
  assert.match(await p.textContent('#lane-melody'), /Otamatone/)
  assert.match(await p.textContent('#lane-chords'), /Omnichord/)
  assert.match(await p.textContent('#lane-drums'), /HandMusic/)
  await save('pocket')
  await p.click('#lane-melody .hear')
  await p.waitForSelector('#detailRows .soundRow:nth-child(2)')
  assert.match(await p.textContent('#detailRows'), /Otamatone/)
  assert.match(
    await p.textContent('#detailRows'),
    /nota limpa|boca abrindo|vibrato|deslize/,
  )
  await click('detailClose')
  await click('pickInstruments')
  const requests = []
  p.on('request', (r) => {
    if (r.url().includes('/bank/')) requests.push(r.url().split('/').at(-1))
  })
  for (const id of [
    'omni',
    'pan',
    'sea',
    'air',
    'ota',
    'chip',
    'xy',
    'live',
    'sty',
    'body',
    'nes',
    'kal',
  ]) {
    requests.length = 0
    await click(id)
    assert.equal(await p.locator('#cards [aria-pressed=true]').count(), 1)
    assert.equal(await p.locator('#cards select').first().isVisible(), false)
    await save('whole-' + id)
    assert.ok(
      requests.every((key) => key.startsWith(id)),
      JSON.stringify(requests),
    )
    if (id === 'omni') {
      const labels = await p
        .locator('#tracks .lane > span small')
        .allTextContents()
      assert.equal(new Set(labels).size, 4)
      assert.ok(labels[1].includes('Baixo'))
      assert.ok(labels[3].includes('OM-108'))
      await click('play')
      await p.waitForFunction(() => window.audible())
      await click('play')
    }
  }
  await click('manual')
  assert.equal(await p.locator('#kal + select option').count(), 12)
  assert.equal(await p.locator('#kalModel option').count(), 58)
  assert.equal(await p.locator('#kalStroke option').count(), 7)
  await p.selectOption('#kalModel', 'c17')
  await p.selectOption('#kal + select', '9')
  await p.selectOption('#kalStroke', 'nail')
  await save('kal-nail')
  assert.ok(requests.some((key) => key.startsWith('kal9-nail-')))
  await p.click('#lane-melody .hear')
  await p.waitForSelector('#detailRows .soundRow:nth-child(2)')
  assert.match(await p.textContent('#detailRows'), /Clássica 17/)
  assert.match(await p.textContent('#detailRows'), /Unha/)
  await click('detailClose')
  await p.setViewportSize({ width: 360, height: 840 })
  assert.ok(
    await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  )
  await p.locator('.instruments').screenshot({ path: '.tmp/kal-mobile.png' })
  await p.setViewportSize({ width: 1280, height: 900 })
  await click('auto')
  assert.equal(await p.inputValue('#kalModel'), '')
  assert.equal(await p.inputValue('#kalStroke'), '')
  await click('ota')
  await click('manual')
  assert.equal(await p.locator('#ota + select option').count(), 20)
  await p.selectOption('#ota + select', '9')
  assert.match(
    await p.locator('#lane-melody select').first().getAttribute('title'),
    /Pato/,
  )
  await save('ota-fixed')
  await click('auto')
  await click('omni')
  await click('combine')
  await click('sty')
  await click('chip')
  assert.equal(await p.locator('#cards [aria-pressed=true]').count(), 3)
  assert.match(await p.textContent('#lane-bass'), /Stylophone/)
  assert.match(await p.textContent('#lane-chords'), /Omnichord/)
  assert.match(await p.textContent('#lane-melody'), /Chiptune/)
  await save('custom')
  await click('manual')
  const select = p.locator('#omni + select')
  assert.equal(await select.inputValue(), 'auto')
  await select.selectOption('4')
  assert.match(
    await p.locator('#lane-chords select').first().getAttribute('title'),
    /Harpa/,
  )
  await click('auto')
  assert.equal(await p.locator('#cards [aria-pressed=true]').count(), 3)
  for (const width of [320, 360, 390, 720, 980, 1360]) {
    await p.setViewportSize({ width, height: 860 })
    assert.equal(
      await p.evaluate(() => document.documentElement.scrollWidth),
      width,
    )
  }
  await p.setInputFiles('#file', 'tests/singer.mp3')
  await p.waitForFunction(
    () => document.querySelector('#track').textContent === 'singer.mp3',
  )
  await click('separate')
  await p.waitForSelector('#voiceMode:visible', { timeout: 120000 })
  assert.equal(await p.inputValue('#voiceMode'), 'notes')
  assert.equal(await p.textContent('#count'), '5 partes')
  assert.ok(parseInt(await p.textContent('#lane-voice small')) >= 4)
  await click('manual')
  const primary = p.locator('#lane-voice select').first()
  const second = p.locator('#lane-voice select').last()
  await primary.selectOption('omni')
  await second.selectOption('sty')
  assert.equal(await primary.inputValue(), 'omni')
  assert.equal(await second.inputValue(), 'sty')
  const soloVoice = p.locator('#lane-voice button').last()
  await soloVoice.click()
  await p.selectOption('#review', 'off')
  assert.match(await p.textContent('#audit'), /sem revisão/)
  await p.selectOption('#review', 'clean')
  await p.selectOption('#review', 'balanced')
  assert.equal(await second.inputValue(), 'sty')
  await p.click('#lane-voice .hear')
  await p.waitForSelector('#detailRows .soundRow:nth-child(3)')
  assert.deepEqual(await p.locator('#detailRows strong').allTextContents(), [
    'Original',
    'Omnichord',
    'Stylophone',
  ])
  for (const width of [320, 390, 1280]) {
    await p.setViewportSize({ width, height: 850 })
    assert.ok(
      await p
        .locator('#detail')
        .evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
    )
  }
  await click('goHere')
  await save('duet')
  await p.locator('#lane-voice label input').press('End')
  await save('justSty')
  assert.notDeepEqual(
    await readFile('.tmp/duet.wav'),
    await readFile('.tmp/justSty.wav'),
  )
  await p.selectOption('#voiceMode', 'raw')
  await save('isolated')
  await p.selectOption('#voiceMode', 'both')
  await save('layered')
  assert.notDeepEqual(
    await readFile('.tmp/layered.wav'),
    await readFile('.tmp/isolated.wav'),
  )
  assert.equal(await second.inputValue(), 'sty')
  await p.selectOption('#voiceMode', 'off')
  await save('backing')
  await click('remake')
  await ready()
  assert.match(await p.textContent('#guidance'), /Arranjo neural/)
  assert.equal(await p.locator('#lane-melody').count(), 0)
  await save('remake')
  await click('vary')
  await ready()
  await save('remakeVariation')
  assert.notDeepEqual(
    await readFile('.tmp/remake.wav'),
    await readFile('.tmp/remakeVariation.wav'),
  )
  await click('remake')
  await ready()
  assert.equal(await p.locator('#lane-melody').count(), 1)
  await click('separate')
  assert.equal(await p.locator('#lane-voice').count(), 0)
  await click('separateAll')
  await click('separate')
  await ready()
  assert.ok(await p.locator('#sourcePanel').isHidden())
  await p.selectOption('#review', 'production')
  await click('separateAll')
  await p.waitForSelector('#sourcePanel:visible', { timeout: 180000 })
  for (const key of ['vocals', 'bass', 'piano', 'drums', 'effects', 'other']) {
    assert.equal(
      await p.locator('#sourceRows [data-source="' + key + '"]').count(),
      1,
    )
  }
  for (const width of [320, 390, 1280]) {
    await p.setViewportSize({ width, height: 850 })
    assert.ok(
      await p
        .locator('#sourcePanel')
        .evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
    )
    assert.ok(
      await p
        .locator('.stemWave')
        .first()
        .evaluate((el) => el.clientHeight >= 40 && el.clientWidth > 100),
    )
  }
  await p.locator('[data-source=vocals] .listen').click()
  await p.waitForSelector('[data-source=vocals] [aria-pressed=true]')
  await p.waitForFunction(() => window.audible())
  await p.locator('[data-source=bass] .listen').click()
  await p.waitForSelector('[data-source=bass] [aria-pressed=true]')
  assert.equal(await p.locator('.sourceRow [aria-pressed=true]').count(), 1)
  await p.locator('[data-source=bass] .listen').click()
  const exported = p.waitForEvent('download')
  await p.locator('[data-source=vocals] .download').click()
  const bytes = await readFile(await (await exported).path())
  assert.equal(bytes.subarray(0, 4).toString(), 'RIFF')
  assert.equal(bytes.readUInt32LE(24), 22050)
  assert.equal(bytes.readUInt16LE(22), 1)
  assert.ok(bytes.length > 44000)
  await p.click('#lane-voice .hear')
  await p.waitForSelector('#detailRows .soundRow:nth-child(3)')
  assert.equal(
    await p.locator('#detailRows strong').nth(1).textContent(),
    'Voz extraída',
  )
  await click('detailClose')
  await click('separate')
  assert.equal(await p.locator('.sourceRow').count(), 0)
  assert.equal(await p.locator('#lane-voice').count(), 0)
  console.log('Source waveforms, cancellation, monitoring, export and undo OK')
  await p.reload()
  await ready()
  const duet = voices(44100, 60, 64)
  const file = wav({
    numberOfChannels: 1,
    sampleRate: 44100,
    length: duet.length,
    getChannelData: () => duet,
  })
  await p.setInputFiles('#file', {
    name: 'duet.wav',
    mimeType: 'audio/wav',
    buffer: Buffer.from(await file.arrayBuffer()),
  })
  await p.waitForSelector('#lane-support .hear')
  assert.match(await p.textContent('#audit'), /2ª melodia estimada/)
  await p.click('#lane-support .hear')
  await p.waitForSelector('#detailRows .soundRow:nth-child(2)')
  assert.match(await p.textContent('#explain'), /outra voz|voz ou instrumento/)
  await click('detailClose')
  await click('manual')
  const support = p.locator('#lane-support')
  await support.locator('select').first().selectOption('omni')
  await support.locator('button').last().click()
  await save('secondLine')
  await p.selectOption('#review', 'balanced')
  assert.equal(await p.locator('#lane-support').count(), 0)
  await p.reload()
  await ready()
  await click('record')
  await p.waitForFunction(
    () => document.querySelector('#record span').textContent === 'Gerar música',
  )
  await p.waitForTimeout(3500)
  await click('record')
  await p.waitForSelector('#play[aria-label="Pausar"]')
  await p.waitForFunction(() => window.audible())
  assert.equal(await p.textContent('#count'), '4 partes')
  await save('song')
  await p.check('#withVoice')
  await save('withVoice')
  assert.notDeepEqual(
    await readFile('.tmp/song.wav'),
    await readFile('.tmp/withVoice.wav'),
  )
  await click('vary')
  await ready()
  assert.match(await p.textContent('#guidance'), /Versão 2/)
  await save('variation')
  assert.notDeepEqual(
    await readFile('.tmp/variation.wav'),
    await readFile('.tmp/withVoice.wav'),
  )
  await p.reload()
  await ready()
  await p.selectOption('#mode', 'voice')
  await ready()
  await click('manual')
  await click('all')
  await click('detect')
  await click('harmony')
  await p.selectOption('#fx', 'chip')
  assert.equal(await p.textContent('#active'), '12 ativos')
  async function save(name) {
    const download = p.waitForEvent('download')
    await click('save')
    await (await download).saveAs('.tmp/' + name + '.wav')
    const raw = await readFile('.tmp/' + name + '.wav')
    assert.equal(raw.subarray(0, 4).toString(), 'RIFF')
    let power = 0,
      peak = 0
    for (let i = 44; i < raw.length; i += 2) {
      const v = raw.readInt16LE(i) / 32768
      power += v * v
      peak = Math.max(peak, Math.abs(v))
    }
    const rms = Math.sqrt((2 * power) / (raw.length - 44))
    console.log(name, { bytes: raw.length, peak, rms })
    assert.ok(rms > 0.002 && peak < 1)
    if (name === 'recording') {
      const sr = raw.readUInt32LE(24)
      // Look for sustained energy at the whistle frequency in the exported stereo instrument.
      let max = 0
      for (let start = 44; start < raw.length - 4 * 4410; start += 4 * 2205) {
        let cos = 0,
          sin = 0
        for (let j = 0; j < 4410; j++) {
          const x = raw.readInt16LE(start + 4 * j) / 32768
          const phase = (2 * Math.PI * j * 1760) / sr
          cos += x * Math.cos(phase)
          sin += x * Math.sin(phase)
        }
        max = Math.max(max, Math.hypot(cos, sin) / 4410)
      }
      assert.ok(max > 0.03, 'Missing 1760 Hz whistle from WAV')
    }
  }
  await save('all')
  await click('solo')
  await click('pan')
  assert.equal(await p.textContent('#active'), '1 ativo')
  await p.setInputFiles('#file', 'docs/bank/air5.mp3')
  await p.waitForFunction(
    () => document.querySelector('#track').textContent === 'air5.mp3',
  )
  await ready()
  console.log('MP3', await p.textContent('#count'))
  assert.equal(await p.textContent('#count'), '1 nota')
  await save('solo')
  await click('kal')
  await p.selectOption('#kalStroke', 'soft')
  await click('profileToggle')
  await click('calibrate')
  await p.waitForSelector('#calibrate:enabled')
  await click('profileToggle')
  await click('monitor')
  await p.waitForFunction(
    () =>
      document.querySelector('#note').textContent !== '–' && window.audible(),
  )
  console.log('Live', await p.textContent('#note'))
  await p.waitForFunction(() =>
    document.querySelector('#note').textContent.includes('Lá6'),
  )
  console.log('Whistle', await p.textContent('#note'))
  assert.ok(requests.some((key) => key.startsWith('kal0-soft-84')))
  await click('pan')
  await click('record')
  await p.waitForTimeout(2250)
  await click('record')
  await ready()
  assert.equal(await p.textContent('#track'), 'Gravação de voz')
  console.log('Recorded', await p.textContent('#count'))
  assert.ok(parseInt(await p.textContent('#count')) >= 3)
  await save('recording')
  await click('original')
  await save('original')
  await click('auto')
  await click('pickStyles')
  await click('preset1')
  await p.selectOption('#mode', 'dynamic')
  await ready()
  await save('dynamic')
  await p.selectOption('#mode', 'shout')
  await ready()
  await save('shout')
  for (const width of [320, 390, 720, 980, 1360]) {
    await p.setViewportSize({ width, height: 860 })
    assert.equal(
      await p.evaluate(() => document.documentElement.scrollWidth),
      width,
    )
  }
  // Check the live and local version of the progressive WAV renderer,
  // including a sustained note that crosses a scheduling boundary.
  const longExport = await p.evaluate(async () => {
    const { render } = await import('./audio.js')
    const sampleRate = 44100
    const buf = new AudioBuffer({
      length: sampleRate,
      sampleRate,
      numberOfChannels: 1,
    })
    const pcm = buf.getChannelData(0)
    for (let i = 0; i < pcm.length; i++)
      pcm[i] = Math.sin((2 * Math.PI * 440 * i) / sampleRate) * 0.15
    const layer = {
      id: 'sea',
      sample: { buf, root: 69, start: 0.25, end: 0.75 },
      pan: 0,
      level: 1,
    }
    const events = [5.6, 12.2].map((t) => ({
      t,
      d: 0.8,
      m: 69,
      v: 0.8,
      part: 'melody',
    }))
    const progress = []
    const track = await render(
      events,
      { melody: [layer] },
      'clean',
      13.5,
      (p) => progress.push(p),
    )
    const samples = track.getChannelData(0)
    const sounding = [2, 5.8, 6.2, 10, 12.5].map((t) => {
      const at = Math.round(t * sampleRate)
      return samples.subarray(at, at + 2000).some((v) => Math.abs(v) > 0.01)
    })
    return { progress, sounding }
  })
  assert.deepEqual(longExport, {
    progress: [44, 88],
    sounding: [false, true, true, false, true],
  })
  const pluck = await p.evaluate(async () => {
    const { loadSample, render } = await import('./audio.js')
    const ctx = new OfflineAudioContext(1, 44100, 44100)
    const sample = await loadSample(ctx, 'kal10', ['Abafada', 60, false])
    const audio = await render(
      [{ t: 0, m: 60, v: 0.8, d: 3 }],
      [{ id: 'kal', sample, pan: 0 }],
      'clean',
      3,
    )
    const x = audio.getChannelData(0)
    return [
      x.some((v) => Math.abs(v) > 0.01),
      x
        .subarray(Math.ceil((sample.buf.duration + 0.2) * 44100))
        .every((v) => Math.abs(v) < 0.00001),
    ]
  })
  assert.deepEqual(pluck, [true, true])
  // Check the network's sends on the rendered signal, not just its scores.
  const tails = await p.evaluate(async () => {
    const { loadSample, render } = await import('./audio.js')
    const { conduct } = await import('./conductor.js')
    const ctx = new OfflineAudioContext(1, 44100, 44100)
    const bank = (await (await fetch('./catalog.json?v=210')).json()).kal
    const layer = {
      id: 'kal',
      bank,
      index: 10,
      fixed: true,
      fx: 'echo',
      pan: 0,
      bpm: 100,
    }
    const sample = await loadSample(ctx, 'kal10', bank[10])
    const events = ['bass', 'effects'].map((part) => ({
      part,
      t: 0,
      m: 60,
      v: 0.55,
      d: 0.09,
    }))
    const plan = conduct([layer], events)
    return Promise.all(
      events.map(async (e) => {
        const send = plan[e.part][0].send
        const buf = await render(
          [e],
          { [e.part]: [{ ...layer, sample, send }] },
          'echo',
          1,
        )
        const samples = buf.getChannelData(0)
        const energy = (start) =>
          samples.subarray(start, start + 2000).reduce((s, v) => s + v * v, 0)
        return energy(13000) / energy(500)
      }),
    )
  })
  assert.ok(tails[1] > tails[0] * 3, JSON.stringify(tails))
  const link = new URL(p.url())
  const prints = new Set()
  for (const [example, tempo, label] of [
    ['suave', '112', 'Suave'],
    ['suave', '112', 'Suave'],
    ['handpan', '75', 'Handpan'],
  ]) {
    link.searchParams.set('exemplo', example)
    await p.goto(link.href)
    await ready()
    if (example === 'handpan') {
      assert.equal(
        await p.getAttribute('#pickInstruments', 'aria-pressed'),
        'true',
      )
      assert.equal(await p.textContent('#genSelection'), 'Handpan')
      assert.equal(await p.locator('#presets [aria-pressed=true]').count(), 0)
    }
    assert.equal(await p.getAttribute('#genAuto', 'aria-pressed'), 'true')
    assert.ok(await p.locator('#generator').isVisible())
    assert.equal(await p.getAttribute('#play', 'aria-label'), 'Reproduzir')
    await p.fill('#genBpm', tempo)
    await p.press('#genBpm', 'Enter')
    await p.fill('#genSeconds', '80')
    for (let i = 0; i < 2; i++) {
      await click('generate')
      await p.waitForSelector('#play[aria-label="Pausar"]')
      assert.ok((await p.textContent('#genInfo')).includes(label))
      assert.equal(await p.inputValue('#bpm'), tempo)
      await click('play')
      const print = await p
        .locator('#lane-melody canvas')
        .evaluate((canvas) => canvas.toDataURL())
      assert.ok(!prints.has(print), 'New music on every click and page reload')
      prints.add(print)
    }
  }
  async function setTime(id, t) {
    await p.fill('#' + id, t)
    await p.press('#' + id, 'Enter')
  }
  await click('editRange')
  const box = await p.locator('#seek').boundingBox()
  await p.mouse.move(box.x + box.width * 0.45, box.y + box.height * 0.5)
  await p.mouse.down()
  await p.mouse.move(box.x + box.width * 0.15, box.y + box.height * 0.5, {
    steps: 8,
  })
  await p.mouse.up()
  assert.match(await p.inputValue('#timeA'), /^00:1[12]\./)
  assert.match(await p.inputValue('#timeB'), /^00:3[56]\./)
  await setTime('timeA', '4,25')
  await setTime('timeB', '00:06.75')
  await click('editParts')
  await p.selectOption(
    '#rangeParts [data-key=melody] select:first-of-type',
    'kal',
  )
  await p.selectOption(
    '#rangeParts [data-key=melody] select:last-of-type',
    'chip',
  )
  await click('muteRest')
  await click('saveRegion')
  await click('nextRegion')
  assert.equal(await p.inputValue('#timeA'), '00:06.75')
  await setTime('timeB', '12')
  await click('muteRest')
  await click('saveRegion')
  assert.equal(await p.locator('#regionMarks i').count(), 2)
  await click('repeatRange')
  await save('section-edit')
  const whole = await readFile('.tmp/section-edit.wav')
  assert.equal(whole.length, 44 + 80 * 44100 * 4)
  function peakOf(from, to) {
    let peak = 0
    for (let i = 44 + from * 44100 * 4; i < 44 + to * 44100 * 4; i += 2)
      peak = Math.max(peak, Math.abs(whole.readInt16LE(i)))
    return peak / 32768
  }
  // Allow a fading room response after the last strike.
  assert.ok(
    peakOf(4, 6) > 0.01 && peakOf(10, 11) < 0.0003 && peakOf(14, 18) > 0.01,
  )
  await click('undoRegion')
  assert.equal(await p.locator('#regionMarks i').count(), 1)
  await p.selectOption('#regionList', '0')
  assert.equal(await p.inputValue('#timeB'), '00:06.75')
  assert.equal(
    await p.inputValue('#rangeParts [data-key=melody] select:last-of-type'),
    'chip',
  )
  await click('returnTrack')
  assert.equal(await p.locator('#regionMarks i').count(), 0)
  await click('original')
  await click('loop')
  await setTime('timeA', '1')
  await setTime('timeB', '1.45')
  await click('goRange')
  await p.waitForSelector('#play[aria-label="Pausar"]')
  for (const mode of ['original', 'mix']) {
    if (mode === 'mix') await click('mix')
    await p.waitForSelector('#play[aria-label="Pausar"]')
    await p.waitForTimeout(1050)
    assert.equal(await p.textContent('#time'), '00:01')
    assert.equal(await p.getAttribute('#loop', 'aria-pressed'), 'true')
    await p.waitForFunction(() => window.audible())
  }
  await click('repeatRange')
  await p.waitForFunction(
    () => document.getElementById('time').textContent === '00:02',
  )
  assert.equal(await p.inputValue('#timeA'), '00:01.00')
  await click('play')
  console.log('Loop, local instrument pairs, silence, undo and full export OK')
  assert.deepEqual(errors, [])
  console.log('Browser OK')
} finally {
  server?.close()
  await browser.close()
}

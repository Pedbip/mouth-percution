// Playwright harness for the local timbre study. Only renders new scores.
import { chromium } from 'playwright'
import { createInterface } from 'node:readline'
import { writeFileSync } from 'node:fs'
import { host } from './server.js'

const server = host(4278)
const browser = await chromium.launch()
try {
  const tab = await browser.newPage()
  await tab.goto('http://127.0.0.1:4278/')
  await tab.waitForSelector('#play:enabled')
  await tab.evaluate(async () => {
    const { idea, composeIdea } = await import('./generator.js')
    const { routing, presets } = await import('./panel.js')
    const { render, loadSample, wav } = await import('./audio.js')
    const { default: balances } = await import('./style-mix.js')
    const catalog = await (await fetch('./catalog.json')).json()
    const ctx = new OfflineAudioContext(2, 44100, 44100)
    const pan = { pan: -0.2, omni: 0.42, chip: 0.15, sty: -0.25 }
    // The solo calibration sounds are independent of the ensemble picker.
    const solos = {
      pan: ['Handpan', 'pan', { pan: 0 }, 'space'],
      chip: ['Chiptune', 'chip', { chip: 454 }, 'chip'],
    }
    let prepared
    window.study = async ({ scene, preset, seed, settings }) => {
      const tag = scene + '/' + preset + '/' + seed
      if (prepared?.tag !== tag) {
        const [, featured, patches, fx] = solos[preset] ?? presets[preset]
        const ids = ['pan', 'omni', 'sty', 'chip'].filter((id) => id in patches)
        const plan = idea(
          seed,
          48,
          scene === 'handpan' ? 'handpan' : 'chip',
          ids,
          fx,
          scene,
        )
        const { events } = composeIdea(plan, plan)
        const band = ids.map((id) => ({
          id,
          scene,
          fx,
          pan: pan[id],
          index: patches[id],
          bank: catalog[id],
          learn: true,
          bpm: plan.bpm,
          featured: id === featured,
          hit: false,
        }))
        const parts = routing(band, events)
        const load = (s) => loadSample(ctx, s.key, s.info)
        for (const list of Object.values(parts)) {
          for (const part of list) {
            if (part.hits) {
              part.kit = {}
              for (const [kind, spec] of Object.entries(part.hits))
                part.kit[kind] = await load(spec)
              part.sample = part.kit.kick
            } else {
              part.sample = await load(part.voice)
              if (part.sustain) part.alternate = await load(part.sustain)
              if (part.sweep) part.strum = await load(part.sweep)
            }
          }
        }
        const offset = (((seed % 3) + 1) * 240) / plan.bpm
        prepared = {
          tag,
          parts,
          fx,
          excerpt: events
            .filter((e) => e.t >= offset && e.t < offset + 12)
            .map((e) => ({ ...e, t: e.t - offset })),
        }
      }
      balances[scene] = settings
      const buffer = await render(
        prepared.excerpt,
        prepared.parts,
        prepared.fx,
        12,
      )
      const w = await wav(buffer).arrayBuffer()
      // Send bytes back to the local analysis process with no web upload.
      const data = await new Promise((resolve) => {
        const reader = new FileReader()
        reader.onload = () => resolve(reader.result.split(',')[1])
        reader.readAsDataURL(new Blob([w]))
      })
      return data
    }
  })
  for await (const line of createInterface({ input: process.stdin })) {
    const job = JSON.parse(line)
    const data = await tab.evaluate((job) => window.study(job), job)
    writeFileSync('.tmp/chip25/check.wav', Buffer.from(data, 'base64'))
    process.stdout.write('done\n')
  }
} finally {
  await browser.close()
  server.close()
}

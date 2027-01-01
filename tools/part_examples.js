// Extract the same events as the production MP3 path. Notes never leave .tmp.
import { readFileSync, writeFileSync } from 'node:fs'
import { Worker, isMainThread, workerData } from 'node:worker_threads'
import { analyze, arrange } from '../docs/dsp.js'
import { revise } from '../docs/review.js'

const dir = '.tmp/parts/'
if (isMainThread) {
  const tracks = JSON.parse(readFileSync(dir + 'tracks.json'))
  const count = 4
  await Promise.all(
    Array.from(
      { length: count },
      (_, i) =>
        new Promise((resolve, reject) => {
          const w = new Worker(new URL(import.meta.url), {
            workerData: tracks.filter((_, j) => j % count === i),
          })
          w.once('error', reject)
          w.once('exit', (code) =>
            code ? reject(Error('worker ' + code)) : resolve(),
          )
        }),
    ),
  )
  console.log('Processed', tracks.length, 'local recordings')
} else {
  for (const [, id, type] of workerData) {
    const buffer = readFileSync(dir + id + '.f32')
    const signal = new Float32Array(
      buffer.buffer,
      buffer.byteOffset,
      buffer.byteLength / 4,
    )
    const data = analyze(signal, 11025, 'mix')
    const opts = {
      mode: 'mix',
      review: 'production',
      bpm: data.bpm || 100,
      key: 0,
      scale: 'chrom',
      tune: 1,
      grid: 0.9,
    }
    const events = revise(arrange(data, opts), opts.bpm, 'production')
    // Voice is a proxy from vocal recordings, not an isolated ground-truth stem.
    if (['singer', 'singer+band', 'choir', 'voices+band'].includes(type))
      for (const e of events) if (e.part === 'melody') e.part = 'voice'
    writeFileSync(
      dir + id + '.json',
      JSON.stringify({
        bpm: opts.bpm,
        events: events.map(({ part, kind, t, m, notes, v, d, full }) => ({
          part,
          kind,
          t,
          m,
          notes,
          v,
          d,
          full,
        })),
      }),
    )
  }
}

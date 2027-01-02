// CHiAKi 1.8.3 (DiffSinger). See singing/voice-183/terms.txt.
// No PCM or speech spectrogram goes into the acoustic network. Its inputs
// are phones, durations, a performed pitch and two frame-level controls.
import * as ort from './separation/ort.wasm.min.mjs'
import { voicePlan, shapePitch } from './singing-phones.js?v=2120'

const root = new URL('./singing/voice-183/', import.meta.url)
const tensor = (data, dims = [1, data.length]) =>
  new ort.Tensor('float32', data, dims)
const integers = (values) =>
  new ort.Tensor('int64', BigInt64Array.from(values, BigInt), [
    1,
    values.length,
  ])
const steps = (n) => new ort.Tensor('int64', BigInt64Array.of(BigInt(n)), [])
const fill = (n, value) => tensor(new Float32Array(n).fill(value))

async function pack({ parts, lengths }) {
  const bytes = new Uint8Array(lengths.reduce((a, b) => a + b, 0))
  let start = 0
  for (const [name, integrity] of parts) {
    const response = await fetch(new URL(name, root), {
      cache: 'force-cache',
      integrity,
    })
    if (!response.ok)
      throw Error(
        'Não foi possível carregar a cantora. Use a prévia rápida ou tente novamente.',
      )
    const data = new Uint8Array(await response.arrayBuffer())
    bytes.set(data, start)
    start += data.length
  }
  if (start !== bytes.length) throw Error('Download incompleto da cantora.')
  return bytes
}
async function runStage(bank, stage, plans, status, label, compute) {
  status('Carregando CHiAKi · ' + label + '…')
  const spec = bank.files[stage]
  const sessions = []
  let speaker
  try {
    // Load one stage at a time. Drop its packed bytes before running any
    // verse and never store one speaker embedding per frame of the song.
    let data = await pack(spec)
    let start = 0
    for (const n of spec.lengths.slice(0, -1)) {
      const model = await ort.InferenceSession.create(
        data.subarray(start, start + n),
        {
          executionProviders: ['wasm'],
          enableCpuMemArena: false,
          enableMemPattern: false,
        },
      )
      sessions.push(model)
      start += n
    }
    speaker = new Float32Array(data.buffer.slice(start))
    data = null
    for (const [i, p] of plans.entries()) {
      status(
        'CHiAKi · ' + label + ' · verso ' + (i + 1) + ' de ' + plans.length,
      )
      const matrix = new Float32Array(384 * p.frames)
      for (let j = 0; j < p.frames; j++) matrix.set(speaker, j * 384)
      const speakerInput = tensor(matrix, [1, p.frames, 384])
      const phones = {
        tokens: integers(p.ids),
        languages: integers(p.languages),
        ph_dur: integers(p.durations),
      }
      if (sessions.length === 2) {
        const encoded = await sessions[0].run(phones)
        await compute(p, sessions[1], {
          encoder_out: encoded.encoder_out,
          ph_dur: phones.ph_dur,
          spk_embed: speakerInput,
        })
      } else
        await compute(p, sessions[0], {
          tokens: phones.tokens,
          languages: phones.languages,
          durations: phones.ph_dur,
          spk_embed: speakerInput,
        })
    }
  } finally {
    for (const session of sessions) await session.release()
  }
}

export async function acousticPlans(material, slots, code, tuning, status) {
  const response = await fetch(new URL('map.json', root))
  if (!response.ok) throw Error('Dicionário de canto indisponível.')
  const bank = await response.json()
  const plans = slots.map((slot) =>
    voicePlan(material[slot.index], slot, code, bank),
  )
  await runStage(
    bank,
    'phrasing',
    plans,
    status,
    'interpretação',
    async (p, model, inputs) => {
      const { pitch_pred } = await model.run({
        ...inputs,
        note_midi: tensor(Float32Array.from(p.noteMidi)),
        note_dur: integers(p.noteDur),
        pitch: tensor(shapePitch(p.grid, null, 'off')),
        expr: fill(p.frames, 1),
        retake: new ort.Tensor('bool', new Uint8Array(p.frames).fill(1), [
          1,
          p.frames,
        ]),
        steps: steps(10),
      })
      p.pitch = shapePitch(p.grid, pitch_pred.data, tuning)
      p.f0 = p.pitch.map((m) => 440 * 2 ** ((m - 69) / 12))
    },
  )
  await runStage(
    bank,
    'expression',
    plans,
    status,
    'respiração e intensidade',
    async (p, model, inputs) => {
      const out = await model.run({
        ...inputs,
        pitch: tensor(p.pitch),
        breathiness: fill(p.frames, 0),
        tension: fill(p.frames, 0),
        retake: new ort.Tensor('bool', new Uint8Array(p.frames * 2).fill(1), [
          1,
          p.frames,
          2,
        ]),
        steps: steps(10),
      })
      p.breath = out.breathiness_pred.data
      p.tension = out.tension_pred.data
    },
  )
  await runStage(
    bank,
    'vowels',
    plans,
    status,
    'canto',
    async (p, model, inputs) => {
      const out = await model.run({
        ...inputs,
        f0: tensor(p.f0),
        tension: tensor(p.tension),
        breathiness: tensor(p.breath),
        gender: fill(p.frames, 0),
        velocity: fill(p.frames, 1),
        depth: tensor(Float32Array.of(0.3), []),
        steps: steps(8),
      })
      p.mel = out.mel.data
    },
  )
  return plans
}

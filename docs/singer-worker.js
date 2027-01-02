import * as ort from './separation/ort.wasm.min.mjs'
import {
  phoneticLine,
  describeLine,
  conductVoice,
  sustain,
  tempoCurve,
} from './vocal-score.js?v=2120'
import {
  performanceGuide,
  singingInputs,
  singingOutput,
} from './singing-dsp.js?v=2120'
import { acousticLanguage } from './singing-phones.js?v=2120'
import { placeLines, baseLanguage, validateLyrics } from './lyrics.js?v=2120'

const models = new URL('./singing/', import.meta.url)
const voices = {
  pt: ['pf_dora', 'pm_alex'],
  en: ['af_heart', 'am_michael'],
  gb: ['bf_emma', 'bm_george'],
  es: ['ef_dora', 'em_alex'],
  it: ['if_sara', 'im_nicola'],
  fr: ['ff_siwis', 'im_nicola'],
  hi: ['hf_alpha', 'hm_omega'],
  ja: ['jf_alpha', 'jm_kumo'],
  cmn: ['zf_xiaobei', 'zm_yunxi'],
}
const status = (message) => postMessage({ message })
async function asset(name) {
  // The version is part of the 57 MB vocoder's filename. Let subsequent
  // performances reuse it even after the Pages revalidation interval.
  const res = await fetch(new URL(name, models), {
    cache: name.startsWith('chiaki/') ? 'force-cache' : 'default',
  })
  if (!res.ok) throw Error('Falha ao carregar os dados da voz.')
  return res
}
// The only third-party requests are public, version-pinned pronunciation
// dictionaries and their engine. No text, recording or session ID is sent.
async function engineFile(ext, hash) {
  for (const host of ['cdn.jsdelivr.net/npm', 'unpkg.com']) {
    try {
      const url =
        'https://' +
        host +
        '/@echogarden/espeak-ng-emscripten@0.3.5/espeak-ng.' +
        ext
      const res = await fetch(url, {
        integrity: 'sha384-' + hash,
        referrerPolicy: 'no-referrer',
        credentials: 'omit',
        cache: 'force-cache',
        signal: AbortSignal.timeout(50000),
      })
      if (res.ok) return await res.arrayBuffer()
    } catch {
      /* try the independent mirror with the same integrity check */
    }
  }
  throw Error(
    'Não foi possível baixar o dicionário de pronúncia. Confira a conexão e tente de novo.',
  )
}
async function phonemizer() {
  const [js, data] = await Promise.all([
    engineFile(
      'js',
      'JLvmAPor6i3wVrPC+HNHp/qniDdTj0DeVjHR47cLHSAlJoD8vwISNhstgYuNlKaO',
    ),
    engineFile(
      'data',
      '9+B4o8Ud2EfWWzyuvmsajiHHZvGDFq8muHdb2rr9Gi3cLCSOezoHMIpD7zEXc8cm',
    ),
  ])
  const url = URL.createObjectURL(new Blob([js], { type: 'text/javascript' }))
  try {
    const { default: init } = await import(url)
    const module = await init({
      getPreloadedPackage: () => data,
      locateFile: (f) => f,
    })
    return new module.eSpeakNGWorker()
  } finally {
    URL.revokeObjectURL(url)
  }
}

const tensor = (data, dims) => new ort.Tensor('float32', data, dims)
const session = async (name) =>
  ort.InferenceSession.create(
    new Uint8Array(await (await asset(name + '.onnx')).arrayBuffer()),
    {
      executionProviders: ['wasm'],
      enableCpuMemArena: false,
      enableMemPattern: false,
    },
  )
async function perform({
  lang,
  gender,
  score,
  bpm,
  text,
  seconds,
  automatic,
  form,
  preview = false,
  tuning = 'natural',
}) {
  const acoustic = acousticLanguage(lang, gender, preview)
  const lines = validateLyrics(text, lang, seconds)
  ort.env.wasm.numThreads = 1
  ort.env.wasm.wasmPaths = new URL('./separation/', import.meta.url).href
  const code =
    lang === 'en' || lang.startsWith('en-GB') ? 'gb' : baseLanguage(lang)
  const name = (voices[code] || voices.en)[gender === 'female' ? 0 : 1]
  status('Preparando a pronúncia…')
  const [dictionary, vocab, styleData] = await Promise.all([
    phonemizer(),
    asset('vocab.json').then((x) => x.json()),
    asset(name + '.bin').then((x) => x.arrayBuffer()),
  ])
  if (dictionary.set_voice(lang) !== 0)
    throw Error('Pronúncia indisponível para este idioma.')
  const symbols = lines.map((text, i) => {
    try {
      return phoneticLine(dictionary.synthesize_ipa(text).ipa, lang, vocab)
    } catch (e) {
      throw Error('Verso ' + (i + 1) + ' · ' + e.message)
    }
  })
  status('Carregando o modelo de pronúncia…')
  const encoder = await session('pronounce')
  const phrases = new Map()
  try {
    for (const s of new Set(symbols)) {
      const n = s.length
      const style = tensor(
        new Float32Array(styleData, (n - 3) * 1024, 256),
        [1, 256],
      )
      const ids = BigInt64Array.from([...s], (c) => BigInt(vocab[c]))
      const result = await encoder.run({
        input_ids: new ort.Tensor('int64', ids, [1, n]),
        style,
        speed: tensor(tempoCurve(s, seconds / lines.length), [n]),
      })
      const pitch = result.pitch.data,
        energy = result.energy.data,
        articulation = result.articulation.data
      phrases.set(s, {
        ...describeLine(s, result.lengths.data, energy),
        ...(acoustic ? {} : { pitch, energy, articulation, style }),
      })
    }
  } finally {
    await encoder.release()
  }
  const material = symbols.map((s) => phrases.get(s))
  const slots = placeLines(
    score,
    material,
    seconds,
    bpm,
    gender,
    automatic,
    form,
  )
  function emit(slot, { pcm, t }) {
    postMessage(
      { t, pcm, line: lines[slot.index], notes: slot.notes, until: slot.until },
      [pcm.buffer],
    )
  }
  // Release each stage before loading the next. A ten-minute voice
  // track needs about 27 MB of mel features before final synthesis.
  let plans = []
  if (acoustic) {
    const { acousticPlans } = await import('./singing-acoustic.js?v=2120')
    plans = await acousticPlans(material, slots, acoustic, tuning, status)
  } else {
    status('Preparando o timbre…')
    const decoder = await session('sing')
    try {
      for (const [i, slot] of slots.entries()) {
        status(
          (preview ? 'Prévia rápida' : 'Articulando a letra') +
            ' · verso ' +
            (i + 1) +
            ' de ' +
            slots.length,
        )
        const line = material[slot.index]
        const guide = preview
          ? conductVoice(line, slot, gender, tuning)
          : performanceGuide(line, slot, gender, tuning)
        const n = guide.line?.frames ?? line.frames
        const result = await decoder.run({
          style: line.style,
          articulation: tensor(guide.articulation, [1, 512, n]),
          energy: tensor(guide.energy, [1, n * 2]),
          pitch: tensor(guide.pitch, [1, n * 2]),
        })
        if (preview)
          emit(slot, sustain(result.waveform.data, line, slot, tuning))
        else
          plans.push(
            singingInputs(result.waveform.data, guide.line, slot, tuning),
          )
      }
    } finally {
      await decoder.release()
    }
  }
  phrases.clear()
  material.length = 0
  if (!preview) {
    status('Carregando Chiaki-Vocoder · modelo de canto…')
    const singer = await session('chiaki/chiaki_vocoder_2026.12.2')
    try {
      for (const [i, slot] of slots.entries()) {
        status('Cantando · verso ' + (i + 1) + ' de ' + slots.length)
        const plan = plans[i]
        const result = await singer.run({
          mel: tensor(plan.mel, [1, plan.frames, 128]),
          f0: tensor(plan.f0, [1, plan.frames]),
        })
        emit(slot, singingOutput(result.waveform.data, plan))
        plans[i] = null
      }
    } finally {
      await singer.release()
    }
  }
  postMessage({ done: true })
}
onmessage = async ({ data }) => {
  try {
    await perform(data)
  } catch (e) {
    console.error(e)
    postMessage({
      error:
        e.message?.length < 150
          ? e.message
          : 'A voz não pôde ser gerada. Tente versos mais curtos ou outro idioma.',
    })
  }
}

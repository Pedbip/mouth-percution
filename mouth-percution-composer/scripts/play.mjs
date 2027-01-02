#!/usr/bin/env node
// Copyright (c) 2027 Pedbip. MIT. Offline renderer for standalone packs.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { spawnSync } from 'node:child_process'

const root =
  process.env.MOUTH_INSTRUMENTS ||
  fileURLToPath(new URL('../instruments/', import.meta.url))
const rate = 44100
const read = (f) =>
  JSON.parse(fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, ''))
const insist = (ok, m) => {
  if (!ok) throw Error(m)
}
const packs = new Map(),
  samples = new Map()
function load() {
  if (!fs.existsSync(root)) return
  for (const id of fs.readdirSync(root)) {
    const dir = path.join(root, id),
      file = path.join(dir, 'instrument.json')
    if (!fs.existsSync(file)) continue
    const meta = read(file)
    insist(meta.id === id && /^[a-z]+$/.test(id), 'Pasta inválida: ' + id)
    packs.set(id, { ...meta, dir })
  }
}
function installed(id) {
  insist(
    packs.has(id),
    'Falta o pacote ' +
      id +
      '. Disponíveis: ' +
      ([...packs.keys()].join(', ') || 'nenhum') +
      '. Extraia em ' +
      root,
  )
  return packs.get(id)
}
function range(v, a, b, label) {
  insist(
    Number.isFinite(v) && v >= a && v <= b,
    label + ' fora do intervalo ' + a + ' a ' + b,
  )
  return v
}
function pitch(value) {
  if (typeof value === 'number') return range(value, 0, 127, 'MIDI')
  const m = /^([A-Ga-g])([#b]?)(-?\d)$/.exec(value)
  insist(m, 'Nota inválida: ' + value)
  return range(
    'C D EF G A B'.indexOf(m[1].toUpperCase()) +
      (Number(m[3]) + 1) * 12 +
      (m[2] === '#' ? 1 : m[2] ? -1 : 0),
    0,
    127,
    'MIDI',
  )
}
function patch(pack, key) {
  key = String(key ?? pack.defaultPatch)
  if (/^\d+$/.test(key)) key = pack.id + key
  insist(
    /^[a-z0-9-]+$/.test(key) && Object.hasOwn(pack.patches, key),
    'Timbre inexistente: ' + key + ' em ' + pack.name,
  )
  return { key, ...pack.patches[key] }
}
function decode(pack, sound) {
  if (samples.has(sound.key)) return samples.get(sound.key)
  const file = path.join(pack.dir, 'bank', sound.key + '.mp3')
  insist(fs.existsSync(file), 'Arquivo ausente: ' + file)
  const r = spawnSync(
    'ffmpeg',
    [
      '-nostdin',
      '-v',
      'error',
      '-i',
      file,
      '-ac',
      '1',
      '-ar',
      String(rate),
      '-f',
      'f32le',
      'pipe:1',
    ],
    { maxBuffer: 64 * 1024 * 1024 },
  )
  insist(!r.error, 'Instale FFmpeg e confira ffmpeg -version.')
  insist(
    r.status === 0 && r.stdout.length > 0,
    'Falha ao ler ' + sound.key + ': ' + r.stderr,
  )
  const x = new Float32Array(
    r.stdout.buffer.slice(
      r.stdout.byteOffset,
      r.stdout.byteOffset + r.stdout.length,
    ),
  )
  const begin = Math.floor(x.length * 0.32),
    end = Math.floor(x.length * 0.72)
  const loop =
    !sound.hit && !['pan', 'kal'].includes(pack.id) && x.length > rate * 0.28
  if (loop) {
    const n = Math.min(Math.floor(0.033 * rate), begin)
    for (let i = 0; i < n; i++) {
      const w = 0.5 - 0.5 * Math.cos((Math.PI * i) / n)
      x[end - n + i] = x[end - n + i] * (1 - w) + x[begin - n + i] * w
    }
  }
  const sample = { x, loop, begin, end }
  samples.set(sound.key, sample)
  return sample
}
function score(song) {
  const beat = 60 / range(song.bpm, 30, 300, 'BPM')
  insist(
    Array.isArray(song.tracks) && song.tracks.length,
    'Indique ao menos uma faixa.',
  )
  const byId = new Map()
  let duration = 0
  for (const track of song.tracks) {
    const pack = installed(
      track.instrument ?? (packs.size === 1 ? [...packs.keys()][0] : null),
    )
    const { id } = pack
    const line = byId.get(id) || []
    byId.set(id, line)
    insist(
      Array.isArray(track.notes) && track.notes.length,
      'Faltam notas em ' + id,
    )
    const gain = range(track.gain ?? 0.72, 0, 2, 'gain')
    const pan = range(track.pan ?? 0, -1, 1, 'pan')
    const model = track.model
    const keys =
      model && id === 'kal' && Object.hasOwn(pack.models, model)
        ? pack.models[model].rows.flat().sort((a, b) => a - b)
        : null
    if (model) insist(keys, 'Modelo de Kalimba indisponível: ' + model)
    for (const item of track.notes) {
      const e = Array.isArray(item)
        ? {
            at: item[0],
            length: item[1],
            note: item[2],
            v: item[3],
            patch: item[4],
          }
        : item
      const t = range(e.at, 0, 3000, 'at') * beat,
        d = range(e.length, 0.005, 100, 'length') * beat
      const v = gain * range(e.v ?? 0.75, 0, 1, 'v')
      const notes = [e.note].flat().map(pitch)
      insist(
        notes.length && notes.length <= 12,
        'Acorde vazio ou grande demais',
      )
      const s = patch(pack, e.patch ?? track.patch)
      const evt = { t, d, v, pan, notes, sound: s }
      if (id === 'nes') {
        line.push(evt)
      } else
        for (let m of s.hit ? notes.slice(0, 1) : notes) {
          let sound = s
          if (id === 'kal' && /^kal\d+$/.test(s.key)) {
            if (keys) {
              const cost = (n) =>
                Math.abs(m - n) + (Math.abs(m - n) % 12 ? 128 : 0)
              m = keys.reduce((a, b) => (cost(b) < cost(a) ? b : a))
            }
            const stroke = e.stroke ?? track.stroke ?? 'open',
              root = Math.max(48, Math.min(84, Math.round(m / 12) * 12))
            if (stroke !== 'open' || root !== 60)
              sound = patch(pack, s.key + '-' + stroke + '-' + root)
          }
          insist(
            fs.existsSync(path.join(pack.dir, 'bank', sound.key + '.mp3')),
            'Amostra ausente: ' + sound.key,
          )
          const to = e.to == null ? m : pitch(e.to)
          line.push({ ...evt, sound, m, to, v: v / Math.sqrt(notes.length) })
        }
      duration = Math.max(duration, t + d)
    }
  }
  duration += range(song.tail ?? 0.75, 0, 8, 'tail')
  insist(duration <= 610, 'Máximo de 610 segundos com cauda.')
  return { byId, duration }
}
function sampleTrack(pack, line, l, r) {
  for (const { m, to, t, d, v, pan, sound } of line) {
    const { x, loop, begin, end } = decode(pack, sound)
    const at = Math.round(t * rate),
      frames = Math.round(d * rate)
    const left = v * Math.sqrt((1 - pan) / 2),
      right = v * Math.sqrt((1 + pan) / 2)
    const speed = 2 ** ((m - sound.root) / 12),
      gliss = 2 ** ((to - m) / 12 / frames)
    const release = Math.max(
      3,
      Math.min(frames * 0.28, rate * (pack.id === 'live' ? 0.34 : 0.065)),
    )
    const attack = Math.max(
      2,
      Math.min(
        rate * (sound.hit ? 0.0007 : pack.id === 'live' ? 0.065 : 0.004),
        frames * 0.18,
      ),
    )
    let pos = 0,
      step = sound.hit ? 1 : speed
    for (let j = 0; j < frames && at + j < l.length; j++) {
      if (loop && pos >= end) pos = begin + ((pos - end) % (end - begin))
      if (pos >= x.length - 1) break
      const k = Math.floor(pos),
        amp = Math.min(1, j / attack, (frames - j) / release)
      const sample = (x[k] + (pos - k) * (x[k + 1] - x[k])) * amp
      l[at + j] += sample * left
      r[at + j] += sample * right
      pos += step
      if (!sound.hit) step *= gliss
    }
  }
}
async function nesTrack(pack, line, l, r, options = {}) {
  const { NesPlayer } = await import(
    pathToFileURL(path.join(pack.dir, 'nes-stream.mjs'))
  )
  const cfg = { ...options }
  for (const [k, limit] of Object.entries({
    pulse1: 3,
    pulse2: 3,
    rate: 15,
    hat: 15,
    snare: 15,
    linear: 255,
    sweep1: 255,
    sweep2: 255,
    decay1: 15,
    decay2: 15,
  })) {
    if (cfg[k] != null)
      insist(
        Number.isInteger(
          range(cfg[k], k.startsWith('decay') ? -1 : 0, limit, k),
        ),
        k + ' deve ser inteiro',
      )
  }
  insist(['ntsc', 'pal'].includes(cfg.region ?? 'ntsc'), 'Região inválida')
  delete cfg.bytes
  if (cfg.dmc) {
    cfg.bytes = fs.readFileSync(cfg.dmc)
    insist(
      cfg.bytes.length <= 4081 && cfg.bytes.length % 16 === 1,
      'O DMC precisa ter 16n + 1 bytes, no máximo 4081.',
    )
  }
  const p = new NesPlayer(rate, cfg)
  const step = Math.round(range(cfg.arp ?? 56, 10, 300, 'arp') * 0.001 * rate)
  let serial = 0
  for (const { t, d, v, notes, sound } of line.sort((a, b) => a.t - b.t)) {
    const hat = sound.key === 'nes5'
    const channel = hat ? 3 : Number(sound.key.slice(3))
    p.push({
      op: 'note',
      id: ++serial,
      channel,
      hat,
      priority: hat ? 1 : 5,
      at: Math.round(t * rate),
      until: Math.round((t + d) * rate),
      level: v,
      notes,
      step,
    })
  }
  const block = new Float32Array(rate)
  for (let k = 0; k < l.length; k += rate) {
    p.fill(block, k)
    for (let j = 0; j < Math.min(block.length, l.length - k); j++) {
      l[j] += block[j]
      r[j] += block[j]
    }
  }
}
function save(file, l, r) {
  insist(/\.wav$/i.test(file), 'Use saída .wav')
  const bytes = Buffer.alloc(44 + l.length * 4)
  bytes.write('RIFF')
  bytes.writeUInt32LE(bytes.length - 8, 4)
  bytes.write('WAVEfmt ', 8)
  for (const [i, n] of [
    [16, 16],
    [24, rate],
    [28, rate * 4],
    [40, l.length * 4],
  ])
    bytes.writeUInt32LE(n, i)
  for (const [i, n] of [
    [20, 1],
    [22, 2],
    [32, 4],
    [34, 16],
  ])
    bytes.writeUInt16LE(n, i)
  bytes.write('data', 36)
  let peak = 0,
    sum = 0
  for (let j = 0; j < l.length; j++) {
    peak = Math.max(peak, Math.abs(l[j]), Math.abs(r[j]))
    sum += l[j] ** 2 + r[j] ** 2
  }
  insist(
    peak > 1e-6 && Number.isFinite(peak),
    'Resultado sem áudio ou inválido.',
  )
  const scale = Math.min(8, 0.925 / peak)
  for (let j = 0; j < l.length; j++) {
    bytes.writeInt16LE(Math.round(l[j] * scale * 32767), 44 + j * 4)
    bytes.writeInt16LE(Math.round(r[j] * scale * 32767), 46 + j * 4)
  }
  fs.writeFileSync(file, bytes, { flag: 'wx' })
  console.log(
    JSON.stringify({
      file,
      seconds: l.length / rate,
      scale,
      peak: peak * scale,
      rms: Math.sqrt(sum / l.length / 2) * scale,
    }),
  )
}
async function main() {
  load()
  const [cmd, arg, target] = process.argv.slice(2)
  if (cmd === 'list' || !cmd) {
    if (arg) {
      const p = installed(arg)
      for (const [key, s] of Object.entries(p.patches)) {
        const line = [key, s.name, s.hit ? 'hit' : 'MIDI ' + s.root].join('\t')
        if (!target || line.toLowerCase().includes(target.toLowerCase()))
          console.log(line)
      }
    } else {
      console.log(root)
      for (const p of packs.values())
        console.log(p.id, p.name, Object.keys(p.patches).length, p.defaultPatch)
      if (!packs.size)
        console.log('Extraia pelo menos um instrumento na pasta indicada.')
    }
    return
  }
  if (cmd === 'models')
    return console.log(JSON.stringify(installed('kal').models, null, 2))
  if (cmd === 'example') {
    const p = installed(arg)
    const notes =
      p.id === 'body'
        ? [
            [0, 0.45, 60, 0.8, 25],
            [0.5, 0.5, 60, 0.55, 2],
            [1, 0.9, 60, 0.68, 13],
          ]
        : [
            [0, 0.5, 60],
            [0.5, 0.5, 64],
            [1, 1, 67],
          ]
    const json = JSON.stringify(
      {
        bpm: 100,
        tracks: [{ instrument: p.id, patch: p.defaultPatch, notes }],
      },
      null,
      2,
    )
    if (target) fs.writeFileSync(target, json + '\n', { flag: 'wx' })
    else console.log(json)
    return
  }
  insist(
    ['check', 'render'].includes(cmd) && arg,
    'Use list [id] [filtro], models, example id [arquivo.json], check arquivo.json ou render arquivo.json saida.wav',
  )
  const song = read(arg),
    { byId, duration } = score(song)
  if (cmd === 'check')
    return console.log(
      JSON.stringify({ instruments: [...byId.keys()], duration }),
    )
  insist(target && !fs.existsSync(target), 'Escolha um WAV de saída novo.')
  const l = new Float32Array(Math.ceil(duration * rate)),
    r = new Float32Array(l.length)
  for (const [id, notes] of byId) {
    if (id === 'nes') await nesTrack(installed(id), notes, l, r, song.nes)
    else sampleTrack(installed(id), notes, l, r)
  }
  save(target, l, r)
}
main().catch((e) => {
  console.error(e.message)
  process.exitCode = 1
})

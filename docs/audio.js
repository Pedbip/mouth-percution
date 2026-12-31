import { clamp, harmonyInterval } from './dsp.js'
const cache = new Map()
export async function loadSample(ctx, key, [name, root, hit]) {
  if (!cache.has(key))
    cache.set(
      key,
      (async () => {
        const res = await fetch('./bank/' + key + '.mp3')
        if (!res.ok) throw Error('Falha ao carregar ' + name)
        const buf = await ctx.decodeAudioData(await res.arrayBuffer())
        // Crossfade the loop into the preceding part of the sustain.
        const data = buf.getChannelData(0),
          sr = buf.sampleRate
        const end = Math.floor(data.length * 0.72),
          start = Math.floor(data.length * 0.32)
        const n = Math.min(start, Math.round(0.04 * sr))
        if (!hit)
          for (let i = 0; i < n; i++) {
            const w = 0.5 - 0.5 * Math.cos((i / n) * Math.PI)
            data[end - n + i] =
              data[end - n + i] * (1 - w) + data[start - n + i] * w
          }
        return { buf, root, hit, start: start / sr, end: end / sr }
      })(),
    )
  try {
    return await cache.get(key)
  } catch (e) {
    cache.delete(key)
    throw e
  }
}
function gain(ctx, value, to) {
  const node = ctx.createGain()
  node.gain.value = value
  node.connect(to)
  return node
}
const curve = Float32Array.from(
  { length: 65537 },
  (_, i) => Math.round((i / 32768 - 1) * 127) / 127,
)
export function rack(ctx, out, fx) {
  const master = gain(ctx, 1, out)
  const limiter = ctx.createDynamicsCompressor()
  limiter.threshold.value = -10
  limiter.ratio.value = 8
  limiter.knee.value = 6
  limiter.attack.value = 0.003
  limiter.release.value = 0.14
  limiter.connect(master)
  const input = ctx.createGain()
  if (fx === 'chip') {
    const shape = ctx.createWaveShaper()
    shape.curve = curve
    const low = ctx.createBiquadFilter()
    low.frequency.value = 5800
    input.connect(shape).connect(low).connect(limiter)
  } else {
    input.connect(limiter)
    if (fx === 'echo' || fx === 'space') {
      for (const delay of fx === 'echo'
        ? [0.29]
        : [0.039, 0.063, 0.107, 0.173]) {
        const d = ctx.createDelay()
        d.delayTime.value = delay
        const low = ctx.createBiquadFilter()
        low.frequency.value = 3400
        input.connect(d).connect(low)
        const wet = gain(ctx, fx === 'echo' ? 0.32 : 0.17, limiter)
        low.connect(wet)
        low.connect(gain(ctx, 0.38, d))
      }
    }
  }
  return {
    ctx,
    input,
    stop() {
      master.gain.setTargetAtTime(0, ctx.currentTime, 0.006)
      setTimeout(() => master.disconnect(), 80)
    },
  }
}
// Live, sequenced and offline rendering share envelopes, roles and processing.
export function trigger(bus, layers, e, time, duration) {
  const { ctx, input } = bus,
    voices = []
  const melodic = layers.filter((l) => !l.sample.hit)
  const ensemble = melodic.length > 1
  const norm = 0.88 / Math.sqrt(layers.length)
  for (const l of layers) {
    const { sample: s, id } = l,
      src = ctx.createBufferSource()
    const role = ensemble && melodic[0] !== l
    const octave =
      role && ['live', 'sea', 'sty'].includes(id)
        ? -12
        : role && ['air', 'omni'].includes(id)
          ? 12
          : 0
    const offset = role && ['omni', 'pan', 'xy'].includes(id) ? 0.022 : 0
    const start = time + offset
    src.buffer = s.buf
    const pan = ctx.createStereoPanner()
    pan.pan.value = ensemble ? l.pan : 0
    pan.connect(input)
    const envelope = gain(ctx, 0, pan),
      env = envelope.gain
    const target = norm * e.v * (role ? 0.64 : 1) * (s.hit ? 1.15 : 1)
    const attack = s.hit
      ? 0.001
      : role && ['air', 'sea', 'live'].includes(id)
        ? 0.05
        : 0.006
    env.setValueAtTime(0, start)
    env.linearRampToValueAtTime(target, start + attack)
    function rate(m) {
      const voice = melodic.indexOf(l) % 3
      const shift =
        role && l.harmony && voice
          ? harmonyInterval(m, l.harmony, voice) - (voice === 2 ? 12 : 0)
          : octave
      return 2 ** (clamp(m + shift - s.root, -30, 30) / 12)
    }
    if (!s.hit) {
      src.playbackRate.value = rate(e.m)
      src.loop = s.buf.duration > 0.28
      src.loopStart = s.start
      src.loopEnd = s.end
    }
    src.connect(envelope)
    src.start(start)
    if (s.hit) continue
    const release = id === 'pan' || id === 'omni' ? 0.09 : 0.032
    function stop(t) {
      t = Math.max(t, start + attack)
      env.setTargetAtTime(0.00001, t, release)
      src.stop(t + release * 6)
    }
    if (duration != null) stop(start + duration)
    else
      voices.push({
        stop,
        bend: (m) =>
          src.playbackRate.setTargetAtTime(rate(m), ctx.currentTime, 0.018),
      })
  }
  return {
    stop: () => voices.forEach((v) => v.stop(ctx.currentTime)),
    bend: (m) => voices.forEach((v) => v.bend(m)),
  }
}
export function sequence(ctx, out, events, layers, fx, offset, original) {
  const bus = rack(ctx, out, original ? 'clean' : fx)
  const zero = ctx.currentTime + 0.02 - offset
  let i = 0,
    source,
    timer
  if (original) {
    source = ctx.createBufferSource()
    source.buffer = original
    source.connect(bus.input)
    source.start(zero + offset, offset)
  } else {
    while (i < events.length && events[i].t + events[i].d <= offset) i++
    const schedule = () => {
      while (i < events.length && events[i].t + zero < ctx.currentTime + 0.16) {
        const e = events[i++],
          start = Math.max(offset, e.t)
        trigger(bus, layers, e, start + zero, e.d + e.t - start)
      }
    }
    schedule()
    timer = setInterval(schedule, 50)
  }
  return {
    zero,
    stop() {
      clearInterval(timer)
      source?.stop()
      bus.stop()
    },
  }
}
export async function render(events, layers, fx, duration) {
  const sr = 44100
  const ctx = new OfflineAudioContext(
    2,
    Math.ceil((duration + (['echo', 'space'].includes(fx) ? 1.35 : 0.6)) * sr),
    sr,
  )
  const bus = rack(ctx, ctx.destination, fx)
  for (const e of events) trigger(bus, layers, e, e.t, e.d)
  return ctx.startRendering()
}
export function wav(buffer, normalize = false) {
  const channels = Array.from({ length: buffer.numberOfChannels }, (_, i) =>
    buffer.getChannelData(i),
  )
  const n = channels.length,
    bytes = buffer.length * n * 2,
    sr = buffer.sampleRate
  const view = new DataView(new ArrayBuffer(bytes + 44))
  const str = (p, s) =>
    [...s].forEach((c, i) => view.setUint8(p + i, c.charCodeAt(0)))
  const u32 = (p, v) => view.setUint32(p, v, true),
    u16 = (p, v) => view.setUint16(p, v, true)
  str(0, 'RIFF')
  u32(4, bytes + 36)
  str(8, 'WAVEfmt ')
  u32(16, 16)
  u16(20, 1)
  u16(22, n)
  u32(24, sr)
  u32(28, sr * n * 2)
  u16(32, n * 2)
  u16(34, 16)
  str(36, 'data')
  u32(40, bytes)
  let peak = 0
  if (normalize)
    for (const ch of channels)
      for (let i = 0; i < ch.length; i++) peak = Math.max(peak, Math.abs(ch[i]))
  const scale = normalize && peak ? Math.min(4, 0.94 / peak) : 1
  for (let i = 0, p = 44; i < buffer.length; i++)
    for (const ch of channels) {
      view.setInt16(p, Math.round(32767 * clamp(ch[i] * scale, -1, 1)), true)
      p += 2
    }
  return new Blob([view], { type: 'audio/wav' })
}

import { express } from './otamatone.js'
import { mapTine, mappedNotes, strikeSpec, strokeFor } from './kalimba.js'
import { weight } from './routes.js'
import { clamp, harmonyInterval } from './dsp.js'
const cache = new Map()
export async function loadSample(ctx, key, [name, root, hit]) {
  if (!cache.has(key))
    cache.set(
      key,
      (async () => {
        const update = /^(ota(0|13|14|15)|chip(462|495))$/.test(key)
          ? '?v=210'
          : ''
        const res = await fetch('./bank/' + key + '.mp3' + update)
        if (!res.ok) throw Error('Falha ao carregar ' + name)
        const buf = await ctx.decodeAudioData(await res.arrayBuffer())
        // Crossfade the loop into the preceding part of the sustain.
        const data = buf.getChannelData(0),
          sr = buf.sampleRate
        const start = Math.floor(data.length * 0.32)
        let end = Math.floor(data.length * 0.72)
        if (key.startsWith('ota')) {
          // The Otamatone sustains a stable, phase-coherent harmonic series.
          const period = sr / (440 * 2 ** ((root - 69) / 12))
          end = start + Math.round(Math.round((end - start) / period) * period)
        }
        const n = Math.min(start, Math.round(0.04 * sr))
        const plucked = key.startsWith('kal')
        if (!hit && !plucked)
          for (let i = 0; i < n; i++) {
            const w = 0.5 - 0.5 * Math.cos((i / n) * Math.PI)
            data[end - n + i] =
              data[end - n + i] * (1 - w) + data[start - n + i] * w
          }
        // Measured fundamentals of the Composer patches differ from their
        // keyboard trigger notes. Correct the register before transposition.
        const reference =
          { xy41: 36, xy43: 36, xy47: 36, chip469: 72 }[key] ?? root
        let offset = 0
        if (!hit && !plucked) {
          const block = Math.max(1, Math.round(sr * 0.005))
          const powers = []
          for (
            let j = 0;
            j < Math.min(data.length - block, sr * 0.35);
            j += block
          ) {
            let sum = 0
            for (let k = j; k < j + block; k++) sum += data[k] ** 2
            powers.push(sum)
          }
          const threshold = Math.max(...powers) * 0.09
          const first = powers.findIndex((p) => p >= threshold)
          offset = Math.min(
            (start / sr) * 0.9,
            0.16,
            Math.max(0, ((first - 1) * block) / sr),
          )
        }
        return {
          key,
          buf,
          root: reference,
          hit,
          offset,
          start: start / sr,
          end: end / sr,
        }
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
// Short, asymmetric reflections share a room across the whole ensemble.
// Only the reflections are band-limited so the bass stays centered.
function room(ctx, input, out) {
  const high = ctx.createBiquadFilter()
  high.type = 'highpass'
  high.frequency.value = 260
  const low = ctx.createBiquadFilter()
  low.frequency.value = 4700
  input.connect(high).connect(low)
  for (const [delay, position, level] of [
    [0.019, -0.79, 0.091],
    [0.027, 0.74, 0.085],
    [0.043, 0.32, 0.061],
    [0.066, -0.43, 0.052],
  ]) {
    const d = ctx.createDelay(0.1)
    d.delayTime.value = delay
    const pan = ctx.createStereoPanner()
    pan.pan.value = position
    low
      .connect(d)
      .connect(pan)
      .connect(gain(ctx, level, out))
    d.connect(gain(ctx, 0.22, d))
  }
}
export function rack(ctx, out, fx, production = false) {
  const master = gain(ctx, 1, out)
  const limiter = ctx.createDynamicsCompressor()
  limiter.threshold.value = -10
  limiter.ratio.value = 8
  limiter.knee.value = 6
  limiter.attack.value = 0.003
  limiter.release.value = 0.14
  limiter.connect(master)
  const input = ctx.createGain()
  const ambience =
    fx === 'space' || fx === 'echo' || (production && fx === 'clean')
      ? ctx.createGain()
      : null
  if (fx === 'chip') {
    const shape = ctx.createWaveShaper()
    shape.curve = curve
    const low = ctx.createBiquadFilter()
    low.frequency.value = 5800
    input.connect(shape).connect(low).connect(limiter)
  } else {
    input.connect(limiter)
    if (production && fx === 'clean') room(ctx, ambience, limiter)
    if (fx === 'echo' || fx === 'space') {
      for (const delay of fx === 'echo'
        ? [0.29]
        : [0.039, 0.063, 0.107, 0.173]) {
        const d = ctx.createDelay()
        d.delayTime.value = delay
        const low = ctx.createBiquadFilter()
        low.frequency.value = 3400
        ambience.connect(d).connect(low)
        const wet = gain(ctx, fx === 'echo' ? 0.32 : 0.17, limiter)
        low.connect(wet)
        low.connect(gain(ctx, 0.38, d))
      }
    }
  }
  return {
    ctx,
    input,
    ambience,
    dry: limiter,
    stop() {
      master.gain.setTargetAtTime(0, ctx.currentTime, 0.006)
      setTimeout(() => master.disconnect(), 80)
    },
  }
}
// Dedicated kits use existing one-shots. With only a pitched instrument,
// shape its attack into low, mid and high strikes, preserving the selected timbre.
function drum(ctx, src, pan, t, kind, level, kit) {
  const kick = kind === 'kick',
    hat = kind === 'hat'
  const env = gain(ctx, 0, pan)
  const volume = level * (kick ? 1.25 : hat ? 0.54 : 0.95)
  const length = kit ? (hat ? 0.16 : 0.42) : kick ? 0.24 : hat ? 0.082 : 0.16
  env.gain.setValueAtTime(0, t)
  env.gain.linearRampToValueAtTime(volume, t + 0.002)
  env.gain.exponentialRampToValueAtTime(0.0001, t + length)
  if (kit) src.connect(env)
  else {
    const filter = ctx.createBiquadFilter()
    filter.type = kick ? 'lowpass' : 'highpass'
    filter.frequency.value = kick ? 340 : hat ? 2300 : 530
    src.playbackRate.setValueAtTime(kick ? 0.56 : hat ? 10 : 3.2, t)
    src.playbackRate.exponentialRampToValueAtTime(
      kick ? 0.21 : hat ? 6 : 1.12,
      t + length * 0.45,
    )
    src.connect(filter).connect(env)
    if (!kick) {
      // Add a short noise transient for timbres without bright partials.
      const burst = ctx.createBufferSource(),
        b = ctx.createBuffer(
          1,
          Math.ceil(length * ctx.sampleRate),
          ctx.sampleRate,
        )
      const x = b.getChannelData(0)
      let seed = 109
      for (let i = 0; i < x.length; i++) {
        seed = Math.imul(48271, seed) | 0
        x[i] = (seed / 2147483648) * 0.32
      }
      burst.buffer = b
      burst.connect(filter)
      burst.start(t)
    }
  }
  src.start(t, kit ? 0 : Math.min(0.04, src.buffer.duration * 0.12))
  src.stop(t + length)
}
// Live, sequenced and offline rendering share envelopes, roles and processing.
export function trigger(bus, layers, e, time, duration) {
  if (e.part) {
    const group = layers[e.track || e.part]
    if (!group?.length || e.gain === 0 || e.audioOnly || e.raw) return
    const notes = e.notes || [e.m]
    const volume =
      {
        voice: layers.vocal ? 0.53 : 1,
        melody: 1,
        support: layers.choir?.file ? 0.26 : 0.48,
        bass: 0.88,
        chords: 0.38,
        drums: 1.1,
        effects: 0.58,
      }[e.part] *
      (e.gain ?? 1) *
      (layers.vocal?.duck && e.part === 'melody' ? 0.35 : 1)
    // Roll each device independently. A paired keyboard still plays the block chord.
    const arpeggio =
      e.part === 'chords' &&
      notes.length > 1 &&
      group.some((l) => l.id === 'ota')
    if (arpeggio) {
      const step = duration / notes.length
      for (const l of group)
        if (l.id === 'ota') {
          for (const [i, m] of notes.entries())
            trigger(
              bus,
              [l],
              {
                m,
                v: (e.v * volume * 1.35) / Math.sqrt(group.length),
                section: 'chords',
                full: e.full,
              },
              time + i * step,
              step * 0.86,
            )
        }
    }
    const roll = e.part === 'chords' && notes.length > 1
    if (roll) {
      for (const l of group) {
        if (l.id !== 'kal') continue
        const keys = mappedNotes(l.model, notes)
        const gap = Math.min(0.019, duration / (keys.length * 3))
        for (const [i, m] of keys.entries())
          trigger(
            bus,
            [l],
            {
              m,
              v: (e.v * volume) / Math.sqrt(group.length),
              touch: e.v,
              section: e.part,
              held: e.d,
              full: e.full,
            },
            time + i * gap,
            duration - i * gap,
          )
      }
    }
    const together = roll
      ? group.filter((l) => l.id !== 'ota' && l.id !== 'kal')
      : group
    for (const m of notes)
      trigger(
        bus,
        together,
        {
          m,
          ota: e.ota,
          shape: e.shape,
          v: e.v * volume * Math.sqrt(together.length / group.length),
          touch: e.v,
          kind: e.kind,
          section: e.part,
          held: e.d,
          full: e.full,
        },
        time,
        duration,
      )
    if (e.part === 'chords' && notes.length > 1 && duration > 0.28) {
      // Omnichord's plate and held buttons are independent layers.
      const spread = Math.min(0.048, duration / (notes.length * 3))
      for (const l of group)
        if (l.strum) {
          for (const [i, m] of notes.entries()) {
            const delay = (i + 1) * spread
            trigger(
              bus,
              [{ ...l, sample: l.strum }],
              {
                m: m + 12,
                v: (e.v * volume * 0.54) / Math.sqrt(group.length),
                section: 'chords',
              },
              time + delay,
              Math.min(0.34, duration - delay),
            )
          }
        }
    }
    return
  }
  const { ctx, input } = bus,
    voices = []
  const melodic = layers.filter((l) => !l.sample.hit)
  const dynamic = e.expression != null
  const ensemble = !dynamic && !e.section && melodic.length > 1
  const base = 0.88 / Math.sqrt(dynamic ? 1 : layers.length)
  for (const l of layers) {
    if (l.level <= 1e-8) continue
    const mix = l.dynamics?.[e.kind] || l
    const norm = base * (l.level ?? 1) * (mix.trim ?? 1)
    const { id } = l,
      patch =
        (e.full && (!e.kind || e.kind === 'hat') && l.color) ||
        l.kit?.[e.kind] ||
        (l.alternate && e.held >= l.boundary ? l.alternate : l.sample),
      src = ctx.createBufferSource()
    const s =
      id === 'kal' && !e.kind
        ? l.strikes?.get(
            strikeSpec(patch.key, strokeFor(l, e), mapTine(l.model, e.m)).key,
          ) || patch
        : patch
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
    pan.pan.value =
      e.section === 'bass'
        ? 0
        : e.section === 'support'
          ? 0.29 + 0.34 * l.pan
          : ensemble || e.section
            ? l.pan
            : 0
    pan.connect(input)
    if (bus.ambience) {
      const amount = mix.send == null ? 1 : 0.08 + 1.07 * mix.send
      pan.connect(gain(ctx, amount, bus.ambience))
    }
    if (e.kind) {
      drum(ctx, src, pan, start, e.kind, e.v * norm, !!l.kit && !l.derived)
      continue
    }
    const blend = dynamic
      ? gain(ctx, weight(e.expression, layers.indexOf(l), layers.length), pan)
      : pan
    const envelope = gain(ctx, 0, blend),
      env = envelope.gain
    const focus = e.section === 'voice' || e.section === 'melody'
    const trim =
      focus && l.learn ? (id === 'ota' ? 0.75 : id === 'kal' ? 1.12 : 1) : 1
    const target = norm * e.v * (role ? 0.64 : 1) * (s.hit ? 1.15 : 1) * trim
    const attack =
      s.hit || id === 'kal'
        ? 0.001
        : role && ['air', 'sea', 'live'].includes(id)
          ? 0.05
          : 0.006
    env.setValueAtTime(0, start)
    env.linearRampToValueAtTime(target, start + attack)
    if (e.shape && !s.hit && duration > attack) {
      // On seeking, play only the remaining portion of the original envelope.
      const skipped = Math.max(0, e.held - duration)
      for (const [phase, level, bend] of e.shape) {
        const dt = phase * e.held - skipped
        if (dt <= attack || dt >= duration) continue
        env.linearRampToValueAtTime(target * level, start + dt)
        if (!e.ota && id !== 'chip' && !(id === 'kal' && l.model))
          src.detune.setTargetAtTime(bend, start + dt, 0.025)
      }
    }
    function rate(m) {
      const voice = melodic.indexOf(l) % 3
      const shift =
        role && l.harmony && voice
          ? harmonyInterval(m, l.harmony, voice) - (voice === 2 ? 12 : 0)
          : octave
      const note = id === 'kal' ? mapTine(l.model, m + shift) : m + shift
      return 2 ** (clamp(note - s.root, -60, 72) / 12)
    }
    if (dynamic && e.curve)
      for (const [dt, value] of e.curve) {
        if (dt < duration)
          blend.gain.linearRampToValueAtTime(
            weight(value, layers.indexOf(l), layers.length),
            start + dt,
          )
      }
    if (!s.hit) {
      src.playbackRate.value = rate(e.m)
      src.loop = id !== 'kal' && s.buf.duration > 0.28
      src.loopStart = s.start
      src.loopEnd = s.end
    }
    if (id === 'ota' && e.ota && duration > 0) {
      const tone = ctx.createBiquadFilter()
      tone.type = 'lowpass'
      tone.frequency.value = Math.max(1350, 2.5 * 440 * 2 ** ((e.m - 69) / 12))
      tone.Q.value = -2
      tone.connect(envelope)
      express(src, tone, e, start, duration)
    } else src.connect(envelope)
    src.start(start, e.section ? s.offset || 0 : 0)
    if (s.hit) continue
    const release =
      id === 'ota'
        ? 0.008
        : e.section === 'bass'
          ? 0.018
          : e.section === 'chords'
            ? 0.04
            : id === 'pan' || id === 'omni' || id === 'kal'
              ? 0.09
              : 0.032
    function stop(t) {
      t = Math.max(t, start + attack)
      env.setTargetAtTime(0.00001, t, release)
      src.stop(t + release * 6)
    }
    if (duration != null) stop(start + duration)
    else
      voices.push({
        stop,
        volume: (value) => {
          if (dynamic)
            blend.gain.setTargetAtTime(
              weight(value, layers.indexOf(l), layers.length),
              ctx.currentTime,
              0.032,
            )
        },
        bend: (m) =>
          src.playbackRate.setTargetAtTime(rate(m), ctx.currentTime, 0.018),
      })
  }
  return {
    stop: () => voices.forEach((v) => v.stop(ctx.currentTime)),
    volume: (value) => voices.forEach((v) => v.volume(value)),
    bend: (m) => voices.forEach((v) => v.bend(m)),
  }
}
function vocalTrack(bus, layers, when, offset = 0) {
  const tracks = []
  for (const layer of [layers.vocal, layers.choir]) {
    if (!layer || offset >= layer.file.duration) continue
    const src = bus.ctx.createBufferSource()
    src.buffer = layer.file
    src.connect(gain(bus.ctx, layer.gain, bus.dry))
    src.start(when, offset)
    tracks.push(src)
  }
  return { stop: () => tracks.forEach((src) => src.stop()) }
}
export function sequence(ctx, out, events, layers, fx, offset, original) {
  const bus = rack(
    ctx,
    out,
    original ? 'clean' : fx,
    !original && events.some((e) => e.shape),
  )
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
    source = vocalTrack(bus, layers, zero + offset, offset)
    while (i < events.length && events[i].t + events[i].d <= offset) i++
    const schedule = () => {
      while (i < events.length && events[i].t + zero < ctx.currentTime + 0.16) {
        const e = events[i++],
          start = Math.max(offset, e.t)
        if (e.t + e.d <= offset) continue
        if (e.kind && e.t < offset - 0.025) continue
        const shift = start - e.t
        if (shift > 0 && e.curve) {
          const points = e.curve
            .filter(([t]) => t >= shift)
            .map(([t, v]) => [t - shift, v])
          trigger(
            bus,
            layers,
            { ...e, expression: points[0]?.[1] ?? e.expression, curve: points },
            start + zero,
            e.d - shift,
          )
        } else trigger(bus, layers, e, start + zero, e.d - shift)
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
export async function render(
  events,
  layers,
  fx,
  duration,
  progress = () => {},
) {
  const sr = 44100
  const ctx = new OfflineAudioContext(
    2,
    Math.ceil((duration + (['echo', 'space'].includes(fx) ? 1.35 : 0.6)) * sr),
    sr,
  )
  const bus = rack(
    ctx,
    ctx.destination,
    fx,
    events.some((e) => e.shape),
  )
  vocalTrack(bus, layers, 0)
  // Use a single audio graph so sustains, reverb and dynamics survive the
  // boundaries. Create voices just ahead of playback, even on long exports.
  const window = 6
  const staged =
    duration > 12 &&
    typeof ctx.suspend === 'function' &&
    typeof ctx.resume === 'function'
  let i = 0
  const schedule = (until) => {
    while (i < events.length && events[i].t < until) {
      const e = events[i++]
      trigger(bus, layers, e, e.t, e.d)
    }
  }
  schedule(staged ? window : Infinity)
  if (!staged) return ctx.startRendering()
  let next = window
  let pause = ctx.suspend(next - 0.25)
  const render = ctx.startRendering()
  while (pause) {
    await pause
    progress(Math.floor((next / duration) * 100))
    next += window
    const more = next < duration
    schedule(more ? next : Infinity)
    pause = more ? ctx.suspend(next - 0.25) : null
    await ctx.resume()
  }
  return render
}
function pcmHeader(n, sr, bytes) {
  const view = new DataView(new ArrayBuffer(44))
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
  return view
}

// Generated music has no source recording to keep in an audio graph.
// Render bounded blocks with pre-roll for notes and delay tails that cross
// each boundary. Use one fixed transfer curve throughout, never normalize
// each block independently. The WAV is exactly the requested length.
export async function renderIdea(events, layers, fx, duration, progress) {
  const sr = 44100,
    frames = Math.round(duration * sr)
  const parts = [pcmHeader(2, sr, frames * 4)]
  const size = sr * 24
  for (let first = 0; first < frames; first += size) {
    const from = Math.max(0, first / sr - 8)
    const count = Math.min(size, frames - first)
    const end = (first + count) / sr
    const score = events
      .filter((e) => e.t >= from && e.t < end)
      .map((e) => ({ ...e, t: e.t - from }))
    const buf = await render(score, layers, fx, end - from)
    const skip = first - Math.round(from * sr)
    const bytes = new DataView(new ArrayBuffer(count * 4))
    for (let c = 0; c < 2; c++) {
      const signal = buf.getChannelData(c)
      for (let i = 0; i < count; i++) {
        const x = signal[skip + i] * 1.46
        const y =
          Math.abs(x) < 0.78
            ? x
            : Math.sign(x) * (0.78 + 0.2 * Math.tanh((Math.abs(x) - 0.78) * 5))
        const fade = Math.min(1, (frames - first - i - 1) / (sr * 0.13))
        bytes.setInt16(i * 4 + c * 2, Math.round(y * fade * 32767), true)
      }
    }
    parts.push(new Blob([bytes]))
    progress(Math.round(((first + count) / frames) * 100))
    await new Promise((resolve) => setTimeout(resolve, 0))
  }
  return new Blob(parts, { type: 'audio/wav' })
}
export function wav(buffer, normalize = false, gain = 1) {
  const channels = Array.from({ length: buffer.numberOfChannels }, (_, i) =>
    buffer.getChannelData(i),
  )
  const n = channels.length,
    bytes = buffer.length * n * 2,
    sr = buffer.sampleRate
  const view = new DataView(new ArrayBuffer(bytes + 44))
  new Uint8Array(view.buffer).set(
    new Uint8Array(pcmHeader(n, sr, bytes).buffer),
  )
  let peak = 0
  if (normalize)
    for (const ch of channels)
      for (let i = 0; i < ch.length; i++) peak = Math.max(peak, Math.abs(ch[i]))
  const scale = normalize && peak ? Math.min(4, 0.94 / peak) : gain
  for (let i = 0, p = 44; i < buffer.length; i++)
    for (const ch of channels) {
      view.setInt16(p, Math.round(32767 * clamp(ch[i] * scale, -1, 1)), true)
      p += 2
    }
  return new Blob([view], { type: 'audio/wav' })
}

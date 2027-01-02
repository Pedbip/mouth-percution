import { express } from './otamatone.js'
import { prepareNes, nesNote } from './nes-audio.js'
import { mapTine, mappedNotes, strikeSpec, strokeFor } from './kalimba.js'
import { weight } from './routes.js'
import { clamp, harmonyInterval } from './dsp.js'
import balances from './style-mix.js'
function mixFor(layers) {
  const group = Object.values(layers).find((group) => group?.[0]?.scene)?.[0]
  if (group?.scene !== 'free' || !group.blend) return balances[group?.scene]
  const mix = Array(8).fill(0)
  for (const [name, weight] of Object.entries(group.blend))
    for (let i = 0; i < mix.length; i++) mix[i] += balances[name][i] * weight
  return mix
}
const cache = new Map()
export async function loadSample(ctx, key, [name, root, hit]) {
  if (key.startsWith('nes')) return prepareNes(ctx, key, hit)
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
export function rack(ctx, out, fx, production = false, balance) {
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
    low.frequency.value = balance?.[6] || 5800
    if (balance) low.Q.value = -2
    input.connect(shape).connect(low).connect(limiter)
  } else {
    input.connect(limiter)
    if (production && fx === 'clean') room(ctx, ambience, limiter)
    if (fx === 'echo' || fx === 'space') {
      const resonant = fx === 'space' && balance === balances.handpan
      for (const delay of fx === 'echo'
        ? [0.29]
        : resonant
          ? [0.031, 0.053, 0.089, 0.137, 0.191, 0.239]
          : [0.039, 0.063, 0.107, 0.173]) {
        const d = ctx.createDelay()
        d.delayTime.value = delay
        const low = ctx.createBiquadFilter()
        low.frequency.value = resonant ? 1620 : 3400
        ambience.connect(d).connect(low)
        const wet = gain(
          ctx,
          fx === 'echo' ? 0.32 : resonant ? 0.105 : 0.17,
          limiter,
        )
        if (resonant) {
          const side = ctx.createStereoPanner()
          side.pan.value = [0.031, 0.089, 0.239].includes(delay) ? -0.71 : 0.71
          low.connect(side).connect(wet)
        } else low.connect(wet)
        low.connect(gain(ctx, resonant ? 0.52 : 0.38, d))
      }
    }
  }
  return {
    ctx,
    input,
    ambience,
    balance,
    dry: limiter,
    stop() {
      this.nes?.stop()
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
    const color =
      bus.balance?.[
        e.kind === 'kick'
          ? 3
          : e.kind === 'snare'
            ? 4
            : e.kind === 'hat'
              ? 5
              : e.part === 'bass'
                ? 1
                : e.part === 'chords' || e.part === 'support'
                  ? 2
                  : 0
      ] ?? 1
    const sung =
      (e.part === 'melody' || e.part === 'voice') &&
      layers.singing?.gain &&
      layers.singing.clips.some((clip) => {
        const t = e.t + (layers.singing.offset || 0) - clip.t
        return t >= -e.d * 0.5 && t < clip.file.duration
      })
    const volume =
      color *
      {
        voice: sung ? 0.26 : layers.vocal ? 0.53 : 1,
        melody: sung ? 0.42 : 1,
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
    // A recorded clap is one gesture even when a chord contains four notes.
    const pitched = together.filter(
      (l) => l.id !== 'nes' && (!roll || !l.sample.hit),
    )
    for (const [index, m] of notes.entries()) {
      const players = index ? pitched : together
      if (!players.length) break
      trigger(
        bus,
        players,
        {
          m,
          nesNotes: notes,
          ota: e.ota,
          chipLead: e.chipLead,
          bloom: e.bloom,
          shape: e.shape,
          v: e.v * volume * Math.sqrt(players.length / group.length),
          touch: e.v,
          kind: e.kind,
          section: e.part,
          held: e.d,
          full: e.full,
        },
        time,
        duration,
      )
    }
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
        (l.alternate && e.held >= l.boundary ? l.alternate : l.sample)
    if (id === 'nes') {
      const position = layers.indexOf(l)
      const harmony = ensemble && l.harmony && melodic.indexOf(l) > 0
      const adjust = (m) =>
        harmony ? m + harmonyInterval(m, l.harmony, melodic.indexOf(l) % 3) : m
      const voice = nesNote(
        bus,
        l,
        patch,
        { ...e, m: adjust(e.m) },
        time,
        duration,
        norm * e.v,
        (value) => (dynamic ? weight(value, position, layers.length) : 1),
      )
      if (voice) voices.push({ ...voice, bend: (m) => voice.bend(adjust(m)) })
      continue
    }
    const src = ctx.createBufferSource()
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
    if (bus.balance) {
      const field = e.bloom && id === 'pan' && e.section !== 'bass'
      const spread = field ? ((Math.round(e.m) % 5) - 2) * 0.12 : 0
      pan.pan.value = clamp(
        (pan.pan.value * (field ? 0.49 : 1) + spread) * bus.balance[7],
        -0.85,
        0.85,
      )
    }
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
        : e.bloom && id === 'pan'
          ? 0.002
          : role && ['air', 'sea', 'live'].includes(id)
            ? 0.05
            : 0.006
    env.setValueAtTime(0, start)
    env.linearRampToValueAtTime(target, start + attack)
    if (e.bloom && id === 'pan' && !s.hit) {
      // A bright attack gives way to a quieter resonance. The tail can
      // overlap another field without masking the next soft stroke.
      env.setTargetAtTime(target * 0.35, start + attack, 0.19)
    }
    if (e.chipLead && id === 'chip' && !l.fixed && duration > 0.18) {
      // A quick pitch scoop and delayed, narrow vibrato shape a sustained
      // pulse without changing the pitch of the bass or arpeggio channel.
      src.detune.setValueAtTime(-23, start)
      src.detune.linearRampToValueAtTime(0, start + 0.028)
      for (let dt = 0.16; dt < Math.min(2, duration); dt += 0.042)
        src.detune.linearRampToValueAtTime(
          12 * Math.sin((dt - 0.16) * 33),
          start + dt,
        )
      env.linearRampToValueAtTime(
        target * 0.82,
        start + Math.min(0.14, duration * 0.45),
      )
    }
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
      src.loop =
        id !== 'kal' && !(e.bloom && id === 'pan') && s.buf.duration > 0.28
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
      e.bloom && id === 'pan'
        ? 0.17
        : id === 'ota'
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
  const singing = layers.singing
  if (singing?.gain) {
    const { ctx } = bus
    const input = ctx.createGain()
    input.gain.value = singing.gain * 1.22
    const fx = singing.fx
    if (fx === 'radio') {
      const band = ctx.createBiquadFilter()
      band.type = 'bandpass'
      band.frequency.value = 1500
      band.Q.value = 0.66
      input.connect(band).connect(gain(ctx, 1.35, bus.dry))
    } else input.connect(bus.dry)
    if (fx === 'room') room(ctx, input, bus.dry)
    if (fx === 'echo' || fx === 'double') {
      const echo = fx === 'echo'
      const d = ctx.createDelay(2)
      d.delayTime.value = echo ? 45 / singing.bpm : 0.023
      const pan = ctx.createStereoPanner()
      pan.pan.value = echo ? 0.24 : 0.53
      input
        .connect(d)
        .connect(pan)
        .connect(gain(ctx, echo ? 0.31 : 0.5, bus.dry))
      if (echo) d.connect(gain(ctx, 0.26, d))
    }
    for (const clip of singing.clips) {
      const t = clip.t - (singing.offset || 0) - offset
      if (
        t + clip.file.duration <= 0 ||
        t >= (ctx.length ? ctx.length / ctx.sampleRate : Infinity)
      )
        continue
      const src = ctx.createBufferSource()
      src.buffer = clip.file
      src.connect(input)
      src.start(when + Math.max(0, t), Math.max(0, -t))
      tracks.push(src)
    }
  }
  for (const layer of [layers.vocal, layers.choir]) {
    if (!layer || offset >= layer.file.duration) continue
    const src = bus.ctx.createBufferSource()
    src.buffer = layer.file
    const level = gain(bus.ctx, layer.gain, bus.dry)
    src.connect(level)
    for (const { a, b } of layer.mutes || []) {
      if (b <= offset) continue
      const start = when + Math.max(0, a - offset)
      level.gain.setValueAtTime(0, start)
      level.gain.setValueAtTime(layer.gain, when + b - offset)
    }
    src.start(when, offset)
    tracks.push(src)
  }
  return { stop: () => tracks.forEach((src) => src.stop()) }
}
export function sequence(
  ctx,
  out,
  events,
  layers,
  fx,
  offset,
  original,
  when = ctx.currentTime + 0.02,
  until = Infinity,
) {
  const bus = rack(
    ctx,
    out,
    original ? 'clean' : fx,
    !original && events.some((e) => e.shape),
    original ? undefined : mixFor(layers),
  )
  const zero = when - offset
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
      while (
        i < events.length &&
        events[i].t < until &&
        events[i].t + zero < ctx.currentTime + 0.16
      ) {
        const e = events[i++],
          start = Math.max(offset, e.t)
        if (e.t + e.d <= offset) continue
        if (e.kind && e.t < offset - (Number.isFinite(until) ? 0 : 0.025))
          continue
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
// Reuse loaded samples, schedule the wrap against the audio clock, and
// fade each pass at B so drums, delay tails and stems stay inside the cut.
export function repeatSequence(
  ctx,
  out,
  events,
  layers,
  fx,
  offset,
  original,
  [a, b],
) {
  const span = b - a
  if (!(span > 0)) throw new RangeError('Trecho vazio')
  if (offset < a || offset >= b - 0.01) offset = a
  const start = ctx.currentTime + 0.035
  const firstEnd = start + b - offset
  const passes = []
  const excerpt = original ? [] : events.filter((e) => e.t < b && e.t + e.d > a)
  let next = start,
    from = offset
  function close({ track, bus }) {
    track.stop()
    bus.disconnect()
  }
  function schedule() {
    const now = ctx.currentTime
    while (passes.length && passes[0].end <= now) close(passes.shift())
    // Recover after a suspended/background tab without queuing missed passes.
    if (next < now) {
      from = a + ((from - a + now - next) % span)
      next = now
    }
    while (next < now + 0.15) {
      const end = next + (b - from)
      const ramp = Math.min(0.004, (end - next) / 3)
      const bus = gain(ctx, 0, out)
      bus.gain.setValueAtTime(0, next)
      bus.gain.linearRampToValueAtTime(1, next + ramp)
      bus.gain.setValueAtTime(1, end - ramp)
      bus.gain.linearRampToValueAtTime(0, end)
      const track = sequence(
        ctx,
        bus,
        excerpt,
        layers,
        fx,
        from,
        original,
        next,
        b,
      )
      passes.push({ track, bus, end })
      next = end
      from = a
    }
  }
  schedule()
  const timer = setInterval(schedule, 40)
  return {
    position(now) {
      return now < firstEnd
        ? offset + Math.max(0, now - start)
        : a + ((now - firstEnd) % span)
    },
    stop() {
      clearInterval(timer)
      for (const pass of passes) close(pass)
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
    mixFor(layers),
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
    bus.nes?.flush(until)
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
// Append the voice credit outside the PCM data. Keeping LIST after data
// also preserves the first sample at byte 44 for simple WAV readers.
function voiceInfo(credit) {
  const text = new TextEncoder().encode(credit)
  const length = text.length + 1
  const chunk = new Uint8Array(20 + length + (length % 2))
  const view = new DataView(chunk.buffer)
  chunk.set([76, 73, 83, 84]) // LIST
  view.setUint32(4, chunk.length - 8, true)
  chunk.set(new TextEncoder().encode('INFOIART'), 8)
  view.setUint32(16, length, true)
  chunk.set(text, 20)
  return chunk
}
function pcmHeader(n, sr, bytes, extra = 0) {
  const view = new DataView(new ArrayBuffer(44))
  const str = (p, s) =>
    [...s].forEach((c, i) => view.setUint8(p + i, c.charCodeAt(0)))
  const u32 = (p, v) => view.setUint32(p, v, true),
    u16 = (p, v) => view.setUint16(p, v, true)
  str(0, 'RIFF')
  u32(4, bytes + 36 + extra)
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
  const credit = layers.singing?.gain && layers.singing.credit
  const info = credit ? voiceInfo(credit) : null
  const parts = [pcmHeader(2, sr, frames * 4, info?.length)]
  const size = sr * 24
  // The APU's triangle phase and noise register free-run. A fresh pre-roll
  // won't have their old phase. Blend 10 ms at each join before mastering.
  const overlap = Object.values(layers).some(
    (group) => Array.isArray(group) && group.some((l) => l.id === 'nes'),
  )
    ? 441
    : 0
  const tails = [null, null]
  for (let first = 0; first < frames; first += size) {
    const from = Math.max(0, first / sr - 8)
    const count = Math.min(size, frames - first)
    const end = (first + count) / sr
    const score = events
      .filter((e) => e.t >= from && e.t < end)
      .map((e) => ({ ...e, t: e.t - from }))
    const local = layers.singing
      ? { ...layers, singing: { ...layers.singing, offset: from } }
      : layers
    const buf = await render(score, local, fx, end - from)
    const skip = first - Math.round(from * sr)
    const keep = first + count < frames ? overlap : 0
    const lead = first ? overlap : 0
    const bytes = new DataView(new ArrayBuffer((count + lead - keep) * 4))
    for (let c = 0; c < 2; c++) {
      const signal = buf.getChannelData(c)
      for (let j = 0; j < lead; j++) {
        const w = 0.5 - 0.5 * Math.cos((Math.PI * j) / (lead - 1))
        const pos = skip - lead + j
        signal[pos] = tails[c][j] * (1 - w) + signal[pos] * w
      }
      if (keep) tails[c] = signal.slice(skip + count - keep, skip + count)
      for (let i = -lead; i < count - keep; i++) {
        const x = signal[skip + i] * 1.46
        const y =
          Math.abs(x) < 0.78
            ? x
            : Math.sign(x) * (0.78 + 0.2 * Math.tanh((Math.abs(x) - 0.78) * 5))
        const fade = Math.min(1, (frames - first - i - 1) / (sr * 0.13))
        bytes.setInt16(
          (i + lead) * 4 + c * 2,
          Math.round(y * fade * 32767),
          true,
        )
      }
    }
    parts.push(new Blob([bytes]))
    progress(Math.round(((first + count) / frames) * 100))
    await new Promise((resolve) => setTimeout(resolve, 0))
  }
  if (info) parts.push(info)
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

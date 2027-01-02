import { NesPlayer } from './nes-stream.js?v=280'
import { clocks, kickSample } from './nes-apu.js?v=280'
const modules = new WeakMap()
export async function prepareNes(ctx, key, hit) {
  if (!modules.has(ctx)) {
    const ready = ctx.audioWorklet.addModule(
      new URL('./nes-stream.js?v=280', import.meta.url),
    )
    modules.set(ctx, ready)
    ready.catch(() => modules.delete(ctx))
  }
  await modules.get(ctx)
  return { key, hit, channel: Number(key.slice(3)) }
}

function connect(bus, node) {
  node.connect(bus.input)
  if (bus.ambience) {
    const send = bus.ctx.createGain()
    send.gain.value = 0.32
    node.connect(send).connect(bus.ambience)
  }
}

function getConsole(bus, cfg) {
  if (bus.nes) return bus.nes
  const ctx = bus.ctx
  if (typeof ctx.startRendering === 'function') {
    const player = new NesPlayer(ctx.sampleRate, cfg)
    let frame = 0
    bus.nes = {
      send: (event) => player.push(event),
      flush(until) {
        const end = Math.min(ctx.length, Math.round(until * ctx.sampleRate))
        if (end <= frame) return
        const source = ctx.createBufferSource()
        source.buffer = ctx.createBuffer(1, end - frame, ctx.sampleRate)
        player.fill(source.buffer.getChannelData(0), frame)
        connect(bus, source)
        source.start(frame / ctx.sampleRate)
        frame = end
      },
    }
  } else {
    const node = new AudioWorkletNode(ctx, 'nes-apu', {
      numberOfInputs: 0,
      numberOfOutputs: 1,
      outputChannelCount: [1],
      processorOptions: cfg,
    })
    connect(bus, node)
    bus.nes = {
      send: (event) => node.port.postMessage(event),
      stop() {
        node.port.postMessage(null)
        node.port.close()
        node.disconnect()
      },
    }
  }
  return bus.nes
}

let serial = 0
export function nesNote(
  bus,
  layer,
  patch,
  event,
  time,
  duration,
  level,
  amount,
) {
  const cfg = layer.nes || {}
  const kind = event.kind || (layer.beat && !event.section ? 'kick' : null)
  const channel =
    kind === 'kick' ? 4 : kind ? 3 : patch.channel === 5 ? 3 : patch.channel
  if (cfg.muted?.[channel]) return
  const ctx = bus.ctx,
    sr = ctx.sampleRate
  const { send } = getConsole(bus, cfg)
  const id = ++serial
  const at = Math.round(time * sr)
  const notes = event.nesNotes || [event.m ?? 60]
  const priority =
    { voice: 10, melody: 9, support: 7, chords: 6, effects: 4 }[
      event.section
    ] ?? (kind === 'hat' ? 1 : 5)
  const gain =
    level *
    (channel === 2 ? 1.7 : channel === 3 ? 0.84 : channel === 4 ? 1.45 : 0.89)
  const clock = clocks[cfg.region] || clocks.ntsc
  const gate =
    channel === 4
      ? ((cfg.bytes || kickSample).length * 8 * clock.dmc[cfg.rate ?? 12]) /
        clock.hz
      : channel === 3
        ? kind === 'hat'
          ? 0.066
          : 0.19
        : (duration ?? Infinity)
  const step = Math.max(
    1,
    Math.round(
      sr * Math.min((cfg.arp ?? 56) / 1000, (duration ?? 1) / notes.length),
    ),
  )
  send({
    op: 'note',
    at,
    id,
    channel,
    priority,
    notes,
    step,
    hat: kind === 'hat' || patch.channel === 5,
    until: at + Math.round(gate * sr),
    level: gain * amount(event.expression),
  })
  const update = (op, props = {}, when = ctx.currentTime) =>
    send({ op, id, channel, at: Math.max(at, Math.round(when * sr)), ...props })
  for (const [dt, v] of event.curve || [])
    if (dt < duration) update('volume', { level: gain * amount(v) }, time + dt)
  if (duration != null) return
  return {
    stop: () => update('stop'),
    bend: (m) => update('bend', { m }),
    volume: (v) => update('volume', { level: gain * amount(v) }),
  }
}

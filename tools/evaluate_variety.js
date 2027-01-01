// Compare musical content with the key, tempo, duration and band held fixed.
// Quantize to sixteenth notes so that tiny timing offsets don't count.
import { idea, composeIdea } from '../docs/generator.js'
import { scenes } from '../docs/scoring.js'

const results = {}
const count = 128
const bpm = 112,
  seconds = 60,
  key = 0,
  scale = 'major'
for (const style of [
  'auto',
  'chip',
  ...Object.keys(scenes),
  'handpan',
  'pop',
  'brisa',
  'space',
  'dance',
]) {
  const mood = Object.hasOwn(scenes, style) ? 'chip' : style
  const instruments =
    mood === 'chip'
      ? ['chip', 'omni', 'sty']
      : mood === 'handpan'
        ? ['pan']
        : ['pan', 'omni', 'sea', 'body']
  const maps = new Set(),
    chords = new Set(),
    pitches = new Set(),
    rhythms = new Set(),
    basses = new Set()
  const tick = (t) => Math.round((t * bpm) / 15)
  for (let i = 1; i <= count; i++) {
    const seed = Math.imul(i, 0x5f356495) >>> 0
    const plan = {
      ...idea(seed, seconds, mood, instruments, null, style),
      bpm,
      key,
      scale,
    }
    const { events, sections } = composeIdea(plan, plan)
    maps.add(JSON.stringify(sections.map((s) => [tick(s.t), s.section])))
    const harmony = new Map()
    for (const e of events)
      if (e.part === 'chords') harmony.set(Math.floor(tick(e.t) / 16), e.root)
    chords.add([...harmony.values()].join(','))
    const lead = events.filter((e) => e.part === 'melody' && tick(e.t) < 128)
    pitches.add(lead.map((e) => e.m - lead[0].m).join(','))
    rhythms.add(lead.map((e) => tick(e.t)).join(','))
    basses.add(
      events
        .filter((e) => e.part === 'bass')
        .map((e) => [tick(e.t), e.m].join('/'))
        .join(','),
    )
  }
  results[style] = {
    form: maps.size,
    harmony: chords.size,
    contour: pitches.size,
    rhythm: rhythms.size,
    bass: basses.size,
  }
}
console.log(
  JSON.stringify({ count, bpm, seconds, key, scale, results }, null, 2),
)

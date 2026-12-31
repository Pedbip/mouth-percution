const {
  bank,
  parse,
  render,
  balance,
} = require('../../Chiptune/GitHub/chiptune-composer/skills/chiptune-composer/scripts/synth.cjs')
const fs = require('node:fs')
const entries = []
for (const [i, b] of bank.entries()) {
  const root = b.drum ? 4 : /bass|baixo|kick|bumbo/i.test(b.name) ? 40 : 60
  const ctx = parse({
    bars: 1,
    bpm: 120,
    tracks: [{ id: b.id, gain: 0.68, notes: [[0, 3, root]] }],
  })
  const part = ctx.parts[0],
    [l, r] = balance(render(part, ctx), part)
  const samples = Float32Array.from(l, (s, j) => (s + r[j]) / 2)
  fs.writeFileSync('.tmp/' + i + '.raw', Buffer.from(samples.buffer))
  entries.push([
    b.engine + ' · ' + b.name,
    root,
    b.drum || ['zz', 'sfxr'].includes(b.engine),
  ])
}
fs.writeFileSync('.tmp/chips.json', JSON.stringify(entries))

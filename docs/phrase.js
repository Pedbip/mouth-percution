// Local evidence only. A high singer or a whistled phrase should not be
// treated as an octave error just because of its absolute register.
export function neighborhood(line, i) {
  const e = line[i],
    a = line[i - 1],
    b = line[i + 1]
  const before = a && e.t - a.t - a.d < 0.28 ? a : null
  const after = b && b.t - e.t - e.d < 0.28 ? b : null
  const notes = line
    .slice(Math.max(0, i - 3), i + 4)
    .filter((n) => n !== e && Math.abs(n.t - e.t) < 1.25)
  const pitches = notes.map((n) => n.m).sort((x, y) => x - y)
  const center = pitches.length
    ? (pitches[(pitches.length - 1) >> 1] + pitches[pitches.length >> 1]) / 2
    : e.m
  const folded = e.m + 12 * Math.sign(center - e.m)
  const dist = (n, m = e.m) => (n ? Math.min(1.5, Math.abs(n.m - m) / 12) : 0)
  const change = Math.abs(e.m - center)
  const input = [
    Math.min(1, e.d / 0.42),
    e.v,
    Math.min(1.5, change / 12),
    Math.min(1, Math.abs(change - 12) / 6),
    dist(before),
    dist(after),
    before && after ? dist(before, after.m) : 1,
    dist(before, folded),
    dist(after, folded),
    Math.min(1, (before?.d || 0) / 0.42),
    Math.min(1, (after?.d || 0) / 0.42),
    before ? Math.min(1, (e.t - before.t - before.d) / 0.28) : 1,
    after ? Math.min(1, (after.t - e.t - e.d) / 0.28) : 1,
    notes.length / 6,
    notes.reduce((s, n) => s + n.v, 0) / (notes.length || 1),
    notes.filter((n) => Math.abs(n.m - e.m) < 2.5).length / 6,
  ]
  return { input, folded, change, before, after }
}

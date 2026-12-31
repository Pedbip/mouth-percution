import test from 'node:test'
import assert from 'node:assert/strict'
import { separate } from '../docs/separate.js'

async function lightweight(stereo, sideOnly = false) {
  const sr = 48000,
    length = sr * 5 + 1
  const source = Float32Array.from(
    { length },
    (_, i) => 0.3 * Math.sin((2 * Math.PI * 330 * i) / sr),
  )
  const right = sideOnly ? source.map((x) => -x) : source
  let requests = 0
  const read = (from, to) => {
    requests++
    assert.ok(from >= 0 && to <= length && from < to)
    assert.ok(to - from < sr * 3.1)
    return stereo
      ? [source.slice(from, to), right.slice(from, to)]
      : [source.slice(from, to)]
  }
  const { mix, audio, rate } = await separate(
    { stereo, sr, length, light: true },
    read,
    () => {},
  )
  assert.ok(requests >= 3)
  assert.equal(audio.length, Math.ceil((length * rate) / sr))
  assert.equal(mix.length, audio.length)
  assert.ok(audio.every(Number.isFinite))
  return { audio, mix }
}
test('Light separation keeps centered notes aligned across window boundaries', async () => {
  for (const stereo of [true, false]) {
    const { audio, mix } = await lightweight(stereo)
    for (let i = 15000; i < audio.length - 4096; i += 2048) {
      let error = 0
      for (let j = i; j < i + 2048; j++) error += (mix[j] - audio[j]) ** 2
      assert.ok(Math.sqrt(error / 2048) < 0.008)
    }
  }
})
test('Light separation rejects stereo side content', async () => {
  const { audio } = await lightweight(true, true)
  assert.ok(audio.every((x) => Math.abs(x) < 0.00001))
})

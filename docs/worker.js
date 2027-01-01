import { analyze } from './dsp.js'
import { envelope, readSources } from './sources.js'
self.onmessage = async ({ data: { x, right, sr, mode } }) => {
  try {
    if (mode === 'tracks') {
      const { separateTracks } = await import('./stems.js')
      const update = (status) => postMessage({ status })
      const stems = await separateTracks(x, right, sr, update)
      const result = readSources(stems, update)
      const strength =
        result.hints.voice.level /
        Math.max(
          0.0001,
          Math.sqrt(
            Object.values(result.levels).reduce(
              (s, v) => s + v.reference ** 2,
              0,
            ),
          ),
        )
      postMessage(
        { result, stems, rate: 22050, strength },
        Object.values(stems).map((x) => x.buffer),
      )
      return
    }
    if (mode === 'separate') {
      const { separate } = await import('./separate.js?v=230')
      const msg = await separate(x, right, sr, (status) =>
        postMessage({ status }),
      )
      postMessage(msg, [msg.audio.buffer])
      return
    }
    const result = analyze(x, sr, mode, (p) => postMessage({ p }))
    if (mode === 'mix') result.energy = envelope(x, sr)
    postMessage({ result })
  } catch (e) {
    postMessage({ error: e.message })
  }
}

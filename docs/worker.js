import { analyze } from './dsp.js'
self.onmessage = async ({ data: { x, right, sr, mode } }) => {
  try {
    if (mode === 'separate') {
      const { separate } = await import('./separate.js')
      const msg = await separate(x, right, sr, (status) =>
        postMessage({ status }),
      )
      postMessage(msg, [msg.audio.buffer])
      return
    }
    postMessage({ result: analyze(x, sr, mode, (p) => postMessage({ p })) })
  } catch (e) {
    postMessage({ error: e.message })
  }
}

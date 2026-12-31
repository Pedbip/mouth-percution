import { analyze } from './dsp.js'
self.onmessage = ({ data: { x, sr, mode } }) => {
  try {
    postMessage({ result: analyze(x, sr, mode, (p) => postMessage({ p })) })
  } catch (e) {
    postMessage({ error: e.message })
  }
}

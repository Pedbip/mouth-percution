// Short-lived worker. The caller terminates this context (including the
// WebAssembly heap) before starting pitch and accompaniment analysis.
import { separate } from './separate.js?v=161'
function read(from, to) {
  return new Promise((resolve) => {
    self.onmessage = ({ data }) => resolve(data)
    postMessage({ from, to })
  })
}
self.onmessage = async ({ data }) => {
  try {
    const msg = await separate(data, read, (status) => postMessage({ status }))
    postMessage(msg, [msg.mix.buffer, msg.audio.buffer])
  } catch (e) {
    postMessage({ error: String(e) })
  }
}

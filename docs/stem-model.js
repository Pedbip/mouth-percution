// One short-lived WASM heap per source. Terminating this child releases
// the allocator and compiled model before the next set of weights loads.
import * as ort from './separation/ort.wasm.min.mjs'
ort.env.wasm.wasmPaths = new URL('./separation/', import.meta.url).href
ort.env.wasm.numThreads = 1
let session
self.onmessage = async ({ data: { model, mag, frames } }) => {
  try {
    if (model) {
      session = await ort.InferenceSession.create(model, {
        executionProviders: ['wasm'],
      })
      postMessage({ ready: true })
      return
    }
    const input = new ort.Tensor('float32', mag, [1, 2, frames, 1024])
    const { y } = await session.run({ x: input })
    const logits = y.data
    postMessage({ mag, logits }, [mag.buffer, logits.buffer])
    input.dispose()
    y.dispose()
  } catch (e) {
    postMessage({ error: e.message || 'Falha ao processar o modelo.' })
  }
}

import { analyze, rms } from './dsp.js'
self.onmessage = ({ data: { x, audio, sr, mode } }) => {
  try {
    if (mode === 'stems') {
      postMessage({ status: 'Lendo notas da voz…' })
      const voice = analyze(audio, sr, 'voice')
      for (const f of voice.frames) if (f.v < 0.055 * voice.peak) f.m = null
      const strength = rms(audio) / Math.max(0.0001, rms(x))
      for (let i = 0; i < x.length; i++) x[i] -= audio[i]
      const result = analyze(x, sr, 'mix', (p) =>
        postMessage({ status: 'Lendo banda · ' + p + '%' }),
      )
      result.voice = voice
      postMessage({ result, audio, rate: sr, strength }, [audio.buffer])
      return
    }
    postMessage({ result: analyze(x, sr, mode, (p) => postMessage({ p })) })
  } catch (e) {
    postMessage({ error: String(e) })
  }
}

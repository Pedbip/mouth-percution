import {
  lyricLanguage,
  writeLyrics,
  topics,
  validateLyrics,
  singingScore,
  baseLanguage,
} from './lyrics.js?v=290'
const $ = (id) => document.getElementById(id)
const seed = () => crypto.getRandomValues(new Uint32Array(1))[0]
export function singerPanel({ pause, play, create, track, notice }) {
  const editor = $('lyricText'),
    lang = $('lyricLang'),
    voice = $('songSinger'),
    fields = $('lyricFields')
  const active = () => voice.value !== 'none'
  let custom = false,
    worker = null,
    cache = null,
    serial = 0,
    translator,
    previous = '',
    draftLength = 0
  const report = (msg, bad = false) => {
    $('lyricStatus').textContent = msg
    $('lyricStatus').classList.toggle('error', bad)
  }
  function cancel() {
    worker?.abort()
    translator?.abort()
    translator = null
  }
  function invalidate() {
    serial++
    cancel()
    cache = null
    pause()
    paint(-1)
  }
  function refresh() {
    $('voiceNatural').hidden = !active()
    fields.hidden = !active()
    $('lyricFields').disabled = !active()
    $('lyricConfirm').hidden = !custom
    $('lyricWrite').textContent = lyricLanguage(lang.value)
      ? 'Outra letra'
      : 'Traduzir letra'
    $('lyricApply').textContent = track().planned
      ? 'Gerar e cantar'
      : 'Cantar nesta música'
    $('voiceNatural').textContent = [
      'pt',
      'en',
      'es',
      'it',
      'hi',
      'ja',
      'cmn',
    ].includes(baseLanguage(lang.value))
      ? 'Voz neural · processamento local'
      : 'Pronúncia experimental · a voz pode ter sotaque'
    const count = editor.value.split('\n').filter((t) => t.trim()).length
    $('lyricSize').textContent = count === 1 ? '1 verso' : count + ' versos'
  }
  function replace(text, review) {
    editor.value = text
    custom = review
    $('lyricRead').checked = false
    invalidate()
    refresh()
    report(
      review
        ? 'Confira a letra e o idioma antes de cantar.'
        : 'Você pode editar a letra ou pedir outra versão.',
    )
  }
  function resize(seconds = track().seconds) {
    if (
      active() &&
      !custom &&
      lyricLanguage(lang.value) &&
      draftLength !== seconds
    )
      write(false, seconds)
  }
  async function write(translate = false, seconds = track().seconds) {
    const opts = {
      lang: lang.value,
      topic: +$('lyricTopic').value,
      seconds,
      seed: seed(),
    }
    if (lyricLanguage(opts.lang)) {
      draftLength = seconds
      let next = writeLyrics(opts)
      for (let i = 0; i < 12 && next === editor.value; i++)
        next = writeLyrics({ ...opts, seed: seed() })
      replace(next, false)
      return
    }
    if (!translate) {
      if (!custom) editor.value = ''
      replace(editor.value, true)
      report(
        'Escreva neste idioma ou use a tradução local se o navegador oferecer suporte.',
      )
      return
    }
    if (!globalThis.Translator) {
      report(
        'Este navegador não oferece tradução local. Cole uma letra no idioma escolhido.',
        true,
      )
      return
    }
    cancel()
    const controller = (translator = new AbortController())
    report('Preparando a tradução local…')
    let model
    try {
      const pair = {
        sourceLanguage: 'en',
        targetLanguage: baseLanguage(opts.lang),
      }
      if ((await Translator.availability(pair)) === 'unavailable') throw Error()
      model = await Translator.create({ ...pair, signal: controller.signal })
      const lines = writeLyrics({ ...opts, lang: 'en' }).split('\n')
      const result = []
      for (const line of lines)
        result.push(await model.translate(line, { signal: controller.signal }))
      if (!controller.signal.aborted) replace(result.join('\n'), true)
    } catch {
      if (!controller.signal.aborted)
        report(
          'Tradução não disponível. Cole uma letra no idioma escolhido.',
          true,
        )
    } finally {
      model?.destroy()
      if (translator === controller) translator = null
    }
  }
  function valid(seconds = track().seconds) {
    if (!active()) return true
    try {
      validateLyrics(editor.value, lang.value, seconds)
      if (custom && !$('lyricRead').checked)
        throw Error(
          'Leia os versos e confirme que a letra faz sentido no idioma escolhido.',
        )
      return true
    } catch (e) {
      report(e.message, true)
      notice(e.message)
      return false
    }
  }
  function off() {
    if (!active()) return
    voice.value = 'none'
    invalidate()
    refresh()
  }
  function edit() {
    custom = true
    $('lyricRead').checked = false
    invalidate()
    refresh()
    report('Confira a letra antes de cantar.')
  }
  voice.onchange = () => {
    invalidate()
    if (active() && !editor.value) write()
    else resize()
    refresh()
  }
  lang.onchange = () => {
    if (custom && editor.value.trim()) edit()
    else write()
  }
  $('lyricWrite').onclick = () => write(true)
  $('lyricTopic').onchange = () => {
    if (!custom) write()
    else
      report(
        'Use o botão de criar letra para substituir o texto pelo novo tema.',
      )
  }
  editor.oninput = edit
  $('lyricRead').onchange = () => {
    if (!$('lyricRead').checked) invalidate()
  }
  $('lyricApply').onclick = () => {
    if (!valid()) return
    if (track().planned) create()
    else play()
  }
  $('lyricStop').onclick = cancel
  $('vocalFx').onchange = $('vocalLevel').onchange = () => {
    $('vocalVolume').textContent = $('vocalLevel').value + '%'
    if (track().playing) play(true)
  }
  $('vocalLevel').oninput = () => {
    $('vocalVolume').textContent = $('vocalLevel').value + '%'
    $('vocalLevel').style.setProperty(
      '--pc',
      +$('vocalLevel').value / 1.5 + '%',
    )
  }
  $('vocalLevel').oninput()
  $('onlyVocal').onchange = () => {
    if (track().playing) play(true)
  }
  $('lyricDownload').onclick = () => {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(
      new Blob([editor.value + '\n'], { type: 'text/plain;charset=utf-8' }),
    )
    a.download = 'letra-' + lang.value + '.txt'
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 1000)
  }
  topics.forEach((s, i) => $('lyricTopic').add(new Option(s, i)))
  const builtin = document.createElement('optgroup'),
    extra = document.createElement('optgroup')
  builtin.label = 'Letra do Aprendiz ou sua'
  extra.label = 'Letra própria ou tradução do navegador'
  fetch('./singing/languages.json?v=290')
    .then((r) => r.json())
    .then((list) => {
      const before = lang.value
      for (const [code, name] of list)
        (lyricLanguage(code) ? builtin : extra).append(
          new Option(name[0].toUpperCase() + name.slice(1), code),
        )
      lang.replaceChildren(builtin, extra)
      lang.value = before
    })
    .catch(() =>
      report(
        'A lista de idiomas não carregou. Tente recarregar o estúdio.',
        true,
      ),
    )
  function paint(t) {
    const line =
      active() &&
      cache?.clips.find((x) => x.t <= t && x.t + x.file.duration > t)?.line
    const label = line || ''
    if (label !== previous) $('karaoke').textContent = previous = label
    $('karaoke').hidden = !active() || !cache || t < 0
  }
  function reset() {
    off()
    $('onlyVocal').checked = false
  }
  function prepare(ctx, events, bpm, seconds) {
    if (!active()) return
    if (!valid(seconds)) throw Error($('lyricStatus').textContent)
    const score = singingScore(events)
    if (!score.length) throw Error('Escolha uma faixa com notas para cantar.')
    const params = {
      score,
      bpm,
      seconds,
      text: editor.value.trim(),
      lang: lang.value,
      gender: voice.value,
      repeat: !custom,
    }
    const id = JSON.stringify(params)
    function mix(clips) {
      return {
        clips,
        bpm,
        gain: +$('vocalLevel').value / 100,
        fx: $('vocalFx').value,
        solo: $('onlyVocal').checked,
      }
    }
    if (cache?.id === id) return mix(cache.clips)
    cancel()
    cache = null
    const ticket = ++serial
    const engine = new Worker('./singer-worker.js?v=290', { type: 'module' })
    const clips = []
    $('lyricStop').hidden = false
    $('lyricApply').hidden = true
    report('Preparando voz neural…')
    return new Promise((resolve, reject) => {
      function finish(problem) {
        engine.terminate()
        worker = null
        $('lyricStop').hidden = true
        $('lyricApply').hidden = false
        if (problem) {
          report(problem, true)
          reject(
            Object.assign(Error(problem), {
              canceled: problem.includes('cancelada'),
            }),
          )
        } else {
          cache = { id, clips }
          report(
            'Voz pronta · ' +
              clips.length +
              ' versos. Use a reprodução ou baixe o WAV.',
          )
          resolve(mix(clips))
        }
      }
      worker = { abort: () => finish('Geração da voz cancelada.') }
      engine.onerror = () => finish('Falha ao iniciar o modelo de voz.')
      engine.onmessage = ({ data }) => {
        if (serial !== ticket) return
        if (data.message) report(data.message)
        if (data.error) finish(data.error)
        if (data.pcm) {
          const file = ctx.createBuffer(1, data.pcm.length, 24000)
          file.copyToChannel(data.pcm, 0)
          clips.push({ t: data.t, line: data.line, file })
        }
        if (data.done) finish()
      }
      engine.postMessage(params)
    })
  }
  function lock(disabled) {
    for (const el of document.querySelectorAll(
      '#singer input,#singer select,#singer button,#singer textarea',
    ))
      el.disabled = disabled && el.id !== 'lyricStop'
    refresh()
  }
  refresh()
  return { prepare, paint, cancel, lock, valid, reset, active, refresh, resize }
}

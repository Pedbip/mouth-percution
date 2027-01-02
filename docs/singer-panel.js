import {
  lyricLanguage,
  writeLyrics,
  topics,
  validateLyrics,
  singingScore,
  baseLanguage,
} from './lyrics.js?v=2120'
import { acousticLanguage } from './singing-phones.js?v=2120'
const $ = (id) => document.getElementById(id)
const seed = () => crypto.getRandomValues(new Uint32Array(1))[0]
export function singerPanel({ pause, play, create, track, notice }) {
  const editor = $('lyricText'),
    lang = $('lyricLang'),
    voice = $('songSinger'),
    tune = $('vocalTune'),
    fields = $('lyricFields')
  const active = () => track().creating && voice.value !== 'none'
  let custom = false,
    worker = null,
    cache = null,
    serial = 0,
    translator,
    previous = '',
    draftLength = 0,
    draftBpm = 0,
    draftSeed = seed()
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
    $('singer').hidden = !track().creating
    $('generate').lastChild.textContent = active()
      ? 'Gerar e cantar'
      : 'Gerar e ouvir'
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
    const acoustic = acousticLanguage(
      lang.value,
      voice.value,
      $('quickVocal').checked,
    )
    $('singCredit').hidden = !acoustic
    $('singSize').textContent = acoustic ? '320' : '190'
    $('tuneHint').textContent = {
      natural:
        'A voz acompanha a melodia e preserva as variações de cada frase.',
      hyperpop:
        'A voz já nasce afinada, com trocas rápidas de nota e pouco vibrato.',
      soft: 'Um pouco mais de correção, com transições suaves entre as notas.',
      off: 'A voz segue a melodia com variações livres de afinação.',
    }[tune.value]
    $('voiceNatural').textContent = acoustic
      ? 'CHiAKi · DiffSinger local'
      : ['pt', 'en', 'es', 'it', 'hi', 'ja', 'cmn'].includes(
            baseLanguage(lang.value),
          )
        ? $('quickVocal').checked
          ? 'Prévia · processamento local'
          : 'Canto neural · processamento local'
        : 'Pronúncia experimental · a voz pode ter sotaque'
    const count = editor.value.split('\n').filter((t) => t.trim()).length
    const { seconds, bpm } = track()
    const time =
      Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0')
    $('lyricSize').textContent =
      (count === 1 ? '1 verso' : count + ' versos') +
      ' · ' +
      time +
      ' · ' +
      bpm +
      ' BPM'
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
      (draftLength !== seconds || draftBpm !== track().bpm)
    )
      write(false, seconds, true)
    else refresh()
  }
  async function write(
    translate = false,
    seconds = track().seconds,
    resizeOnly = false,
  ) {
    const opts = {
      lang: lang.value,
      topic: +$('lyricTopic').value,
      seconds,
      bpm: track().bpm,
      seed: resizeOnly ? draftSeed : seed(),
    }
    if (lyricLanguage(opts.lang)) {
      draftLength = seconds
      draftBpm = opts.bpm
      let next = writeLyrics(opts)
      for (let i = 0; !resizeOnly && i < 12 && next === editor.value; i++) {
        opts.seed = seed()
        next = writeLyrics(opts)
      }
      draftSeed = opts.seed
      if (resizeOnly && next === editor.value) {
        refresh()
        return
      }
      replace(next, false)
      if (resizeOnly)
        report('Letra ajustada à duração e ao andamento da criação.')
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
    if (voice.value === 'none') return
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
  tune.onchange = () => {
    invalidate()
    refresh()
    report(
      'Clique em “' +
        $('lyricApply').textContent +
        '” para ouvir a nova afinação.',
    )
  }
  $('quickVocal').onchange = () => {
    invalidate()
    refresh()
    report(
      $('quickVocal').checked
        ? 'Prévia selecionada. Confira o ritmo antes da versão final.'
        : 'Canto neural selecionado. Gere a voz para ouvir a versão final.',
    )
  }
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
    const clip =
      active() &&
      track().generated &&
      cache?.clips.find((x) => x.t <= t && x.t + x.file.duration > t)
    const label = clip?.line || ''
    const note = clip && clip.notes.find((x) => x.t <= t && x.t + x.d > t)
    const noteName = note
      ? [
          'Dó',
          'Dó♯',
          'Ré',
          'Ré♯',
          'Mi',
          'Fá',
          'Fá♯',
          'Sol',
          'Sol♯',
          'Lá',
          'Lá♯',
          'Si',
        ][note.m % 12] +
        (Math.floor(note.m / 12) - 1)
      : ''
    if ($('sungPitch').textContent !== noteName)
      $('sungPitch').textContent = noteName
    if (label !== previous) $('karaoke').textContent = previous = label
    $('karaokeRow').hidden = !active() || !track().generated || !cache || t < 0
  }
  function reset() {
    off()
    $('onlyVocal').checked = false
    $('quickVocal').checked = false
    tune.value = 'natural'
    refresh()
  }
  function prepare(ctx, events, bpm, seconds, form) {
    if (!active() || !track().generated) return
    if (!valid(seconds)) throw Error($('lyricStatus').textContent)
    const score = singingScore(events)
    if (!score.length) throw Error('Escolha uma faixa com notas para cantar.')
    const params = {
      score,
      form,
      bpm,
      seconds,
      text: editor.value.trim(),
      lang: lang.value,
      gender: voice.value,
      tuning: tune.value,
      automatic: !custom,
      preview: $('quickVocal').checked,
    }
    const id = JSON.stringify(params)
    function mix(clips) {
      return {
        clips,
        credit: acousticLanguage(params.lang, params.gender, params.preview)
          ? 'Vocal: CHiAKi (DiffSinger) 1.8.3'
          : null,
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
    const engine = new Worker('./singer-worker.js?v=2120', { type: 'module' })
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
            (params.preview ? 'Prévia pronta · ' : 'Voz pronta · ') +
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
          clips.push({
            t: data.t,
            line: data.line,
            notes: data.notes,
            until: data.until,
            file,
          })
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

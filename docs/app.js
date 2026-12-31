import { inspect } from './inspect.js'
import { revise } from './review.js'
import { composeSong, inferSong } from './song.js'
import { presets, buildPresets, mixer, resetMix, routing } from './panel.js'
import { intensity } from './routes.js'
import {
  arrange,
  clamp,
  hz,
  label,
  names,
  voiceNote,
  reduce,
  rms,
  Tracker,
  estimateKey,
} from './dsp.js'
import { loadSample, rack, render, sequence, trigger, wav } from './audio.js'
import { icon, art } from './art.js'
const $ = (id) => document.getElementById(id)
const setIcon = (id, name) => ($(id).innerHTML = icon(name, 21))
const press = (id, val) => $(id).setAttribute('aria-pressed', String(val))
const pressed = (id) => $(id).getAttribute('aria-pressed') === 'true'
const opts = () => ({
  mode: $('mode').value,
  key: +$('key').value,
  scale: $('scale').value,
  tune: +$('tune').value / 100,
  grid: +$('grid').value / 100,
  bpm: clamp(+$('bpm').value, 40, 240),
  fx: $('fx').value,
})
const instruments = [
  ['pan', 'Handpan', 0, -0.2],
  ['omni', 'Omnichord', 4, 0.42],
  ['sea', 'Seaboard', 8, -0.42],
  ['sty', 'Stylophone', 1, -0.25],
  ['air', 'Theremin', 5, 0.3],
  ['chip', 'Chiptune', 454, 0.15],
  ['live', 'LIVEN Ø', 0, 0.5],
  ['xy', 'Kaossilator', 0, -0.5],
  ['body', 'HandMusic', 0, 0.1],
].map(([id, name, index, pan]) => ({ id, name, index, pan }))
let catalog,
  ctx,
  output,
  worklet,
  file,
  title,
  data,
  events = [],
  position = 0,
  player,
  live
let worker,
  pending = false,
  busy = false,
  revision = 0,
  drawId = 0,
  messageTimer
let threshold = 0.006,
  solo = false,
  chosen = new Set(['pan', 'omni', 'sea'])
const fmt = (t) =>
  [Math.floor(t / 60), Math.floor(t % 60)]
    .map((n) => String(n).padStart(2, '0'))
    .join(':')
function toast(text) {
  clearTimeout(messageTimer)
  $('toast').textContent = text
  $('toast').hidden = false
  messageTimer = setTimeout(() => ($('toast').hidden = true), 4800)
}
function fail(e) {
  console.error(e)
  toast(
    e.name === 'NotAllowedError'
      ? 'Permita o uso do microfone no navegador para gravar.'
      : e.name === 'NotFoundError'
        ? 'Não encontrei um microfone conectado.'
        : e.message || 'Não foi possível processar o áudio.',
  )
}
function init() {
  if (!ctx) {
    ctx = new AudioContext({ latencyHint: 'interactive' })
    output = ctx.createGain()
    output.gain.value = +$('volume').value / 100
    output.connect(ctx.destination)
  }
  return ctx.resume()
}
let preset = 0
let combine = false
function showChoices(value) {
  if (value) combine = preset === null && chosen.size > 1
  document.body.classList.toggle('byInstrument', value)
  press('pickInstruments', value)
  press('pickStyles', !value)
  drawSelection()
}
function pickFamilies(ids) {
  const clearFx = preset !== null
  preset = null
  chosen = new Set(ids)
  for (const l of instruments) {
    l.index = l.defaultIndex
    l.fixed = false
    $(l.id).parentNode.querySelector('select').value = 'auto'
  }
  presets.forEach((_, i) => press('preset' + i, false))
  if (clearFx) $('fx').value = 'clean'
  resetMix()
  if (composing() && data && !live) {
    drawSelection()
    arrangeNow()
  } else changeSound()
}

let songDuration = 0,
  variation = 0
const isSong = () => opts().mode === 'song'
const composing = () => isSong() || !!split?.remake
const duration = () =>
  !pressed('original') && songDuration ? songDuration : file?.duration || 0
function songDefaults() {
  const guessed = inferSong(split?.remake ? data.voice : data)
  $('bpm').value = split?.remake && data.bpm ? data.bpm : guessed.bpm
  $('scale').value = guessed.scale
  $('key').value = guessed.key
  $('grid').value = 58
  slider($('grid'))
}

function selection(all = false) {
  const list = instruments
    .filter((l) => all || chosen.has(l.id))
    .map((l) => ({
      ...l,
      hit: catalog[l.id][l.index][2],
      bank: catalog[l.id],
      fx: opts().fx,
      bpm: opts().bpm,
    }))
  // A one-shot cannot sustain a volume crossfade.
  return opts().mode === 'dynamic' && list.some((l) => !l.hit)
    ? list.filter((l) => !l.hit)
    : list
}
function updateMixer() {
  mixer(
    events,
    selection(),
    songDuration || file?.duration,
    pressed('auto'),
    (id) => {
      if (id && !chosen.has(id)) {
        chosen.add(id)
        preset = null
        solo = false
        drawSelection()
      }
      updateMixer()
      enable()
      if (!pressed('original')) {
        if ($('play').disabled && events.every((e) => e.gain === 0)) pause()
        else replay()
      }
    },
    selection(true),
    async (key) => {
      pause()
      await init()
      await inspect({
        key,
        ctx,
        output,
        file,
        events,
        position,
        duration: songDuration || file.duration,
        load: bandLayers,
        fx: opts().fx,
        voice:
          split && ['both', 'raw'].includes($('voiceMode').value)
            ? split.buffer
            : null,
        seek: (t) => {
          position = Math.min(t, duration())
          paint()
        },
      })
    },
  )
  if (!data || live) return
  $('count').textContent =
    events.length +
    ' ' +
    (opts().mode === 'beat' ? 'batida' : 'nota') +
    (events.length === 1 ? '' : 's')
  if ((data.bass || isSong()) && (events.length > 1 || data.voice)) {
    const n = new Set(events.map((e) => e.track || e.part)).size
    $('count').textContent = n + (n === 1 ? ' parte' : ' partes')
  }
}
let split = null,
  splitting = false
// A renderer killed by the OS cannot run an error handler. Leave a short-lived
// marker until the job finishes so reloading doesn't repeat a failed attempt.
const attemptKey = 'mouth-percution:separating'
const separator = $('separatorMode')
function markAttempt(active) {
  try {
    if (active) localStorage.setItem(attemptKey, String(Date.now()))
    else localStorage.removeItem(attemptKey)
  } catch {}
}
let interrupted = false
try {
  interrupted = Date.now() - Number(localStorage.getItem(attemptKey)) < 1800000
} catch {}
if (
  interrupted ||
  navigator.deviceMemory <= 4 ||
  /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) ||
  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
)
  separator.value = 'light'
separator.onchange = () => {
  interrupted = false
  voiceControls()
}
function voiceControls() {
  separator.hidden = !!split
  separator.disabled = busy
  $('separation').hidden = opts().mode !== 'mix' || !data?.bass || !!live
  $('learner').hidden =
    opts().mode !== 'mix' || !data?.bass || !!live || !!split?.remake
  $('review').disabled = busy
  $('separate').disabled = busy && !splitting
  $('separate').textContent = splitting
    ? 'Cancelar'
    : split
      ? 'Desfazer'
      : 'Separar voz'
  $('voiceMode').hidden = !split
  $('voiceMode').disabled = busy
  $('remake').disabled = busy
  $('remake').hidden =
    !split || !events.some((e) => e.part === 'voice' && !e.audioOnly)
  press('remake', !!split?.remake)
  $('remake').textContent = split?.remake ? 'Voltar à banda' : 'Recriar banda'
  if (splitting) return
  const notes = events.some((e) => e.part === 'voice' && !e.audioOnly)
  for (const option of $('voiceMode').options)
    option.disabled = !notes && ['both', 'notes'].includes(option.value)
  $('voiceInfo').textContent = split?.remake
    ? 'Novo acompanhamento criado a partir do canto.'
    : !split
      ? separator.value === 'light'
        ? (interrupted ? 'A última separação foi interrompida. ' : '') +
          'Modo leve sem download. Instrumentos no centro também podem aparecer.'
        : 'Separe o canto da melodia instrumental. Download inicial de 51 MB.'
      : split.weak
        ? 'Voz pouco definida. Pode haver instrumentos nesta faixa.'
        : !notes
          ? 'Sem notas estáveis. Ouça o áudio separado.'
          : split.light
            ? 'Modo leve. Instrumentos no centro também podem aparecer.'
            : 'Escolha como ouvir o canto. A melodia vem do acompanhamento.'
}
function restoreSettings() {
  if (!split?.remake) return
  for (const [id, value] of Object.entries(split.remake)) $(id).value = value
  slider($('grid'))
  split.remake = null
  variation = 0
}
function remakeBand() {
  pause()
  compare(false)
  if (split.remake) restoreSettings()
  else {
    split.remake = Object.fromEntries(
      ['grid', 'key', 'scale', 'bpm', 'voiceMode'].map((id) => [
        id,
        $(id).value,
      ]),
    )
    songDefaults()
    if ($('voiceMode').value === 'off') $('voiceMode').value = 'notes'
  }
  arrangeNow()
  position = Math.max(0, (events[0]?.t || 0) - 0.1)
  play()
}
function separateVoice() {
  if (splitting) {
    markAttempt(false)
    worker?.terminate()
    worker = null
    splitting = busy = false
    $('status').textContent = ''
    enable()
    arrangeNow()
    return
  }
  if (busy || live || !data?.bass) return
  pause()
  compare(false)
  if (split) {
    restoreSettings()
    data = split.initial
    if (pressed('auto')) $('bpm').value = data.bpm || 100
    split = null
    arrangeNow()
    return
  }
  busy = splitting = true
  enable()
  const status = (text) => {
    $('status').textContent = text
    $('voiceInfo').textContent = text
  }
  let light = separator.value === 'light'
  interrupted = false
  const stopTask = () => {
    worker?.terminate()
    worker = null
  }
  const finish = (msg) => {
    stopTask()
    markAttempt(false)
    splitting = busy = false
    $('status').textContent = ''
    try {
      if (msg?.result && msg.result.voice.peak > 0.00015) {
        const buffer = ctx.createBuffer(1, msg.audio.length, msg.rate)
        buffer.copyToChannel(msg.audio, 0)
        const weak = msg.strength < 0.065
        split = { initial: data, buffer, weak, light }
        data = msg.result
        if (pressed('auto') && data.bpm) $('bpm').value = data.bpm
        const notes = arrange(data, opts()).some(
          (e) => e.part === 'voice' && !e.audioOnly,
        )
        $('voiceMode').value = weak ? 'off' : notes ? 'notes' : 'raw'
      } else if (msg?.result) {
        toast(
          'Não encontrei voz suficiente para separar. Mantive a análise anterior.',
        )
      } else {
        toast(
          'Falha ao separar a voz. Confira a conexão ou tente um trecho menor. A análise anterior foi mantida.',
        )
        console.warn(msg?.error)
      }
    } catch (error) {
      if (split) data = split.initial
      split = null
      console.warn(error)
      toast('Sem memória para a voz. Mantive a análise anterior.')
    }
    arrangeNow()
  }
  const failTask = (error, canRetry) => {
    stopTask()
    if (canRetry && !light) {
      light = true
      separator.value = 'light'
      toast('A IA não carregou. Tentando o modo leve.')
      startTask()
    } else finish({ error })
  }
  function startTask(stems) {
    const neural = !stems && !light
    try {
      const task = (worker = new Worker(
        stems ? './worker.js?v=161' : './isolate.js?v=161',
        { type: 'module' },
      ))
      task.onerror = task.onmessageerror = (e) => {
        if (worker === task) failTask(e.message, neural)
      }
      task.onmessage = ({ data: msg }) => {
        if (worker !== task) return
        try {
          if (msg.error) failTask(msg.error, neural)
          else if (msg.status) status(msg.status)
          else if (msg.from != null) {
            const chunks = []
            for (let i = 0; i < Math.min(2, file.numberOfChannels); i++) {
              const samples = new Float32Array(msg.to - msg.from)
              file.copyFromChannel(samples, i, msg.from)
              chunks.push(samples)
            }
            task.postMessage(
              chunks,
              chunks.map((x) => x.buffer),
            )
          } else if (msg.mix) {
            stopTask()
            startTask(msg)
          } else finish(msg)
        } catch (error) {
          failTask(error, neural)
        }
      }
      if (stems) {
        const { audio, mix, rate } = stems
        task.postMessage({ mode: 'stems', audio, x: mix, sr: rate }, [
          mix.buffer,
          audio.buffer,
        ])
      } else {
        markAttempt(neural)
        status(light ? 'Preparando separação leve…' : 'Carregando separador…')
        task.postMessage({
          length: file.length,
          stereo: file.numberOfChannels > 1,
          sr: file.sampleRate,
          light,
        })
      }
    } catch (error) {
      failTask(error, neural)
    }
  }
  startTask()
}
function guidance() {
  const mode = opts().mode
  let hint = ''
  if (composing()) {
    if (live)
      hint =
        'Cante a melodia com pequenas pausas. Ao terminar, toque em Gerar música.'
    else if (events.length) {
      const o = opts()
      hint =
        names[o.key] +
        {
          major: ' maior',
          minor: ' menor',
          pent: ' pentatônica',
          chrom: ' cromática',
        }[o.scale] +
        ' · ' +
        o.bpm +
        ' BPM · Arranjo neural · Versão ' +
        (variation + 1)
    } else if (data)
      hint =
        'Não encontrei uma melodia clara. Tente cantar uma frase com notas um pouco mais longas.'
  } else if (mode === 'dynamic') {
    const list = selection()
    hint =
      list.length === 1
        ? 'Selecione mais de um instrumento para alternar pelo volume.'
        : 'Do suave ao forte · ' + list.map((l) => l.name).join(' → ')
  } else if (mode === 'shout')
    hint =
      'Quanto mais forte o som, mais aguda a nota. Você não precisa forçar a voz.'
  else if (mode === 'mix' && data?.bass)
    hint =
      'Orquestração neural' +
      (data.bpm ? ' · ' + opts().bpm + ' BPM' : '') +
      (pressed('auto')
        ? ' · Abra o Manual para ajustar cada parte.'
        : ' · Combine dois aparelhos por parte. M silencia e S toca em solo.')
  $('guidance').textContent = hint
}
function choosePreset(index) {
  preset = index
  const [, , patches, fx] = presets[index]
  solo = false
  chosen = new Set(Object.keys(patches))
  for (const l of instruments) {
    l.fixed = false
    l.index = patches[l.id] ?? l.defaultIndex
    $(l.id).parentNode.querySelector('select').value = 'auto'
  }
  presets.forEach((_, i) => press('preset' + i, i === index))
  $('fx').value = fx
  press('harmony', false)
  resetMix()
  if (composing() && data && !live) {
    drawSelection()
    arrangeNow()
  } else changeSound()
}
function automatic(on) {
  document.body.classList.toggle('auto', on)
  press('auto', on)
  press('manual', !on)
  if (on) {
    solo = false
    $('tune').value = 100
    $('grid').value = opts().mode === 'mix' ? 90 : 25
    $('scale').value = opts().mode === 'mix' ? 'chrom' : 'major'
    $('key').value = 0
    $('bpm').value = data?.bpm || 100
    if (composing() && data && !live) songDefaults()
    slider($('tune'))
    slider($('grid'))
    if (preset !== null) choosePreset(preset)
    else {
      showChoices(true)
      pickFamilies([...chosen])
    }
    if (!isSong()) arrangeNow()
  } else {
    solo = false
    drawSelection()
    guidance()
    updateMixer()
  }
}
async function bandLayers() {
  if (!events.some((e) => e.part)) return layers()
  const groups = routing(selection(), events)
  const load = (spec) => loadSample(ctx, spec.key, spec.info)
  await Promise.all(
    Object.entries(groups).map(async ([role, list]) => {
      groups[role] = await Promise.all(
        list.map(async (l) => {
          const color = l.contrast && (await load(l.contrast))
          if (l.hits) {
            const kit = Object.fromEntries(
              await Promise.all(
                Object.entries(l.hits).map(async ([kind, s]) => [
                  kind,
                  await load(s),
                ]),
              ),
            )
            return { ...l, kit, color, sample: kit.kick }
          }
          const [sample, alternate, strum] = await Promise.all([
            load(l.voice),
            l.sustain && load(l.sustain),
            l.sweep && load(l.sweep),
          ])
          return { ...l, sample, color, alternate, strum }
        }),
      )
    }),
  )
  if (
    isSong() &&
    $('withVoice').checked &&
    events.some((e) => e.part === 'melody' && e.gain > 0)
  ) {
    groups.vocal = {
      duck: true,
      file,
      gain:
        clamp(0.145 / Math.max(0.001, data.peak), 0.23, 8) *
        events.find((e) => e.part === 'melody').gain,
    }
  }
  const voice = events.find((e) => e.part === 'voice')
  if (split && voice?.gain && ['raw', 'both'].includes($('voiceMode').value)) {
    groups.vocal = {
      file: split.buffer,
      gain: clamp(0.16 / Math.max(0.001, data.voice.peak), 0.2, 5) * voice.gain,
    }
  }
  return groups
}
async function monitorLayers() {
  const list = await layers()
  if (!isSong()) return list
  const tonal = list.filter((l) => !l.hit)
  return [tonal[0] || list[0]]
}
async function layers() {
  return Promise.all(
    selection().map(async (l) => {
      const i = l.index,
        harmony = pressed('harmony') ? opts() : null
      return {
        ...l,
        harmony,
        sample: await loadSample(ctx, l.id + i, catalog[l.id][i]),
      }
    }),
  )
}
function drawSelection() {
  for (const { id } of instruments) {
    const on = chosen.has(id)
    press(id, on)
    $(id).parentNode.classList.toggle('on', on)
  }
  $('active').textContent =
    chosen.size + (chosen.size === 1 ? ' ativo' : ' ativos')
  press('all', chosen.size === instruments.length)
  press('solo', solo)
  press('single', !combine && chosen.size === 1)
  press('combine', combine)
  $('wholeHint').textContent =
    preset !== null
      ? combine
        ? 'Escolha o primeiro instrumento e depois os que quer combinar.'
        : 'Toque em um instrumento para usá-lo sozinho ou escolha Combinar.'
      : combine
        ? 'Toque para adicionar ou remover. Os timbres de cada parte são automáticos.'
        : 'Escolha um instrumento completo. O app escolhe os timbres de cada parte.'
}
function buildCards() {
  for (const l of instruments) {
    const { id, name, index } = l
    const card = document.createElement('div')
    card.className = 'card'
    card.innerHTML = `<button id="${id}">${art(id)}${name}<span class="check">${icon('check', 14)}</span></button><select aria-label="Timbre de ${name}"></select>`
    $('cards').append(card)
    const select = card.querySelector('select')
    l.defaultIndex = index
    select.add(new Option('Automático · instrumento completo', 'auto'))
    catalog[id].forEach(([n], i) => select.add(new Option(n, i)))
    select.value = 'auto'
    select.onchange = () => {
      l.fixed = select.value !== 'auto'
      l.index = l.fixed ? +select.value : l.defaultIndex
      preset = null
      if (solo) chosen.clear()
      chosen.add(id)
      changeSound(l)
    }
    $(id).onclick = () => {
      if (pressed('auto')) {
        if (!combine || preset !== null) {
          pickFamilies([id])
        } else if (!chosen.has(id)) pickFamilies([...chosen, id])
        else if (chosen.size > 1)
          pickFamilies([...chosen].filter((k) => k !== id))
        else toast('Toque em outro instrumento para combinar.')
        return
      }
      preset = null
      let preview
      if (solo || !chosen.has(id)) {
        if (solo) chosen.clear()
        chosen.add(id)
        preview = l
      } else if (chosen.size > 1) chosen.delete(id)
      else return toast('Mantenha ao menos um instrumento ativo.')
      changeSound(preview)
    }
  }
  $('pickStyles').onclick = () => showChoices(false)
  $('pickInstruments').onclick = () => showChoices(true)
  $('single').onclick = () => {
    combine = false
    if (chosen.size > 1) pickFamilies([[...chosen].at(-1)])
    else drawSelection()
  }
  $('combine').onclick = () => {
    combine = true
    drawSelection()
  }
  $('all').onclick = () => {
    preset = null
    chosen = new Set(instruments.map((l) => l.id))
    solo = false
    changeSound()
  }
  $('solo').onclick = () => {
    preset = null
    solo = !solo
    if (solo) chosen = new Set([[...chosen].at(-1)])
    changeSound()
  }
  drawSelection()
}
async function changeSound(preview) {
  drawSelection()
  guidance()
  updateMixer()
  if (live) return refreshLive()
  if ((player || pending) && !pressed('original')) return replay()
  if (preview && !player && !busy) {
    try {
      await init()
      const [layer] = (await layers()).filter((l) => l.id === preview.id)
      if (!layer || live || player || busy) return
      const bus = rack(ctx, output, opts().fx)
      trigger(bus, [layer], { m: 60, v: 0.7 }, ctx.currentTime, 0.38)
      setTimeout(() => bus.stop(), 1200)
    } catch (e) {
      fail(e)
    }
  }
}
function enable() {
  voiceControls()
  const capturing = !!live
  const locked = busy || capturing
  const invalid =
    !file || (!pressed('original') && !events.some((e) => e.gain !== 0))
  for (const id of [
    'import',
    'file',
    'mode',
    'detect',
    'calibrate',
    'reset',
    'original',
    'mix',
    'seek',
    'restart',
  ])
    $(id).disabled = locked
  $('songTools').hidden = !composing() || !events.length || capturing
  $('withVoice').parentElement.hidden = !isSong()
  $('vary').disabled = locked
  $('withVoice').disabled = locked
  $('harmony').disabled =
    isSong() || opts().mode === 'mix' || opts().mode === 'dynamic'
  for (const el of document.querySelectorAll(
    '#presets button,#auto,#manual,#cards button,#cards select,#solo,#all,#single,#combine,#pickInstruments,#pickStyles',
  ))
    el.disabled = busy
  for (const el of document.querySelectorAll(
    '#tracks select,#tracks button,#tracks input',
  )) {
    if (locked) el.disabled = true
    else el.disabled = el.closest('.lane')?.dataset.empty === 'true'
  }
  $('save').disabled = locked || invalid
  $('play').disabled = locked || pending || invalid
  $('record').disabled = busy || (capturing && live.kind === 'calibrate')
  $('monitor').disabled = busy || (capturing && live.kind !== 'monitor')
  $('record').lastElementChild.textContent =
    live?.kind === 'record'
      ? isSong()
        ? 'Gerar música'
        : 'Parar'
      : isSong()
        ? 'Cantar e gerar'
        : 'Gravar'
  $('record').firstElementChild.innerHTML = icon(
    live?.kind === 'record' ? 'stop' : 'record',
  )
  $('monitor').lastElementChild.textContent =
    live?.kind === 'monitor' ? 'Encerrar teste' : 'Testar ao vivo'
  $('monitor').classList.toggle('on', live?.kind === 'monitor')
  setIcon('play', player ? 'pause' : 'play')
  $('play').setAttribute('aria-label', player ? 'Pausar' : 'Reproduzir')
}
const wave = $('wave'),
  pen = wave.getContext('2d')
let bars = []
function overview() {
  if (!file) return
  const x = file.getChannelData(0),
    n = Math.floor(wave.clientWidth / 4)
  const spanSamples = Math.floor(duration() * file.sampleRate)
  bars = []
  let max = 0.0001
  for (let i = 0; i < n; i++) {
    let a = 0
    for (
      let j = Math.floor((i * spanSamples) / n);
      j < Math.min(x.length, ((i + 1) * spanSamples) / n);
      j += Math.max(1, Math.floor(x.length / n / 350))
    )
      a = Math.max(a, Math.abs(x[j]))
    bars.push(a)
    max = Math.max(max, a)
  }
  bars = bars.map((a) => (a / max) ** 0.76)
  const steps = wave.clientWidth < 480 ? 4 : 8
  $('ruler').replaceChildren()
  for (let i = 0; i <= steps; i++) {
    const span = document.createElement('span')
    span.textContent = fmt((duration() * i) / steps)
    $('ruler').append(span)
  }
  $('total').textContent = fmt(duration())
  paint()
}
function paint() {
  if (!file) return
  const w = wave.clientWidth,
    h = wave.clientHeight,
    d = window.devicePixelRatio || 1
  if (wave.width !== Math.round(w * d) || wave.height !== Math.round(h * d)) {
    wave.width = Math.round(w * d)
    wave.height = Math.round(h * d)
  }
  pen.setTransform(d, 0, 0, d, 0, 0)
  pen.clearRect(0, 0, w, h)
  const pct = live ? 1 : position / duration()
  const a = live ? live.peaks : bars
  const grad = pen.createLinearGradient(0, 0, w, 0)
  grad.addColorStop(0, '#ff7449')
  grad.addColorStop(0.32, '#ff9279')
  grad.addColorStop(0.6, '#ef89bb')
  grad.addColorStop(1, '#ab91ff')
  pen.fillStyle = grad
  for (let i = 0; i < a.length; i++) {
    const v = clamp(a[i] * h * 0.88, 2, h * 0.96),
      x = (w * i) / a.length
    pen.globalAlpha = !live && x < w * pct ? 0.44 : 1
    pen.beginPath()
    pen.roundRect(x, (h - v) / 2, Math.max(1, w / a.length - 1.3), v, 2)
    pen.fill()
  }
  pen.globalAlpha = 1
  pen.fillStyle = '#fef8ef'
  pen.fillRect(pct * (w - 1.5), 1, 1.5, h - 2)
  $('seek').value = pct * 1000
  $('time').textContent = fmt(live ? live.samples / ctx.sampleRate : position)
}
function redraw() {
  if (!player) return
  position = clamp(ctx.currentTime - player.zero, 0, duration())
  paint()
  if (position === duration()) {
    pause()
    position = 0
    paint()
    if (pressed('loop')) play()
    return
  }
  drawId = requestAnimationFrame(redraw)
}
function pause() {
  revision++
  cancelAnimationFrame(drawId)
  if (player) {
    player.stop()
    player = null
  }
  pending = false
  enable()
}
async function play() {
  if (busy || live || !file) return
  pause()
  const code = revision
  pending = true
  enable()
  try {
    await init()
    const original = pressed('original') ? file : null
    const parts = original ? [] : await bandLayers()
    if (code !== revision) return
    if (position >= duration() - 0.01) position = 0
    player = sequence(ctx, output, events, parts, opts().fx, position, original)
    redraw()
  } catch (e) {
    fail(e)
  } finally {
    if (code === revision) {
      pending = false
      enable()
    }
  }
}
function replay() {
  if (player || pending) play()
}
function compare(original) {
  press('original', original)
  press('mix', !original)
  if (file && songDuration) {
    position = Math.min(position, duration())
    overview()
  }
  enable()
  replay()
}
function arrangeNow() {
  if (!data || live || worker) return
  const extended = songDuration
  if (composing()) {
    const song = composeSong(
      split?.remake ? data.voice : data,
      opts(),
      variation,
    )
    events = song.events
    if (split?.remake) {
      if (!events.length) {
        restoreSettings()
        toast('Não encontrei uma frase vocal estável para recriar a banda.')
        return arrangeNow()
      }
      for (const e of events) if (e.part === 'melody') e.part = 'voice'
    }
    songDuration = song.duration
    position = Math.min(position, duration())
    overview()
  } else {
    songDuration = 0
    events = arrange(data, opts())
    if (extended) {
      position = Math.min(position, duration())
      overview()
    }
  }
  if (split) {
    const mode = $('voiceMode').value
    if (
      !events.some((e) => e.part === 'voice' && !e.audioOnly) &&
      ['notes', 'both'].includes(mode)
    )
      $('voiceMode').value = 'raw'
    for (const e of events)
      if (e.part === 'voice') {
        e.off = mode === 'off'
        e.raw = e.off || $('voiceMode').value === 'raw'
      }
  }
  if (opts().mode === 'mix' && !split?.remake) {
    const count = events.length
    events = revise(events, opts().bpm, $('review').value)
    const removed = count - events.length
    $('audit').textContent =
      $('review').value === 'off'
        ? 'Transcrição sem revisão.'
        : removed
          ? 'O Aprendiz filtrou ' +
            removed +
            ' ataques prováveis de vazamento ou repetição.'
          : 'O Aprendiz revisou volumes, oitavas e timbres por trecho.'
  }
  guidance()
  updateMixer()
  $('status').textContent = events.length ? '' : 'Sem notas · troque a entrada'
  if (!events.length) compare(true)
  enable()
  if (!pressed('original')) replay()
}
function analyze(autoplay = false) {
  pause()
  busy = true
  position = 0
  data = null
  split = null
  songDuration = 0
  variation = 0
  $('withVoice').checked = false
  events = []
  resetMix()
  updateMixer()
  guidance()
  $('track').textContent = title
  $('count').textContent = ''
  $('status').textContent = isSong() ? 'Gerando música…' : 'Analisando…'
  compare(false)
  overview()
  const x = file.getChannelData(0).slice()
  for (let c = 1; c < file.numberOfChannels; c++) {
    const y = file.getChannelData(c)
    for (let j = 0; j < x.length; j++) x[j] += y[j]
  }
  if (file.numberOfChannels > 1)
    for (let j = 0; j < x.length; j++) x[j] /= file.numberOfChannels
  worker?.terminate()
  worker = new Worker('./worker.js', { type: 'module' })
  const end = () => {
    worker.terminate()
    worker = null
    busy = false
    enable()
  }
  worker.onerror = () => {
    end()
    compare(true)
    $('status').textContent = 'Erro na análise'
  }
  worker.onmessage = ({ data: msg }) => {
    if (msg.p != null) {
      $('status').textContent = 'Analisando ' + msg.p + '%'
      return
    }
    end()
    if (msg.error) {
      compare(true)
      $('status').textContent = 'Erro na análise'
      toast(msg.error)
      return
    }
    data = msg.result
    if (data.bpm || pressed('auto')) $('bpm').value = data.bpm || 100
    if (isSong()) songDefaults()
    else if (pressed('auto') && !data.bass) {
      const estimate = estimateKey(data.frames)
      $('key').value = estimate?.key ?? 0
      $('scale').value = estimate?.scale ?? 'chrom'
    }
    arrangeNow()
    if (autoplay && isSong() && events.length) {
      if (selection().every((l) => l.hit && l.fixed)) {
        toast(
          'Para ouvir a melodia e os acordes, ative também um instrumento melódico.',
        )
      }
      position = Math.max(0, events[0].t - 0.15)
      play()
    }
  }
  worker.postMessage({ x, sr: file.sampleRate, mode: opts().mode }, [x.buffer])
}
async function importFile(f) {
  if (!f || busy || live) return
  pause()
  busy = true
  enable()
  $('status').textContent = 'Abrindo…'
  try {
    if (f.size > 120 * 1024 * 1024)
      throw Error('Escolha um arquivo de até 120 MB.')
    await init()
    const decoded = await ctx.decodeAudioData(await f.arrayBuffer())
    if (decoded.duration > 300)
      throw Error('Escolha um trecho de até 5 minutos.')
    file = decoded
    title = f.name
    $('mode').value = 'mix'
    if (pressed('auto')) {
      showChoices(true)
      $('grid').value = 90
      slider($('grid'))
    }
    $('scale').value = 'chrom'
    analyze()
  } catch (e) {
    busy = false
    enable()
    $('status').textContent = ''
    toast(
      e.name === 'EncodingError'
        ? 'Áudio inválido. Tente outro MP3 ou WAV.'
        : e.message,
    )
  }
}
async function save() {
  pause()
  busy = true
  enable()
  const orig = pressed('original')
  $('status').textContent = 'Gerando WAV…'
  try {
    await init()
    const b = orig
      ? file
      : await render(events, await bandLayers(), opts().fx, duration())
    const a = document.createElement('a')
    a.href = URL.createObjectURL(wav(b, !orig))
    a.download = 'mouth-percution-' + (orig ? 'original' : 'arranjo') + '.wav'
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 60000)
  } catch (e) {
    fail(e)
  } finally {
    busy = false
    enable()
    $('status').textContent = ''
  }
}
async function refreshLive() {
  const mic = live,
    token = ++revision
  if (!mic || mic.kind === 'calibrate') return
  try {
    const parts = await monitorLayers()
    if (live !== mic || token !== revision) return
    mic.voice?.stop()
    mic.voice = null
    mic.bus.stop()
    mic.bus = rack(ctx, output, opts().fx)
    mic.parts = parts
    mic.note = null
  } catch (e) {
    fail(e)
  }
}
function listen(mic, x) {
  if (live !== mic) return
  const sr = ctx.sampleRate,
    t = mic.samples / sr
  mic.samples += x.length
  if (mic.kind === 'record') mic.chunks.push(x)
  const level = rms(x)
  if (mic.kind === 'calibrate') {
    mic.levels.push(level)
    if (t >= 2) {
      const floor = mic.levels.sort((a, b) => a - b)[
        Math.floor(mic.levels.length * 0.85)
      ]
      threshold = clamp(floor * 2.7, 0.0015, 0.06)
      toast(
        'Mic calibrado · limiar de ' +
          Math.round(20 * Math.log10(threshold)) +
          ' dBFS',
      )
      finish()
    }
    return
  }
  if (t >= 300) {
    finish()
    return
  }
  const o = opts(),
    beat = o.mode === 'beat'
  const [block, rate] = reduce(x, sr)
  const win = mic.window
  win.copyWithin(0, block.length)
  win.set(block, win.length - block.length)
  const accept = level > threshold * (mic.note ? 0.65 : 1)
  const m = accept && !beat ? voiceNote(win, rate, level, o.mode) : null
  const note = mic.tracker.feed(m, o)
  const dynamic = o.mode === 'dynamic'
  mic.level = 0.75 * (mic.level ?? level) + 0.25 * level
  const expression = dynamic ? intensity(mic.level) : null
  const hit =
    level > Math.max(mic.prev * 2.05, threshold * 1.4) && t - mic.hit > 0.105
  mic.prev = Math.max(level, mic.prev * 0.8)
  if (hit) mic.hit = t
  const v = clamp(Math.sqrt(level * 7), 0.35, 1)
  if (beat && hit) {
    trigger(mic.bus, mic.parts, { m: 60, v }, ctx.currentTime, 0.14)
    $('note').textContent = '●'
  } else if (!beat) {
    const tuned =
      note != null && m != null ? note + (m - note) * (1 - o.tune) : note
    if (mic.note !== note) {
      mic.voice?.stop()
      mic.voice = null
      mic.note = note
      if (note != null)
        mic.voice = trigger(
          mic.bus,
          mic.parts,
          { m: tuned, v, expression },
          ctx.currentTime,
        )
      $('note').textContent = note == null ? '–' : label(note)
    } else if (tuned != null) mic.voice?.bend(tuned)
    if (dynamic) {
      mic.voice?.volume(expression)
      $('status').textContent =
        mic.parts[Math.round(expression * (mic.parts.length - 1))]?.name || ''
    }
    if (note != null && m != null)
      $('note').textContent = label(note) + ' · ' + Math.round(hz(m)) + ' Hz'
    if (!dynamic && mic.kind !== 'calibrate')
      $('status').textContent =
        level > 0.6 ? 'Sinal alto · afaste o mic' : 'Use fones'
    if (hit && note == null && mic.parts.every((l) => l.sample.hit))
      trigger(mic.bus, mic.parts, { m: 60, v }, ctx.currentTime, 0.12)
  } else if (t - mic.hit > 0.08) $('note').textContent = '–'
  mic.peaks.shift()
  mic.peaks.push(Math.min(1, level * 6))
  if (!mic.frame)
    mic.frame = requestAnimationFrame(() => {
      mic.frame = 0
      paint()
    })
}
async function start(kind) {
  if (busy || live) return
  pause()
  busy = true
  enable()
  let stream
  try {
    await init()
    if (!navigator.mediaDevices?.getUserMedia)
      throw Error('Use HTTPS ou localhost para ativar o microfone.')
    if (!worklet) {
      await ctx.audioWorklet.addModule('./capture.js')
      worklet = true
    }
    const parts = kind === 'calibrate' ? [] : await monitorLayers()
    stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
        channelCount: 1,
      },
    })
    await ctx.resume()
    const input = ctx.createMediaStreamSource(stream),
      node = new AudioWorkletNode(ctx, 'capture')
    const mic = {
      stream,
      input,
      node,
      parts,
      bus: rack(ctx, output, opts().fx),
      kind,
      levels: [],
      chunks: [],
      note: null,
      samples: 0,
      tracker: new Tracker(),
      window: new Float32Array(
        Math.round(
          (ctx.sampleRate / Math.round(ctx.sampleRate / 12000)) * 0.084,
        ),
      ),
      peaks: Array(Math.floor(wave.clientWidth / 4)).fill(0),
      prev: 0,
      hit: -1,
    }
    live = mic
    guidance()
    node.port.onmessage = (e) => listen(mic, e.data)
    input.connect(node).connect(ctx.destination)
    stream.getAudioTracks()[0].onended = () => {
      if (live === mic) finish()
    }
    $('track').textContent =
      kind === 'calibrate'
        ? 'Calibrando…'
        : kind === 'record'
          ? 'Gravando'
          : 'Ao vivo'
    $('count').textContent = ''
    $('status').textContent =
      kind === 'calibrate' ? 'Silêncio por 2 s' : 'Use fones'
    $('ruler').style.visibility = 'hidden'
    $('total').textContent = '05:00'
  } catch (e) {
    stream?.getTracks().forEach((t) => t.stop())
    live = null
    fail(e)
  } finally {
    busy = false
    enable()
  }
}
function finish() {
  const mic = live
  if (!mic) return
  live = null
  mic.stream.getTracks().forEach((t) => t.stop())
  mic.input.disconnect()
  mic.node.disconnect()
  mic.node.port.close()
  mic.voice?.stop()
  mic.bus.stop()
  $('note').textContent = '–'
  $('status').textContent = ''
  $('ruler').style.visibility = ''
  if (mic.kind === 'record' && mic.samples > ctx.sampleRate * 0.12) {
    file = ctx.createBuffer(1, mic.samples, ctx.sampleRate)
    let offset = 0
    for (const chunk of mic.chunks) {
      file.copyToChannel(chunk, 0, offset)
      offset += chunk.length
    }
    if (opts().mode === 'mix') $('mode').value = 'voice'
    title = 'Gravação de voz'
    analyze(true)
  } else {
    $('track').textContent = title
    overview()
    arrangeNow()
    enable()
  }
}
function slider(el) {
  el.style.setProperty('--pc', el.value + '%')
  const out = document.querySelector('output[for="' + el.id + '"]')
  if (out) out.textContent = el.value + '%'
}
function bind() {
  for (const el of document.querySelectorAll('[data-icon]'))
    el.innerHTML = icon(el.dataset.icon)
  names.forEach((name, i) => $('key').add(new Option(name, i)))
  for (const id of ['volume', 'grid', 'tune']) {
    slider($(id))
    $(id).oninput = () => {
      slider($(id))
      if (id === 'volume' && output)
        output.gain.value = +$('volume').value / 100
    }
  }
  $('review').onchange = () => {
    if (pressed('original')) compare(false)
    arrangeNow()
  }
  $('remake').onclick = remakeBand
  $('separate').onclick = separateVoice
  $('voiceMode').onchange = () => {
    if (pressed('original')) compare(false)
    arrangeNow()
  }
  $('vary').onclick = () => {
    variation = (variation + 1) % 3
    pause()
    compare(false)
    arrangeNow()
    position = Math.max(0, (events[0]?.t || 0) - 0.15)
    play()
  }
  $('withVoice').onchange = () => {
    if (pressed('original')) compare(false)
    else replay()
  }
  $('help').onclick = () => $('tips').showModal()
  $('import').onclick = () => $('file').click()
  $('file').onchange = () => {
    importFile($('file').files[0])
    $('file').value = ''
  }
  document.ondragover = (e) => e.preventDefault()
  document.ondrop = (e) => {
    e.preventDefault()
    if ($('detail').open) return
    importFile(e.dataTransfer.files[0])
  }
  $('record').onclick = () => {
    if (live?.kind === 'record') return finish()
    if (live?.kind === 'monitor') {
      live.kind = 'record'
      live.samples = 0
      live.hit = -1
      $('track').textContent = 'Gravando'
      enable()
      return
    }
    start('record')
  }
  $('monitor').onclick = () => (live ? finish() : start('monitor'))
  $('calibrate').onclick = () => start('calibrate')
  $('save').onclick = save
  $('play').onclick = () => (player ? pause() : play())
  $('restart').onclick = () => {
    position = 0
    paint()
    replay()
  }
  $('seek').oninput = () => {
    position = (duration() * $('seek').value) / 1000
    paint()
    replay()
  }
  $('loop').onclick = () => press('loop', !pressed('loop'))
  $('original').onclick = () => compare(true)
  $('mix').onclick = () => compare(false)
  for (const id of ['grid', 'tune', 'scale', 'key', 'bpm', 'fx'])
    $(id).onchange = () => {
      $('bpm').value = opts().bpm
      if (live) {
        if (['fx', 'scale', 'key'].includes(id)) refreshLive()
        return
      }
      arrangeNow()
    }
  $('mode').onchange = () => {
    if (!isSong() && songDuration) {
      $('grid').value = 25
      slider($('grid'))
    }
    if (opts().mode === 'mix') $('scale').value = 'chrom'
    guidance()
    if (file) analyze()
  }
  $('detect').onclick = () => {
    const result = estimateKey(data?.voice?.frames || data?.frames || [])
    if (!result)
      return toast('Cante pelo menos três notas diferentes para estimar o tom.')
    $('key').value = result.key
    $('scale').value = result.scale
    toast(
      'Estimativa · ' +
        names[result.key] +
        (result.scale === 'major' ? ' maior' : ' menor'),
    )
    arrangeNow()
  }
  $('harmony').onclick = () => {
    press('harmony', !pressed('harmony'))
    if (pressed('harmony') && chosen.size < 2)
      toast(
        'Ative pelo menos dois instrumentos melódicos para ouvir a harmonia.',
      )
    changeSound()
  }
  $('auto').onclick = () => automatic(true)
  $('manual').onclick = () => automatic(false)
  $('reset').onclick = () => {
    resetMix()
    press('harmony', false)
    for (const id of ['key', 'scale', 'fx']) $(id).selectedIndex = 0
    $('tune').value = 100
    $('grid').value = 25
    $('bpm').value = 100
    threshold = 0.006
    if (composing() && data && !live) songDefaults()
    slider($('tune'))
    slider($('grid'))
    arrangeNow()
  }
  window.addEventListener('resize', overview)
  window.addEventListener('pagehide', () => {
    if (live) finish()
    pause()
  })
}
// An unaccompanied pitch exercise with drift, uneven dynamics and vibrato.
function exercise() {
  const sr = 24000,
    b = new AudioBuffer({ length: sr * 8, sampleRate: sr }),
    x = b.getChannelData(0)
  const tests = [48, 52, 55, 60, 55, 52, 50, 53, 57, 62, 57, 53]
  tests.forEach((m, k) => {
    const start = Math.round((k * sr * 2) / 3),
      len = Math.floor(sr * (0.58 + 0.061 * Math.sin(k)))
    let phase = 0
    for (let j = 0; j < len; j++) {
      const t = j / sr
      phase +=
        (2 *
          Math.PI *
          hz(
            m +
              0.31 * Math.sin(3 * k) +
              0.22 * Math.sin(31 * t) -
              0.65 * Math.exp(-t * 18),
          )) /
        sr
      const a =
        (0.42 + 0.11 * Math.cos(k * 2)) *
        (1 - Math.exp(-t * 32)) *
        Math.min(1, (len - j) / (0.17 * sr)) *
        (0.7 + 0.26 * Math.sin(8 * t + k))
      x[start + j] =
        a *
        (Math.sin(phase) +
          0.38 * Math.sin(2 * phase) +
          0.12 * Math.cos(3 * phase))
    }
  })
  return b
}
async function boot() {
  busy = true
  bind()
  enable()
  catalog = await (await fetch('./catalog.json')).json()
  buildCards()
  showChoices(false)
  buildPresets(instruments, choosePreset)
  choosePreset(0)
  $('catalogInfo').textContent =
    '9 bibliotecas · ' +
    Object.values(catalog).flat().length.toLocaleString('pt-BR') +
    ' sons'
  file = exercise()
  title = 'Exercício de afinação'
  analyze()
}
boot().catch(fail)

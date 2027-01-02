import { articulate } from './otamatone.js'
import { responses } from './part-features.js'
import models from './kalimba-maps.js'
import { prepareKalimba, strokes } from './kalimba.js'
import { nesBank } from './nes.js'
import { buildNesPanel } from './nes-panel.js'
import { singerPanel } from './singer-panel.js?v=2110'
import { accompany } from './vocal-plan.js?v=2110'
import { inspect } from './inspect.js'
import { revise } from './review.js'
import { sourceRows } from './source-panel.js'
import { rangePanel } from './segment-panel.js'
import { compileRegions, selectedRegions } from './segments.js'
import { bodyTake, naturalBody } from './orchestra.js'
import {
  VoiceReference,
  estimateReference,
  speakingPitch,
  usesRegister,
  relativeNote,
  registerShift,
} from './voice-register.js'
import { conduct } from './conductor.js'
import { followSource, textureEvents } from './sources.js'
import { composeSong, inferSong } from './song.js'
import {
  presets,
  buildPresets,
  mixer,
  resetMix,
  routing,
  snapshotMix,
  restoreMix,
} from './panel.js'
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
import {
  loadSample,
  rack,
  render,
  renderIdea,
  sequence,
  repeatSequence,
  trigger,
  wav,
} from './audio.js'
import { newComposition } from './composition.js'
import { idea, composeIdea, styles as moods } from './generator.js'
import { scenes, chipBacking } from './scoring.js'
import { icon, art, actionArt } from './art.js'
const $ = (id) => document.getElementById(id)
const setIcon = (id, name) => ($(id).innerHTML = icon(name, 21))
const press = (id, val) => $(id).setAttribute('aria-pressed', String(val))
const pressed = (id) => $(id).getAttribute('aria-pressed') === 'true'
const opts = () => ({
  mode: $('mode').value,
  review: $('review').value,
  voiceMode: $('voiceMode').value,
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
  ['ota', 'Otamatone', 0, -0.08],
  ['body', 'HandMusic', 0, 0.1],
  ['kal', 'Kalimba', 0, 0.14],
  ['nes', 'NES', 0, 0],
].map(([id, name, index, pan]) => ({ id, name, index, pan }))
let catalog,
  singer,
  ranges,
  ctx,
  output,
  worklet,
  file,
  title,
  demo = true,
  micRecording = false,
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
const registerKey = 'mouth-percution.voice-center'
let center = null,
  measured = false
function showReference(message) {
  $('forgetVoice').disabled = busy || !!live || center == null
  if (message) {
    $('voiceCenter').textContent = message
    return
  }
  const freq = center == null ? 0 : Math.round(hz(center))
  const range = freq < 150 ? 'grave' : freq < 240 ? 'média' : 'aguda'
  $('voiceCenter').textContent = !$('relativePitch').checked
    ? 'Altura original. O instrumento acompanha a nota captada.'
    : !freq
      ? 'Automático · comece com a voz confortável.'
      : 'Referência ' +
        range +
        ' · ' +
        freq +
        ' Hz · ' +
        label(center) +
        ' → Dó4' +
        (measured ? ' · medida' : ' · automática nesta sessão')
}
function storeReference(value) {
  center = value
  measured = value != null
  try {
    if (measured) localStorage.setItem(registerKey, String(value))
    else localStorage.removeItem(registerKey)
  } catch {
    toast('O navegador bloqueou o armazenamento. O ajuste vale nesta aba.')
  }
  showReference()
}
function adjustRecording(fresh = false) {
  if (!data?.rawFrames || creation || !usesRegister(opts().mode)) return
  const singingAlong = isSong() && $('withVoice').checked
  const shift = $('relativePitch').checked
    ? registerShift(center ?? data.estimatedCenter, singingAlong)
    : 0
  const delta = shift - (data.shift || 0)
  data.shift = shift
  data.frames = shift
    ? data.rawFrames.map((frame) => ({
        ...frame,
        m: relativeNote(frame.m, shift, singingAlong),
      }))
    : data.rawFrames
  if (fresh) return
  // The recording stays intact. Move the accompaniment into the same key.
  $('key').value = (opts().key + delta + 120) % 12
  if (pressed('original')) compare(false, false)
  arrangeNow()
}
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
  resetKalimba()
  const clearFx = preset !== null
  preset = null
  chosen = new Set(ids)
  for (const l of instruments) {
    l.index = l.defaultIndex
    l.fixed = false
    l.tunedBody = false
    $(l.id).parentNode.querySelector('select').value = 'auto'
  }
  presets.forEach((_, i) => press('preset' + i, false))
  if (clearFx) $('fx').value = 'clean'
  resetMix()
  if (composing() && data && !live) {
    selectArrangement()
    drawSelection()
    arrangeNow()
  } else changeSound()
}

let songDuration = 0,
  variation = 0
let creation = null
const newSeed = () => crypto.getRandomValues(new Uint32Array(1))[0]
let nextSeed = newSeed()
function nextIdea() {
  const style = $('genStyle').value
  return idea(
    nextSeed,
    +$('genSeconds').value,
    style,
    [...chosen],
    style === 'auto' && preset !== null
      ? presets[preset][3]
      : (creation?.previous.settings.fx ?? $('fx').value),
    $('chipStyle').value,
  )
}
function showTempo(bpm) {
  $('genBpm').value = bpm
  $('genSpeed').value = bpm
  $('genSpeed').setAttribute('aria-valuetext', bpm + ' BPM')
  $('genSpeed').style.setProperty('--pc', (bpm - 40) / 2 + '%')
  if (!creation && !$('generator').hidden) singer?.resize()
}
function previewTempo() {
  const next = nextIdea()
  $('chipControls').hidden = next.mood !== 'chip'
  $('chipHint').textContent =
    $('chipStyle').value === 'auto'
      ? 'O Aprendiz cria um ritmo e um tema novos para cada música.'
      : scenes[$('chipStyle').value][3]
  if (!creation && pressed('genAuto')) showTempo(next.bpm)
}
function adjustTempo(value) {
  const auto = value === ''
  const bpm = auto
    ? (creation?.autoBpm ?? nextIdea().bpm)
    : clamp(Math.round(+value), 40, 240)
  press('genAuto', auto)
  showTempo(bpm)
  if (!creation) return
  $('bpm').value = bpm
  if (creation.plan.bpm === bpm) return
  creation.plan.bpm = bpm
  singer.resize()
  arrangeNow()
}
function lengthChanged() {
  const seconds = +$('genSeconds').value
  if (!$('generator').hidden) singer?.resize(seconds)
  $('genClock').textContent = fmt(seconds)
  $('genSeconds').setAttribute('aria-valuetext', fmt(seconds))
  $('genSeconds').style.setProperty('--pc', ((seconds - 15) / 585) * 100 + '%')
  for (const button of $('durations').children)
    button.setAttribute(
      'aria-pressed',
      String(+button.dataset.seconds === seconds),
    )
}
function generatorPanel(open) {
  if (open) previewTempo()
  $('generator').hidden = !open
  $('create').setAttribute('aria-expanded', String(open))
  $('returnTrack').textContent = creation ? 'Voltar ao áudio' : 'Fechar'
  $('returnTrack').title = creation
    ? 'Sair desta criação e recuperar o áudio anterior. Baixe o WAV antes de sair.'
    : 'Fechar o criador'
  if (!open) singer.reset()
  if (!open && creation) {
    pause()
    const old = creation.previous
    creation = null
    split = old.split
    position = old.position
    variation = old.variation
    for (const [k, v] of Object.entries(old.settings)) $(k).value = v
    $('track').textContent = title
    $('genInfo').textContent =
      'Cada criação parte do zero com os instrumentos selecionados.'
    restoreMix(old.mix)
    ranges.reset(old.ranges)
    $('useRegionSounds').checked =
      old.regionSounds && old.selection === [...chosen].join()
    previewTempo()
    arrangeNow()
    overview()
  }
  singer.resize()
  singer.refresh()
}
function generate() {
  if (busy || live || !data) return
  singer.resize(+$('genSeconds').value)
  if (!singer.valid(+$('genSeconds').value)) return
  pause()
  const previous = creation?.previous || {
    split,
    position,
    variation,
    mix: snapshotMix(),
    ranges: ranges.snapshot(),
    regionSounds: $('useRegionSounds').checked,
    selection: [...chosen].join(),
    settings: Object.fromEntries(
      ['mode', 'key', 'scale', 'bpm', 'fx'].map((k) => [k, $(k).value]),
    ),
  }
  const plan = newComposition(nextIdea())
  nextSeed = newSeed()
  creation = { previous, plan, autoBpm: plan.bpm, sections: [] }
  ranges.reset()
  $('useRegionSounds').checked = false
  if (!pressed('genAuto')) plan.bpm = +$('genBpm').value
  showTempo(plan.bpm)
  split = null
  variation = 0
  position = 0
  $('mode').value = 'create'
  $('track').textContent = 'Criação · ' + plan.seed.toString(36).toUpperCase()
  $('fx').value =
    { chip: 'chip', dance: 'echo', space: 'space', handpan: 'space' }[
      plan.mood
    ] || 'clean'
  songDefaults()
  generatorPanel(true)
  compare(false)
  resetMix()
  arrangeNow()
  play()
  if (singer.active()) jumpTo('singer')
  else if ($('play').getBoundingClientRect().bottom > innerHeight)
    jumpTo('studio')
}
const isSong = () => opts().mode === 'song'
const composing = () => !!creation || isSong() || !!split?.remake
const duration = () =>
  !pressed('original') && songDuration ? songDuration : file?.duration || 0
function songDefaults() {
  if (creation) {
    for (const k of ['key', 'scale', 'bpm']) $(k).value = creation.plan[k]
    return
  }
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
      ...(l.id === 'kal' && {
        model: $('kalModel').value,
        stroke: $('kalStroke').value,
        index: l.fixed
          ? l.index
          : (models[$('kalModel').value]?.voice ?? l.index),
      }),
      hit: catalog[l.id][l.index][2],
      beat: opts().mode === 'beat',
      bank: catalog[l.id],
      learn: composing() || opts().review !== 'off',
      scene: creation?.plan.scene,
      blend: creation?.plan.blend,
      hints: !composing() && opts().review !== 'off' ? data?.hints : null,
      featured:
        preset !== null &&
        presets[preset][1] === l.id &&
        ['kal', 'pan', 'ota', 'chip', 'nes'].includes(l.id),
      fx: opts().fx,
      bpm: opts().bpm,
    }))
  // A one-shot cannot sustain a volume crossfade.
  return opts().mode === 'dynamic' && list.some((l) => !l.hit)
    ? list.filter((l) => !l.hit)
    : list
}
function updateMixer() {
  articulate(
    events,
    opts().bpm,
    chosen.has('ota') && (opts().mode !== 'mix' || $('review').value !== 'off'),
  )
  mixer(
    events,
    selection(),
    songDuration || file?.duration,
    pressed('auto'),
    (id) => {
      if (id) selectArrangement()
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
        file: creation ? null : file,
        events,
        position,
        duration: songDuration || file.duration,
        load: bandLayers,
        stems: !composing() ? split?.stems : null,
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
  ranges.update()
  updateRegionNotice()
  if (!data || live) return
  $('count').textContent =
    events.length +
    ' ' +
    (opts().mode === 'beat' ? 'batida' : 'nota') +
    (events.length === 1 ? '' : 's')
  if (
    (data.bass || isSong() || creation) &&
    (events.length > 1 || data.voice)
  ) {
    const n = new Set(events.map((e) => e.track || e.part)).size
    $('count').textContent = n + (n === 1 ? ' parte' : ' partes')
  }
}
let split = null,
  listening = null,
  splitting = false
function voiceControls() {
  $('separation').hidden = opts().mode !== 'mix' || !data?.bass || !!live
  $('learner').hidden =
    opts().mode !== 'mix' || !data?.bass || !!live || !!split?.remake
  $('review').disabled = busy
  $('separate').disabled = busy && !splitting
  $('separateAll').hidden = !!split || splitting
  $('separateAll').disabled = busy
  $('sourcePanel').hidden =
    !split?.stems || !!split.remake || !!live || opts().mode !== 'mix'
  for (const button of $('sourceRows').querySelectorAll('.listen')) {
    const active = listening === button.closest('.sourceRow').dataset.source
    button.textContent = active ? 'Pausar' : 'Ouvir'
    button.setAttribute('aria-pressed', String(active))
    button.setAttribute(
      'aria-label',
      button.textContent +
        ' ' +
        button.closest('.sourceRow').querySelector('strong').textContent,
    )
    button.disabled = busy
  }
  $('separate').textContent = splitting
    ? 'Cancelar'
    : split
      ? 'Desfazer'
      : 'Separar voz'
  $('voiceMode').hidden = !split
  $('choirMode').hidden = !split?.stems?.choir || !!split?.remake
  const labels = $('choirMode').hidden
    ? ['Voz isolada', 'Instrumentos', 'Voz + instrumentos', 'Sem voz']
    : [
        'Principal isolada',
        'Principal em instrumentos',
        'Principal + instrumentos',
        'Sem voz principal',
      ]
  for (const option of $('voiceMode').options)
    option.textContent = labels[option.index]
  $('choirMode').disabled = busy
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
      ? 'Só voz (51 MB) ou faixas com identificação de instrumentos e vozes de apoio (110 MB). O áudio fica no aparelho.'
      : split.weak
        ? 'Voz pouco definida. Pode haver instrumentos nesta faixa.'
        : !notes
          ? 'Sem notas estáveis. Ouça o áudio separado.'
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
function separateVoice(detailed = false) {
  if (splitting) {
    worker.terminate()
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
    sourceRows($('sourceRows'))
    arrangeNow()
    return
  }
  busy = splitting = true
  enable()
  const status = (text) => {
    $('status').textContent = text
    $('voiceInfo').textContent = text
  }
  status('Carregando separador…')
  const task = (worker = new Worker('./worker.js?v=240', { type: 'module' }))
  const finish = (msg) => {
    if (worker !== task) return
    task.terminate()
    worker = null
    splitting = busy = false
    $('status').textContent = ''
    if (msg?.result && (msg.stems || msg.result.voice.peak > 0.00015)) {
      const audio = msg.stems?.vocals || msg.audio
      const buffer = ctx.createBuffer(1, audio.length, msg.rate)
      buffer.copyToChannel(audio, 0)
      const weak = msg.strength < 0.065
      split = { initial: data, buffer, weak, stems: msg.stems }
      msg.result.energy = data.energy
      msg.result.bpm ??= data.bpm
      data = msg.result
      $('choirMode').value = 'notes'
      if (msg.stems) {
        const n = Object.keys(data.families || {}).length
        $('sourceSummary').textContent =
          (msg.stems.choir
            ? 'Voz principal e apoio estimados. '
            : 'Sem apoio vocal distinto. ') +
          (n
            ? n +
              (n === 1
                ? ' família instrumental estimada.'
                : ' famílias instrumentais estimadas.')
            : 'Sem timbre adicional claro.') +
          ' Vozes em uníssono podem permanecer juntas.'
      }
      sourceRows($('sourceRows'), split.stems, msg.rate, (id, fraction) => {
        if (fraction != null) {
          position = fraction * file.duration
          paint()
        }
        if (fraction == null && listening === id) pause()
        else play(id)
      })
      paint()
      if (pressed('auto') && data.bpm) $('bpm').value = data.bpm
      const notes = arrange(data, { ...opts(), voiceMode: 'notes' }).some(
        (e) => e.part === 'voice' && !e.audioOnly,
      )
      $('voiceMode').value = weak ? 'off' : notes ? 'notes' : 'raw'
    } else if (msg?.result) {
      toast(
        'Não encontrei voz suficiente para separar. Mantive a análise anterior.',
      )
    } else {
      toast(
        'Falha na separação. Confira a conexão ou tente um trecho menor. A análise anterior foi mantida.',
      )
      console.warn(msg?.error)
    }
    arrangeNow()
  }
  task.onerror = () => finish()
  task.onmessageerror = () => finish()
  task.onmessage = ({ data: msg }) => {
    if (msg.status) status(msg.status)
    else finish(msg)
  }
  const x = file.getChannelData(0).slice()
  const right =
    file.numberOfChannels > 1 ? file.getChannelData(1).slice() : null
  task.postMessage(
    { x, right, sr: file.sampleRate, mode: detailed ? 'tracks' : 'separate' },
    right ? [x.buffer, right.buffer] : [x.buffer],
  )
}
function guidance() {
  const mode = opts().mode
  let hint = ''
  if (creation) {
    const { mood, seconds, scene } = creation.plan
    const o = opts()
    hint =
      moods[mood][0] +
      ' · ' +
      names[o.key] +
      (o.scale === 'minor' ? ' menor' : ' maior') +
      ' · ' +
      o.bpm +
      ' BPM · Versão ' +
      (variation + 1)
    $('genInfo').textContent =
      (mood === 'chip'
        ? '8-bit · ' + (scenes[scene]?.[0] ?? 'Livre')
        : creation.plan.blend
          ? 'Livre'
          : moods[mood][0]) +
      ' · ' +
      fmt(seconds) +
      ' · ' +
      o.bpm +
      ' BPM' +
      ' · Outra versão mantém o tema. Gere novamente para criar outra música.'
  } else if (composing()) {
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
  resetKalimba()
  preset = index
  const [, , patches, fx] = presets[index]
  solo = false
  chosen = new Set(Object.keys(patches))
  for (const l of instruments) {
    l.fixed = false
    l.tunedBody = false
    l.index = patches[l.id] ?? l.defaultIndex
    $(l.id).parentNode.querySelector('select').value = 'auto'
  }
  presets.forEach((_, i) => press('preset' + i, i === index))
  $('fx').value = fx
  press('harmony', false)
  resetMix()
  if (composing() && data && !live) {
    selectArrangement()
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
async function prepareGroups(groups, score, allowed) {
  await Promise.all(
    Object.entries(groups).map(async ([role, list]) => {
      groups[role] = await Promise.all(
        list.map(async (l) => {
          if (!allowed.has(l.id)) throw Error('Instrumento fora da seleção.')
          function load(spec) {
            if (
              spec.key.match(/^[a-z]+/)?.[0] !== l.id ||
              (naturalBody(l) && !bodyTake(spec.info[0]))
            )
              throw Error('Timbre inesperado em ' + l.name + '.')
            return loadSample(ctx, spec.key, spec.info)
          }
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
          const layer = { ...l, sample, color, alternate, strum }
          if (l.id !== 'kal') return layer
          return prepareKalimba(
            layer,
            score.filter((e) => (e.track || e.part) === role),
            load,
          )
        }),
      )
    }),
  )
  return groups
}
async function bandLayers(arrangement = events) {
  if (!arrangement.some((e) => e.part)) return layers(arrangement)
  const groups = await prepareGroups(
    routing(selection(), arrangement),
    arrangement,
    chosen,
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
  const support = events.find((e) => e.choir)
  if (
    support?.gain &&
    split?.stems?.choir &&
    ['raw', 'both'].includes($('choirMode').value)
  ) {
    if (!split.choir) {
      split.choir = ctx.createBuffer(1, split.stems.choir.length, 22050)
      split.choir.copyToChannel(split.stems.choir, 0)
    }
    groups.choir = { file: split.choir, gain: 0.85 * support.gain }
  }
  return groups
}
function updateRegionNotice() {
  const ids = new Set(
    ranges.rows.flatMap((r) => Object.values(r.routes).flat()),
  )
  const extra = instruments.filter((l) => ids.has(l.id) && !chosen.has(l.id))
  $('regionNotice').hidden = !extra.length
  $('regionNames').textContent =
    'Usar também ' +
    extra.map((l) => l.name).join(' e ') +
    ' nos trechos salvos'
}
async function performanceParts() {
  const regions = $('useRegionSounds').checked
    ? ranges.rows
    : selectedRegions(ranges.rows, chosen)
  const singing =
    creation &&
    (await singer.prepare(ctx, events, opts().bpm, songDuration, creation.form))
  if (singing?.solo) return { score: [], layers: { singing } }
  const arrangement = accompany(events, singing)
  const { score, groups } = compileRegions(arrangement, regions)
  const global = bandLayers(arrangement)
  const local = {}
  const localIds = new Set()
  if (groups.size) {
    const all = selection(true)
    for (const [track, { key, ids, events: line }] of groups) {
      const players = ids
        .map((id) => all.find((l) => l.id === id))
        .filter(Boolean)
      if (!players.length) continue
      for (const l of players) localIds.add(l.id)
      const result = conduct(players, line, { [key]: ids }, true)
      if (result[key]) local[track] = result[key]
    }
  }
  const [layers, patches] = await Promise.all([
    global,
    prepareGroups(local, score, localIds),
  ])
  Object.assign(layers, patches)
  if (singing) {
    layers.singing = singing
    delete layers.vocal
  }
  for (const [field, key] of [
    ['vocal', isSong() ? 'melody' : 'voice'],
    ['choir', 'support'],
  ]) {
    if (layers[field])
      layers[field].mutes = regions.filter((r) => r.routes[key])
  }
  return { score, layers }
}
async function monitorLayers() {
  const list = await layers()
  if (!isSong()) return list
  const tonal = list.filter((l) => !l.hit)
  return [tonal.find((l) => l.id === 'ota') || tonal[0] || list[0]]
}
async function layers(score) {
  return Promise.all(
    selection().map(async (l) => {
      const i = l.index,
        harmony = pressed('harmony') ? opts() : null
      return prepareKalimba(
        {
          ...l,
          harmony,
          sample: await loadSample(ctx, l.id + i, catalog[l.id][i]),
        },
        score,
        (spec) => loadSample(ctx, spec.key, spec.info),
      )
    }),
  )
}
function drawSelection() {
  previewTempo()
  if (preset === null) presets.forEach((_, i) => press('preset' + i, false))
  $('genSelection').textContent = instruments
    .filter((l) => chosen.has(l.id))
    .map((l) => l.name)
    .join(' · ')
  $('kalSettings').hidden = !chosen.has('kal') || pressed('auto')
  $('nesSettings').hidden = !chosen.has('nes')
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
  const hint =
    preset !== null
      ? combine
        ? 'Toque no primeiro instrumento para iniciar uma nova combinação.'
        : 'Toque em um instrumento para usá-lo sozinho ou escolha Combinar.'
      : combine
        ? 'Toque para adicionar ou remover instrumentos.'
        : 'O Aprendiz escolhe os timbres de cada parte.'
  $('wholeHint').textContent =
    chosen.size === 1 && chosen.has('body')
      ? 'HandMusic segue o ritmo das faixas com percussão corporal. Para tocar notas, escolha Batidas afinadas no Manual.'
      : $('active').textContent + ' · ' + hint
}
function resetKalimba() {
  $('kalModel').value = ''
  $('kalStroke').value = ''
}
async function previewNes(index) {
  if (busy || live) return
  pause()
  const token = previewRevision
  try {
    await init()
    const sample = await loadSample(ctx, 'nes' + index, nesBank[index])
    if (token !== previewRevision || live || busy || player) return
    const nes = instruments.find((l) => l.id === 'nes').nes
    const bus = (previewBus = rack(ctx, output, 'clean'))
    const layer = { id: 'nes', sample, nes: { ...nes, muted: [] } }
    const start = ctx.currentTime + 0.025
    trigger(
      bus,
      [layer],
      {
        m: index === 2 ? 45 : 64,
        v: 0.67,
        kind: index === 3 ? 'snare' : index === 4 ? 'kick' : null,
      },
      start,
      0.55,
    )
    if (index === 3)
      trigger(bus, [layer], { m: 60, v: 0.48, kind: 'hat' }, start + 0.27, 0.09)
    setTimeout(
      () => {
        if (previewBus === bus) stopPreview()
      },
      index === 4 ? 8800 : 960,
    )
  } catch (e) {
    fail(e)
  }
}
function buildCards() {
  instruments.find((l) => l.id === 'nes').nes = buildNesPanel(
    () => changeSound(null, true),
    previewNes,
    toast,
  )
  for (const [id, m] of Object.entries(models)) {
    const suffix = m.source === 'Virtual' ? ' · virtual' : ''
    $('kalModel').add(new Option(m.name + suffix, id))
  }
  for (const [id, name] of Object.entries(strokes))
    $('kalStroke').add(new Option(name, id))
  $('kalModel').onchange = $('kalStroke').onchange = () => {
    preset = null
    changeSound(instruments.find((l) => l.id === 'kal'))
  }
  for (const l of instruments) {
    const { id, name, index } = l
    const card = document.createElement('div')
    card.className = 'card'
    card.innerHTML = `<button id="${id}">${art(id)}${name}<span class="check">${icon('check', 14)}</span></button><select aria-label="Timbre de ${name}"></select>`
    $('cards').append(card)
    const select = card.querySelector('select')
    l.defaultIndex = index
    select.add(
      new Option(
        id === 'body'
          ? 'Automático · percussão corporal'
          : 'Automático · instrumento completo',
        'auto',
      ),
    )
    if (id === 'body')
      select.add(new Option('Batidas afinadas · melodia e baixo', 'tuned'))
    if (id === 'nes') select.ariaLabel = 'Canal principal do NES'
    catalog[id].forEach(([n, , hit], i) => {
      if (id !== 'nes' || !hit)
        select.add(new Option(id === 'nes' ? 'Principal · ' + n : n, i))
    })
    select.value = 'auto'
    select.onchange = () => {
      l.tunedBody = id === 'body' && select.value === 'tuned'
      l.fixed = select.value !== 'auto' && !l.tunedBody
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
let previewBus,
  previewRevision = 0
function stopPreview() {
  previewRevision++
  previewBus?.stop()
  previewBus = null
}
function selectArrangement() {
  stopPreview()
  $('useRegionSounds').checked = false
  if (!live && events.length && (pressed('original') || listening))
    compare(false, false)
}
async function changeSound(preview, parametersOnly = false) {
  if (parametersOnly) {
    stopPreview()
    if (!live && (pressed('original') || listening)) compare(false, false)
  } else selectArrangement()
  drawSelection()
  if (!live && data && chipArrangement !== useBrokenChords()) {
    arrangeNow()
    return
  }
  guidance()
  updateMixer()
  if (live) return refreshLive()
  if ((player || pending) && !pressed('original')) return replay()
  if (preview && !player && !busy) {
    const token = previewRevision
    try {
      await init()
      const [layer] = (await layers()).filter((l) => l.id === preview.id)
      if (!layer || live || player || busy || token !== previewRevision) return
      const bus = (previewBus = rack(ctx, output, opts().fx))
      trigger(bus, [layer], { m: 60, v: 0.7 }, ctx.currentTime, 0.38)
      setTimeout(() => {
        if (previewBus === bus) stopPreview()
      }, 1200)
    } catch (e) {
      fail(e)
    }
  }
}
function enable() {
  voiceControls()
  const capturing = !!live
  const locked = busy || capturing
  singer.lock(locked)
  $('profileToggle').disabled = locked
  $('measureVoice').disabled = busy || (capturing && live.kind !== 'measure')
  $('measureVoice').lastElementChild.textContent =
    live?.kind === 'measure' ? 'Cancelar' : 'Medir minha voz'
  $('forgetVoice').disabled = locked || center == null
  $('relativePitch').disabled = locked || !!creation
  document.body.classList.toggle('capturing', capturing)
  $('demo').hidden = !!creation || capturing || !demo
  $('studio').setAttribute('aria-busy', String(busy || pending))
  $('editTracks').disabled = busy
  ranges.lock(locked)
  $('useRegionSounds').disabled = locked
  for (const el of document.querySelectorAll(
    '#nesSettings button,#nesSettings input,#nesSettings select',
  )) {
    el.disabled = busy || (capturing && !!el.closest('#nesChannels button'))
  }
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
  for (const button of document.querySelectorAll(
    '#generator button,#generator select,#generator input,#create',
  ))
    button.disabled = locked
  $('original').disabled = locked || !!creation
  $('original').parentElement.hidden = !!creation
  $('detect').disabled = locked || !!creation
  for (const option of $('scale').options)
    if (['pent', 'chrom'].includes(option.value)) option.disabled = !!creation
  $('songTools').hidden = !composing() || !events.length || capturing
  $('withVoice').parentElement.hidden = !isSong()
  $('vary').disabled = locked
  $('withVoice').disabled = locked
  $('harmony').disabled =
    !!creation || isSong() || opts().mode === 'mix' || opts().mode === 'dynamic'
  for (const el of document.querySelectorAll(
    '#presets button,#auto,#manual,#cards button,#cards select,#kalSettings select,#solo,#all,#single,#combine,#pickInstruments,#pickStyles',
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
  $('record').disabled =
    busy || (capturing && ['calibrate', 'measure'].includes(live.kind))
  $('monitor').disabled = busy || (capturing && live.kind !== 'monitor')
  const recording = live?.kind === 'record'
  $('record').classList.toggle('recording', recording)
  $('record').querySelector('span').textContent =
    live?.kind === 'record'
      ? isSong()
        ? 'Gerar música'
        : 'Parar'
      : isSong()
        ? 'Cantar e gerar'
        : 'Gravar'
  $('record').querySelector('small').textContent = recording
    ? 'Toque para terminar a gravação'
    : 'Grave com o microfone'
  $('record').querySelector('i').innerHTML = icon(recording ? 'stop' : 'arrow')
  $('monitor').lastElementChild.textContent =
    live?.kind === 'monitor' ? 'Encerrar teste' : 'Testar ao vivo'
  $('monitor').classList.toggle('on', live?.kind === 'monitor')
  setIcon('play', player ? 'pause' : 'play')
  $('play').setAttribute('aria-label', player ? 'Pausar' : 'Reproduzir')
  $('play').classList.toggle('pending', pending)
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
  if (creation) {
    bars = Array(n).fill(0)
    for (const e of events) {
      const start = Math.floor((e.t * n) / duration()),
        end = Math.ceil(((e.t + e.d) * n) / duration())
      for (let i = start; i < Math.min(n, end); i++) {
        bars[i] += e.v ** 2 * (e.kind ? 1.2 : i === start ? 1 : 0.45)
        max = Math.max(max, bars[i])
      }
    }
  } else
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
  drawRuler(duration(), wave.clientWidth)
  $('total').textContent = fmt(duration())
  $('seek').setAttribute(
    'aria-valuetext',
    fmt(position) + ' de ' + fmt(duration()),
  )
  paint()
}
function drawRuler(length, width) {
  // Keep ticks on whole seconds and leave enough room for the final time.
  const gap = Math.max(0.01, length / Math.max(2, Math.min(12, width / 62)))
  const step =
    [0.1, 0.2, 0.5, 1, 2, 3, 5, 10, 15, 20, 30, 60, 90, 120, 180, 300].find(
      (s) => s >= gap,
    ) || length
  $('ruler').replaceChildren()
  const mark = (seconds) => {
    const span = document.createElement('span')
    span.textContent =
      step < 1 ? seconds.toFixed(1).replace('.', ',') + ' s' : fmt(seconds)
    span.style.left = (100 * seconds) / length + '%'
    $('ruler').append(span)
  }
  if (!length) return
  mark(0)
  for (let i = 1; i * step <= length - gap; i++) mark(i * step)
  mark(length)
}
function paint() {
  singer.paint(live || pressed('original') || listening ? -1 : position)
  if (!file) return
  if (creation)
    $('track').textContent =
      'Criação · ' +
      (creation.sections.findLast((s) => s.t <= position)?.section || 'Tema')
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
  $('progress').style.transform = 'scaleX(' + (live ? 0 : pct) + ')'
  if (!live && !$('tracks').hidden)
    $('tracks').style.setProperty(
      '--playhead',
      ((100 * position) / (songDuration || file.duration)).toFixed(3) + '%',
    )
  if (split?.stems && !split.remake && !live) {
    $('sourceRows').style.setProperty('--progress', pct * 100 + '%')
    $('sourceTime').textContent = fmt(position)
    for (const seek of $('sourceRows').querySelectorAll('input')) {
      if (!seek.matches(':active')) seek.value = pct * 10000
    }
  }
  const time = fmt(live ? live.samples / ctx.sampleRate : position)
  if ($('time').textContent !== time) {
    $('time').textContent = time
    $('seek').setAttribute(
      'aria-valuetext',
      time + ' de ' + $('total').textContent,
    )
  }
}
function redraw() {
  if (!player) return
  position = player.position
    ? player.position(ctx.currentTime)
    : clamp(ctx.currentTime - player.zero, 0, duration())
  paint()
  if (!player.position && position === duration()) {
    pause()
    position = 0
    paint()
    return
  }
  drawId = requestAnimationFrame(redraw)
}
function pause() {
  singer?.cancel()
  stopPreview()
  revision++
  listening = null
  cancelAnimationFrame(drawId)
  if (player) {
    player.stop()
    player = null
  }
  pending = false
  enable()
}
async function play(source = null) {
  if (busy || live || !file) return
  pause()
  const code = revision
  pending = true
  enable()
  try {
    await init()
    if (code !== revision) return
    let original = pressed('original') ? file : null
    if (source && split?.stems) {
      const x = split.stems[source]
      original = ctx.createBuffer(1, x.length, split.buffer.sampleRate)
      original.copyToChannel(x, 0)
      listening = source
    }
    const { score, layers: parts } = original
      ? { score: events, layers: [] }
      : await performanceParts()
    if (code !== revision) return
    if (position >= duration() - 0.01) position = 0
    player = ranges.active
      ? repeatSequence(
          ctx,
          output,
          score,
          parts,
          opts().fx,
          position,
          original,
          ranges.bounds(),
        )
      : sequence(ctx, output, score, parts, opts().fx, position, original)
    redraw()
  } catch (e) {
    if (code === revision && !e.canceled) fail(e)
  } finally {
    if (code === revision) {
      pending = false
      enable()
    }
  }
}
function replay() {
  if (player || pending) play(listening)
}
function compare(original, restart = true) {
  listening = null
  press('original', original)
  press('mix', !original)
  if (file && songDuration) {
    position = Math.min(position, duration())
    overview()
  }
  enable()
  if (restart) replay()
}
let chipArrangement = false
function useBrokenChords() {
  return (
    !creation &&
    opts().fx === 'chip' &&
    (composing() || (opts().mode === 'mix' && opts().review === 'production'))
  )
}
function arrangeNow() {
  if (!data || live || worker) return
  const extended = songDuration
  if (composing()) {
    const song = creation
      ? composeIdea(creation.plan, opts(), variation)
      : composeSong(split?.remake ? data.voice : data, opts(), variation)
    events = song.events
    if (creation) {
      creation.sections = song.sections
      creation.form = song.form
    }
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
    if (split.stems?.choir && !split.remake) {
      const found = events.some((e) => e.part === 'support' && !e.audioOnly)
      for (const option of $('choirMode').options)
        option.disabled = !found && ['both', 'notes'].includes(option.value)
      if (!found && $('choirMode').selectedOptions[0].disabled)
        $('choirMode').value = 'raw'
    }
    if (
      !events.some((e) => e.part === 'voice' && !e.audioOnly) &&
      ['notes', 'both'].includes(mode)
    )
      $('voiceMode').value = 'raw'
    for (const e of events)
      if (e.part === 'voice') {
        e.principal = !!split.stems
        e.off = mode === 'off'
        e.raw = e.off || $('voiceMode').value === 'raw'
      } else if (e.part === 'support' && split.stems?.choir && !split.remake) {
        e.choir = true
        e.off = $('choirMode').value === 'off'
        e.raw = e.off || $('choirMode').value === 'raw'
      }
  }
  if (opts().mode === 'mix' && !split?.remake) {
    const count = events.length
    events = revise(events, opts().bpm, $('review').value)
    if (opts().review === 'production')
      events = followSource(
        events,
        data.energy,
        data.levels,
        opts().voiceMode !== 'off',
      )
    const removed = count - events.length
    const chordCount = events.filter((e) => e.part === 'chords').length
    const hasSupport = events.some((e) => e.part === 'support')
    const shaped = events.filter(
      (e) => e.shape?.length && !e.raw && !e.off,
    ).length
    const detail = shaped
      ? shaped +
        (shaped === 1 ? ' nota com expressão. ' : ' notas com expressão. ')
      : ''
    const harmony = !chordCount
      ? 'Sem acordes claros.'
      : chordCount +
        (chordCount === 1 ? ' acorde estimado.' : ' acordes estimados.')
    $('audit').textContent =
      $('review').value === 'off'
        ? 'Transcrição sem revisão.'
        : (hasSupport
            ? data.choir
              ? 'Vozes de apoio estimadas. '
              : '2ª melodia estimada. '
            : '') +
          detail +
          harmony +
          ' ' +
          (removed
            ? removed +
              (removed === 1 ? ' ataque filtrado.' : ' ataques filtrados.')
            : 'O Aprendiz ajustou o acompanhamento.')
  }
  if (
    (composing() && !creation?.plan.scene) ||
    (opts().mode === 'mix' && opts().review === 'production')
  ) {
    const echoes =
      !composing() && data.isolated
        ? textureEvents(events, data.levels)
        : responses(events, opts().bpm)
    if (echoes.length) events = events.concat(echoes).sort((a, b) => a.t - b.t)
  }
  chipArrangement = useBrokenChords()
  if (chipArrangement) events = chipBacking(events, opts().bpm)
  guidance()
  updateMixer()
  $('status').textContent = events.length ? '' : 'Sem notas · troque a entrada'
  if (!events.length) compare(true)
  enable()
  if (!pressed('original')) replay()
}
function analyze(autoplay = false, keepRegions = false) {
  pause()
  busy = true
  position = 0
  data = null
  split = null
  sourceRows($('sourceRows'))
  songDuration = 0
  if (!keepRegions) {
    ranges.reset()
    $('useRegionSounds').checked = false
  }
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
  worker = new Worker('./worker.js?v=240', { type: 'module' })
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
    if (micRecording && usesRegister(opts().mode)) {
      data.rawFrames = data.frames
      data.estimatedCenter = estimateReference(data.frames)
      adjustRecording(true)
    }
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
    if (!$('generator').hidden) generatorPanel(false)
    singer.reset()
    file = decoded
    demo = false
    micRecording = false
    title = f.name
    $('mode').value = 'mix'
    if (pressed('auto')) {
      showChoices(true)
      $('grid').value = 90
      slider($('grid'))
    }
    $('scale').value = 'chrom'
    analyze()
    if ($('studio').getBoundingClientRect().top < 0) jumpTo('studio')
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
    const arranged = orig ? null : await performanceParts()
    const b = creation
      ? await renderIdea(
          arranged.score,
          arranged.layers,
          opts().fx,
          duration(),
          (p) => {
            $('status').textContent = 'Gerando WAV · ' + p + '%'
          },
        )
      : orig
        ? file
        : await render(
            arranged.score,
            arranged.layers,
            opts().fx,
            duration(),
            (percent) => {
              $('status').textContent = 'Gerando WAV… ' + percent + '%'
            },
          )
    const a = document.createElement('a')
    a.href = URL.createObjectURL(creation ? b : wav(b, !orig))
    a.download =
      'mouth-percution-' +
      (creation
        ? 'criacao-' + creation.plan.seed.toString(36)
        : orig
          ? 'original'
          : 'arranjo') +
      '.wav'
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
  if (!mic || ['calibrate', 'measure'].includes(mic.kind)) return
  mic.voice?.stop()
  mic.voice = null
  mic.bus.stop()
  mic.parts = []
  try {
    const parts = await monitorLayers()
    if (live !== mic || token !== revision) return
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
  const measuring = mic.kind === 'measure'
  const raw =
    accept && (measuring || !beat)
      ? voiceNote(win, rate, level, measuring ? 'voice' : o.mode)
      : null
  if (measuring) {
    mic.reference.feed(raw)
    const seconds = Math.ceil(4 - t)
    if (mic.countdown !== seconds) {
      mic.countdown = seconds
      showReference('Fale normalmente · ' + seconds + ' s')
    }
    if (t >= 4) {
      const value = mic.reference.estimate(60)
      finish()
      if (value == null) {
        showReference(
          'Não consegui medir. Fale perto do microfone por mais tempo e tente de novo.',
        )
        return
      }
      $('relativePitch').checked = true
      storeReference(value)
      adjustRecording()
    }
    return
  }
  const relative =
    $('relativePitch').checked && (usesRegister(o.mode) || o.mode === 'mix')
  if (relative && center == null) {
    mic.reference.feed(raw)
    mic.firstCenter ??= mic.reference.estimate(2)
    center = mic.reference.estimate(40)
    if (center != null) showReference()
  }
  const shift = relative ? registerShift(center ?? mic.firstCenter) : 0
  const m = relativeNote(raw, shift)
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
    if (note != null && raw != null)
      $('note').textContent = Math.round(hz(raw)) + ' Hz → ' + label(note)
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
  if (kind === 'record' || kind === 'monitor') singer.reset()
  if (!$('generator').hidden && ['record', 'monitor'].includes(kind))
    generatorPanel(false)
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
    const parts = ['calibrate', 'measure'].includes(kind)
      ? []
      : await monitorLayers()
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
      reference: new VoiceReference(),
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
      kind === 'measure'
        ? 'Medindo sua voz'
        : kind === 'calibrate'
          ? 'Calibrando…'
          : kind === 'record'
            ? 'Gravando'
            : 'Ao vivo'
    $('count').textContent = ''
    $('status').textContent =
      kind === 'measure'
        ? 'Fale no seu tom habitual'
        : kind === 'calibrate'
          ? 'Silêncio por 2 s'
          : 'Use fones'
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
  if (mic.kind === 'measure') showReference()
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
    demo = false
    micRecording = true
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
function jumpTo(id) {
  const target = $(id)
  if (!target.matches('button')) target.tabIndex = -1
  target.focus({ preventScroll: true })
  target.scrollIntoView({ block: 'start' })
}
function studioNavigation() {
  for (const el of document.querySelectorAll('[data-art]'))
    el.innerHTML = actionArt(el.dataset.art)
  $('editSounds').onclick = $('goSounds').onclick = () => jumpTo('sounds')
  $('toGenerator').onclick = () => jumpTo('generator')
  $('toTracks').onclick = () => jumpTo('mixer')
  $('editTracks').onclick = () => {
    automatic(false)
    jumpTo('mixer')
  }
  const transport = $('transport')
  new IntersectionObserver(
    ([entry]) => {
      transport.classList.toggle('docked', entry.boundingClientRect.top <= 1)
    },
    { rootMargin: '-1px 0px 0px', threshold: 1 },
  ).observe(transport)
  $('toWave').onclick = () => jumpTo(live ? 'record' : 'studio')
  $('loop').addEventListener('click', () => {
    if (ranges.active && transport.classList.contains('docked'))
      jumpTo('studio')
  })
  const hover = $('hoverTime')
  $('scope').addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse' || $('seek').disabled) return
    const rect = $('scope').getBoundingClientRect()
    const fraction = clamp((e.clientX - rect.left) / rect.width, 0, 1)
    hover.textContent = fmt(fraction * duration())
    hover.style.left = clamp(e.clientX - rect.left, 26, rect.width - 26) + 'px'
    hover.hidden = false
  })
  $('scope').onpointerleave = () => (hover.hidden = true)
  document.addEventListener('keydown', (e) => {
    if (
      e.defaultPrevented ||
      e.altKey ||
      e.ctrlKey ||
      e.metaKey ||
      e.shiftKey ||
      document.querySelector('dialog[open]') ||
      e.target.closest('input, select, textarea, [contenteditable], summary, a')
    )
      return
    if (e.key === ' ' && !e.target.closest('button')) {
      e.preventDefault()
      if (!e.repeat) $('play').click()
    } else if (
      ['ArrowLeft', 'ArrowRight'].includes(e.key) &&
      !$('seek').disabled
    ) {
      e.preventDefault()
      const [a, b] = ranges.active ? ranges.bounds() : [0, duration()]
      position = clamp(position + (e.key === 'ArrowLeft' ? -5 : 5), a, b)
      paint()
      replay()
    }
  })
}
function bind() {
  singer = singerPanel({
    pause,
    create: generate,
    notice: toast,
    track: () => ({
      creating: !$('generator').hidden,
      generated: !!creation && creation.plan.seconds === +$('genSeconds').value,
      planned:
        !$('generator').hidden &&
        (!creation || creation.plan.seconds !== +$('genSeconds').value),
      seconds: +$('genSeconds').value,
      bpm: creation?.plan.bpm || +$('genBpm').value || 100,
      playing: !!player,
    }),
    play: (keep) => {
      if (!keep) position = 0
      compare(false, false)
      play()
    },
  })
  ranges = rangePanel({
    duration,
    read: () => position,
    seek: (t) => {
      position = t
      paint()
    },
    refresh: (applied, routes) => {
      if (applied) {
        if (
          routes &&
          Object.values(routes)
            .flat()
            .some((id) => !chosen.has(id))
        )
          $('useRegionSounds').checked = true
        updateRegionNotice()
      }
      if (applied && (listening || pressed('original'))) compare(false)
      else replay()
    },
    listen: () => play(listening),
    library: () => selection(true),
    score: () => events,
    notify: toast,
  })
  studioNavigation()
  $('useRegionSounds').onchange = () => {
    if (listening || pressed('original')) compare(false)
    else replay()
  }
  for (const [id, [label]] of Object.entries(scenes))
    $('chipStyle').add(new Option(label, id))
  $('chipStyle').onchange = previewTempo
  $('create').onclick = () => {
    // Opening the composer again should never discard a generated song.
    if (!creation) generatorPanel($('generator').hidden)
    if (
      !$('generator').hidden &&
      (creation || $('generate').getBoundingClientRect().bottom > innerHeight)
    )
      jumpTo('generator')
  }
  $('returnTrack').onclick = () => generatorPanel(false)
  $('generate').onclick = generate
  $('genStyle').onchange = previewTempo
  $('genAuto').onclick = () =>
    adjustTempo(pressed('genAuto') ? $('genBpm').value : '')
  // A user can deliberately pin the suggested tempo. When the number ends up
  // unchanged there is no native change event, even after retyping it.
  const tempo = $('genBpm')
  let tempoEdited = false
  tempo.oninput = () => {
    tempoEdited = true
  }
  tempo.onblur = () => {
    if (tempoEdited) adjustTempo(tempo.value)
    tempoEdited = false
  }
  tempo.onkeydown = (e) => {
    if (e.key === 'Enter') {
      tempoEdited = true
      tempo.blur()
    }
  }
  $('genSpeed').oninput = () => {
    press('genAuto', false)
    showTempo(+$('genSpeed').value)
  }
  $('genSpeed').onchange = () => adjustTempo($('genSpeed').value)
  $('genSeconds').oninput = lengthChanged
  for (const button of $('durations').children)
    button.onclick = () => {
      $('genSeconds').value = button.dataset.seconds
      lengthChanged()
    }
  lengthChanged()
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
  $('separate').onclick = () => separateVoice()
  $('separateAll').onclick = () => separateVoice(true)
  $('choirMode').onchange = $('voiceMode').onchange = () => {
    if (pressed('original')) compare(false)
    arrangeNow()
  }
  $('vary').onclick = () => {
    variation = creation ? variation + 1 : (variation + 1) % 3
    pause()
    compare(false)
    arrangeNow()
    position = Math.max(0, (events[0]?.t || 0) - 0.15)
    play()
  }
  $('withVoice').onchange = () => {
    if (data?.rawFrames && isSong()) adjustRecording()
    else if (pressed('original')) compare(false)
    else replay()
  }
  $('help').onclick = () => $('tips').showModal()
  $('import').onclick = () => $('file').click()
  $('file').onchange = () => {
    importFile($('file').files[0])
    $('file').value = ''
  }
  document.ondragover = (e) => {
    e.preventDefault()
    if (
      e.dataTransfer.types.includes('Files') &&
      !busy &&
      !live &&
      !document.querySelector('dialog[open]')
    )
      $('dropHint').hidden = false
  }
  document.ondragleave = (e) => {
    if (!e.relatedTarget) $('dropHint').hidden = true
  }
  document.ondragend = () => ($('dropHint').hidden = true)
  document.ondrop = (e) => {
    e.preventDefault()
    $('dropHint').hidden = true
    if (document.querySelector('dialog[open]')) return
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
  try {
    const stored = Number(localStorage.getItem(registerKey))
    if (speakingPitch(stored)) {
      center = stored
      measured = true
    }
  } catch {
    /* Register estimation still works without storage. */
  }
  showReference()
  $('profileToggle').onclick = () => {
    $('voiceSetup').hidden = !$('voiceSetup').hidden
    $('profileToggle').setAttribute(
      'aria-expanded',
      String(!$('voiceSetup').hidden),
    )
    showReference()
  }
  $('relativePitch').onchange = () => {
    showReference()
    adjustRecording()
  }
  $('forgetVoice').onclick = () => {
    storeReference(null)
    adjustRecording()
  }
  $('measureVoice').onclick = () =>
    live?.kind === 'measure' ? finish() : start('measure')
  $('calibrate').onclick = () => start('calibrate')
  $('save').onclick = save
  $('play').onclick = () => (player ? pause() : play())
  $('restart').onclick = () => {
    position = ranges.active ? ranges.bounds()[0] : 0
    paint()
    replay()
  }
  $('seek').oninput = () => {
    position = (duration() * $('seek').value) / 1000
    paint()
    replay()
  }
  $('original').onclick = () => compare(true)
  $('mix').onclick = () => compare(false)
  for (const id of ['grid', 'tune', 'scale', 'key', 'bpm', 'fx'])
    $(id).onchange = () => {
      if (id === 'bpm' && creation) return adjustTempo($('bpm').value)
      $('bpm').value = opts().bpm
      if (live) {
        if (['fx', 'scale', 'key'].includes(id)) refreshLive()
        return
      }
      arrangeNow()
    }
  $('mode').onchange = () => {
    if (creation) {
      const next = $('mode').value
      generatorPanel(false)
      if (next === $('mode').value) return
      $('mode').value = next
    }
    if (!isSong() && songDuration) {
      $('grid').value = 25
      slider($('grid'))
    }
    if (opts().mode === 'mix') $('scale').value = 'chrom'
    guidance()
    if (file) analyze(false, true)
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
    resetKalimba()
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
// Old links can still open a style. Only the user's next click composes
// the music, using fresh randomness even after reloading the same URL.
function openStyle() {
  const params = new URLSearchParams(location.search)
  const name = params.get('estilo') ?? params.get('exemplo')
  const names = {
    suave: 'soft',
    plataforma: 'platform',
    corrida: 'rush',
    aventura: 'quest',
    batalha: 'boss',
    funk: 'neon',
    espacial: 'orbit',
    handpan: 'handpan',
    pop: 'pop',
    balanco: 'brisa',
    ambiente: 'space',
    eletronica: 'dance',
    livre: 'auto',
  }
  if (!Object.hasOwn(names, name)) return
  const scene = names[name]
  const chip = Object.hasOwn(scenes, scene)
  if (chip) choosePreset(1)
  else if (scene === 'handpan') {
    pickFamilies(['pan'])
    showChoices(true)
  }
  $('genStyle').value = chip ? 'chip' : scene
  if (chip) $('chipStyle').value = scene
  generatorPanel(true)
}
async function boot() {
  busy = true
  bind()
  enable()
  catalog = await (await fetch('./catalog.json?v=210')).json()
  catalog.nes = nesBank
  buildCards()
  showChoices(false)
  buildPresets(instruments, choosePreset)
  choosePreset(0)
  $('catalogInfo').textContent =
    instruments.length +
    ' instrumentos · ' +
    (Object.values(catalog).flat().length - nesBank.length).toLocaleString(
      'pt-BR',
    ) +
    ' sons + NES'
  file = exercise()
  title = 'Exercício de afinação'
  openStyle()
  analyze()
}
boot().catch(fail)

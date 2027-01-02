import { gestures } from './otamatone.js'
import { mappedNotes, strokeFor, strokes } from './kalimba.js'
import models from './kalimba-maps.js'
import { render } from './audio.js'
import { label } from './dsp.js'
import { parts, kitParts } from './routes.js'
import { naturalBody } from './orchestra.js'
import { families, familyIds } from './families.js'

const $ = (id) => document.getElementById(id)
const roles = [...parts, ...kitParts]
export const sounds = {
  ...Object.fromEntries(
    Object.entries(families).map(([id, [name, tip]]) => [
      id,
      [name, tip + ' A identificação é aproximada.'],
    ]),
  ),
  effects: [
    'Eco de frase',
    'O Aprendiz repete discretamente a última nota em uma pausa. É uma resposta criada para o arranjo.',
  ],
  voice: ['Canto', 'A linha que acompanha as sílabas e a altura da voz.'],
  support: [
    'Outra linha de notas',
    'Uma voz ou instrumento que faz outras notas junto com a melodia principal. É uma estimativa. Ouça esta parte sozinha para conferir.',
  ],
  melody: [
    'Tema',
    'A sequência de notas que você pode cantarolar. Com a voz separada, vem do acompanhamento.',
  ],
  bass: [
    'Graves',
    'O som grave que sustenta a música. Ouça como ele se encaixa no “tum” da bateria.',
  ],
  chords: [
    'Notas juntas',
    'Várias notas tocadas juntas, como uma base de teclado por trás do canto.',
  ],
  drums: [
    'Batidas',
    'O conjunto das batidas. Escolha bumbo, caixa ou chimbal acima para ouvir cada som.',
  ],
  kick: [
    'Tum',
    'A pancada mais grave da bateria. É o “tum” que você sente no peito.',
  ],
  snare: [
    'Tá',
    'A batida seca, parecida com uma palma. É o “tá” entre as batidas graves.',
  ],
  hat: [
    'Tss',
    'O chiado curto e metálico de dois pratos pequenos. É o “tss” que marca o ritmo.',
  ],
}
function clock(time) {
  const t = Math.round(time * 100) / 100
  return (
    Math.floor(t / 60) +
    ':' +
    (t % 60).toFixed(2).padStart(5, '0').replace('.', ',')
  )
}
function playedSounds(layer, notes) {
  const used = new Set()
  for (const e of notes) {
    if (e.broken) used.add('arpejo 8-bit')
    const spec =
      (e.full && (!e.kind || e.kind === 'hat') && layer.contrast) ||
      layer.hits?.[e.kind] ||
      (layer.sustain && e.d >= layer.boundary ? layer.sustain : layer.voice)
    if (spec)
      used.add(
        spec.label
          .replace(/-(kick|snare|hat)$/, (_, id) => ' · ' + sounds[id][0])
          .replace(/-0?(\d+)$/, ' $1'),
      )
    if (layer.id === 'kal' && !e.kind) {
      if (layer.model) used.add(models[layer.model].name)
      used.add(strokes[strokeFor(layer, e)])
    }
    if (layer.id === 'ota') {
      if (e.ota) used.add(gestures[e.ota.gesture])
      if (e.notes?.length > 1) used.add('arpejo')
    }
    if (layer.id === 'nes' && e.notes?.length > 1) used.add('arpejo')
    if (layer.sweep && e.notes?.length > 1 && e.d > 0.28)
      used.add(layer.sweep.label)
  }
  return [...used].join(' + ') || 'Sem novas entradas'
}
const endTime = (e) => e.t + e.d
const matches = (e, key) => (e.source || e.part) === key || e.kind === key
const color = ['#ffa580', '#bba2ff', '#75d7c5', '#ef90c4', '#ffd273']
const clip = (x, hi) => Math.min(hi, Math.max(0, x))
function waveform(canvas, buffer, offset, seconds, ink) {
  const w = (canvas.width = 1700),
    h = (canvas.height = 152)
  const pen = canvas.getContext('2d')
  const channels = Array.from({ length: buffer.numberOfChannels }, (_, i) =>
    buffer.getChannelData(i),
  )
  const stride = (seconds * buffer.sampleRate) / w,
    first = Math.round(offset * buffer.sampleRate)
  let peak = 0.0001
  const envelope = Array.from({ length: w }, (_, i) => {
    let max = 0
    const until = Math.min(buffer.length, first + Math.ceil((i + 1) * stride))
    for (let n = first + Math.floor(i * stride); n < until; n++)
      for (const samples of channels) max = Math.max(max, Math.abs(samples[n]))
    peak = Math.max(peak, max)
    return max
  })
  pen.fillStyle = ink
  pen.globalAlpha = 0.92
  for (let i = 0; i < w; i++) {
    const height = Math.max(1, Math.pow(envelope[i] / peak, 0.71) * h * 0.92)
    pen.fillRect(i, (h - height) / 2, 1, height)
  }
  return peak > 0.0002
}
export async function inspect({
  key,
  ctx,
  output,
  file,
  duration,
  position,
  events,
  load,
  fx,
  voice,
  stems,
  seek,
}) {
  const modal = $('detail'),
    rows = $('detailRows'),
    readout = $('eventInfo')
  let current = key,
    start = position,
    span,
    cursor,
    list,
    tracks = [],
    playing,
    frame,
    serial = 0,
    groups
  const byRole = (id) => events.filter((e) => matches(e, id) && !e.off)
  const choices = $('detailPart')
  choices.replaceChildren()
  for (const [id, name] of roles) {
    const first = byRole(id)[0]
    if (!first) continue
    const label = first.choir
      ? 'Vozes de apoio'
      : first.principal
        ? 'Voz principal'
        : name
    choices.add(
      new Option(
        label === sounds[id][0] ? label : label + ' · ' + sounds[id][0],
        id,
      ),
    )
  }
  choices.value = current
  const stamp = () => {
    const t = start + cursor
    for (const scope of rows.querySelectorAll('.scope'))
      scope.setAttribute('aria-valuenow', cursor.toFixed(2))
    $('nextNote').disabled = !list.some((e) => e.t > t + 0.03)
    $('detailTime').textContent = clock(t)
    rows.style.setProperty('--cursor', (100 * cursor) / span + '%')
    const active = list.find((e) => e.t <= t && t < e.t + Math.max(e.d, 0.095))
    const next = active || list.find((e) => e.t > t)
    if (!next) {
      readout.textContent = 'Fim desta parte'
      return
    }
    const outputNotes = playing?.model
      ? mappedNotes(playing.model, next.notes || [next.m])
      : next.notes || [next.m]
    const caption = next.audioOnly
      ? 'Voz'
      : next.kind
        ? sounds[next.kind][0]
        : outputNotes.map(label).join(' + ')
    readout.textContent =
      (active ? 'Agora · ' : 'A seguir · ') +
      caption +
      ' · ' +
      clock(next.t) +
      ' a ' +
      clock(next.t + next.d)
  }
  function stop() {
    cancelAnimationFrame(frame)
    if (playing) {
      playing.node.onended = null
      playing.node.stop()
      playing.btn.setAttribute('aria-pressed', 'false')
      playing.btn.textContent = '▶ Ouvir'
      playing = null
    }
  }
  function listen(track) {
    const same = playing?.btn === track.btn
    stop()
    if (same) return
    if (cursor >= span - 0.015) cursor = 0
    if (track.offset + cursor >= track.buffer.duration) cursor = 0
    if (track.offset + cursor >= track.buffer.duration) return
    ctx.resume()
    const node = ctx.createBufferSource()
    node.buffer = track.buffer
    node.connect(output)
    const zero = ctx.currentTime - cursor
    playing = { ...track, node }
    node.onended = () => {
      stop()
      cursor = 0
      stamp()
    }
    node.start(ctx.currentTime, track.offset + cursor, span - cursor)
    track.btn.textContent = 'Ⅱ Pausar'
    track.btn.setAttribute('aria-pressed', 'true')
    function tick() {
      cursor = clip(ctx.currentTime - zero, span)
      stamp()
      frame = requestAnimationFrame(tick)
    }
    tick()
  }
  function move(to) {
    const old = playing
    stop()
    cursor = clip(to, span)
    stamp()
    if (old) listen(old)
  }
  function draw(name, description, buffer, offset, ink, markers, model) {
    const el = document.createElement('section')
    el.className = 'soundRow'
    el.style.setProperty('--ink', ink)
    el.innerHTML =
      '<div><strong></strong><small></small><button class="mini">▶ Ouvir</button></div><div class="scope"><canvas></canvas><i></i></div>'
    el.querySelector('strong').textContent = name
    el.querySelector('small').textContent = description
    el.querySelector('small').title = description
    const btn = el.querySelector('button'),
      scope = el.querySelector('.scope')
    btn.ariaLabel = 'Ouvir ou pausar ' + name
    const audible = waveform(
      el.querySelector('canvas'),
      buffer,
      offset,
      span,
      ink,
    )
    if (!audible) {
      btn.disabled = true
      btn.textContent = 'Silêncio'
    }
    const track = { btn, buffer, offset, model }
    tracks.push(track)
    btn.onclick = () => listen(track)
    for (const e of markers) {
      if (e.t < start || e.t >= start + span || e.audioOnly) continue
      const mark = document.createElement('b')
      mark.style.left = (100 * (e.t - start)) / span + '%'
      mark.title =
        clock(e.t) +
        ' · ' +
        (e.kind ? sounds[e.kind][0] : (e.notes || [e.m]).map(label).join(' + '))
      scope.append(mark)
    }
    scope.tabIndex = 0
    scope.setAttribute('role', 'slider')
    scope.setAttribute('aria-label', 'Posição em ' + name)
    scope.setAttribute('aria-valuemin', '0')
    scope.setAttribute('aria-valuemax', span.toFixed(2))
    scope.setAttribute('aria-valuenow', cursor.toFixed(2))
    scope.onkeydown = (e) => {
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return
      e.preventDefault()
      move(
        e.key === 'Home'
          ? 0
          : e.key === 'End'
            ? span
            : cursor + (e.key === 'ArrowLeft' ? -0.05 : 0.05),
      )
    }
    scope.onpointerdown = (e) => {
      const rect = scope.getBoundingClientRect()
      move(((e.clientX - rect.left) * span) / rect.width)
    }
    rows.append(el)
  }
  async function build(at, find = false, target = null) {
    stop()
    const ticket = ++serial
    list = byRole(current)
    span = Math.min(duration, +$('zoom').value)
    start = clip(at, duration - span)
    if (find && !list.some((e) => e.t < start + span && e.t + e.d > start)) {
      start = clip(
        (list.find((e) => e.t >= start) || list[0]).t - 0.3,
        duration - span,
      )
    }
    cursor = target == null ? 0 : clip(target - start, span)
    tracks = []
    $('explain').textContent =
      current === 'effects' && list.some((e) => e.texture)
        ? 'O Aprendiz usou as entradas da ambiência estimada e a altura de uma nota próxima. Ouça a onda de origem em Faixas do MP3.'
        : sounds[current][1]
    $('windowStart').value = String(start)
    $('windowStart').max = String(Math.max(0, duration - span))
    $('windowStart').value = String(start)
    $('windowStart').style.setProperty(
      '--pc',
      (100 * start) / (duration - span || 1) + '%',
    )
    $('backWindow').disabled = start < 0.001
    $('nextWindow').disabled = start + span >= duration - 0.001
    $('axis').replaceChildren()
    for (let i = 0; i <= 4; i++) {
      const node = document.createElement('span')
      node.textContent = clock(start + (span * i) / 4)
      $('axis').append(node)
    }
    rows.replaceChildren()
    if (file)
      draw('Original', 'Todos os sons do arquivo', file, start, '#bfc4d1', list)
    stamp()
    $('loadingPart').textContent = 'Preparando instrumentos…'
    try {
      const plan = await groups
      if (ticket !== serial || !modal.open) return
      const main =
        plan[current]?.[0] ||
        (current === 'drums'
          ? plan.kick?.[0]
          : kitParts.some(([key]) => key === current)
            ? plan.drums?.[0]
            : null)
      if (main && naturalBody(main) && !main.hits) {
        $('explain').textContent =
          'O HandMusic acompanha o ritmo desta parte com batidas corporais. Cada acorde vira uma batida, mesmo quando várias notas começam juntas.'
      } else if (main?.send != null) {
        const detail = main.sustain
          ? ' alterna o timbre entre notas curtas e longas.'
          : main.profile
            ? main.profile[1] > 0.48
              ? ' sustenta as notas.'
              : ' deixa o som cair depois do ataque.'
            : ' marca a batida.'
        $('explain').textContent += ' ' + main.name + detail
        if (fx === 'space' || fx === 'echo') {
          const effect = fx === 'echo' ? 'Eco' : 'Ambiência'
          const amount = main.dynamics?.[current]?.send ?? main.send
          $('explain').textContent +=
            ' ' +
            effect +
            (amount < 0.28
              ? ' leve.'
              : amount > 0.64
                ? ' em destaque.'
                : ' em nível médio.')
        }
      }
      if (stems) {
        const ids = families[current]
          ? [current]
          : {
              voice: ['vocals'],
              support: [stems.choir ? 'choir' : 'vocals'],
              bass: ['bass'],
              effects: ['effects'],
              melody: ['other', 'piano'],
              chords: ['other', 'piano', ...familyIds.filter((k) => stems[k])],
            }[current] || ['drums']
        const labels = {
          ...Object.fromEntries(
            Object.entries(families).map(([id, [name]]) => [id, name]),
          ),
          choir: 'Vozes de apoio',
          vocals: 'Voz extraída',
          piano: 'Piano',
          other: 'Outros instrumentos',
          effects: 'Ambiência estimada',
          drums: 'Bateria',
          bass: 'Baixo',
        }
        for (const id of ids) {
          const sr = 22050
          const chunk = ctx.createBuffer(1, Math.ceil(sr * span), sr)
          const at = Math.round(start * sr)
          chunk.copyToChannel(stems[id].subarray(at, at + chunk.length), 0)
          draw(
            labels[id],
            'Fonte separada do arquivo',
            chunk,
            0,
            '#72dfcd',
            list,
          )
        }
      } else if (current === 'voice' && voice)
        draw(
          'Voz extraída',
          'Canto separado do arquivo',
          voice,
          start,
          '#ff92cb',
          list,
        )
      if (current === 'melody' && plan.vocal?.duck)
        draw('Sua voz', 'Gravação original', file, start, '#ff92cb', list)
      const keys = [...new Set(list.map((e) => e.track || e.part))]
      for (const lane of keys) {
        const here = list.filter((e) => (e.track || e.part) === lane)
        const from = Math.max(0, start - 1.5)
        const excerpt = here
          .filter((e) => e.t < start + span && e.t + e.d + 0.8 > from)
          .map((e) => ({
            ...e,
            t: Math.max(0, e.t - from),
            d: Math.max(0.01, e.d - Math.max(0, from - e.t)),
            gain: 1,
          }))
        for (const layer of plan[lane] || []) {
          // Solo each device before the lane fader, even if muted in the main mix.
          const buffer = await render(
            excerpt,
            { [lane]: [{ ...layer, level: 1 }] },
            fx,
            start + span - from,
          )
          if (ticket !== serial || !modal.open) return
          const section = keys.length > 1 ? ' · ' + sounds[lane][0] : ''
          draw(
            layer.name + section,
            playedSounds(
              layer,
              here.filter((e) => e.t < start + span && endTime(e) > start),
            ),
            buffer,
            start - from,
            color[Math.max(0, tracks.length - 1) % color.length],
            layer.id === 'kal' && layer.model
              ? here.map((e) =>
                  e.kind
                    ? e
                    : {
                        ...e,
                        notes: mappedNotes(layer.model, e.notes || [e.m]),
                      },
                )
              : here,
            layer.model,
          )
        }
      }
      $('loadingPart').textContent =
        'Toque na onda para escolher o ponto. Cada onda tem escala própria. Os traços marcam as entradas detectadas.'
      stamp()
    } catch (err) {
      if (ticket === serial)
        $('loadingPart').textContent =
          'Não foi possível gerar esta prévia. Tente novamente.'
    }
  }
  modal.onclose = () => {
    serial++
    stop()
    rows.replaceChildren()
    tracks = []
    modal.onclose = null
    for (const control of modal.querySelectorAll('button,select,input'))
      control.onchange = control.oninput = control.onclick = null
  }
  choices.onchange = () => {
    current = choices.value
    build(start, true)
  }
  $('zoom').onchange = () => build(start + cursor)
  $('backWindow').onclick = () => build(start - span)
  $('nextWindow').onclick = () => build(start + span)
  $('windowStart').oninput = () => {
    $('detailTime').textContent = clock(+$('windowStart').value)
  }
  $('windowStart').onchange = () => build(+$('windowStart').value)
  $('nextNote').onclick = () => {
    const next = list.find((e) => e.t > start + cursor + 0.03)
    if (!next) return
    if (next.t >= start + span - 0.08 && start + span < duration)
      build(next.t - 0.25, false, next.t)
    else move(next.t - start)
  }
  $('goHere').onclick = () => {
    stop()
    seek(start + cursor)
    modal.close()
  }
  $('detailClose').onclick = () => modal.close()
  modal.showModal()
  groups = load()
  await build(position, true)
}

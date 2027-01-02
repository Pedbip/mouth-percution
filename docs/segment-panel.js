import { parts, kitParts, percussion } from './routes.js'
import {
  timeLabel,
  parseTime,
  interval,
  replaceRegion,
  laneOf,
} from './segments.js'

const $ = (id) => document.getElementById(id)
const labels = new Map([...parts, ...kitParts].map(([k, label]) => [k, label]))
labels.set('kick', 'Bumbo · grave')
labels.set('snare', 'Caixa · batida seca')
labels.set('hat', 'Chimbal · agudo')
export function rangePanel({
  duration,
  read,
  seek,
  refresh,
  listen,
  library,
  score,
  notify,
}) {
  let a = 0,
    b = null,
    on = false,
    rows = [],
    history = [],
    locked = false
  const panel = $('rangePanel'),
    editor = $('rangeEditor'),
    list = $('regionList')
  const bounds = () => interval(a, b ?? duration(), duration())
  function mark() {
    $('editRange').textContent = rows.length
      ? 'Trechos · ' + rows.length
      : 'Trechos'
    const total = duration() || 1
    $('regionMarks').replaceChildren(
      ...rows.map((row) => {
        const item = document.createElement('i')
        item.style.left = (100 * row.a) / total + '%'
        item.style.width = (100 * (row.b - row.a)) / total + '%'
        return item
      }),
    )
    list.replaceChildren(
      new Option(
        rows.length
          ? 'Trechos salvos (' + rows.length + ')'
          : 'Nenhum trecho salvo',
        '',
      ),
    )
    rows.forEach((r, i) =>
      list.add(
        new Option(i + 1 + ' · ' + timeLabel(r.a) + ' – ' + timeLabel(r.b), i),
      ),
    )
    list.hidden = !rows.length
    $('nextRegion').hidden = !rows.length
  }
  function draw() {
    const [start, end] = bounds()
    const unit = 100 / (duration() || 1)
    const show = !panel.hidden
    $('rangeDuration').textContent = timeLabel(end - start)
    $('scope').classList.toggle('selecting', show)
    $('editRange').setAttribute('aria-expanded', String(show))
    for (const id of ['loop', 'repeatRange'])
      $(id).setAttribute('aria-pressed', String(on))
    $('repeatRange').textContent = on ? 'Repetindo A–B' : 'Repetir trecho'
    $('rangeBand').hidden = !show
    $('rangeBand').style.left = start * unit + '%'
    $('rangeBand').style.width = (end - start) * unit + '%'
    $('rangeBand').classList.toggle('repeating', on)
    for (const [letter, t] of [
      ['A', start],
      ['B', end],
    ]) {
      const el = $('handle' + letter)
      el.hidden = !show
      el.style.left = t * unit + '%'
      el.title = letter + ' · ' + timeLabel(t)
      $('time' + letter).value = timeLabel(t)
    }
    const i = rows.findIndex((r) => r.a === start && r.b === end)
    list.value = i < 0 ? '' : String(i)
  }
  function instruments() {
    $('editParts').setAttribute('aria-expanded', String(!editor.hidden))
    if (editor.hidden || panel.hidden) return
    const [start, end] = bounds()
    const found = rows.find((r) => r.a <= start && r.b >= end)
    const available = library()
    const area = $('rangeParts')
    area.replaceChildren()
    const all = score()
    const keys = new Set(all.map(laneOf))
    for (const [key, label] of labels) {
      if (!keys.has(key)) continue
      const entries = all.filter((e) => laneOf(e) === key)
      const audible = entries.some((e) => e.t < end && e.t + e.d > start)
      const name = entries[0].choir
        ? 'Vozes de apoio'
        : entries[0].principal
          ? 'Voz principal'
          : label
      const lane = document.createElement('div')
      lane.dataset.key = key
      const caption = document.createElement('span')
      caption.textContent = name + (audible ? '' : ' · sem notas aqui')
      const first = document.createElement('select'),
        second = document.createElement('select')
      first.ariaLabel = 'Trecho · ' + name
      second.ariaLabel = 'Trecho · segundo instrumento · ' + name
      first.add(new Option('Padrão da faixa', ''))
      first.add(new Option('Silêncio', 'mute'))
      second.add(new Option('+ 2º instrumento', ''))
      if (entries.some((e) => !e.audioOnly))
        for (const l of available) {
          if (!percussion(key) && l.fixed && l.hit) continue
          first.add(new Option(l.name, l.id))
          second.add(new Option(l.name, l.id))
        }
      const ids = found?.routes[key]
      first.value = ids ? ids[0] || 'mute' : ''
      second.value = ids?.[1] || ''
      function changed() {
        const paired = !!first.value && first.value !== 'mute'
        if (!paired || second.value === first.value) second.value = ''
        for (const opt of second.options)
          opt.disabled = opt.value === first.value
        second.disabled = locked || !paired
        lane.classList.toggle('custom', !!first.value)
      }
      first.onchange = changed
      first.disabled = locked
      changed()
      lane.append(caption, first, second)
      area.append(lane)
    }
    $('undoRegion').disabled = locked || !history.length
    $('rangeInfo').textContent =
      'Padrão mantém o arranjo geral. Aplicar substitui só este intervalo, inclusive nas sobreposições. O WAV inclui os trechos uma vez.'
  }
  function update() {
    mark()
    draw()
    instruments()
  }
  function setEdge(letter, t, commit) {
    let [x, y] = bounds()
    if (letter === 'A') {
      if (commit && t >= y) y = duration()
      x = Math.max(0, Math.min(t, y - 0.2))
    } else {
      if (commit && t <= x) x = 0
      y = Math.min(duration(), Math.max(t, x + 0.2))
    }
    ;[a, b] = interval(x, y, duration())
    draw()
    if (commit) {
      instruments()
      if (on) refresh()
    }
  }
  for (const letter of ['A', 'B']) {
    const handle = $('handle' + letter),
      time = $('time' + letter)
    $('set' + letter).onclick = () => setEdge(letter, read(), true)
    time.onfocus = () => time.select()
    time.onkeydown = (e) => {
      if (e.key === 'Enter') time.blur()
    }
    time.onchange = () => {
      const t = parseTime(time.value)
      if (Number.isFinite(t)) setEdge(letter, t, true)
      else {
        draw()
        notify('Use minutos e segundos, por exemplo 01:12.50.')
      }
    }
    handle.onkeydown = (e) => {
      if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return
      e.preventDefault()
      const t = bounds()[letter === 'A' ? 0 : 1]
      setEdge(
        letter,
        t + (e.key === 'ArrowLeft' ? -1 : 1) * (e.shiftKey ? 1 : 0.01),
        true,
      )
    }
    handle.onpointerdown = (e) => {
      if (e.button !== 0) return
      handle.setPointerCapture(e.pointerId)
      const start = e.clientX,
        t = bounds()[letter === 'A' ? 0 : 1]
      const width = $('scope').clientWidth
      handle.onpointermove = (ev) =>
        setEdge(letter, t + ((ev.clientX - start) * duration()) / width, false)
      handle.onlostpointercapture = () => {
        handle.onpointermove = null
        instruments()
        if (on) refresh()
      }
    }
  }
  $('editRange').onclick = () => {
    panel.hidden = !panel.hidden
    update()
  }
  const scrub = $('seek')
  scrub.onpointerdown = (e) => {
    if (panel.hidden || locked || e.button !== 0 || !e.isPrimary) return
    e.preventDefault()
    scrub.setPointerCapture(e.pointerId)
    const rect = scrub.getBoundingClientRect()
    const at = (x) =>
      duration() * Math.min(1, Math.max(0, (x - rect.left) / rect.width))
    const origin = at(e.clientX)
    let drag = false
    const previous = [a, b]
    scrub.onpointermove = (ev) => {
      if (ev.pointerId !== e.pointerId) return
      if (!drag && Math.abs(ev.clientX - e.clientX) < 4) return
      drag = true
      const t = at(ev.clientX)
      ;[a, b] = interval(Math.min(origin, t), Math.max(origin, t), duration())
      draw()
    }
    function finish(ev) {
      if (ev.pointerId !== e.pointerId) return
      scrub.onpointermove = scrub.onpointerup = scrub.onpointercancel = null
      if (ev.type === 'pointercancel') {
        ;[a, b] = previous
        draw()
        return
      }
      if (drag) instruments()
      seek(drag ? bounds()[0] : origin)
      refresh()
    }
    scrub.onpointerup = scrub.onpointercancel = finish
  }
  $('editParts').onclick = () => {
    editor.hidden = !editor.hidden
    instruments()
  }
  $('repeatRange').onclick = $('loop').onclick = () => {
    on = !on
    if (on) panel.hidden = false
    draw()
    if (on && (read() < bounds()[0] || read() >= bounds()[1])) seek(bounds()[0])
    refresh()
  }
  $('whole').onclick = () => {
    a = 0
    b = null
    update()
    if (on) refresh()
  }
  $('nextRegion').onclick = () => {
    const end = bounds()[1]
    a = end <= duration() - 0.2 ? end : 0
    b = null
    editor.hidden = false
    update()
    seek(a)
    refresh()
  }
  $('goRange').onclick = () => {
    seek(bounds()[0])
    listen()
  }
  list.onchange = () => {
    if (!list.value) return
    const row = rows[+list.value]
    a = row.a
    b = row.b
    editor.hidden = false
    update()
    seek(bounds()[0])
    refresh()
  }
  $('muteRest').onclick = () => {
    for (const lane of $('rangeParts').children) {
      const first = lane.querySelector('select')
      if (!first.value) {
        first.value = 'mute'
        first.onchange()
      }
    }
  }
  function apply(routes) {
    const [a, b] = bounds()
    history.push(rows)
    if (history.length > 40) history.shift()
    rows = replaceRegion(rows, { a, b, routes })
    update()
    refresh(true, routes)
    notify(
      (Object.keys(routes).length
        ? 'Instrumentos salvos'
        : 'Padrão restaurado') +
        ' · ' +
        timeLabel(a) +
        ' – ' +
        timeLabel(b),
    )
  }
  $('saveRegion').onclick = () => {
    const routes = {}
    for (const lane of $('rangeParts').children) {
      const [first, second] = lane.querySelectorAll('select')
      if (!first.value) continue
      routes[lane.dataset.key] =
        first.value === 'mute'
          ? []
          : [first.value, second.value].filter(Boolean)
    }
    apply(routes)
  }
  $('clearRegion').onclick = () => apply({})
  $('undoRegion').onclick = () => {
    if (!history.length) return
    rows = history.pop()
    update()
    refresh(true)
  }
  return {
    update,
    bounds,
    get active() {
      return on
    },
    get rows() {
      return rows
    },
    snapshot: () => ({
      a,
      b,
      on,
      rows,
      history,
      visible: !panel.hidden,
      editing: !editor.hidden,
    }),
    reset(state) {
      a = state?.a ?? 0
      b = state?.b ?? null
      on = state?.on ?? false
      rows = state?.rows || []
      history = state?.history || []
      panel.hidden = !state?.visible
      editor.hidden = !state?.editing
      update()
    },
    lock(value) {
      if (locked === value) return
      locked = value
      for (const el of document.querySelectorAll(
        '#rangePanel button,#rangePanel input,#rangePanel select,#loop,#editRange,.rangeHandle',
      ))
        el.disabled = locked
      if (!locked) instruments()
    },
  }
}

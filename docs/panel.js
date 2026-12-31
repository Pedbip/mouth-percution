import { orchestrate } from './orchestra.js'
import { parts, routeParts } from './routes.js'
import { art, icon } from './art.js'
import { names } from './dsp.js'
const $ = (id) => document.getElementById(id)
export const presets = [
  ['Estúdio', 'pan', { pan: 0, omni: 4, sea: 8, body: 0 }, 'clean'],
  ['8-bit · Trio', 'chip', { sty: 1, omni: 5, chip: 454 }, 'chip'],
  ['8-bit · Arcade', 'sty', { sty: 0, chip: 474 }, 'chip'],
  ['8-bit · Cristal', 'omni', { omni: 9, chip: 471 }, 'chip'],
  ['Atmosfera', 'live', { live: 0, air: 5, sea: 0 }, 'space'],
  ['Pulso eletrônico', 'xy', { xy: 6, sty: 3, sea: 12, body: 8 }, 'echo'],
]
export function buildPresets(instruments, choose) {
  for (const [index, [name, id, patches]] of presets.entries()) {
    const btn = document.createElement('button')
    btn.id = 'preset' + index
    const voices = Object.keys(patches).map(
      (k) => instruments.find((l) => l.id === k).name,
    )
    btn.innerHTML =
      art(id).replaceAll('steel', 'steelPreset' + index) +
      '<span><strong>' +
      name +
      '</strong><small>' +
      voices.join(' · ') +
      '</small></span><i class="check">' +
      icon('check', 14) +
      '</i>'
    btn.onclick = () => choose(index)
    $('presets').append(btn)
  }
}
const overrides = {},
  levels = {},
  muted = new Set()
let focus = null
export function resetMix() {
  for (const [key] of parts) {
    delete overrides[key]
    levels[key] = 100
  }
  muted.clear()
  focus = null
}
resetMix()
export function routing(layers, events) {
  const groups = routeParts(
    layers,
    new Set(events.map((e) => e.part)),
    overrides,
  )
  return orchestrate(groups, events, layers[0]?.bpm || 100)
}
function plot(canvas, list, duration, key) {
  const ctx = canvas.getContext('2d')
  const w = (canvas.width = 1000),
    h = (canvas.height = 80)
  const notes = list.flatMap((e) => e.notes || [e.m])
  const min = notes.reduce((a, b) => Math.min(a, b), 128)
  const span = Math.max(1, notes.reduce((a, b) => Math.max(a, b), 0) - min)
  ctx.fillStyle = getComputedStyle(canvas).getPropertyValue('--part')
  for (const e of list)
    for (const n of e.notes || [e.m]) {
      const y =
        key === 'drums'
          ? { kick: 64, snare: 34, hat: 4 }[e.kind]
          : 65 - (60 * (n - min)) / span
      ctx.globalAlpha = Math.min(0.99, 0.4 + e.v)
      ctx.fillRect(
        (e.t / duration) * w,
        y,
        Math.max(3, (e.d / duration) * w - 1),
        11,
      )
    }
}
export function mixer(events, layers, duration, auto, onChange) {
  const area = $('tracks')
  area.replaceChildren()
  area.hidden = !events.some((e) => e.part)
  if (area.hidden) return
  const groups = routing(layers, events)
  for (const [key, name, color] of parts) {
    const list = events.filter((e) => e.part === key)
    const voices = groups[key]?.map((l) => l.name).join(' + ') || '—'
    const row = document.createElement('section')
    row.className = 'lane'
    row.dataset.empty = String(!list.length)
    row.id = 'lane-' + key
    row.style.setProperty('--part', color)
    const text =
      key === 'chords'
        ? list
            .filter(
              (e, i) =>
                !i ||
                list[i - 1].root !== e.root ||
                list[i - 1].third !== e.third,
            )
            .slice(0, 6)
            .map((e) => names[e.root] + (e.third === 3 ? 'm' : ''))
            .join(' · ')
        : key === 'drums'
          ? list.length + ' ataques'
          : list.length + ' notas'
    row.innerHTML =
      '<div><strong>' +
      name +
      '</strong><small>' +
      (list.length ? text : 'Sem detecção') +
      '</small></div><canvas></canvas>'
    area.append(row)
    plot(row.querySelector('canvas'), list, duration, key)
    const silent = muted.has(key) || (focus && key !== focus)
    row.classList.toggle('quiet', !!silent || !list.length)
    for (const e of list) e.gain = silent ? 0 : levels[key] / 100
    if (auto) {
      const target = document.createElement('span')
      target.textContent = voices
      if (groups[key]) {
        const label = document.createElement('small')
        label.textContent = groups[key].map((l) => l.description).join(' + ')
        target.title = label.textContent
        target.append(label)
      }
      row.append(target)
      continue
    }
    const select = document.createElement('select')
    select.ariaLabel = 'Instrumento · ' + name
    select.title =
      groups[key]?.map((l) => l.name + ' · ' + l.description).join(' + ') || ''
    select.add(new Option('Auto · ' + voices, ''))
    for (const l of layers)
      if (key === 'drums' || !l.hit || layers.every((v) => v.hit))
        select.add(new Option(l.name, l.id))
    select.value = overrides[key] || ''
    if (!select.value) {
      select.selectedIndex = 0
      delete overrides[key]
    }
    select.onchange = () => {
      overrides[key] = select.value
      onChange()
    }
    const range = document.createElement('input')
    range.type = 'range'
    range.ariaLabel = 'Volume · ' + name
    range.value = levels[key]
    range.style.setProperty('--pc', range.value + '%')
    range.oninput = () => {
      levels[key] = +range.value
      range.style.setProperty('--pc', range.value + '%')
    }
    range.onchange = onChange
    row.append(select, range)
    for (const [caption, on, action] of [
      [
        'M',
        muted.has(key),
        () => (muted.has(key) ? muted.delete(key) : muted.add(key)),
      ],
      [
        'S',
        focus === key,
        () => {
          focus = focus === key ? null : key
          muted.delete(key)
        },
      ],
    ]) {
      const button = document.createElement('button')
      button.className = 'mini'
      button.title = (caption === 'M' ? 'Silenciar ' : 'Solo · ') + name
      button.setAttribute('aria-label', button.title)
      button.textContent = caption
      button.setAttribute('aria-pressed', String(on))
      button.onclick = () => {
        action()
        onChange()
      }
      row.append(button)
    }
    if (!list.length)
      row
        .querySelectorAll('button,select,input')
        .forEach((el) => (el.disabled = true))
  }
}

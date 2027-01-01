import { sounds } from './inspect.js'
import { conduct } from './conductor.js'
import { orchestrate } from './orchestra.js'
import { parts, kitParts, percussion, routeParts } from './routes.js'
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
  ['Voz de bolso', 'ota', { ota: 0, omni: 4, body: 8 }, 'clean'],
  ['Kalimba solo', 'kal', { kal: 0 }, 'clean'],
  ['Kalimba e banda', 'kal', { kal: 0, sea: 1, omni: 4, body: 0 }, 'space'],
  ['Handpan solo', 'pan', { pan: 0 }, 'space'],
  ['8-bit · Solo', 'chip', { chip: 454 }, 'chip'],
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
  balances = {},
  levels = {},
  muted = new Set()
let focus = null,
  configured = false,
  detailed = false
export function snapshotMix() {
  return structuredClone({
    overrides,
    balances,
    levels,
    muted,
    focus,
    configured,
    detailed,
  })
}
export function restoreMix(state) {
  resetMix()
  Object.assign(overrides, state.overrides)
  Object.assign(balances, state.balances)
  Object.assign(levels, state.levels)
  for (const key of state.muted) muted.add(key)
  focus = state.focus
  configured = state.configured
  detailed = state.detailed
}
export function resetMix() {
  configured = detailed = false
  for (const [key] of [...parts, ...kitParts]) {
    delete overrides[key]
    balances[key] = 50
    levels[key] = 100
  }
  muted.clear()
  focus = null
}
resetMix()
function classic(layers, events) {
  const groups = routeParts(
    layers,
    new Set(
      events
        .filter((e) => !e.raw && !e.audioOnly)
        .map((e) => e.source || e.part),
    ),
    overrides,
  )
  if (detailed && groups.drums) {
    for (const [kind] of kitParts) {
      if (!events.some((e) => e.kind === kind)) continue
      groups[kind] =
        overrides[kind]?.map((id) => layers.find((l) => l.id === id)) ||
        groups.drums
    }
    delete groups.drums
  }
  return orchestrate(groups, events, layers[0]?.bpm || 100)
}
export function routing(layers, events) {
  const plan = layers[0]?.learn
    ? conduct(layers, events, overrides, detailed)
    : classic(layers, events)
  for (const [key, pair] of Object.entries(plan)) {
    const source = percussion(key) && !overrides[key] ? 'drums' : key
    if (pair.length !== 2 || overrides[source]?.length !== 2) continue
    const phase = (balances[source] * Math.PI) / 200
    pair[0].level = Math.SQRT2 * Math.cos(phase)
    pair[1].level = Math.SQRT2 * Math.sin(phase)
  }
  return plan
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
      const y = percussion(key)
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
function destinations(key, name, groups, library, onChange) {
  const box = document.createElement('div')
  box.className = 'destinations'
  const primary = document.createElement('select')
  const second = document.createElement('select')
  primary.ariaLabel = 'Instrumento · ' + name
  second.ariaLabel = 'Segundo aparelho · ' + name
  primary.title =
    groups[key]?.map((l) => l.name + ' · ' + l.description).join(' + ') || ''
  const assigned = groups[key] || []
  const ids = assigned.map((l) => l.id)
  const current = overrides[key] ? ids : []
  primary.add(
    new Option('Auto · ' + assigned.map((l) => l.name).join(' + '), ''),
  )
  second.add(new Option('+ 2º aparelho', ''))
  for (const l of library) {
    if (!percussion(key) && l.hit && l.fixed) continue
    primary.add(new Option(l.name, l.id))
    if (l.id !== ids[0]) second.add(new Option(l.name, l.id))
  }
  primary.value = current[0] || ''
  second.value = current[1] || ''
  primary.onchange = () => {
    const id = primary.value
    if (!id) delete overrides[key]
    else
      overrides[key] = [id, ...current.slice(1).filter((other) => other !== id)]
    balances[key] = 50
    onChange(id)
  }
  second.onchange = () => {
    overrides[key] = [ids[0], second.value].filter(Boolean)
    balances[key] = 50
    onChange(second.value)
  }
  box.append(primary, second)
  if (current.length === 2) {
    const blend = document.createElement('input')
    const label = document.createElement('label')
    const text = document.createElement('small')
    blend.type = 'range'
    blend.value = balances[key]
    blend.ariaLabel = 'Equilíbrio · ' + name
    blend.oninput = () => {
      balances[key] = +blend.value
      text.textContent =
        assigned[0].name +
        ' ' +
        (100 - blend.value) +
        '% · ' +
        assigned[1].name +
        ' ' +
        blend.value +
        '%'
      blend.style.setProperty('--pc', blend.value + '%')
    }
    blend.oninput()
    blend.onchange = () => onChange()
    label.append(text, blend)
    box.append(label)
  }
  return box
}
export function mixer(
  events,
  layers,
  duration,
  auto,
  onChange,
  library = layers,
  explore,
) {
  const area = $('tracks')
  area.replaceChildren()
  area.hidden = !events.some((e) => e.part)
  if (area.hidden) return
  for (const [key, ids] of Object.entries(overrides)) {
    const valid = ids.filter((id) =>
      layers.some(
        (l) => l.id === id && (percussion(key) || !l.fixed || !l.hit),
      ),
    )
    if (valid.length) overrides[key] = valid
    else delete overrides[key]
  }
  for (const e of events)
    e.track = detailed && e.part === 'drums' ? e.kind : e.source || e.part
  if (focus && !events.some((e) => e.track === focus && !e.off)) focus = null
  const groups = routing(layers, events)
  const rows = detailed
    ? [...parts.filter(([k]) => k !== 'drums'), ...kitParts]
    : parts
  for (const [key, label, color] of rows) {
    const list = events.filter((e) => e.track === key)
    if (
      !list.length &&
      !['melody', 'chords', 'drums', 'bass', 'kick', 'snare', 'hat'].includes(
        key,
      )
    )
      continue
    const name = list[0]?.choir
      ? 'Vozes de apoio'
      : list[0]?.principal
        ? 'Voz principal'
        : label
    if (
      key === 'melody' &&
      !list.length &&
      events.some((e) => e.part === 'voice')
    )
      continue
    const raw = list[0]?.raw || list[0]?.audioOnly
    const off = list[0]?.off
    const voices = off
      ? list[0]?.choir
        ? 'Sem apoio'
        : 'Sem voz'
      : raw
        ? list[0]?.choir
          ? 'Apoio isolado'
          : 'Voz isolada'
        : groups[key]?.map((l) => l.name).join(' + ') || '—'
    const row = document.createElement('section')
    row.className = 'lane'
    row.dataset.empty = String(!list.length || !!off)
    row.id = 'lane-' + key
    row.style.setProperty('--part', color)
    const text = list[0]?.audioOnly
      ? 'Sem notas estáveis'
      : key === 'chords'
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
        : percussion(key)
          ? list.length + ' ataques'
          : list.length + ' notas'
    row.innerHTML =
      '<div><strong>' +
      name +
      '</strong><small>' +
      (list.length ? text : 'Sem detecção') +
      '</small></div><canvas></canvas>'
    if (list.length && !off && explore) {
      const intro = row.firstElementChild
      if (percussion(key))
        intro.querySelector('strong').textContent =
          name + ' · ' + sounds[key][0]
      const btn = document.createElement('button')
      btn.className = 'hear'
      btn.textContent = 'Ver e ouvir'
      btn.ariaLabel = 'Ver e ouvir · ' + name
      btn.onclick = () => explore(key)
      intro.append(btn)
      const canvas = row.querySelector('canvas')
      canvas.title = 'Abrir ondas de ' + name
      canvas.onclick = () => btn.click()
    }
    area.append(row)
    plot(
      row.querySelector('canvas'),
      list.filter((e) => !e.audioOnly),
      duration,
      key,
    )
    const silent = off || muted.has(key) || (focus && key !== focus)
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
    const dest = raw
      ? document.createElement('span')
      : destinations(key, name, groups, library, onChange)
    if (raw) dest.textContent = voices
    const range = document.createElement('input')
    range.type = 'range'
    range.ariaLabel = 'Volume · ' + name
    range.value = levels[key]
    range.style.setProperty('--pc', range.value + '%')
    range.oninput = () => {
      levels[key] = +range.value
      range.style.setProperty('--pc', range.value + '%')
    }
    range.onchange = () => onChange()
    row.append(dest, range)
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
    if (!list.length || off)
      row
        .querySelectorAll('button,select,input')
        .forEach((el) => (el.disabled = true))
  }
  if (!auto && events.some((e) => e.part === 'drums')) {
    const button = document.createElement('button')
    button.id = 'detailDrums'
    button.className = 'mini'
    button.textContent = detailed ? 'Agrupar bateria' : 'Detalhar bateria'
    button.setAttribute('aria-expanded', String(detailed))
    button.onclick = () => {
      detailed = !detailed
      if (detailed && !configured) {
        configured = true
        for (const [key] of kitParts) {
          levels[key] = levels.drums
          if (muted.has('drums')) muted.add(key)
          else muted.delete(key)
        }
      }
      onChange()
    }
    area.append(button)
  }
}

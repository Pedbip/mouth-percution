import { clocks } from './nes-apu.js?v=280'
import { icon } from './art.js'
const $ = (id) => document.getElementById(id)
const channels = [
  ['Pulso 1', 'Voz e melodia', '#ff916c'],
  ['Pulso 2', 'Acordes e respostas', '#c1a6ff'],
  ['Triângulo', 'Baixo', '#6fdac0'],
  ['Ruído', 'Caixa e chimbal', '#ffcd76'],
  ['DPCM', 'Bumbo ou amostra', '#ff99c7'],
]
const widths = ['12,5%', '25%', '50%', '75%']
const envelope = [
  [-1, 'Sustentado'],
  [0, 'Bem curto'],
  [2, 'Curto'],
  [5, 'Médio'],
  [12, 'Longo'],
]
const glide = [
  [8, 'Desligada'],
  [0xbf, 'Sobe devagar'],
  [0x9e, 'Sobe rápido'],
  [0xb7, 'Desce devagar'],
  [0x96, 'Desce rápido'],
]
const controls = [
  [
    'region',
    'Console',
    [
      ['ntsc', 'NTSC · 2A03'],
      ['pal', 'PAL · 2A07'],
    ],
    'ntsc',
  ],
  [
    'arp',
    'Arpejo',
    [
      [84, 'Lento'],
      [56, 'Médio'],
      [34, 'Rápido'],
    ],
    56,
  ],
  ['pulse1', 'Pulso 1 · largura', widths, 1],
  ['pulse2', 'Pulso 2 · largura', widths, 2],
  ['decay1', 'Pulso 1 · duração', envelope, -1],
  ['decay2', 'Pulso 2 · duração', envelope, -1],
  ['sweep1', 'Pulso 1 · varredura', glide, 8],
  ['sweep2', 'Pulso 2 · varredura', glide, 8],
  [
    'linear',
    'Triângulo · duração',
    [
      [255, 'Sustentado'],
      [18, 'Bem curto'],
      [36, 'Curto'],
      [84, 'Médio'],
      [127, 'Longo'],
    ],
    255,
  ],
  ['short', 'Ruído', ['Longo · natural', 'Curto · metálico'], 0],
  ['rate', 'Velocidade do DPCM', [], 12],
  ['snare', 'Ruído · caixa', [], 7],
  ['hat', 'Ruído · chimbal', [], 2],
  ['five', 'Sequenciador', ['4 etapas', '5 etapas'], 0],
]
function path(i, cfg) {
  if (i < 2) {
    const w = [2, 4, 8, 4][i ? cfg.pulse2 : cfg.pulse1]
    const inverted = (i ? cfg.pulse2 : cfg.pulse1) === 3
    return (
      'M0 ' +
      (inverted ? 3 : 15) +
      (
        'v' +
        (inverted ? 12 : -12) +
        'h' +
        w +
        'v' +
        (inverted ? -12 : 12) +
        'h' +
        (16 - w)
      ).repeat(3)
    )
  }
  if (i === 2) return 'M0 15' + 'h2v-4h2v-4h2v-4h2v4h2v4h2v4'.repeat(4)
  if (i === 3)
    return 'M0 8h2v6h2V2h2v7h4V5h2v8h2V2h2v10h3V6h4v10h2V4h2v8h2V5h4v7h3V3h3v6h3v6h2V3h2v5h2'
  return 'M0 9h2V4h2V2h3v3h2v5h2v4h2v2h4v-4h3V7h2V5h4v3h3v4h2v1h4V9h3V7h3v3h3v-1h4'
}
export function buildNesPanel(change, preview, notify) {
  const cfg = { muted: Array(5).fill(false) }
  for (const [i, [name, role, ink]] of channels.entries()) {
    const row = document.createElement('div')
    row.className = 'nesVoice'
    row.style.setProperty('--ink', ink)
    row.innerHTML =
      '<button type="button" id="nesTry' +
      i +
      '" aria-label="Ouvir ' +
      name +
      '" title="Ouvir ' +
      name +
      '">' +
      icon('play', 13) +
      '<svg viewBox="-2 0 52 18" aria-hidden="true"><path/></svg></button>' +
      '<label><input type="checkbox" checked id="nesOn' +
      i +
      '"><span>' +
      name +
      '<small>' +
      role +
      '</small></span></label>'
    $('nesChannels').append(row)
    $('nesOn' + i).onchange = ({ target }) => {
      cfg.muted[i] = !target.checked
      if (cfg.muted.every(Boolean)) {
        cfg.muted[i] = false
        target.checked = true
        return notify('Mantenha pelo menos um canal do NES ligado.')
      }
      draw()
      change()
    }
    $('nesTry' + i).onclick = () => preview(i)
  }
  const idOf = (key) => 'nes-' + key
  function rates() {
    const clock = clocks[cfg.region]
    for (const key of ['rate', 'snare', 'hat']) {
      const select = $(idOf(key))
      select.replaceChildren()
      const table = key === 'rate' ? clock.dmc : clock.noise
      table.forEach((period, i) =>
        select.add(
          new Option(
            i +
              ' · ' +
              Math.round(clock.hz / period).toLocaleString('pt-BR') +
              ' Hz',
            i,
          ),
        ),
      )
      select.value = cfg[key]
    }
  }
  for (const [key, title, options, initial] of controls) {
    const label = document.createElement('label')
    label.textContent = title
    const select = document.createElement('select')
    select.id = idOf(key)
    for (const [i, item] of options.entries()) {
      const [k, name] = Array.isArray(item) ? item : [i, item]
      select.add(new Option(name, k))
    }
    label.append(select)
    $('nesControls').append(label)
    cfg[key] = initial
    select.value = initial
    select.onchange = () => {
      cfg[key] = key === 'region' ? select.value : +select.value
      if (key === 'region') rates()
      draw()
      change()
    }
  }
  function draw() {
    for (let i = 0; i < 5; i++) {
      const btn = $('nesTry' + i)
      btn.querySelector('svg:last-child path').setAttribute('d', path(i, cfg))
      btn.parentNode.classList.toggle('off', cfg.muted[i])
    }
    $('nesSampleName').textContent = cfg.bytes ? cfg.file : 'Bumbo interno'
    $('nesClear').hidden = !cfg.bytes
  }
  function restoreSample() {
    delete cfg.bytes
    delete cfg.file
    $('nesFile').value = ''
    draw()
    change()
  }
  $('nesClear').onclick = restoreSample
  $('nesFile').onchange = async ({ target }) => {
    const file = target.files[0]
    target.value = ''
    if (!file) return
    if (!/\.dmc$/i.test(file.name) || file.size < 1 || file.size > 4081)
      return notify('Escolha uma amostra .dmc de 1 a 4.081 bytes.')
    try {
      const data = new Uint8Array(await file.arrayBuffer())
      const bytes = new Uint8Array(1 + 16 * Math.ceil((data.length - 1) / 16))
      bytes.fill(0x55)
      bytes.set(data)
      cfg.bytes = bytes
      cfg.file = file.name
      draw()
      change()
    } catch {
      notify('Não foi possível ler a amostra DPCM.')
    }
  }
  $('nesReset').onclick = () => {
    for (const [k, , , initial] of controls) $(idOf(k)).value = cfg[k] = initial
    cfg.muted.fill(false)
    for (let i = 0; i < 5; i++) $('nesOn' + i).checked = true
    rates()
    restoreSample()
  }
  rates()
  draw()
  return cfg
}

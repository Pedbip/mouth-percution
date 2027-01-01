import { wav } from './audio.js'
import { families } from './families.js'

const sources = [
  ['vocals', 'Voz principal', 'A linha de canto em primeiro plano', '#ff92cb'],
  [
    'choir',
    'Vozes de apoio',
    'Harmonias e vozes laterais estimadas',
    '#dfacff',
  ],
  ['drums', 'Bateria', 'Pancadas, palmas e pratos', '#ffaf74'],
  ['bass', 'Baixo', 'Notas graves que dão peso', '#b9a1ff'],
  ['piano', 'Piano', 'Teclas e acordes de piano', '#72dfcd'],
  ...Object.entries(families).map(([id, [name, tip, color]]) => [
    id,
    name + ' · estimativa',
    tip,
    color,
  ]),
  [
    'other',
    'Outros instrumentos',
    'Sons que ficaram sem identificação segura',
    '#d6df78',
  ],
  [
    'effects',
    'Ambiência estimada',
    'Ruídos e sons que se prolongam',
    '#9ecaff',
  ],
]

export function sourceRows(root, stems, rate, play) {
  root.replaceChildren()
  if (!stems) return
  let ceiling = 0.98
  for (const [id, name, tip, color] of sources) {
    const x = stems[id]
    if (!x) continue
    const row = document.createElement('div')
    row.className = 'sourceRow'
    row.dataset.source = id
    row.style.setProperty('--tint', color)
    row.innerHTML =
      '<div><strong></strong><small></small></div><div class="stemWave"><canvas width="1200" height="80"></canvas><input type="range" min="0" max="10000" value="0"></div><button class="mini listen">Ouvir</button><button class="mini download">WAV</button>'
    const seek = row.querySelector('input'),
      listen = row.querySelector('.listen'),
      save = row.querySelector('.download')
    row.querySelector('strong').textContent = name
    seek.setAttribute('aria-label', 'Posição em ' + name)
    listen.setAttribute('aria-label', 'Ouvir ' + name)
    save.setAttribute('aria-label', 'Baixar ' + name + ' em WAV')
    const ctx = row.querySelector('canvas').getContext('2d')
    const bars = new Float32Array(600)
    let sum = 0,
      peak = 0.0001
    for (let i = 0; i < x.length; i++) {
      const j = Math.floor((i * bars.length) / x.length)
      bars[j] = Math.max(bars[j], Math.abs(x[i]))
      peak = Math.max(peak, bars[j])
      sum += x[i] * x[i]
    }
    const db = Math.round(10 * Math.log10(sum / x.length + 1e-12))
    // Apply the same headroom to every WAV so the tracks can be remixed.
    ceiling = Math.max(ceiling, peak)
    row.querySelector('small').textContent =
      tip + ' · ' + (db < -48 ? 'sinal fraco' : db + ' dBFS')
    ctx.fillStyle = color
    for (let i = 0; i < bars.length; i++) {
      const h = Math.max(1, 76 * (bars[i] / peak) ** 0.7)
      ctx.fillRect(i * 2, 40 - h / 2, 1.7, h)
    }
    seek.oninput = () =>
      row.style.setProperty('--progress', seek.value / 100 + '%')
    seek.onchange = () => {
      row.style.removeProperty('--progress')
      play(id, seek.value / 10000)
    }
    listen.onclick = () => play(id)
    save.onclick = () => {
      const a = document.createElement('a')
      a.download = 'mouth-percution-' + id + '.wav'
      a.href = URL.createObjectURL(
        wav(
          {
            length: x.length,
            sampleRate: rate,
            numberOfChannels: 1,
            getChannelData: () => x,
          },
          false,
          0.98 / ceiling,
        ),
      )
      a.click()
      setTimeout(() => URL.revokeObjectURL(a.href), 30000)
    }
    root.append(row)
  }
}

const paths = {
  arrow: 'M5 12h14m-6-6 6 6-6 6',
  down: 'M12 4v16m-6-6 6 6 6-6',
  up: 'M12 20V4m-6 6 6-6 6 6',
  spark: 'M10 3q0 9 8 9-8 0-8 9 0-9-8-9 8 0 8-9zM19 2v6m-3-3h6',
  keys: 'M2 5h20v14H2zM9 5v14m6-14v14M8 5v7h2V5m4 0v7h2V5',
  shuffle:
    'M3 6h2c6 0 7 12 13 12h3m-3-3 3 3-3 3M3 18h2q2 0 4-3m6-7q1.5-2 3-2h3m-3-3 3 3-3 3',
  help: 'M12 22a10 10 0 1 1 0-20 10 10 0 0 1 0 20 M9 9a3 3 0 1 1 4.5 2.6Q12 12.3 12 14 M12 17v.2',
  headset:
    'M3 15v-3a9 9 0 1 1 18 0v3 M3 14a2 2 0 0 1 2-2h2v8H5q-2 0-2-2z M21 14a2 2 0 0 0-2-2h-2v8h2q2 0 2-2z',
  upload: 'M12 16V3m-5 5 5-5 5 5M4 15v4q0 2 2 2h12q2 0 2-2v-4',
  download: 'M12 3v12m-5-5 5 5 5-5M4 15v4q0 2 2 2h12q2 0 2-2v-4',
  loop: 'M3 11V9q0-4 4-4h13m-3-3 3 3-3 3m4 5v2q0 4-4 4H4m3 3-3-3 3-3',
  reset: 'M3 5v6h6 M3 11a9 9 0 1 1 2 7',
  settings:
    'M3 7h4m5 0h9M3 17h10m5 0h3M12 7a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0M18 17a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0',
  wave: 'M3 10v4m4-8v12m5-15v18m5-13v8m4-6v4',
  close: 'M5 5l14 14M19 5 5 19',
  mic: 'M9 5a3 3 0 1 1 6 0v6a3 3 0 1 1-6 0z M5 11a7 7 0 1 0 14 0m-7 0v4m-4 0h8',
  volume: 'M3 9h4l5-5v16l-5-5H3z M16 8q4 4 0 8m3-11q7 7 0 14',
  check: 'M5 12l5 5 9-10',
}
const fills = {
  play: 'M7 3 21 12 7 21Z',
  pause: 'M6 4h4v16H6zM14 4h4v16h-4z',
  back: 'M5 5h2v14H5zm14 0v14L8 12z',
  record: 'M12 4a8 8 0 1 1 0 16 8 8 0 1 1 0-16',
  stop: 'M5 5h14v14H5z',
}
export const icon = (id, size = 18) =>
  `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24"><path d="${paths[id] || fills[id]}" ${paths[id] ? 'stroke="currentColor" fill="none" stroke-width="' + (id === 'check' ? 3 : 1.8) + '" stroke-linecap="round" stroke-linejoin="round"' : 'fill="currentColor"'}/></svg>`
const many = (n, f) => Array.from({ length: n }, (_, i) => f(i)).join('')
const rect = (x, y, w, h, c, r = 2) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${c}" rx="${r}"/>`
const dot = (x, y, r, c) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${c}"/>`

// Small illustrations for the three ways to start a track.
export function actionArt(id) {
  const shine = (x, y, k) =>
    `<path transform="translate(${x} ${y}) scale(${k})" d="M0-9Q1-1 8 0Q1 1 0 9Q-1 1-8 0Q-1-1 0-9" fill="#fff3da"/>`
  const draw = {
    mic: () => `<g transform="rotate(28 42 37)">
      <path d="M42 57c0 15 17 6 21 13" fill="none" stroke="#d27165" stroke-width="3"/>
      ${rect(37, 47, 10, 13, '#703443', 3)}
      <path d="M32 30h20l-3 25q-7 3-14 0Z" fill="#ff8969" stroke="#ffb88c"/>
      <path d="m46 33-1 22 4-1 3-21" fill="#c14849"/>
      ${rect(39, 39, 4, 9, '#723038', 2)}
      ${dot(42, 23, 17, '#f76e58')}${dot(41, 21, 15, '#ffc59e')}
      <path d="M27 28Q51 39 57 14A16 16 0 0 1 27 28" fill="#ff9673"/>
      <path d="M27 22H57M29 16h26M34 11h16M30 28h24M33 26V14m6-4v20m6 0V10m6 4v12" stroke="#ac4953" stroke-width="1.6" stroke-linecap="round"/>
      ${rect(25, 23, 34, 4, '#fff0d4')}
    </g><path d="M23 10l6 7m-15 6 9 3m41 14 6 5m-11 3 2 7" stroke="#ff916b" stroke-width="3" stroke-linecap="round"/>${shine(16, 47, 0.64)}`,
    disc: () => `<g transform="rotate(-10 39 36)">
      ${rect(12, 12, 50, 50, '#338a90', 6)}${rect(12, 9, 50, 50, '#90eee0', 6)}
      ${dot(37, 34, 21, '#19313f')}${dot(37, 34, 18, '#233e4c')}
      <path d="M37 34 19 31a18 18 0 0 1 10-13Zm0 0 18 3A18 18 0 0 1 45 50Z" fill="#4c7984"/>
      <circle cx="37" cy="34" r="13" stroke="#142e39" fill="none" stroke-width="2"/>
      ${dot(37, 34, 8, '#ffac7a')}${dot(37, 34, 2.5, '#332a3b')}
    </g>${dot(60, 48, 15, '#205156')}${dot(60, 46, 14, '#59cabc')}
      <path d="M60 53V39m-6 6 6-6 6 6" fill="none" stroke="#10353b" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>${shine(70, 13, 0.72)}`,
    keys: () => `<g transform="rotate(-12 41 37)">
      ${rect(9, 20, 64, 40, '#68419d', 6)}${rect(9, 16, 64, 40, '#bb96ff', 6)}
      ${rect(13, 30, 56, 22, '#302448')}
      ${many(8, (i) => rect(14 + i * 6.9, 31, 6, 20, '#fff4ea', 1))}
      ${[1, 2, 4, 5, 6].map((i) => rect(11 + i * 6.9, 30, 5, 13, '#302448', 1)).join('')}
      ${rect(14, 20, 19, 6, '#352a50')}${rect(16, 22, 10, 2, '#77f6dd')}
      ${many(4, (i) => dot(42 + 8 * i, 23, 2.7, i === 3 ? '#ff7049' : '#5c447e'))}
    </g>${shine(18, 14, 0.88)}${shine(32, 10, 0.45)}${shine(74, 56, 0.57)}`,
  }
  return `<svg aria-hidden="true" viewBox="0 0 84 72">${draw[id]()}</svg>`
}
const keybed = (dark = false) =>
  many(15, (i) =>
    rect(12 + i * 5.2, 39, 4.8, 20, dark ? '#5a5c69' : '#fff3d7', 1),
  ) +
  many(15, (i) =>
    [2, 6].includes(i % 7) ? '' : rect(15 + i * 5.2, 38, 3, 12, '#10111a', 0.5),
  )
const dials = (x, y, n) =>
  many(
    n,
    (i) =>
      dot(x + 9 * i, y + 1, 3.4, '#13141d') +
      dot(x + 9 * i, y - 1, 3, '#777785') +
      rect(x + 9 * i, y - 4, 0.9, 3, '#fff'),
  )
const buttons = (x, y, n, c) => many(n, (i) => rect(x + i * 6, y, 4.7, 4, c, 1))
const face = (c, w = 90, x = 6) =>
  rect(x, 21, w, 46, '#09090c', 5) +
  rect(x, 19, w, 45, '#525361', 5) +
  rect(x, 16, w, 46, c, 5)
export function art(id) {
  let a = '',
    rot = -12
  switch (id) {
    case 'nes':
      rot = -9
      a =
        rect(8, 17, 89, 47, '#60606e', 5) +
        rect(6, 13, 89, 47, '#dddde1', 5) +
        rect(9, 16, 83, 40, '#292833', 3) +
        rect(36, 16, 24, 40, '#898793', 1) +
        many(4, (i) => rect(36, 20 + i * 6, 24, 3, '#44424f', 1)) +
        rect(36, 43, 24, 9, '#dddde1', 1) +
        rect(39, 46, 7, 3, '#292833') +
        rect(50, 46, 7, 3, '#292833') +
        '<path d="M22 25h6v7h7v6h-7v7h-6v-7h-7v-6h7z" fill="#0d0e15" stroke="#dfdce2"/>' +
        rect(65, 37, 11, 12, '#cbc6c5', 2) +
        rect(78, 37, 11, 12, '#cbc6c5', 2) +
        dot(70.5, 42.5, 4.6, '#f64444') +
        dot(83.5, 42.5, 4.6, '#f64444') +
        '<path d="M65 27h4v-5h5v5h5v-5h5v5h5" stroke="#ff7254" fill="none" stroke-width="1.6"/>'
      break
    case 'kal':
      rot = -9
      a =
        '<path d="M18 11 Q18 6 25 6 H75 Q82 6 82 11 L78 69 Q78 75 71 75 H29 Q22 75 22 69Z" fill="#7a3724"/>' +
        '<path d="M18 9 Q18 4 25 4 H75 Q82 4 82 9 L78 64 Q78 70 71 70 H29 Q22 70 22 64Z" fill="#df9358"/>' +
        many(9, (i) =>
          rect(25 + i * 6, 7, 1.3, 60, i % 2 ? '#ffd79c55' : '#88402033', 1),
        ) +
        dot(50, 54, 12, '#984427') +
        dot(50, 54, 10.5, '#ffd390') +
        dot(50, 54, 9, '#402118') +
        rect(21, 10, 58, 5, '#633a29', 2) +
        rect(21, 23, 58, 4, '#814928', 1) +
        many(17, (i) => {
          const x = 24 + i * 3.1,
            h = 35 - Math.abs(i - 8) * 1.85
          return (
            rect(x + 0.5, 9, 2.5, h, '#673726', 1) +
            rect(
              x,
              8,
              2.3,
              h,
              [3, 8, 13].includes(i) ? '#d63f32' : '#fff3d8',
              1,
            )
          )
        }) +
        rect(20, 16, 60, 4, '#7b777c', 2) +
        rect(20, 16, 60, 2, '#fdf6eb', 1)
      break
    case 'pan':
      a = `<g transform="translate(50 42) rotate(-12) scale(1 .79)">
      <defs><radialGradient id="steel" cx=".34" cy=".22" r=".85"><stop stop-color="#ffdfab"/><stop offset=".28" stop-color="#c69261"/><stop offset=".66" stop-color="#875334"/><stop offset=".89" stop-color="#452a21"/><stop offset="1" stop-color="#cf8550"/></radialGradient></defs>
      ${dot(0, 4, 44, '#5a3627') + dot(0, 0, 45, '#c08762') + dot(0, -2, 43, 'url(#steel)')}
      ${many(8, (i) => `<g transform="rotate(${45 * i}) translate(0 -32) scale(1 .7)">${dot(0, 1, 10, '#efbf8099') + dot(0, 0, 10, '#502f2277') + dot(0, 0, 6, 'url(#steel)')}</g>`)}
      ${dot(0, -2, 18, '#55372c') + dot(0, -4, 17, 'url(#steel)') + dot(0, -6, 10, 'url(#steel)')}</g>`
      rot = 0
      break
    case 'omni':
      a =
        '<path d="M4 25Q4 11 20 12L83 17Q97 18 96 37L93 53Q92 64 82 64H14Q4 64 4 54Z" fill="#ab8660"/><path d="M4 22Q4 8 20 9L83 14Q97 15 96 34L93 50Q92 60 82 60H14Q4 60 4 50Z" fill="#ffe3b2"/>' +
        rect(10, 16, 47, 37, '#7e4232', 5) +
        rect(61, 18, 28, 37, '#9b6850', 6) +
        many(15, (i) => rect(64, 21 + i * 2, 22, 1, '#edba80')) +
        many(3, (i) =>
          buttons(13, 35 + i * 5, 7, ['#f27649', '#e9bc84', '#cfc7a6'][i]),
        ) +
        dials(17, 24, 4)
      break
    case 'sea':
      a =
        face('#353742') +
        rect(11, 20, 80, 39, '#13141c') +
        many(15, (i) => rect(12 + i * 5.2, 24, 4, 31, '#363844')) +
        many(15, (i) =>
          [2, 6].includes(i % 7)
            ? ''
            : rect(15 + i * 5.2, 25, 3.5, 17, '#101017'),
        ) +
        many(5, (i) =>
          dot(
            16 + i * 15,
            56,
            1.4,
            ['#f25581', '#53d9eb', '#e7cf49', '#74e2c3', '#b89bff'][i],
          ),
        )
      break
    case 'xy':
      a =
        face('#f4bf38', 62, 19) +
        rect(23, 19, 54, 39, '#292631', 4) +
        rect(28, 30, 44, 25, '#918982') +
        rect(30, 32, 40, 21, '#383744') +
        dot(52, 23, 4, '#171624') +
        rect(29, 21, 14, 6, '#c33440') +
        buttons(62, 22, 2, '#dec77c') +
        many(7, (i) => rect(33 + i * 5, 33, 0.5, 19, '#7d7282')) +
        many(4, (i) => rect(31, 35 + i * 5, 38, 0.5, '#7d7282'))
      break
    case 'live':
      a =
        face('#8c82c1') +
        rect(10, 19, 82, 24, '#27283a') +
        dials(16, 26, 7) +
        dials(16, 37, 6) +
        rect(74, 24, 14, 8, '#85f1da') +
        buttons(12, 46, 13, '#c3b9ee') +
        buttons(12, 53, 13, '#3d3a59')
      break
    case 'sty':
      a =
        face('#dcdad4') +
        rect(10, 19, 82, 39, '#24232b') +
        many(8, (i) => rect(14, 22 + i * 1.6, 31, 0.8, '#b8b8bd')) +
        rect(71, 23, 15, 5, '#dd634d') +
        many(19, (i) => rect(14 + i * 4, 39, 3.5, 15, '#b4b5bb', 0.4)) +
        '<path d="M87 30Q112 4 80 7L58 18" fill="none" stroke="#a5a6ab" stroke-width="2"/><path d="m67 10-22 35 5 1 23-33Z" fill="#ff7955"/>'
      break
    case 'chip':
      a =
        rect(29, 7, 46, 65, '#9076be', 7) +
        rect(26, 5, 46, 64, '#c1a4fc', 7) +
        rect(31, 10, 36, 29, '#353143', 4) +
        rect(36, 14, 26, 20, '#aadaaa') +
        rect(35, 45, 5, 15, '#302f41', 1) +
        rect(30, 50, 15, 5, '#302f41', 1) +
        dot(55, 53, 4, '#a92970') +
        dot(64, 49, 4, '#a92970') +
        rect(44, 62, 7, 2, '#645687') +
        rect(54, 62, 7, 2, '#645687') +
        '<path d="M38 25h5v-6h5v10h5v-7h6" stroke="#405b51" fill="none" stroke-width="2"/>'
      break
    case 'ota':
      rot = 18
      a =
        '<path d="M43 9Q43 1 51 5C64 14 85 0 83 23Q81 31 75 32C80 17 65 29 52 20V55H43Z" fill="#fff1d4"/>' +
        rect(45, 14, 5, 36, '#463c55', 2) +
        dot(41, 57, 19, '#d5a892') +
        dot(41, 55, 18.4, '#fff1d4') +
        dot(31, 50, 2.15, '#251e2e') +
        dot(47, 49, 2.15, '#251e2e') +
        '<path d="M24 57Q38 53 57 56Q42 82 24 57" fill="#452942"/><path d="M32 64Q41 59 48 64Q40 71 32 64" fill="#ff836b"/>'
      break
    case 'air':
      a =
        rect(16, 42, 73, 24, '#5e3026', 4) +
        rect(16, 36, 73, 19, '#c87540', 4) +
        rect(21, 38, 62, 15, '#393339') +
        dials(29, 45, 5) +
        '<path d="M82 40V3M18 47C-8 45 2 18 17 35Z" stroke="#cbcfda" stroke-width="3.7" fill="none"/>'
      rot = -5
      break
    case 'body':
      a = many(
        2,
        (i) =>
          `<g transform="translate(${i ? 48 : 22} 47) rotate(${i ? 35 : -18})"><path fill="${i ? '#ffbd81' : '#cd7148'}" d="M-12 20Q-16 14-22-3C-26-14-20-15-13-6L-14-26Q-12-33-8-27L-6-10V-33Q-3-40 0-33L1-11 3-35Q6-42 9-34L8-8 12-29Q16-34 18-28L16 2Q14 16 9 22Z"/></g>`,
      )
      rot = 0
      break
  }
  return `<svg class="art" aria-hidden="true" viewBox="0 0 100 80"><g transform="rotate(${rot} 50 40)">${a}</g></svg>`
}

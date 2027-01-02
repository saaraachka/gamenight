// One picture per game, showing what you do in it: beat a card, sweep the
// table, lay a run. Drawn from the same pieces the games use (cream faces, ink
// outlines, solid shadows, no gradients) on a 200x200 grid. Used on the home
// grid, the game's page and the TV lobby.

const INK = '#292036';
const CREAM = '#FFFDF8';
const EDGE = '#E6DCC6';
const RED = '#CF2234';
const YELLOW = '#FFCF48';
const WOOD = '#C98B52';
const WOOD_DARK = '#A56B38';

// Suits and emblems in a 100x100 box.
const SHAPE = {
  heart: 'M50 90C22 68 8 51 8 33 8 19 18 10 30 10c9 0 16 5 20 14 4-9 11-14 20-14 12 0 22 9 22 23 0 18-14 35-42 57z',
  spade: 'M50 7c24 24 42 37 42 55 0 13-10 21-21 21-7 0-13-3-16-9l6 20H39l6-20c-3 6-9 9-16 9C18 83 8 75 8 62 8 44 26 31 50 7z',
  club: 'M50 8a21 21 0 0 1 17 33 21 21 0 1 1-12 34l6 19H39l6-19a21 21 0 1 1-12-34A21 21 0 0 1 50 8z',
};
const shape = (name, x, y, s, fill) => `<path d="${SHAPE[name]}" fill="${fill}" transform="translate(${x - s / 2} ${y - s / 2}) scale(${s / 100})"/>`;
const text = (t, x, y, size, fill, anchor = 'middle') => `<text x="${x}" y="${y}" font-size="${size}" font-weight="900" text-anchor="${anchor}" fill="${fill}" letter-spacing="-1">${t}</text>`;

/** An outlined slab with a solid shadow, centred on 0,0. */
const slab = (w, h, r, fill = CREAM) => `<rect x="${-w / 2}" y="${-h / 2 + 7}" width="${w}" height="${h}" rx="${r}" fill="${INK}" stroke="${INK}" stroke-width="6"/>`
  + `<rect x="${-w / 2}" y="${-h / 2}" width="${w}" height="${h}" rx="${r}" fill="${fill}" stroke="${INK}" stroke-width="6"/>`;
const place = (x, y, rot, inner) => `<g transform="translate(${x} ${y}) rotate(${rot})">${inner}</g>`;

/** A playing card: big rank in the corner, big suit below it. */
const card = (x, y, rot, rank, suit) => {
  const fill = suit === 'heart' ? RED : INK;
  return place(x, y, rot, slab(84, 118, 13) + text(rank, -33, -17, 42, fill, 'start') + shape(suit, 10, 22, 50, fill));
};
/** A round badge with a word in it. */
const badge = (x, y, r, t, size) => `<circle cx="${x}" cy="${y + 6}" r="${r}" fill="${INK}" stroke="${INK}" stroke-width="6"/><circle cx="${x}" cy="${y}" r="${r}" fill="${YELLOW}" stroke="${INK}" stroke-width="6"/>${text(t, x, y + size * 0.35, size, INK)}`;

// Defend: a higher card laid over the attack, and a shield.
const durak = () => card(70, 84, -12, '6', 'spade') + card(118, 98, 9, 'K', 'spade')
  + `<g stroke="${INK}" stroke-width="6" stroke-linejoin="round"><path d="M52 118l33 11v26c0 19-13 31-33 39-20-8-33-20-33-39v-26z" fill="${INK}" transform="translate(0 4)"/><path d="M52 112l33 11v26c0 19-13 31-33 39-20-8-33-20-33-39v-26z" fill="${YELLOW}"/></g><path d="M52 124v52c14-6 22-15 22-28v-17z" fill="#E0A800"/>`;

// The 2 is the highest card, so it wears the crown.
const bigtwo = () => card(68, 116, -13, '2', 'heart') + card(118, 122, 8, '2', 'spade')
  + `<g transform="translate(126 40) rotate(8)" stroke="${INK}" stroke-width="6" stroke-linejoin="round"><path d="M-36 20l-6-40 22 15L0-30l20 25 22-15-6 40z" fill="${YELLOW}"/><path d="M-35 20h70" stroke-linecap="round"/></g>`;

// Sweep the table: a broom over the coins.
const coin = (x, y, r) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${YELLOW}" stroke="${INK}" stroke-width="5"/><circle cx="${x}" cy="${y}" r="${r * 0.38}" fill="${RED}"/>`;
const scopa = () => place(58, 80, -14, slab(80, 112, 13) + coin(-17, -29, 14) + coin(17, -29, 14) + coin(-17, 5, 14) + coin(17, 5, 14) + coin(0, 37, 12))
  + `<g transform="translate(122 100) rotate(28)" stroke="${INK}" stroke-width="6" stroke-linejoin="round" stroke-linecap="round">
    <rect x="-6" y="-100" width="12" height="104" rx="6" fill="${WOOD}"/>
    <path d="M-20 14h40l20 66c-26 9-54 9-80 0z" fill="${INK}" transform="translate(2 6)"/>
    <path d="M-20 14h40l20 66c-26 9-54 9-80 0z" fill="${YELLOW}"/>
    <path d="M-8 40l-6 32M9 40l7 32" stroke-width="5"/>
    <rect x="-22" y="0" width="44" height="22" rx="7" fill="${RED}"/></g>`;

// Open with 40: a run on the table.
const scala40 = () => card(56, 88, -10, '5', 'heart') + card(96, 82, 0, '6', 'heart') + card(138, 88, 10, '7', 'heart') + badge(100, 154, 31, '40', 34);

// A red dragon between a dots and a bamboo tile.
const mjTile = (x, y, rot, inner) => place(x, y, rot, slab(76, 102, 12) + `<path d="M-35 38h70v4a9 9 0 0 1-9 6h-52a9 9 0 0 1-9-6z" fill="${EDGE}"/>` + inner);
const mahjong = () => {
  const dot = (x, y, f) => `<circle cx="${x}" cy="${y}" r="11" fill="${f}"/><circle cx="${x}" cy="${y}" r="4" fill="${CREAM}"/>`;
  const stick = (x, y, f) => `<rect x="${x - 5.5}" y="${y - 15}" width="11" height="30" rx="5.5" fill="${f}"/>`;
  return mjTile(54, 78, -14, dot(-17, -28, '#1D4FB8') + dot(17, -28, '#1D4FB8') + dot(-17, 6, '#17804A') + dot(17, 6, '#17804A'))
    + mjTile(146, 78, 14, stick(-17, -24, '#17804A') + stick(17, -24, '#17804A') + stick(-17, 12, '#17804A') + stick(17, 12, '#17804A'))
    + mjTile(100, 118, 0, `<g fill="none" stroke="${RED}" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"><path d="M-22-22h44v24h-44zM0-36v66"/></g>`);
};

// One number in three colours, standing on a rack.
const tessera = () => {
  const t = (x, c, mark) => place(x, 86, 0, slab(54, 92, 11) + `<path d="M-24-32v-4a7 7 0 0 1 7-7h34a7 7 0 0 1 7 7v4z" fill="${c}"/>` + text('7', 0, 12, 48, c) + `<g fill="${c}" transform="translate(0 27)">${mark}</g>`);
  return t(41, '#6F48D0', '<circle r="8"/>') + t(100, '#D63F33', '<path d="M0-9 9 7H-9z"/>') + t(159, '#0C8577', '<rect x="-7.500" y="-7.500" width="15" height="15" rx="1.500"/>')
    + `<g stroke="${INK}" stroke-width="6" stroke-linejoin="round"><rect x="8" y="135" width="184" height="38" rx="11" fill="${INK}"/><rect x="8" y="128" width="184" height="38" rx="11" fill="${WOOD}"/></g><path d="M20 148h160" stroke="${WOOD_DARK}" stroke-width="6" stroke-linecap="round"/>`;
};

// The line: a double laid crosswise with a tile joined to it.
const PIPS = { 3: [[-1, -1], [0, 0], [1, 1]], 5: [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]] };
const pips = (n, x, y) => PIPS[n].map(([a, b]) => `<circle cx="${x + a * 15}" cy="${y + b * 15}" r="6.500" fill="${INK}"/>`).join('');
const kozel = () => `<g transform="rotate(-9 100 100)">`
  + place(48, 98, 0, slab(60, 122, 12) + `<path d="M-19 0h38" stroke="#A8987A" stroke-width="5" stroke-linecap="round"/>` + pips(5, 0, -30) + pips(5, 0, 30))
  + place(141, 98, 0, slab(116, 60, 12) + `<path d="M0-19v38" stroke="#A8987A" stroke-width="5" stroke-linecap="round"/>` + pips(5, -29, 0) + pips(3, 29, 0)) + '</g>';

// Match the colour or the symbol: three of its cards, fanned.
const PAW = '<ellipse cx="0" cy="13" rx="19" ry="15"/><ellipse cx="-24" cy="-5" rx="7.500" ry="10" transform="rotate(-24 -24 -5)"/><ellipse cx="-9" cy="-20" rx="7.500" ry="10" transform="rotate(-6 -9 -20)"/><ellipse cx="9" cy="-20" rx="7.500" ry="10" transform="rotate(6 9 -20)"/><ellipse cx="24" cy="-5" rx="7.500" ry="10" transform="rotate(24 24 -5)"/>';
const FISH = '<path d="M-32 0C-20-24 6-24 18 0 6 24-20 24-32 0z"/><path d="M13 0 34-18 29 0l5 18z"/>';
const wkCard = (x, y, rot, hue, inner) => place(x, y, rot, slab(86, 120, 14) + `<rect x="-34" y="-51" width="68" height="102" rx="8" fill="${hue}"/><g fill="${CREAM}">${inner}</g>`);
const whiskers = () => wkCard(54, 100, -16, '#8B5BD9', `<circle cx="-19" cy="-33" r="12"/><path d="M-29-36q10 6 20-1M-30-28q11 6 21-1" fill="none" stroke="#8B5BD9" stroke-width="3" stroke-linecap="round"/>`)
  + wkCard(146, 100, 16, '#16A596', `<g transform="translate(18 -33) scale(.420)">${FISH}</g>`)
  + wkCard(100, 94, 0, '#EF8A2B', `<g transform="translate(0 2) scale(1.050)">${PAW}</g>`);

// Fit the pieces: two locked in, the last one on its way.
const beadlock = () => {
  const U = 40;
  const piece = (cells, links, face, shade) => {
    const d = links.map(([a, b]) => `M${cells[a].map((n) => n * U).join(' ')}L${cells[b].map((n) => n * U).join(' ')}`).join('');
    return `<path d="${d}" stroke="${INK}" stroke-width="28"/>${cells.map(([x, y]) => `<circle cx="${x * U}" cy="${y * U}" r="21" fill="${INK}"/>`).join('')}<path d="${d}" stroke="${shade}" stroke-width="17"/>`
      + cells.map(([x, y]) => `<circle cx="${x * U}" cy="${y * U}" r="16" fill="${shade}"/><circle cx="${x * U - 1.5}" cy="${y * U - 2}" r="13.500" fill="${face}"/><circle cx="${x * U - 6}" cy="${y * U - 7}" r="3.200" fill="#fff"/>`).join('');
  };
  const sockets = [[2, 1], [1, 2], [2, 2]].map(([x, y]) => `<circle cx="${x * U}" cy="${y * U}" r="12" fill="#E3DACB"/>`).join('');
  return place(83, 81, 0, slab(140, 140, 24)) + `<g transform="translate(43 41)">${sockets}`
    + piece([[0, 0], [0, 1], [0, 2]], [[0, 1], [1, 2]], '#4A6CF0', '#2F4BC4')
    + piece([[1, 0], [2, 0], [1, 1]], [[0, 1], [0, 2]], '#FFD24A', '#E2AC1E')
    + `<g transform="translate(29 27)">${piece([[2, 1], [2, 2], [1, 2]], [[0, 1], [1, 2]], '#FF62A8', '#DB3C84')}</g></g>`;
};

// Two speech bubbles: one tells the truth, one has a cat's tail.
const talltails = () => `<g stroke="${INK}" stroke-width="6" stroke-linejoin="round" stroke-linecap="round">`
  + `<path d="M24 24h92a14 14 0 0 1 14 14v44a14 14 0 0 1-14 14H62l-22 22V96H24A14 14 0 0 1 10 82V38a14 14 0 0 1 14-14z" fill="${INK}" transform="translate(0 7)"/><path d="M24 24h92a14 14 0 0 1 14 14v44a14 14 0 0 1-14 14H62l-22 22V96H24A14 14 0 0 1 10 82V38a14 14 0 0 1 14-14z" fill="${CREAM}"/>`
  + `<path d="M46 61l17 16 31-33" fill="none" stroke="#2F9E66" stroke-width="13"/>`
  + `<rect x="74" y="99" width="112" height="70" rx="15" fill="${INK}"/><path d="M164 160c2 26-26 38-38 24-8-10 4-20 11-13" fill="none" stroke-width="17"/><rect x="74" y="92" width="112" height="70" rx="15" fill="${YELLOW}"/><path d="M164 160c2 26-26 38-38 24-8-10 4-20 11-13" fill="none" stroke="${YELLOW}" stroke-width="7"/></g>`
  + `<g fill="${INK}"><circle cx="104" cy="127" r="8"/><circle cx="130" cy="127" r="8"/><circle cx="156" cy="127" r="8"/></g>`;

// A fuzzy hairball, laughing at its own joke.
const hairball = () => {
  const tufts = Array.from({ length: 36 }, (_, i) => {
    const a = (i * Math.PI) / 18;
    const r = i % 2 ? 68 : 86 + (i % 4) * 2;
    return `${i ? 'L' : 'M'}${(100 + Math.cos(a) * r).toFixed(1)} ${(98 + Math.sin(a) * r).toFixed(1)}`;
  }).join('');
  return `<g stroke="${INK}" stroke-width="6" stroke-linejoin="round" stroke-linecap="round">`
    + `<path d="${tufts}z" fill="${INK}" transform="translate(0 7)"/><path d="${tufts}z" fill="#9A6AF2"/>`
    + `<path d="M58 84l16-13 16 13M110 84l16-13 16 13" fill="none" stroke-width="8"/>`
    + `<path d="M62 104h76c0 52-76 52-76 0z" fill="${INK}"/><path d="M80 134c10-12 30-12 40 0-10 11-30 11-40 0z" fill="#FF8C86" stroke="none"/><path d="M71 107h58v7H71z" fill="#fff" stroke="none"/></g>`;
};

// An aux plug on its cable, with the music coming off it.
const aux = () => `<g stroke="${INK}" stroke-width="6" stroke-linejoin="round" stroke-linecap="round">`
  + `<path d="M62 150c-34 4-46 40-14 40s70-4 104-18" fill="none" stroke-width="18"/><path d="M62 150c-34 4-46 40-14 40s70-4 104-18" fill="none" stroke="#FF8C86" stroke-width="7"/>`
  + `<g transform="rotate(45 100 100)"><path d="M92 12q8-10 16 0v62H92z" fill="#FFF7E6"/><path d="M92 32h16M92 50h16" fill="none"/><rect x="82" y="72" width="36" height="14" rx="4" fill="#FFCF48"/><path d="M76 86h48v46q0 14-14 18v16H90v-16q-14-4-14-18z" fill="#4B6BD6"/><path d="M90 104h20M90 118h20" fill="none"/></g>`
  + `<path d="M34 34v44M34 34l30-9v43" fill="none"/><ellipse cx="25" cy="79" rx="10" ry="8" fill="#FFCF48"/><ellipse cx="55" cy="69" rx="10" ry="8" fill="#FFCF48"/></g>`;

// Three rows, front to back: three cards, then five, then five.
const threerows = () => {
  const mini = (x, y, suit) => place(x, y, 0, slab(33, 45, 7) + shape(suit, 0, 0, 23, suit === 'heart' ? RED : INK));
  const line = (y, n, suits, fill) => `<rect x="${100 - n * 19 - 3}" y="${y - 28}" width="${n * 38 + 6}" height="64" rx="13" fill="${fill}"/>` + suits.map((t, i) => mini(100 + (i - (n - 1) / 2) * 38, y, t)).join('');
  return line(34, 3, ['spade', 'heart', 'spade'], '#FFFDF855') + line(100, 5, ['club', 'heart', 'spade', 'heart', 'club'], '#FFFDF899') + line(166, 5, ['heart', 'heart', 'heart', 'heart', 'heart'], YELLOW);
};

const tile = (x, y, rot, l, s = 56, fill = CREAM) => place(x, y, rot, slab(s, s, s * 0.2, fill) + text(l, 0, s * 0.25, s * 0.7, INK));

// Two words crossing, one letter worth ten, on a patchwork of squares.
const crosspatch = () => {
  const sq = [['#F8C4CC', 0, 0], ['#BBDCF5', 2, 0], ['#8FCDB0', 0, 2], ['#F2A05C', 2, 2]];
  return sq.map(([f, x, y]) => `<rect x="${10 + x * 60}" y="${7 + y * 60}" width="60" height="60" rx="9" fill="${f}" stroke="${INK}" stroke-width="5"/>`).join('')
    + tile(100, 37, 0, 'J') + tile(100, 97, 0, 'A', 56, YELLOW) + tile(100, 157, 0, 'B') + tile(40, 97, 0, 'C') + tile(160, 97, 0, 'T');
};

// A heap of tiles with one tumbling in.
const litter = () => tile(40, 150, -14, 'R', 60) + tile(160, 152, 12, 'E', 60) + tile(70, 100, 9, 'T', 60) + tile(132, 104, -10, 'S', 60) + tile(100, 158, 3, 'L', 62, YELLOW) + tile(112, 38, 22, 'P', 60)
  + `<path d="M58 22q-14 16-8 36M166 30q10 14 4 32" fill="none" stroke="${INK}" stroke-width="6" stroke-linecap="round"/>`;

// The same letters twice: CAT, then ACT.
const anagrams = () => tile(40, 50, -5, 'C') + tile(100, 46, 3, 'A') + tile(160, 50, 6, 'T')
  + `<g fill="none" stroke="${INK}" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"><path d="M44 88c4 22 50 12 54 32M96 86c-4 20-50 14-54 34M160 90v30"/></g>`
  + tile(40, 154, 0, 'A', 56, YELLOW) + tile(100, 154, 0, 'C', 56, YELLOW) + tile(160, 154, 0, 'T', 56, YELLOW);

const ART = { crosspatch, litter, anagrams, threerows, durak, bigtwo, scopa, scala40, mahjong, tessera, kozel, whiskers, beadlock, talltails, hairball, aux };
export const hasArt = (gameId) => Object.hasOwn(ART, gameId);

/** A game's picture as inline SVG (decorative: the game's name is always beside it). */
export function gameArt(gameId, cls = '') {
  return `<svg class="game-art ${cls}" viewBox="-7 -7 214 214" aria-hidden="true" focusable="false">${hasArt(gameId) ? ART[gameId]() : ''}</svg>`;
}

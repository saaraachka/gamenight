// Beadlock's look, in Game Night's style: flat colour, an ink outline round
// the whole piece, one darker crescent for roundness, no gradients or glows.
// SVG for still boards (rules, results, TV); the phone draws the same thing
// on a canvas so pieces can move (phone.js).

import { PIECES, LETTERS, W, H, linksOf } from './pieces.js';

export const INK = '#292036';
/** Per piece: [face, shade]. */
export const TINT = [
  ['#FFAA85', '#E5845C'], ['#4A6CF0', '#2F4BC4'], ['#9A6AF2', '#7446CE'], ['#F0525A', '#C93540'],
  ['#1F9E94', '#127269'], ['#FFD24A', '#E2AC1E'], ['#F8EED6', '#DBCBA4'], ['#ACDF5C', '#82B636'],
  ['#FF62A8', '#DB3C84'], ['#FF9740', '#DC701A'], ['#93E2F5', '#5DBFD8'], ['#B9BFCC', '#8E95A6'],
];
export const RAD = 0.43; // bead radius, in sockets
export const NECK = 0.42; // link width

/** Mix two #rrggbb colours. */
export const mix = (a, b, t) => `#${[1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - t) + parseInt(b.slice(i, i + 2), 16) * t).toString(16).padStart(2, '0')).join('')}`;
/** Locked pieces sit back into the board. */
export const lockedTint = ([a, b], panel = '#FFFFFF') => [mix(a, panel, 0.5), mix(b, panel, 0.5)];

const bead = (x, y, [face, shade]) => `<circle cx="${x}" cy="${y}" r="${RAD}" fill="${shade}"/><circle cx="${x - 0.03}" cy="${y - 0.045}" r="${RAD - 0.06}" fill="${face}"/><circle cx="${x - 0.15}" cy="${y - 0.17}" r="0.075" fill="#fff" fill-opacity="0.8"/>`;

/** One piece as SVG shapes; cells are socket coordinates, 1 unit each. */
function pieceShapes(i, cells, { locked = false } = {}) {
  const tint = locked ? lockedTint(TINT[i]) : TINT[i];
  const ink = locked ? '#8D8698' : INK;
  const lines = linksOf(cells).map(([a, b]) => `M${cells[a].join(' ')}L${cells[b].join(' ')}`).join('');
  return `<path d="${lines}" stroke="${ink}" stroke-width="${NECK + 0.13}"/>${cells.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="${RAD + 0.06}" fill="${ink}"/>`).join('')}`
    + `<path d="${lines}" stroke="${tint[1]}" stroke-width="${NECK}"/>${cells.map(([x, y]) => bead(x, y, tint)).join('')}`;
}

/** A piece on its own, e.g. for the rules. */
export function pieceSvg(i, o = 0, cls = '') {
  const P = PIECES[i].or[o];
  return `<svg class="bl-piece ${cls}" viewBox="-0.6 -0.6 ${P.w + 0.2} ${P.h + 0.2}" style="--w:${P.w};--h:${P.h}" role="img" aria-label="${PIECES[i].name} piece">${pieceShapes(i, P.cells)}</svg>`;
}

/** A whole board from 55 letters ('.' open, '#' no socket). `loose` pieces are drawn in full colour. */
export function boardSvg(letters, { loose = LETTERS, cls = '', label = 'Board' } = {}) {
  let html = '';
  const by = {};
  [...letters].forEach((c, j) => {
    const p = [j % W, Math.floor(j / W)];
    if (c !== '#') html += `<circle cx="${p[0]}" cy="${p[1]}" r="0.33" class="bl-socket"/>`;
    if (LETTERS.includes(c)) (by[c] ||= []).push(p);
  });
  // Every outline goes down before the neighbour's face, so edges stay even.
  for (const [c, cells] of Object.entries(by)) html += pieceShapes(LETTERS.indexOf(c), cells, { locked: !loose.includes(c) });
  return `<svg class="bl-board ${cls}" viewBox="-0.85 -0.85 ${W + 0.7} ${H + 0.7}" role="img" aria-label="${label}"><rect x="-0.78" y="-0.78" width="${W + 0.56}" height="${H + 0.56}" rx="0.62" class="bl-panel"/>${html}</svg>`;
}

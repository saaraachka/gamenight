// Domino tiles as small inline SVGs: ivory faces with black pips, a groove
// down the middle and a brass pin, plus the dark back used for hidden tiles.
// They scale to whatever box they're put in.

import { ends } from './tiles.js';

export { escapeHtml, BOT_ICON } from '../../core/ui/html.js';

// Pip spots on a 3×3 grid (0 top-left … 8 bottom-right). Six reads as two
// rows on a lying half and two columns on a standing one.
const SPOTS = { 0: [], 1: [4], 2: [2, 6], 3: [2, 4, 6], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8] };
const SIX = { h: [0, 1, 2, 6, 7, 8], v: [0, 2, 3, 5, 6, 8] };
const GRID = [26, 50, 74];

function pipsSvg(value, ox, oy, upright) {
  const spots = value === 6 ? SIX[upright ? 'v' : 'h'] : SPOTS[value];
  return spots.map((i) => `<circle cx="${ox + GRID[i % 3]}" cy="${oy + GRID[Math.floor(i / 3)]}" r="9.5"/>`).join('');
}

/**
 * One face-up tile. `first` is the left (or top, when upright) half.
 * The SVG fills its box; give the box a 2:1 or 1:2 shape.
 */
export function tileSvg(first, second, upright = false) {
  const vb = upright ? '0 0 100 200' : '0 0 200 100';
  const [w, h] = upright ? [100, 200] : [200, 100];
  const groove = upright ? `<line x1="14" y1="100" x2="86" y2="100"/>` : `<line x1="100" y1="14" x2="100" y2="86"/>`;
  const p2 = upright ? pipsSvg(second, 0, 100, true) : pipsSvg(second, 100, 0, false);
  return `<svg class="kz-svg" viewBox="${vb}" aria-hidden="true">`
    + `<rect class="kz-face" x="3" y="3" width="${w - 6}" height="${h - 6}" rx="14"/>`
    + `<rect class="kz-shine" x="9" y="7" width="${w - 18}" height="${(h - 14) * 0.42}" rx="10"/>`
    + `<g class="kz-groove">${groove}</g>`
    + `<g class="kz-pips">${pipsSvg(first, 0, 0, upright)}${p2}</g>`
    + `<circle class="kz-pin" cx="${w / 2}" cy="${h / 2}" r="5.5"/>`
    + '</svg>';
}

/** A face-down tile (other players' hands, the bazaar). */
export function backSvg(upright = true) {
  const vb = upright ? '0 0 100 200' : '0 0 200 100';
  const [w, h] = upright ? [100, 200] : [200, 100];
  return `<svg class="kz-svg" viewBox="${vb}" aria-hidden="true">`
    + `<rect class="kz-back" x="3" y="3" width="${w - 6}" height="${h - 6}" rx="14"/>`
    + `<rect class="kz-back-line" x="13" y="13" width="${w - 26}" height="${h - 26}" rx="8"/>`
    + `<circle class="kz-pin" cx="${w / 2}" cy="${h / 2}" r="7"/>`
    + '</svg>';
}

/** A hand tile as a button: upright, smaller number on top. */
export function handTileHtml(tile, cls = '') {
  const [a, b] = ends(tile);
  return `<button type="button" class="kz-tile v hand ${cls}" data-tile="${tile}" aria-label="${a} ${b}">${tileSvg(a, b, true)}</button>`;
}

/** A small lying tile for text, lists and the rules sheet. */
export function miniTile(tile, cls = '') {
  const [a, b] = ends(tile);
  return `<span class="kz-tile h mini ${cls}">${tileSvg(a, b, false)}</span>`;
}

/** A row of face-down tiles, showing at most `max` and a count. */
export function backsHtml(n, max = 7) {
  const shown = Math.min(n, max);
  let html = '';
  for (let i = 0; i < shown; i++) html += `<span class="kz-tile v back">${backSvg(true)}</span>`;
  return `<span class="kz-backs">${html}</span>`;
}

// Tessera's own tile: a cream tile (same as Mahjong's) with a colored band across
// the top, the number in that color, and a shape mark below it, so color is
// never the only cue:
//   violet ● circle   coral ▲ triangle   teal ■ square   saffron ◆ diamond
// The joker is a "wild" tile: a four-color mosaic with a star.
// Shared by the phone, the TV and the how-to sheet.

import { parseTile } from './tiles.js';
import { escapeHtml, BOT_ICON } from '../../core/ui/html.js';

export { escapeHtml, BOT_ICON };

const SHAPES = {
  violet: '<circle cx="10" cy="10" r="8"/>',
  coral: '<path d="M10 1.5 19 18H1z"/>',
  teal: '<rect x="2.5" y="2.5" width="15" height="15" rx="1.5"/>',
  saffron: '<path d="M10 0.5 19.5 10 10 19.5 0.5 10z"/>',
};

const WILD_FACE = `<svg class="wild-face" viewBox="0 0 40 40" aria-hidden="true">
  <path d="M20 2 38 20 20 38 2 20z" fill="none" stroke="currentColor" stroke-width="2" opacity=".35"/>
  <path d="M20 2 20 20 2 20z" fill="var(--ts-violet)"/><path d="M20 2 38 20 20 20z" fill="var(--ts-coral)"/>
  <path d="M38 20 20 38 20 20z" fill="var(--ts-teal)"/><path d="M2 20 20 20 20 38z" fill="var(--ts-saffron)"/>
  <path d="M20 9.5l2.9 6.6 7.1.6-5.4 4.7 1.6 7-6.2-3.7-6.2 3.7 1.6-7-5.4-4.7 7.1-.6z" fill="#fffaf0" stroke="#292036" stroke-width="1.2" stroke-linejoin="round"/>
</svg>`;

export const shapeSvg = (color) => `<svg class="mark" viewBox="0 0 20 20" aria-hidden="true">${SHAPES[color]}</svg>`;

/** One tile. `cls` adds classes; `attrs` replaces data-id (e.g. for holes). */
export function tileHtml(id, cls = '', { attr = 'data-id' } = {}) {
  const t = parseTile(id);
  if (t.joker) return `<div class="tile wild ${cls}" ${attr}="${id}" aria-label="joker">${WILD_FACE}</div>`;
  return `<div class="tile c-${t.color} ${cls}" ${attr}="${id}" aria-label="${t.color} ${t.num}"><span class="num">${t.num}</span>${shapeSvg(t.color)}</div>`;
}

/** A small tile row for messages and the how-to sheet. */
export const miniRow = (ids) => `<span class="mini-row">${ids.map((id) => tileHtml(id, 'mini')).join('')}</span>`;

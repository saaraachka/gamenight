// Whiskers cards, drawn as SVG. Every card is a cat: a cream border, a
// coloured face, and a cat-head silhouette behind the number or symbol. Each
// colour has its own emblem in the corners (paw, fish, yarn, mouse), so the
// colours can be told apart without colour vision. Calicos are dark, with a
// patchwork cat in all four colours.

import { colorOf, valueOf, isWild, COLOR_NAME, label } from './cards.js';
import { escapeHtml } from '../../core/ui/html.js';

export { escapeHtml, BOT_ICON } from '../../core/ui/html.js';

export const HUE = { P: '#ef8a2b', F: '#16a596', Y: '#8b5bd9', M: '#e0507f' };
const DARK = '#241f2e';
const CREAM = '#fbf5e9';

// ---------------------------------------------------------------- emblems (0..100 box)

const EMBLEM = {
  P: (f) => `<g fill="${f}"><ellipse cx="50" cy="66" rx="22" ry="18"/><ellipse cx="22" cy="42" rx="9" ry="12" transform="rotate(-24 22 42)"/><ellipse cx="40" cy="25" rx="9" ry="12" transform="rotate(-6 40 25)"/><ellipse cx="60" cy="25" rx="9" ry="12" transform="rotate(6 60 25)"/><ellipse cx="78" cy="42" rx="9" ry="12" transform="rotate(24 78 42)"/></g>`,
  F: (f, bg) => `<g fill="${f}"><path d="M10 50 C26 22 60 22 74 50 C60 78 26 78 10 50Z"/><path d="M70 50 L94 28 L88 50 L94 72Z"/><circle cx="28" cy="45" r="5" fill="${bg}"/></g>`,
  Y: (f, bg) => `<g><circle cx="50" cy="50" r="34" fill="${f}"/><g fill="none" stroke="${bg}" stroke-width="4.5" stroke-linecap="round"><path d="M22 38 Q50 52 78 36"/><path d="M18 56 Q50 72 82 54"/><path d="M32 80 Q46 60 70 78"/><path d="M36 18 Q30 50 42 82"/></g><path d="M80 70 Q96 78 88 96" fill="none" stroke="${f}" stroke-width="5" stroke-linecap="round"/></g>`,
  M: (f, bg) => `<g fill="${f}"><path d="M12 66 Q16 36 52 38 Q76 40 90 62 Q72 72 42 72 Q20 72 12 66Z"/><circle cx="54" cy="34" r="13"/><circle cx="54" cy="34" r="6" fill="${bg}" opacity="0.55"/><circle cx="76" cy="54" r="3.6" fill="${bg}"/><path d="M14 66 Q-2 62 6 42" fill="none" stroke="${f}" stroke-width="5" stroke-linecap="round"/></g>`,
};

const ICON = {
  // Nap: a crescent moon and a little z.
  N: (f) => `<g fill="${f}"><path d="M58 14 A36 36 0 1 0 88 66 A29 29 0 1 1 58 14Z"/><text x="70" y="38" font-size="26" font-weight="900" font-family="system-ui, sans-serif">z</text></g>`,
  // Zoomies: two chasing arrows.
  Z: (f) => `<g fill="none" stroke="${f}" stroke-width="10" stroke-linecap="round"><path d="M22 52 A28 28 0 0 1 72 30"/><path d="M78 48 A28 28 0 0 1 28 70"/></g><g fill="${f}"><path d="M64 14 L86 30 L62 42Z"/><path d="M36 86 L14 70 L38 58Z"/></g>`,
  // Swipe: three claw marks.
  D: (f) => `<g fill="none" stroke="${f}" stroke-width="9" stroke-linecap="round"><path d="M30 14 Q42 48 26 88"/><path d="M52 10 Q64 48 48 90"/><path d="M74 14 Q86 48 70 88"/></g>`,
};

/** A cat's head made of four colour patches. */
function calicoHead(cx, cy, r) {
  const pt = (deg, rr = r) => [cx + rr * Math.cos((deg * Math.PI) / 180), cy + rr * Math.sin((deg * Math.PI) / 180)].map((n) => n.toFixed(2)).join(' ');
  const wedge = (a, b, fill) => `<path d="M${cx} ${cy} L${pt(a)} A${r} ${r} 0 0 1 ${pt(b)}Z" fill="${fill}"/>`;
  const ear = (side, fill) => {
    const x = cx + side * r * 0.62;
    return `<path d="M${x - side * r * 0.42} ${cy - r * 0.62} L${x + side * r * 0.12} ${cy - r * 1.32} L${x + side * r * 0.42} ${cy - r * 0.36}Z" fill="${fill}"/>`;
  };
  return ear(-1, HUE.P) + ear(1, HUE.F)
    + wedge(180, 270, HUE.P) + wedge(270, 360, HUE.F) + wedge(0, 90, HUE.Y) + wedge(90, 180, HUE.M)
    + `<ellipse cx="${cx - r * 0.38}" cy="${cy - r * 0.08}" rx="${r * 0.13}" ry="${r * 0.19}" fill="${DARK}"/>`
    + `<ellipse cx="${cx + r * 0.38}" cy="${cy - r * 0.08}" rx="${r * 0.13}" ry="${r * 0.19}" fill="${DARK}"/>`
    + `<path d="M${cx - r * 0.1} ${cy + r * 0.22} L${cx + r * 0.1} ${cy + r * 0.22} L${cx} ${cy + r * 0.34}Z" fill="${CREAM}"/>`
    + `<g stroke="${CREAM}" stroke-width="${(r * 0.05).toFixed(2)}" stroke-linecap="round"><path d="M${cx - r * 0.3} ${cy + r * 0.32} L${cx - r * 0.85} ${cy + r * 0.2}"/><path d="M${cx - r * 0.3} ${cy + r * 0.42} L${cx - r * 0.85} ${cy + r * 0.5}"/><path d="M${cx + r * 0.3} ${cy + r * 0.32} L${cx + r * 0.85} ${cy + r * 0.2}"/><path d="M${cx + r * 0.3} ${cy + r * 0.42} L${cx + r * 0.85} ${cy + r * 0.5}"/></g>`;
}

/** Place a 100x100 drawing at (x, y) with size w. */
const at = (svg, x, y, w) => `<g transform="translate(${x} ${y}) scale(${w / 100})">${svg}</g>`;

/** The corner mark: the number, or +2 / +4, or a small symbol. */
function corner(card, ink, bg) {
  const v = valueOf(card);
  const txt = (t) => `<text x="13" y="24" text-anchor="middle" font-size="${t.length > 1 ? 15 : 20}" font-weight="900" fill="${ink}" font-family="system-ui, sans-serif">${t}</text>`;
  let mark;
  if (/[0-9]/.test(v)) mark = txt(v);
  else if (v === 'D') mark = txt('+2');
  else if (v === 'X') mark = txt('+4');
  else if (v === 'W') mark = at(calicoHead(50, 58, 30), 2, 9, 22);
  else mark = at(ICON[v](ink), 3, 8, 20);
  const emblem = isWild(card) ? '' : at(EMBLEM[colorOf(card)](ink, bg), 5, 30, 16);
  return mark + emblem;
}

const SILHOUETTE = (fill) => `<g fill="${fill}"><path d="M22 60 L26 24 L46 44Z"/><path d="M78 60 L74 24 L54 44Z"/><circle cx="50" cy="74" r="33"/></g>`;

/** The whole card face as an SVG string (viewBox 100x140). */
export function cardSvg(card) {
  const wild = isWild(card);
  const v = valueOf(card);
  const bg = wild ? DARK : HUE[colorOf(card)];
  const ink = CREAM;
  let centre;
  if (/[0-9]/.test(v)) {
    centre = `<text x="50" y="96" text-anchor="middle" font-size="54" font-weight="900" fill="${ink}" stroke="${DARK}" stroke-width="2.5" paint-order="stroke" font-family="system-ui, sans-serif">${v}</text>`
      + (v === '6' || v === '9' ? `<rect x="36" y="101" width="28" height="4" rx="2" fill="${ink}"/>` : '');
  } else if (v === 'W') {
    centre = calicoHead(50, 78, 27);
  } else if (v === 'X') {
    centre = calicoHead(50, 64, 21) + `<text x="50" y="110" text-anchor="middle" font-size="24" font-weight="900" fill="${ink}" font-family="system-ui, sans-serif">+4</text>`;
  } else if (v === 'D') {
    centre = at(ICON.D(ink), 29, 38, 42) + `<text x="50" y="106" text-anchor="middle" font-size="22" font-weight="900" fill="${ink}" font-family="system-ui, sans-serif">+2</text>`;
  } else {
    centre = at(ICON[v](ink), 22, 44, 56);
  }
  return `<svg class="wk-svg" viewBox="0 0 100 140" aria-hidden="true">`
    + `<rect x="1.5" y="1.5" width="97" height="137" rx="11" fill="${CREAM}" stroke="#292036" stroke-width="3"/>`
    + `<rect x="5" y="5" width="90" height="130" rx="8" fill="${bg}"/>`
    + SILHOUETTE(wild ? 'rgba(255,255,255,0.07)' : 'rgba(255,255,255,0.2)')
    + centre
    + `<g transform="translate(5 5)">${corner(card, ink, bg)}</g>`
    + `<g transform="rotate(180 50 70) translate(5 5)">${corner(card, ink, bg)}</g>`
    + `</svg>`;
}

/** The back: midnight plum, a ring of paw prints around a sleeping cat's eye. */
export function backSvg() {
  const paws = Array.from({ length: 8 }, (_, i) => {
    const a = (i / 8) * Math.PI * 2;
    return at(EMBLEM.P('rgba(255,207,63,0.55)'), 50 + 32 * Math.cos(a) - 6, 70 + 44 * Math.sin(a) - 6, 12);
  }).join('');
  return `<svg class="wk-svg" viewBox="0 0 100 140" aria-hidden="true">`
    + `<rect x="1.5" y="1.5" width="97" height="137" rx="11" fill="${CREAM}" stroke="#292036" stroke-width="3"/>`
    + `<rect x="5" y="5" width="90" height="130" rx="8" fill="#3a2a5c"/>`
    + `<rect x="10" y="10" width="80" height="120" rx="6" fill="none" stroke="rgba(255,207,63,0.6)" stroke-width="1.5"/>`
    + paws
    + `<g transform="translate(50 70)"><path d="M-18 0 Q0 -16 18 0 Q0 16 -18 0Z" fill="#ffcf3f"/><ellipse rx="3.5" ry="11" fill="#241f2e"/></g>`
    + `</svg>`;
}

/** A card in a hand or on the table. */
export function cardHtml(card, cls = '') {
  return `<button type="button" class="wk-card ${cls}" data-card="${card}" aria-label="${escapeHtml(label(card))}">${cardSvg(card)}</button>`;
}
/** A card that's only looked at. */
export function cardFace(card, cls = '') {
  return `<span class="wk-card ${cls}" title="${escapeHtml(label(card))}">${cardSvg(card)}</span>`;
}
export const miniCard = (card) => cardFace(card, 'mini');
export const backHtml = (cls = '') => `<span class="wk-card back ${cls}">${backSvg()}</span>`;

/** A fanned row of n card backs (capped so big hands stay tidy). */
export function fanHtml(n, cap = 10) {
  const shown = Math.min(n, cap);
  return `<span class="wk-fan" style="--n:${shown}">${Array.from({ length: shown }, () => backHtml()).join('')}</span>`;
}

/** A colour swatch with its emblem: "the fish colour". */
export function colorChip(c, cls = '') {
  if (!c) return '';
  return `<span class="wk-chip ${cls}" style="--hue:${HUE[c]}"><svg viewBox="0 0 100 100" aria-hidden="true">${EMBLEM[c]('#fff', HUE[c])}</svg>${COLOR_NAME[c]}</span>`;
}
export const emblemSvg = (c, fill = '#fff') => `<svg viewBox="0 0 100 100" aria-hidden="true">${EMBLEM[c](fill, HUE[c])}</svg>`;

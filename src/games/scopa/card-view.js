// Scopa's card faces for the phone, the TV and the rules sheet. Sizes scale
// from --cardw on a container. Faces carry `sc-card` so their styles stay
// scoped; backs use Game Night's shared card back.
// Two looks, picked in the lobby: Italian suits (coins, cups, swords, clubs,
// drawn as small SVGs) or the French suits most people have at home.

import { escapeHtml } from '../../core/ui/html.js';
import { valueOf, suitOf, italianRank, frenchRank, FRENCH, FACE_NAME, SUIT_NAME, SETTEBELLO, cardLabel } from './cards.js';

export { escapeHtml, BOT_ICON } from '../../core/ui/html.js';

/** Italian suit icons, 24×24. */
export const SUIT_SVG = {
  D: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10" fill="#e8b93e" stroke="#9a6b12" stroke-width="1.6"/><circle cx="12" cy="12" r="6.2" fill="none" stroke="#9a6b12" stroke-width="1.3"/><circle cx="12" cy="12" r="2.4" fill="#c0392b"/></svg>',
  C: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4.5 3.5h15c0 5.4-3.2 9-7.5 9s-7.5-3.6-7.5-9z" fill="#d23a2f" stroke="#8a1c15" stroke-width="1.3"/><path d="M4.8 5.2h14.4" stroke="#f3c64a" stroke-width="1.4"/><rect x="10.9" y="12.4" width="2.2" height="5" fill="#e8b93e" stroke="#9a6b12" stroke-width=".8"/><path d="M6.8 21.2c0-2.3 2.3-3.9 5.2-3.9s5.2 1.6 5.2 3.9z" fill="#e8b93e" stroke="#9a6b12" stroke-width="1.1"/></svg>',
  S: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 1.2l2.1 3.2v11h-4.2v-11z" fill="#c9d6e3" stroke="#28518f" stroke-width="1.2" stroke-linejoin="round"/><path d="M12 3.5v11.5" stroke="#28518f" stroke-width=".8"/><rect x="5.6" y="15.2" width="12.8" height="2.4" rx="1.2" fill="#28518f"/><rect x="10.9" y="17.6" width="2.2" height="3.6" fill="#8a5a2b"/><circle cx="12" cy="22" r="1.5" fill="#28518f"/></svg>',
  B: '<svg viewBox="0 0 24 24" aria-hidden="true"><g transform="rotate(32 12 12)"><path d="M10.4 22.5l-1.3-17a2.9 2.9 0 0 1 5.8 0l-1.3 17z" fill="#5f8f2a" stroke="#2f5212" stroke-width="1.2" stroke-linejoin="round"/><circle cx="10.1" cy="9.5" r="1.3" fill="#2f5212"/><circle cx="13.8" cy="13.5" r="1.2" fill="#2f5212"/><circle cx="10.6" cy="17.4" r="1.1" fill="#2f5212"/></g></svg>',
};

let deckStyle = 'italian';
/** The table and phones call this whenever settings arrive. */
export function setDeckStyle(style) { deckStyle = style === 'french' ? 'french' : 'italian'; }
export const getDeckStyle = () => deckStyle;
export const label = (c) => cardLabel(c, deckStyle);

/** Inline suit symbol for text (SVG for Italian, the glyph for French). */
export function suitIcon(s, cls = 'si') {
  return deckStyle === 'french' ? `<span class="${cls} fr ${s === 'D' || s === 'C' ? 'red' : ''}">${FRENCH[s]}</span>` : `<span class="${cls}">${SUIT_SVG[s]}</span>`;
}

/**
 * @param {string} c        card id like "7D"
 * @param {object} o
 * @param {string} [o.cls]  extra classes
 * @param {object} [o.attrs] extra attributes
 */
export function cardHtml(c, { cls = '', attrs = {} } = {}) {
  const v = valueOf(c);
  const s = suitOf(c);
  const fr = deckStyle === 'french';
  const r = fr ? frenchRank(v) : italianRank(v);
  const sym = fr ? FRENCH[s] : SUIT_SVG[s];
  const face = v >= 8;
  const classes = ['card', 'sc-card', `s-${s}`, fr ? 'fr' : 'it', fr && (s === 'D' || s === 'C') ? 'red' : '', face ? 'face' : '', c === SETTEBELLO ? 'settebello' : '', cls].filter(Boolean).join(' ');
  const extra = Object.entries(attrs).map(([k, val]) => ` ${k}="${escapeHtml(val)}"`).join('');
  const cap = face ? `<span class="face-cap">${fr ? r : FACE_NAME[v]}<em>${v}</em></span>` : '';
  return `<div class="${classes}" data-card="${c}"${extra} aria-label="${escapeHtml(cardLabel(c, deckStyle))}">`
    + `<span class="corner tl"><b>${r}</b><i>${sym}</i></span>`
    + `<span class="pip">${sym}</span>${cap}`
    + `<span class="corner br"><b>${r}</b><i>${sym}</i></span>`
    + (c === SETTEBELLO ? '<span class="sb-tag" aria-hidden="true">★</span>' : '')
    + `</div>`;
}

export function backHtml(cls = '') {
  return `<div class="card back ${cls}" aria-hidden="true"></div>`;
}

/** A fanned row of n card backs (capped so big hands stay tidy). */
export function fanHtml(n, cap = 12) {
  const shown = Math.min(n, cap);
  let h = '';
  for (let i = 0; i < shown; i++) h += backHtml();
  return `<div class="fan" style="--n:${shown}">${h}</div>`;
}

/** A face-down captured pile with its count, for seats and chips. */
export function pileHtml(n) {
  const layers = Math.min(4, Math.ceil(n / 6));
  let h = '';
  for (let i = 0; i < layers; i++) h += backHtml();
  return `<div class="pile-stack" style="--layers:${layers}">${h}<span class="pile-n">${n}</span></div>`;
}

export { SUIT_NAME };

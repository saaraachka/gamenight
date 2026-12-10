// Card markup shared by the table and the phones. Sizes scale from --cw.

import { escapeHtml } from "../../core/ui/html.js";
import { rankOf, suitOf, rankLabel, SUIT_SYMBOL, RED } from './cards.js';

export { escapeHtml, BOT_ICON } from '../../core/ui/html.js';


/**
 * @param {string} c         card id like "10H"
 * @param {object} o
 * @param {string} [o.trump] trump suit; trump cards get the gold outline
 * @param {string} [o.cls]   extra classes
 * @param {object} [o.attrs] extra attributes
 */
export function cardHtml(c, { trump = null, cls = '', attrs = {} } = {}) {
  const r = rankLabel(rankOf(c));
  const s = suitOf(c);
  const sym = SUIT_SYMBOL[s];
  const classes = ['card', RED.has(s) ? 'red' : 'black', s === trump ? 'trump' : '', cls].filter(Boolean).join(' ');
  const extra = Object.entries(attrs).map(([k, v]) => ` ${k}="${escapeHtml(v)}"`).join('');
  return `<div class="${classes}" data-card="${c}"${extra} aria-label="${r}${sym}${s === trump ? ' (trump)' : ''}">`
    + `<span class="corner tl"><b>${r}</b><i>${sym}</i></span>`
    + `<span class="pip">${sym}</span>`
    + `<span class="corner br"><b>${r}</b><i>${sym}</i></span>`
    + (s === trump ? '<span class="trump-tag" aria-hidden="true">★</span>' : '')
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

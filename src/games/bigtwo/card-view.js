// Card markup for Big Two (2 is the top rank, so labels come from this game's
// cards.js). Sizes scale from --cw; the card styles are shared in cards.css.

import { escapeHtml } from '../../core/ui/html.js';
import { rankOf, suitOf, rankLabel, SUIT_SYMBOL, RED } from './cards.js';

export { escapeHtml, BOT_ICON } from '../../core/ui/html.js';

export function cardHtml(c, { cls = '', attrs = {} } = {}) {
  const r = rankLabel(rankOf(c));
  const s = suitOf(c);
  const sym = SUIT_SYMBOL[s];
  const classes = ['card', RED.has(s) ? 'red' : 'black', cls].filter(Boolean).join(' ');
  const extra = Object.entries(attrs).map(([k, v]) => ` ${k}="${escapeHtml(v)}"`).join('');
  return `<div class="${classes}" data-card="${c}"${extra} aria-label="${r}${sym}">`
    + `<span class="corner tl"><b>${r}</b><i>${sym}</i></span>`
    + `<span class="pip">${sym}</span>`
    + `<span class="corner br"><b>${r}</b><i>${sym}</i></span>`
    + `</div>`;
}

export function backHtml(cls = '') {
  return `<div class="card back ${cls}" aria-hidden="true"></div>`;
}

/** A fanned row of n card backs (capped so big hands stay tidy). */
export function fanHtml(n, cap = 13) {
  const shown = Math.min(n, cap);
  let h = '';
  for (let i = 0; i < shown; i++) h += backHtml();
  return `<div class="fan" style="--n:${shown}">${h}</div>`;
}

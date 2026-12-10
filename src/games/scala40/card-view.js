// Card markup shared by the Scala 40 table and phones, from the original
// repo. Faces carry the `s4-card` class so their size follows --cardw on a
// container (see scala40.css); backs are Game Night's shared back.

import { rankOf, suitOf, rankLabel, isJoker, SUIT_SYMBOL, RED } from './cards.js';
import { jokerStandsFor } from './melds.js';
import { escapeHtml, BOT_ICON } from '../../core/ui/html.js';

export { escapeHtml, BOT_ICON };

const JOKER_FACE = '<svg class="joker-face" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 9l4 3 2-6 3 5 3-5 2 6 4-3-2 9H5z" fill="currentColor"/><circle cx="3" cy="8" r="1.6" fill="currentColor"/><circle cx="9" cy="5.5" r="1.6" fill="currentColor"/><circle cx="15" cy="5.5" r="1.6" fill="currentColor"/><circle cx="21" cy="8" r="1.6" fill="currentColor"/><rect x="5" y="19" width="14" height="2.2" rx="1" fill="currentColor"/></svg>';

/**
 * @param {string} c        card id like "10Ha" or "X1"
 * @param {object} o
 * @param {string} [o.cls]  extra classes
 * @param {object} [o.attrs] extra attributes
 * @param {string} [o.tag]  small label in the corner (e.g. "taken")
 * @param {string} [o.stands] for a joker on the table: what it stands for
 */
export function cardHtml(c, { cls = '', attrs = {}, tag = '', stands = '' } = {}) {
  const extra = Object.entries(attrs).map(([k, v]) => ` ${k}="${escapeHtml(v)}"`).join('');
  const tagHtml = tag ? `<span class="card-tag">${escapeHtml(tag)}</span>` : '';
  if (isJoker(c)) {
    return `<div class="card s4-card joker ${cls}" data-card="${c}"${extra} aria-label="Joker${stands ? ` as ${escapeHtml(stands)}` : ''}">`
      + `<span class="corner tl">${standsCorner(stands)}</span>${JOKER_FACE}`
      + (stands ? `<span class="stands">${escapeHtml(stands)}</span>` : '<span class="jk-word">JOKER</span>')
      + tagHtml + `</div>`;
  }
  const r = rankLabel(rankOf(c));
  const s = suitOf(c);
  const sym = SUIT_SYMBOL[s];
  const classes = ['card', 's4-card', RED.has(s) ? 'red' : 'black', cls].filter(Boolean).join(' ');
  return `<div class="${classes}" data-card="${c}"${extra} aria-label="${r}${sym}">`
    + `<span class="corner tl"><b>${r}</b><i>${sym}</i></span>`
    + `<span class="pip">${sym}</span>`
    + `<span class="corner br"><b>${r}</b><i>${sym}</i></span>`
    + tagHtml + `</div>`;
}

function standsCorner(stands) {
  if (!stands) return '<b>★</b>';
  const sym = /[♠♥♣♦]$/.test(stands) ? stands.slice(-1) : '';
  return `<b>${escapeHtml(sym ? stands.slice(0, -1) : stands)}</b>${sym ? `<i>${sym}</i>` : '<i>★</i>'}`;
}

export function backHtml(cls = '') {
  return `<div class="card back ${cls}" aria-hidden="true"></div>`;
}

/** A fanned row of n card backs (capped so big hands stay tidy). */
export function fanHtml(n, cap = 14) {
  const shown = Math.min(n, cap);
  let h = '';
  for (let i = 0; i < shown; i++) h += backHtml();
  return `<div class="fan" style="--n:${shown}">${h}</div>`;
}

/** A meld laid on the table: its cards overlapping in a row. */
export function meldHtml(m, { cls = '', fresh = new Set(), attrs = {} } = {}) {
  const extra = Object.entries(attrs).map(([k, v]) => ` ${k}="${escapeHtml(v)}"`).join('');
  const stands = m.jokerRep ? jokerStandsFor(m).replace(/ \(.*\)$/, '') : '';
  const cards = m.cards.map((c) => cardHtml(c, { cls: fresh.has(c) ? 'fresh' : '', stands: isJoker(c) ? stands : '' })).join('');
  return `<div class="meld ${m.type} ${cls}" data-meld="${m.id}"${extra}><div class="meld-cards">${cards}</div><span class="meld-pts">${m.points}</span></div>`;
}

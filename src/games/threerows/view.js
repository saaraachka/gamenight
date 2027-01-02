// Bits shared by the phone and the TV.
import { escapeHtml } from '../../core/ui/html.js';
import { rankOf, suitOf, rankLabel, SUIT_SYMBOL, RED } from './poker.js';
import { REVEAL_AT } from './cues.js';

export function cardHtml(c, cls = '') {
  const r = rankLabel(rankOf(c));
  const s = suitOf(c);
  const sym = SUIT_SYMBOL[s];
  return `<div class="card ${RED.has(s) ? 'red' : 'black'} ${cls}" data-card="${c}" aria-label="${r}${sym}">`
    + `<span class="corner tl"><b>${r}</b><i>${sym}</i></span><span class="pip">${sym}</span><span class="corner br"><b>${r}</b><i>${sym}</i></span></div>`;
}
export const backHtml = () => '<div class="card back" aria-hidden="true"></div>';
export const slotHtml = () => '<span class="tr-slot" aria-hidden="true"></span>';
/** With a real minus sign; `plus` goes before a gain. */
export const signed = (n, plus = '+') => (n > 0 ? `${plus}${n}` : n < 0 ? `−${-n}` : '0');
export const pointsHtml = (n) => `<span class="tr-pts ${n > 0 ? 'up' : n < 0 ? 'down' : ''}">${signed(n)}</span>`;
export const names = (list) => escapeHtml(list.length < 2 ? list.join('') : `${list.slice(0, -1).join(', ')} and ${list.at(-1)}`);

/** Counts a reveal up: step 0 is face down, 1–3 a row each, 4 the points. */
export function createReveal(onStep) {
  let key = null;
  let step = 4;
  let timers = [];
  const stop = () => { timers.forEach(clearTimeout); timers = []; };
  return {
    get step() { return step; },
    /** Call on every update. A page opened in the middle of one sees it all at once. */
    sync(prev, v) {
      const k = v.phase === 'reveal' ? `${v.gameNo}-${v.handNo}` : null;
      if (k === key) return;
      key = k;
      stop();
      step = k && prev?.phase === 'arrange' ? 0 : 4;
      if (!step) timers = REVEAL_AT.map((t, i) => setTimeout(() => { step = i + 1; onStep(); }, t * 1000));
    },
    skip() { stop(); step = 4; onStep(); },
    stop,
  };
}

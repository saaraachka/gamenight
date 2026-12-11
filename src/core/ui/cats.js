// Cat faces for players (public/cats/cat-NN.webp). Bots and old seats without
// a cat fall back to the given HTML (the bot icon or the online dot).
import { BASE } from '../paths.js';
import { CAT_COUNT, cleanCat } from '../ids.js';
import { BOT_ICON, escapeHtml } from './html.js';

export const catUrl = (n) => `${BASE}cats/cat-${String(n).padStart(2, '0')}.webp`;

/** <img> for a cat, or `fallback` when there is none. */
export function catImg(n, { cls = 'cat-face', fallback = '' } = {}) {
  const c = cleanCat(n);
  return c ? `<img class="${cls}" src="${catUrl(c)}" alt="" draggable="false" loading="lazy">` : fallback;
}

/** The picker grid: one button per cat, the current one checked. `taken`
 *  maps cat number -> name of whoever has it; those can't be picked. */
export function catGrid(current, taken = new Map()) {
  const cur = cleanCat(current);
  let html = '';
  for (let i = 1; i <= CAT_COUNT; i++) {
    const who = i === cur ? null : taken.get(i);
    html += who
      ? `<button type="button" class="cat-pick taken" data-cat="${i}" role="radio" aria-checked="false" aria-disabled="true" aria-label="Cat ${i}, taken by ${escapeHtml(who)}"><img src="${catUrl(i)}" alt="" draggable="false"><span class="cat-owner">${escapeHtml(who)}</span></button>`
      : `<button type="button" class="cat-pick" data-cat="${i}" role="radio" aria-checked="${i === cur}" aria-label="Cat ${i}"><img src="${catUrl(i)}" alt="" draggable="false"></button>`;
  }
  return html;
}

/** A player's face for lists: their cat with an online dot (people) or a bot
 *  badge (bots). Seats from before cats existed show just the dot / bot icon.
 *  `editable` makes it a button (data-do="cat") for the player's own row. */
export function avatar(p, online, { editable = false } = {}) {
  const face = catImg(p.cat, { fallback: p.bot ? BOT_ICON : '' });
  const badge = p.bot
    ? (cleanCat(p.cat) ? BOT_ICON.replace('class="bot-icon"', 'class="bot-icon bot-badge"') : '')
    : `<span class="dot ${online ? 'on' : 'off'}"></span>`;
  return editable
    ? `<button type="button" class="avatar" data-do="cat" aria-label="Change your cat">${face}${badge}</button>`
    : `<span class="avatar">${face}${badge}</span>`;
}

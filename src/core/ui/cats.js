// Cat faces for players (public/cats/cat-NN.webp). Bots and old seats without
// a cat fall back to the given HTML (the bot icon or the online dot).
import { BASE } from '../paths.js';
import { CAT_COUNT, cleanCat } from '../ids.js';
import { BOT_ICON, escapeHtml } from './html.js';
import { icon } from './icons.js';

export const catUrl = (n) => `${BASE}cats/cat-${String(n).padStart(2, '0')}.webp`;

// Outfits from the Figma "Wardrobe": every game has a country, and each
// country has six looks (headwear + detail, either can be empty). A cat
// wears look number (cat - 1) % 6, so different cats look different.
const WEAR = (slug) => `${BASE}cats/wear/${slug}.webp`;
export const LOOKS = {
  china: [['douli', 'long-mustache'], ['silk-cap', 'gold-knot'], [null, 'chopsticks'], ['douli', null], ['silk-cap', 'long-mustache'], ['douli', 'chopsticks']],
  russia: [['ushanka', null], ['winter-ushanka', 'red-kerchief'], ['ushanka', 'blue-kerchief'], ['winter-ushanka', null], ['ushanka', 'red-kerchief'], ['winter-ushanka', 'blue-kerchief']],
  italy: [['chef-hat', 'green-kerchief'], ['coppola', 'curled-mustache'], ['chef-hat', 'red-kerchief'], ['coppola', null], ['chef-hat', 'curled-mustache'], ['coppola', 'green-kerchief']],
  // No country for Whiskers and Beadlock: just a bandana, from the kerchiefs above.
  bandana: [[null, 'red-kerchief'], [null, 'blue-kerchief'], [null, 'green-kerchief'], [null, 'blue-kerchief'], [null, 'green-kerchief'], [null, 'red-kerchief']],
  jewish: [['blue-kippah', 'payos'], ['knit-kippah', null], ['black-kippah', 'payos'], ['blue-kippah', null], ['knit-kippah', 'payos'], ['black-kippah', 'blue-kerchief']],
};
/** Which country's wardrobe each game uses. */
export const GAME_LOOK = { durak: 'russia', kozel: 'russia', bigtwo: 'china', mahjong: 'china', scopa: 'italy', scala40: 'italy', tessera: 'jewish', whiskers: 'bandana', beadlock: 'bandana' };

/** Each game's mascot: one of the 24 cats, dressed for the game's country.
 *  Chosen so the home grid shows nine different faces and outfits. */
export const MASCOT = { durak: 2, kozel: 9, bigtwo: 7, scopa: 4, scala40: 14, mahjong: 15, tessera: 13, whiskers: 18, beadlock: 12 };
export const mascotImg = (gameId, cls = 'cat-face') => catImg(MASCOT[gameId] || 1, { cls, game: gameId, eager: true });

/** [headwear, detail] slugs for a cat in a game, or null outside a game. */
export function lookFor(cat, gameId) {
  const set = LOOKS[GAME_LOOK[gameId]];
  const c = cleanCat(cat);
  return set && c ? set[(c - 1) % set.length] : null;
}

/** A cat face, dressed for `game` if given; `fallback` when there's no cat. */
export function catImg(n, { cls = 'cat-face', fallback = '', game = null, eager = true } = {}) {
  const c = cleanCat(n);
  if (!c) return fallback;
  const lazy = eager ? '' : ' loading="lazy"';
  const face = `<img src="${catUrl(c)}" alt="" draggable="false"${lazy}>`;
  const look = lookFor(c, game);
  if (!look) return `<span class="${cls} cat-stack" data-face="${c}">${face}</span>`;
  const layers = look.filter(Boolean).map((w) => `<img src="${WEAR(w)}" alt="" draggable="false"${lazy}>`).join('');
  return `<span class="${cls} cat-stack dressed" data-face="${c}">${face}${layers}</span>`;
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
export function avatar(p, online, { editable = false, game = null } = {}) {
  const face = catImg(p.cat, { fallback: p.bot ? BOT_ICON : '', game });
  const badge = p.bot
    ? (cleanCat(p.cat) ? BOT_ICON.replace('class="bot-icon"', 'class="bot-icon bot-badge"') : '')
    : `<span class="dot ${online ? 'on' : 'off'}"></span>`;
  return editable
    ? `<button type="button" class="avatar" data-do="cat" aria-label="Change your cat">${face}${badge}<span class="edit">${icon('edit')}</span></button>`
    : `<span class="avatar">${face}${badge}</span>`;
}

/** A cat reacting to the game (results screens, events). The art is the
 *  same face; the mood is a short movement (see .react-* in shell.css).
 *  Moods: delighted, disappointed, curious, shocked, side-eye, smug, sleepy. */
export function moodCat(n, mood, game = null, cls = 'mood-cat') {
  return catImg(n, { cls: `${cls} react-${mood}`, game, eager: true });
}

// Tile markup shared by the Mahjong table and phones, from the original repo. Faces are drawn as small
// inline SVGs (no images), and every size scales from --tw (tile width).
// Suited tiles and winds carry a small corner index so beginners can read
// them at a glance.

import { numOf, tileName, WIND_CHAR } from './tiles.js';
import { escapeHtml, BOT_ICON } from '../../core/ui/html.js';

export { escapeHtml, BOT_ICON };

const RED = '#c8202f';
const GREEN = '#17804a';
const BLUE = '#1d4fb8';
const NAVY = '#1b2650';
const CJK = `font-family="'Songti TC','STSong','Noto Serif CJK TC','Noto Serif TC','PMingLiU','Hiragino Mincho ProN',serif" font-weight="900" text-anchor="middle"`;
const NUMERALS = ['一', '二', '三', '四', '五', '六', '七', '八', '九'];
const FLOWER_CHAR = ['梅', '蘭', '菊', '竹'];
const SEASON_CHAR = ['春', '夏', '秋', '冬'];
const DRAGON = [['中', RED], ['發', GREEN]];

const dot = (x, y, r, col) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${col}"/><circle cx="${x}" cy="${y}" r="${r * 0.66}" fill="#fbf7ee"/><circle cx="${x}" cy="${y}" r="${r * 0.36}" fill="${col}"/>`;

const DOTS = {
  1: () => `<circle cx="30" cy="40" r="21" fill="${GREEN}"/><circle cx="30" cy="40" r="16" fill="#fbf7ee"/><circle cx="30" cy="40" r="12.5" fill="${BLUE}"/><circle cx="30" cy="40" r="8.5" fill="#fbf7ee"/><circle cx="30" cy="40" r="5.5" fill="${RED}"/>`,
  2: () => dot(30, 22, 11, GREEN) + dot(30, 58, 11, BLUE),
  3: () => dot(15, 17, 9.5, BLUE) + dot(30, 40, 9.5, RED) + dot(45, 63, 9.5, GREEN),
  4: () => dot(17, 22, 10, BLUE) + dot(43, 22, 10, GREEN) + dot(17, 58, 10, GREEN) + dot(43, 58, 10, BLUE),
  5: () => dot(15, 18, 9, BLUE) + dot(45, 18, 9, GREEN) + dot(30, 40, 9, RED) + dot(15, 62, 9, GREEN) + dot(45, 62, 9, BLUE),
  6: () => dot(18, 15, 8.5, GREEN) + dot(42, 15, 8.5, GREEN) + [44, 65].map((y) => dot(18, y, 8.5, RED) + dot(42, y, 8.5, RED)).join(''),
  7: () => dot(13, 12, 7.5, GREEN) + dot(30, 21, 7.5, GREEN) + dot(47, 30, 7.5, GREEN) + [50, 68].map((y) => dot(19, y, 7.5, RED) + dot(41, y, 7.5, RED)).join(''),
  8: () => [12, 30, 50, 68].map((y) => dot(19, y, 8, BLUE) + dot(41, y, 8, BLUE)).join(''),
  9: () => [[17, BLUE], [40, RED], [63, GREEN]].map(([y, c]) => dot(13, y, 7.8, c) + dot(30, y, 7.8, c) + dot(47, y, 7.8, c)).join(''),
};

const stick = (x, y, h, col) => {
  const top = y - h / 2;
  return `<rect x="${x - 3.4}" y="${top}" width="6.8" height="${h}" rx="3.2" fill="${col}"/>`
    + `<rect x="${x - 4.6}" y="${y - 1.3}" width="9.2" height="2.6" rx="1.2" fill="${col}"/>`
    + `<rect x="${x - 4.6}" y="${top}" width="9.2" height="2.4" rx="1.2" fill="${col}"/>`
    + `<rect x="${x - 4.6}" y="${top + h - 2.4}" width="9.2" height="2.4" rx="1.2" fill="${col}"/>`
    + `<rect x="${x - 0.9}" y="${top + 3}" width="1.8" height="${h - 6}" fill="#fbf7ee" opacity=".55"/>`;
};

const BAMBOO = {
  1: () => `<path d="M30 70c-9-6-14-16-13-27 1-9 7-15 13-15s12 6 13 15c1 11-4 21-13 27z" fill="${GREEN}"/>`
    + `<path d="M30 66c-5-5-8-12-7-20" stroke="#fbf7ee" stroke-width="2" fill="none" opacity=".6"/>`
    + `<circle cx="30" cy="22" r="8" fill="${RED}"/><circle cx="32.5" cy="20.5" r="1.8" fill="#fbf7ee"/>`
    + `<path d="M37 22l7 2-7 2z" fill="#d79a16"/>`
    + `<path d="M24 64c-8 3-13 9-14 12M36 64c8 3 13 9 14 12M30 70v8" stroke="${BLUE}" stroke-width="3" stroke-linecap="round" fill="none"/>`,
  2: () => stick(30, 23, 26, GREEN) + stick(30, 57, 26, BLUE),
  3: () => stick(30, 23, 26, BLUE) + stick(18, 57, 26, GREEN) + stick(42, 57, 26, GREEN),
  4: () => stick(19, 23, 26, BLUE) + stick(41, 23, 26, GREEN) + stick(19, 57, 26, GREEN) + stick(41, 57, 26, BLUE),
  5: () => stick(14, 22, 24, GREEN) + stick(46, 22, 24, BLUE) + stick(30, 40, 24, RED) + stick(14, 58, 24, BLUE) + stick(46, 58, 24, GREEN),
  6: () => [15, 30, 45].map((x) => stick(x, 23, 26, GREEN) + stick(x, 57, 26, BLUE)).join(''),
  7: () => stick(30, 14, 20, RED) + [15, 30, 45].map((x) => stick(x, 40, 20, GREEN) + stick(x, 64, 20, GREEN)).join(''),
  8: () => [12, 24, 36, 48].map((x, i) => stick(x, 23, 26, i % 3 ? GREEN : BLUE) + stick(x, 57, 26, i % 3 ? BLUE : GREEN)).join(''),
  9: () => [15, 40, 65].map((y) => stick(15, y, 21, GREEN) + stick(30, y, 21, RED) + stick(45, y, 21, BLUE)).join(''),
};

function face(t) {
  const n = numOf(t);
  switch (t[0]) {
    case 'd': return DOTS[n]();
    case 'b': return BAMBOO[n]();
    case 'c': return `<text x="30" y="35" font-size="29" fill="${NAVY}" ${CJK}>${NUMERALS[n - 1]}</text><text x="30" y="70" font-size="30" fill="${RED}" ${CJK}>萬</text>`;
    case 'w': return `<text x="30" y="56" font-size="44" fill="${NAVY}" ${CJK}>${WIND_CHAR[n - 1]}</text>`;
    case 'h':
      if (n === 3) return `<rect x="11" y="13" width="38" height="54" rx="5" fill="none" stroke="${BLUE}" stroke-width="4.5"/><rect x="18" y="20" width="24" height="40" rx="2" fill="none" stroke="${BLUE}" stroke-width="1.6"/>`;
      return `<text x="30" y="57" font-size="46" fill="${DRAGON[n - 1][1]}" ${CJK}>${DRAGON[n - 1][0]}</text>`;
    case 'f': return `<text x="31" y="56" font-size="34" fill="#a2338f" ${CJK}>${FLOWER_CHAR[n - 1]}</text><circle cx="45" cy="68" r="7" fill="#a2338f"/><text x="45" y="72" font-size="10" fill="#fff" font-weight="900" text-anchor="middle" font-family="system-ui,sans-serif">${n}</text>`;
    case 's': return `<text x="31" y="56" font-size="34" fill="#cc5a0a" ${CJK}>${SEASON_CHAR[n - 1]}</text><circle cx="45" cy="68" r="7" fill="#cc5a0a"/><text x="45" y="72" font-size="10" fill="#fff" font-weight="900" text-anchor="middle" font-family="system-ui,sans-serif">${n}</text>`;
  }
  return '';
}

const faceCache = new Map();
function faceSvg(t) {
  if (!faceCache.has(t)) faceCache.set(t, `<svg class="face" viewBox="0 0 60 80" aria-hidden="true">${face(t)}</svg>`);
  return faceCache.get(t);
}

/** Small corner label: the number for suits, E/S/W/N for winds. */
function index(t) {
  if ('cdb'.includes(t[0])) return String(numOf(t));
  if (t[0] === 'w') return 'ESWN'[numOf(t) - 1];
  return '';
}

/**
 * @param {string} t        tile id like "b5"
 * @param {object} o
 * @param {string} [o.cls]  extra classes
 * @param {object} [o.attrs] extra attributes
 */
export function tileHtml(t, { cls = '', attrs = {} } = {}) {
  const extra = Object.entries(attrs).map(([k, v]) => ` ${k}="${escapeHtml(v)}"`).join('');
  const idx = index(t);
  return `<div class="tile s-${t[0]}${idx ? ' has-idx' : ''} ${cls}" data-tile="${t}"${extra} aria-label="${escapeHtml(tileName(t))}">${faceSvg(t)}${idx ? `<span class="idx">${idx}</span>` : ''}</div>`;
}

export function backHtml(cls = '') {
  return `<div class="tile back ${cls}" aria-hidden="true"></div>`;
}

/** A melded set, laid out flat. Concealed kongs show their ends face down. */
export function meldHtml(m, { cls = '' } = {}) {
  const tiles = m.tiles.map((t, i) => (m.concealed && m.type === 'kong' && (i === 0 || i === 3) ? backHtml() : tileHtml(t, { cls: m.claimed === t && i === claimedPos(m) ? 'claimed' : '' })));
  return `<div class="meld ${m.type} ${cls}">${tiles.join('')}</div>`;
}
function claimedPos(m) {
  if (!m.claimed) return -1;
  return m.type === 'chow' ? m.tiles.indexOf(m.claimed) : m.tiles.length - 1;
}

/** A row of n tile backs (capped so big hands stay tidy). */
export function wallRowHtml(n, cap = 14) {
  let h = '';
  for (let i = 0; i < Math.min(n, cap); i++) h += backHtml();
  return `<div class="backs">${h}</div>`;
}

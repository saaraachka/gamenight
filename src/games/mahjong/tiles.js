// Tiles are short strings: a suit letter followed by a number.
//   c1–c9  characters (萬)      d1–d9  dots (circles)      b1–b9  bamboo
//   w1–w4  winds: East, South, West, North
//   h1–h3  dragons: Red (中), Green (發), White (白)
//   f1–f4  flowers   s1–s4  seasons   (bonus tiles: set aside, never played)
// A full set is 144 tiles: four of each of the 34 playing tiles, plus the 8 bonus tiles.
// Pure; no DOM.

export const SUITED = ['c', 'd', 'b'];
export const SUIT_NAME = { c: 'Characters', d: 'Dots', b: 'Bamboo' };
export const WIND_NAME = ['East', 'South', 'West', 'North'];
export const WIND_CHAR = ['東', '南', '西', '北'];
export const DRAGON_NAME = ['Red', 'Green', 'White'];
export const FLOWER_NAME = ['Plum', 'Orchid', 'Chrysanthemum', 'Bamboo'];
export const SEASON_NAME = ['Spring', 'Summer', 'Autumn', 'Winter'];

export const suitOf = (t) => t[0];
export const numOf = (t) => Number(t.slice(1));
export const isSuited = (t) => SUITED.includes(t[0]);
export const isHonor = (t) => t[0] === 'w' || t[0] === 'h';
export const isBonus = (t) => t[0] === 'f' || t[0] === 's';
export const isTerminal = (t) => isSuited(t) && (numOf(t) === 1 || numOf(t) === 9);

/** The 34 playing tiles in display order. */
export const KINDS = [
  ...SUITED.flatMap((s) => [1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => s + n)),
  'w1', 'w2', 'w3', 'w4', 'h1', 'h2', 'h3',
];
export const kindIndex = Object.fromEntries(KINDS.map((k, i) => [k, i]));

const ORDER = { c: 0, d: 1, b: 2, w: 3, h: 4, f: 5, s: 6 };
export const tileOrder = (t) => ORDER[t[0]] * 10 + numOf(t);
export const sortTiles = (tiles) => tiles.slice().sort((a, b) => tileOrder(a) - tileOrder(b));

export function tileName(t) {
  const n = numOf(t);
  switch (t[0]) {
    case 'c': return `${n} Character`;
    case 'd': return `${n} Dot`;
    case 'b': return `${n} Bamboo`;
    case 'w': return `${WIND_NAME[n - 1]} Wind`;
    case 'h': return `${DRAGON_NAME[n - 1]} Dragon`;
    case 'f': return `${FLOWER_NAME[n - 1]} (flower ${n})`;
    case 's': return `${SEASON_NAME[n - 1]} (season ${n})`;
  }
  return t;
}

export function makeWall() {
  const wall = [];
  for (const k of KINDS) for (let i = 0; i < 4; i++) wall.push(k);
  for (let n = 1; n <= 4; n++) wall.push(`f${n}`, `s${n}`);
  return wall;
}

export function shuffle(arr, rng = Math.random) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Counts over the 34 kinds. */
export function toCounts(tiles) {
  const c = new Array(34).fill(0);
  for (const t of tiles) if (t in kindIndex) c[kindIndex[t]]++;
  return c;
}

/** Remove one copy of each given tile (multiset difference). */
export function without(tiles, remove) {
  const out = tiles.slice();
  for (const r of remove) {
    const i = out.indexOf(r);
    if (i >= 0) out.splice(i, 1);
  }
  return out;
}

export const countOf = (tiles, t) => tiles.reduce((n, x) => n + (x === t), 0);

/** Deterministic RNG for tests and replays. */
export function seededRng(seed = 1) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13; s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5; s >>>= 0;
    return s / 4294967296;
  };
}

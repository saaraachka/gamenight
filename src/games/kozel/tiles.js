// Domino tiles for Kozel. Pure, no DOM.
//
// A tile id is "a-b" with a <= b, so "0-0" … "6-6": the 28 tiles of a
// double-six set. On the line a placed tile is { t, a, b } where `a` is the
// value facing the left end of the line and `b` the value facing the right.

export const MAX_PIP = 6;
export const TILE_RE = /^([0-6])-([0-6])$/;

export function makeSet() {
  const out = [];
  for (let a = 0; a <= MAX_PIP; a++) for (let b = a; b <= MAX_PIP; b++) out.push(`${a}-${b}`);
  return out;
}

export const ALL_TILES = makeSet();

export function isTile(t) {
  const m = typeof t === 'string' && TILE_RE.exec(t);
  return !!m && Number(m[1]) <= Number(m[2]);
}

/** [a, b] with a <= b. */
export function ends(t) {
  const i = t.indexOf('-');
  return [Number(t.slice(0, i)), Number(t.slice(i + 1))];
}

export const pips = (t) => { const [a, b] = ends(t); return a + b; };
export const isDouble = (t) => { const [a, b] = ends(t); return a === b; };
export const has = (t, v) => { const [a, b] = ends(t); return a === v || b === v; };
/** The other half of a tile from `v` (for a double, `v` itself). */
export const other = (t, v) => { const [a, b] = ends(t); return a === v ? b : a; };

/**
 * What a hand counts at the end of a round: its pips, except that a hand of
 * the 0-0 alone counts 25 when the table plays that rule.
 */
export function handValue(hand, zeroZero25 = true) {
  if (zeroZero25 && hand.length === 1 && hand[0] === '0-0') return 25;
  return hand.reduce((n, t) => n + pips(t), 0);
}

/** Heavier tiles first; equal pips: the one with the bigger half first. */
export function byWeightDesc(a, b) {
  return pips(b) - pips(a) || Math.max(...ends(b)) - Math.max(...ends(a));
}

/** Sort a hand for display: by smaller half, then bigger half. */
export function sortHand(hand) {
  return hand.slice().sort((x, y) => {
    const [a1, b1] = ends(x);
    const [a2, b2] = ends(y);
    return a1 - a2 || b1 - b2;
  });
}

export function shuffle(list, rng = Math.random) {
  const a = list.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Small deterministic RNG for tests and simulations (mulberry32). */
export function seededRng(seed) {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

/** "3-5" -> "3·5" for text. */
export const label = (t) => t.replace('-', '·');

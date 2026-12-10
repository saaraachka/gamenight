// Hand analysis: is this a winning hand, how much is it worth, which tiles
// would complete it, and how far is it from winning. Pure; no DOM.
//
// A melded set ("meld") is {type: 'chow'|'pung'|'kong', tiles: [...], concealed}.
// A chow is a run of three in one suit, a pung three of a kind, a kong four.

import { KINDS, kindIndex, toCounts, numOf, suitOf } from './tiles.js';

const suitedIdx = (i) => i < 27;
const posInSuit = (i) => i % 9; // 0..8
const ORPHANS = [0, 8, 9, 17, 18, 26, 27, 28, 29, 30, 31, 32, 33];

// ------------------------------------------------------------------ shapes

/** Every way to split counts (3k+2 tiles) into k sets and one pair. */
export function decompositions(counts) {
  const out = [];
  const c = counts.slice();
  const sets = [];
  const rec = (pair) => {
    let i = 0;
    while (i < 34 && c[i] === 0) i++;
    if (i === 34) { out.push({ pair, sets: sets.slice() }); return; }
    if (c[i] >= 3) {
      c[i] -= 3; sets.push({ type: 'pung', idx: i });
      rec(pair);
      sets.pop(); c[i] += 3;
    }
    if (suitedIdx(i) && posInSuit(i) <= 6 && c[i + 1] > 0 && c[i + 2] > 0) {
      c[i]--; c[i + 1]--; c[i + 2]--; sets.push({ type: 'chow', idx: i });
      rec(pair);
      sets.pop(); c[i]++; c[i + 1]++; c[i + 2]++;
    }
  };
  for (let p = 0; p < 34; p++) {
    if (c[p] < 2) continue;
    c[p] -= 2;
    rec(p);
    c[p] += 2;
  }
  // The same split can be found more than once (e.g. three identical chows); dedupe.
  const seen = new Set();
  return out.filter((d) => {
    const key = d.pair + ':' + d.sets.map((s) => s.type[0] + s.idx).sort().join(',');
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

const isSevenPairs = (c) => c.reduce((n, x) => n + (x === 2), 0) === 7;
const isThirteenOrphans = (c) => ORPHANS.every((i) => c[i] >= 1) && ORPHANS.some((i) => c[i] === 2) && c.reduce((a, b) => a + b, 0) === 14;

/** Does the concealed part (with the winning tile) make a complete hand? Ignores value. */
export function isWinningShape(concealed, melds = []) {
  if (concealed.length % 3 !== 2) return false;
  const c = toCounts(concealed);
  if (decompositions(c).length) return true;
  if (!melds.length) return isSevenPairs(c) || isThirteenOrphans(c);
  return false;
}

/** Tiles that would complete a hand of 3k+1 concealed tiles. Kinds the player already holds all four of are left out. */
export function waitingTiles(concealed, melds = []) {
  if (concealed.length % 3 !== 1) return [];
  const held = toCounts([...concealed, ...melds.flatMap((m) => m.tiles)]);
  return KINDS.filter((k) => held[kindIndex[k]] < 4 && isWinningShape([...concealed, k], melds));
}

// ------------------------------------------------------------------ value (faan)

export const LIMIT = 13;

/**
 * The best score for a winning hand, or null if it isn't one.
 *   concealed   tiles in hand, including the winning tile
 *   melds       exposed and concealed kongs/pungs/chows
 *   ctx         {winTile, selfDrawn, seatWind 1-4, roundWind 1-4, flowers:[], lastTile, kongDraw}
 * Returns {faan, items:[{name, faan}], limit, shape, sets, pair}
 */
export function scoreHand(concealed, melds, ctx) {
  if (concealed.length % 3 !== 2) return null;
  const c = toCounts(concealed);
  const candidates = [];
  const fullyConcealed = melds.every((m) => m.concealed);

  for (const d of decompositions(c)) {
    const sets = [
      ...melds.map((m) => ({ type: m.type === 'chow' ? 'chow' : 'pung', idx: kindIndex[m.tiles[0]], kong: m.type === 'kong' })),
      ...d.sets,
    ];
    candidates.push(evaluate({ shape: 'standard', sets, pair: d.pair, fullyConcealed, ctx, concealed, melds }));
  }
  if (!melds.length && isSevenPairs(c)) candidates.push(evaluate({ shape: 'sevenPairs', sets: [], pair: null, fullyConcealed, ctx, concealed, melds }));
  if (!melds.length && isThirteenOrphans(c)) candidates.push(evaluate({ shape: 'thirteen', sets: [], pair: null, fullyConcealed, ctx, concealed, melds }));
  if (!candidates.length) return null;
  return candidates.sort((a, b) => b.faan - a.faan)[0];
}

function evaluate({ shape, sets, pair, fullyConcealed, ctx, concealed, melds }) {
  const items = [];
  const add = (name, faan) => items.push({ name, faan });
  const all = [...concealed, ...melds.flatMap((m) => m.tiles)];
  const suits = new Set(all.filter((t) => 'cdb'.includes(t[0])).map(suitOf));
  const honors = all.some((t) => t[0] === 'w' || t[0] === 'h');

  if (shape === 'thirteen') {
    add('Thirteen Orphans', LIMIT);
  } else {
    const pungIdx = sets.filter((s) => s.type === 'pung').map((s) => s.idx);
    const dragonPungs = pungIdx.filter((i) => i >= 31).length;
    const windPungs = pungIdx.filter((i) => i >= 27 && i <= 30);
    const pairIsDragon = pair != null && pair >= 31;
    const pairIsWind = pair != null && pair >= 27 && pair <= 30;

    if (!suits.size && honors) add('All Honors', 10);
    else if (all.every((t) => 'cdb'.includes(t[0]) && (numOf(t) === 1 || numOf(t) === 9))) add('All Terminals', 10);
    else if (suits.size === 1 && !honors) add('Pure One Suit', 7);
    else if (suits.size === 1 && honors) add('Mixed One Suit', 3);

    if (shape === 'sevenPairs') add('Seven Pairs', 4);

    if (shape === 'standard') {
      if (sets.every((s) => s.type === 'pung')) add('All Pungs', 3);
      if (sets.every((s) => s.type === 'chow')) add('All Chows', 1);

      if (dragonPungs === 3) add('Big Three Dragons', 8);
      else if (dragonPungs === 2 && pairIsDragon) add('Small Three Dragons', 5);
      else for (let i = 0; i < dragonPungs; i++) add('Dragon Pung', 1);

      if (windPungs.length === 4) add('Big Four Winds', LIMIT);
      else if (windPungs.length === 3 && pairIsWind) add('Small Four Winds', 10);
      else {
        if (windPungs.includes(26 + ctx.seatWind)) add('Seat Wind Pung', 1);
        if (windPungs.includes(26 + ctx.roundWind)) add('Round Wind Pung', 1);
      }
    }
  }

  if (ctx.selfDrawn) add('Self-Drawn', 1);
  if (fullyConcealed) add('Concealed Hand', 1);
  if (ctx.lastTile) add(ctx.selfDrawn ? 'Last Tile of the Wall' : 'Last Discard', 1);
  if (ctx.kongDraw) add('Win on a Kong Draw', 1);
  const flowers = ctx.flowers || [];
  if (!flowers.length) add('No Bonus Tiles', 1);
  if (flowers.includes(`f${ctx.seatWind}`)) add('Own Flower', 1);
  if (flowers.includes(`s${ctx.seatWind}`)) add('Own Season', 1);

  const raw = items.reduce((n, x) => n + x.faan, 0);
  const faan = Math.min(LIMIT, raw);
  return { faan, items, limit: raw >= LIMIT, shape, sets, pair };
}

/** Points a hand is worth, doubling for the first few faan and then more gently. */
const BASE = [1, 2, 4, 8, 16, 24, 32, 48, 64, 96, 128, 160, 192, 256];
export const basePoints = (faan) => BASE[Math.max(0, Math.min(LIMIT, faan))];

// ------------------------------------------------------------------ distance to winning (shanten)

/**
 * How many tile swaps the hand is from being ready (one away). -1 = already
 * complete, 0 = ready, 1 = one away from ready, and so on.
 * `concealed` is the tiles in hand; `meldCount` the number of melded sets.
 */
export function shanten(concealed, meldCount = 0, sevenPairsPenalty = 0) {
  const c = toCounts(concealed);
  let best = standardShanten(c, meldCount);
  if (meldCount === 0) {
    const pairs = c.reduce((n, x) => n + (x >= 2), 0);
    const kinds = c.reduce((n, x) => n + (x >= 1), 0);
    const sp = 6 - pairs + Math.max(0, 7 - kinds);
    // A penalty steers bots and hints toward ordinary hands unless seven pairs is clearly closer.
    best = sp === -1 ? -1 : Math.min(best, sp + sevenPairsPenalty);
  }
  return best;
}

function standardShanten(counts, meldCount) {
  const c = counts.slice();
  let best = 8;
  const rec = (i, m, t, head) => {
    while (i < 34 && c[i] === 0) i++;
    if (i >= 34) {
      const tt = Math.min(t, 4 - m);
      const s = 8 - 2 * m - tt - (head ? 1 : 0);
      if (s < best) best = s;
      return;
    }
    // A cheap bound: even using every remaining tile perfectly can't beat best.
    if (8 - 2 * m - Math.min(t, 4 - m) - (head ? 1 : 0) - remainingBound(c, i, m, t) >= best) return;
    const s = suitedIdx(i);
    const p = posInSuit(i);
    if (m < 4 && c[i] >= 3) { c[i] -= 3; rec(i, m + 1, t, head); c[i] += 3; }
    if (m < 4 && s && p <= 6 && c[i + 1] && c[i + 2]) { c[i]--; c[i + 1]--; c[i + 2]--; rec(i, m + 1, t, head); c[i]++; c[i + 1]++; c[i + 2]++; }
    if (!head && c[i] >= 2) { c[i] -= 2; rec(i, m, t, true); c[i] += 2; }
    if (m + t < 4) {
      if (c[i] >= 2) { c[i] -= 2; rec(i, m, t + 1, head); c[i] += 2; }
      if (s && p <= 7 && c[i + 1]) { c[i]--; c[i + 1]--; rec(i, m, t + 1, head); c[i]++; c[i + 1]++; }
      if (s && p <= 6 && c[i + 2]) { c[i]--; c[i + 2]--; rec(i, m, t + 1, head); c[i]++; c[i + 2]++; }
    }
    c[i]--; rec(i, m, t, head); c[i]++;
  };
  rec(0, meldCount, 0, false);
  return best;
}

function remainingBound(c, i, m, t) {
  // Upper bound on how much the remaining tiles could still lower the score.
  let n = 0;
  for (let k = i; k < 34; k++) n += c[k];
  const slots = 4 - m;
  return Math.min(n, slots * 2 + 1); // each slot worth at most 2, the head 1
}

/**
 * Rank discards for a hand of 3k+2 tiles: lower shanten first, then more
 * tiles that would improve it. `visible` counts tiles already seen (discards,
 * melds) so dead waits count for less.
 */
export function rankDiscards(concealed, meldCount, visible = new Array(34).fill(0), sp = 1) {
  const own = toCounts(concealed);
  const uniq = [...new Set(concealed)];
  const results = uniq.map((t) => {
    const rest = concealed.slice();
    rest.splice(rest.indexOf(t), 1);
    const sh = shanten(rest, meldCount, sp);
    let accept = 0;
    const accepted = [];
    for (let k = 0; k < 34; k++) {
      const left = 4 - own[k] - visible[k] + (KINDS[k] === t ? 1 : 0);
      if (left <= 0 || !nearHand(rest, k)) continue;
      if (shanten([...rest, KINDS[k]], meldCount, sp) < sh) { accept += left; accepted.push(KINDS[k]); }
    }
    return { tile: t, shanten: sh, accept, accepted, isolation: isolation(t, rest) };
  });
  return results.sort((a, b) => a.shanten - b.shanten || b.accept - a.accept || b.isolation - a.isolation);
}

function nearHand(tiles, k) {
  const kind = KINDS[k];
  if (kind[0] === 'w' || kind[0] === 'h') return tiles.includes(kind);
  const n = numOf(kind);
  return tiles.some((t) => t[0] === kind[0] && Math.abs(numOf(t) - n) <= 2);
}

/** How lonely a tile is: honors and edge tiles with no neighbours score highest. */
function isolation(t, rest) {
  if (t[0] === 'w' || t[0] === 'h') return rest.includes(t) ? 0 : 3;
  const n = numOf(t);
  const near = rest.filter((x) => x[0] === t[0] && Math.abs(numOf(x) - n) <= 2).length;
  return (near ? 0 : 2) + (n === 1 || n === 9 ? 1 : 0);
}

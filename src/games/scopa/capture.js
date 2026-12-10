// Capturing and scoring. Pure; shared by the engine, the bot and the phones
// (so the phone can preview exactly what a card will take).

import { valueOf, suitOf, SUITS, SETTEBELLO } from './cards.js';

/**
 * Every legal capture for playing `card` onto `table`.
 * - If any table card has the same value, you must take exactly one of those
 *   (you choose which). Sums are not allowed then.
 * - Otherwise you must take one group of table cards that adds up to the
 *   card's value, if there is one.
 * - An empty list means the card just goes onto the table.
 * Groups come back smallest first, then in table order.
 */
export function captureOptions(table, card) {
  const v = valueOf(card);
  const singles = table.filter((t) => valueOf(t) === v);
  if (singles.length) return singles.map((t) => [t]);
  const out = [];
  const n = table.length;
  // Tables rarely hold more than ~12 cards, so plain subset enumeration is fine.
  const walk = (start, sum, pick) => {
    if (sum === v && pick.length >= 2) { out.push(pick.slice()); return; }
    if (sum >= v) return;
    for (let i = start; i < n; i++) {
      const tv = valueOf(table[i]);
      if (sum + tv > v) continue;
      pick.push(table[i]);
      walk(i + 1, sum + tv, pick);
      pick.pop();
    }
  };
  walk(0, 0, []);
  return out.sort((a, b) => a.length - b.length);
}

/** Is `take` (any order) exactly one of the legal options? */
export function matchOption(options, take) {
  const key = (g) => g.slice().sort().join(',');
  const k = key(take);
  return options.find((o) => key(o) === k) || null;
}

/** Primiera value of a card: 7 → 21, 6 → 18, A → 16, 5 → 15, 4 → 14, 3 → 13, 2 → 12, faces → 10. */
export const PRIMIERA = { 7: 21, 6: 18, 1: 16, 5: 15, 4: 14, 3: 13, 2: 12, 8: 10, 9: 10, 10: 10 };

/**
 * Best primiera from a pile: the best card in each suit, added up. You need a
 * card in all four suits to count at all (null otherwise).
 */
export function primiera(pile) {
  const best = {};
  for (const c of pile) {
    const s = suitOf(c);
    const p = PRIMIERA[valueOf(c)];
    if (!best[s] || p > best[s].p) best[s] = { p, card: c };
  }
  if (SUITS.some((s) => !best[s])) return { total: null, cards: SUITS.filter((s) => best[s]).map((s) => best[s].card) };
  return { total: SUITS.reduce((t, s) => t + best[s].p, 0), cards: SUITS.map((s) => best[s].card) };
}

/** The single strict leader by `f`, or null on a tie (nobody scores a tied point). */
function leader(rows, f) {
  let top = null;
  let tie = false;
  for (const r of rows) {
    const x = f(r);
    if (x == null) continue;
    if (!top || x > f(top)) { top = r; tie = false; } else if (x === f(top)) tie = true;
  }
  return top && !tie ? top.pid : null;
}

/**
 * Score one hand.
 * @param {Object<string,string[]>} piles  pid -> captured cards
 * @param {Object<string,number>} scope    pid -> scope this hand
 * @returns {{rows, winners}} rows: one per player with the counts and points;
 *   winners: which player (or null) took each of the four table points.
 */
export function scoreHand(order, piles, scope) {
  const rows = order.map((pid) => {
    const pile = piles[pid] || [];
    const pr = primiera(pile);
    return {
      pid,
      cards: pile.length,
      denari: pile.filter((c) => suitOf(c) === 'D').length,
      settebello: pile.includes(SETTEBELLO),
      primiera: pr.total,
      primieraCards: pr.cards,
      scope: scope[pid] || 0,
    };
  });
  const winners = {
    cards: leader(rows, (r) => r.cards),
    denari: leader(rows, (r) => r.denari),
    settebello: rows.find((r) => r.settebello)?.pid ?? null,
    primiera: leader(rows, (r) => r.primiera),
  };
  for (const r of rows) {
    r.points = r.scope
      + (winners.cards === r.pid ? 1 : 0)
      + (winners.denari === r.pid ? 1 : 0)
      + (winners.settebello === r.pid ? 1 : 0)
      + (winners.primiera === r.pid ? 1 : 0);
  }
  return { rows, winners };
}

export const sumOf = (cards) => cards.reduce((t, c) => t + valueOf(c), 0);

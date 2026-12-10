// What a set of cards is worth in Big Two, and whether one play beats another.
// Pure; shared by the engine, the bot and the phones (for live labels and hints).
//
// Legal plays: a single, a pair, three of a kind, or a five-card hand.
// Five-card hands, low to high: straight, flush, full house, four of a kind
// (plus any fifth card), straight flush. A higher kind always beats a lower one.

import { rankOf, suitOf, power, rankLabel, rankPlural, cardLabel, SUIT_SYMBOL, SUITS } from './cards.js';

export const FIVE_KINDS = ['straight', 'flush', 'fullhouse', 'quads', 'straightflush'];
export const KIND_NAME = {
  single: 'Single', pair: 'Pair', triple: 'Three of a kind',
  straight: 'Straight', flush: 'Flush', fullhouse: 'Full house', quads: 'Four of a kind', straightflush: 'Straight flush',
};

/**
 * Classify a play. Returns null when the cards aren't a legal combination,
 * otherwise {kind, size, tier, key, label, cards}. Within one size, compare
 * tier first (five-card kinds), then key.
 */
export function classify(cards) {
  if (!Array.isArray(cards) || !cards.length) return null;
  if (new Set(cards).size !== cards.length) return null;
  const cs = cards.slice().sort((a, b) => power(a) - power(b));
  const n = cs.length;
  const ranks = cs.map(rankOf);
  const top = cs[n - 1];
  const sameRank = ranks.every((r) => r === ranks[0]);
  const base = { size: n, cards: cs, tier: 0 };

  if (n === 1) return { ...base, kind: 'single', key: power(top), label: cardLabel(top) };
  if (n === 2) {
    if (!sameRank) return null;
    return { ...base, kind: 'pair', key: power(top), label: `Pair of ${rankPlural(ranks[0])} (${SUIT_SYMBOL[suitOf(top)]} high)` };
  }
  if (n === 3) {
    if (!sameRank) return null;
    return { ...base, kind: 'triple', key: ranks[0], label: `Three ${rankPlural(ranks[0])}` };
  }
  if (n !== 5) return null;

  const counts = {};
  for (const r of ranks) counts[r] = (counts[r] || 0) + 1;
  const groups = Object.entries(counts).map(([r, c]) => ({ r: Number(r), c })).sort((a, b) => b.c - a.c || b.r - a.r);
  const flush = cs.every((c) => suitOf(c) === suitOf(cs[0]));
  // Straights run 3-4-5-6-7 up to 10-J-Q-K-A. 2s can't be in a straight.
  const straight = groups.length === 5 && !ranks.includes(15) && ranks[4] - ranks[0] === 4;

  if (straight && flush) {
    return { ...base, kind: 'straightflush', tier: 4, key: power(top), label: `Straight flush to ${cardLabel(top)}` };
  }
  if (groups[0].c === 4) {
    return { ...base, kind: 'quads', tier: 3, key: groups[0].r, label: `Four ${rankPlural(groups[0].r)}` };
  }
  if (groups[0].c === 3 && groups[1].c === 2) {
    return { ...base, kind: 'fullhouse', tier: 2, key: groups[0].r, label: `Full house, ${rankPlural(groups[0].r)} over ${rankPlural(groups[1].r)}` };
  }
  if (flush) {
    // Highest card decides, then the next, and so on; a full tie goes to the suit.
    let key = 0;
    for (let i = 4; i >= 0; i--) key = key * 16 + ranks[i];
    key = key * 4 + SUITS.indexOf(suitOf(top));
    return { ...base, kind: 'flush', tier: 1, key, label: `Flush, ${rankLabel(ranks[4])}${SUIT_SYMBOL[suitOf(top)]} high` };
  }
  if (straight) {
    return { ...base, kind: 'straight', tier: 0, key: power(top), label: `Straight to ${cardLabel(top)}` };
  }
  return null;
}

/** Does combo `a` beat combo `b`? Same number of cards, higher kind or higher key. */
export function beats(a, b) {
  if (!a || !b || a.size !== b.size) return false;
  if (a.tier !== b.tier) return a.tier > b.tier;
  return a.key > b.key;
}

/** Why `cards` can't be played on `toBeat` (null when they can). Friendly wording for phones. */
export function whyNot(cards, toBeat) {
  if (!cards.length) return 'Pick some cards first.';
  const c = classify(cards);
  if (!c) {
    if (cards.length === 4) return "4 cards isn't a play. Four of a kind needs a fifth card.";
    if (cards.length > 5) return 'You can play at most 5 cards.';
    if (cards.length === 5) return "Those 5 cards aren't a straight, flush, full house, four of a kind or straight flush.";
    if (cards.length === 2) return 'A pair has to be two cards of the same rank.';
    if (cards.length === 3) return 'Three of a kind has to be three cards of the same rank.';
    return "That isn't a valid play.";
  }
  if (!toBeat) return null;
  if (c.size !== toBeat.size) return `You have to play ${toBeat.size} card${toBeat.size === 1 ? '' : 's'} to follow ${articled(toBeat)}.`;
  if (!beats(c, toBeat)) return `${c.label} doesn't beat ${toBeat.label}.`;
  return null;
}

function articled(c) {
  return { single: 'a single', pair: 'a pair', triple: 'three of a kind' }[c.kind] || 'a five-card hand';
}

// ------------------------------------------------------------------ enumerate

function* choose(arr, k, start = 0, picked = []) {
  if (picked.length === k) { yield picked.slice(); return; }
  for (let i = start; i <= arr.length - (k - picked.length); i++) {
    picked.push(arr[i]);
    yield* choose(arr, k, i + 1, picked);
    picked.pop();
  }
}

/** Every legal combination in a hand (singles, pairs, triples, five-card hands). */
export function allCombos(hand) {
  const out = [];
  const byRank = {};
  for (const c of hand) (byRank[rankOf(c)] ||= []).push(c);
  for (const c of hand) out.push(classify([c]));
  for (const group of Object.values(byRank)) {
    for (const p of choose(group, 2)) out.push(classify(p));
    for (const t of choose(group, 3)) out.push(classify(t));
  }
  if (hand.length >= 5) {
    for (const f of choose(hand, 5)) {
      const c = classify(f);
      if (c) out.push(c);
    }
  }
  return out;
}

/** Combos from `hand` that can be played now: anything if leading, else those that beat `toBeat`. */
export function playableCombos(hand, toBeat, mustInclude = null) {
  return allCombos(hand)
    .filter((c) => !toBeat || beats(c, toBeat))
    .filter((c) => !mustInclude || c.cards.includes(mustInclude));
}

/** Cheapest first: fewer high cards used. Good for hints and for the bot. */
export function comboCost(c) {
  return c.tier * 1000 + c.cards.reduce((s, x) => s + power(x), 0) / c.size + c.cards.reduce((m, x) => Math.max(m, power(x)), 0) * 0.5;
}

// Cards and poker hands for Three Rows. A card is its rank (2–14) and a suit
// letter: "14S" is the ace of spades. Pure; no DOM.

export const SUITS = ['S', 'H', 'C', 'D'];
export const SUIT_SYMBOL = { S: '♠', C: '♣', D: '♦', H: '♥' };
export const RED = new Set(['D', 'H']);
export const rankOf = (c) => parseInt(c, 10);
export const suitOf = (c) => c.slice(-1);
export const rankLabel = (r) => ({ 11: 'J', 12: 'Q', 13: 'K', 14: 'A' }[r] || String(r));

export const makeDeck = () => SUITS.flatMap((s) => Array.from({ length: 13 }, (_, i) => `${i + 2}${s}`));
export function shuffle(arr, rng = Math.random) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
/** Aces first. */
export const sortByRank = (cards) => cards.slice().sort((a, b) => rankOf(b) - rankOf(a) || SUITS.indexOf(suitOf(a)) - SUITS.indexOf(suitOf(b)));
export const sortBySuit = (cards) => cards.slice().sort((a, b) => SUITS.indexOf(suitOf(a)) - SUITS.indexOf(suitOf(b)) || rankOf(b) - rankOf(a));

/** The way you'd lay a hand out: K K K 9 9, not 9 9 K K K, and A-2-3-4-5 with its ace low. */
export function inOrder(cards) {
  const count = (c) => cards.filter((x) => rankOf(x) === rankOf(c)).length;
  const out = sortByRank(cards).sort((a, b) => count(b) - count(a));
  return out.map(rankOf).join() === '14,5,4,3,2' ? [...out.slice(1), out[0]] : out;
}

export const KIND = { high: 0, pair: 1, twopair: 2, trips: 3, straight: 4, flush: 5, full: 6, quads: 7, sflush: 8 };
const KINDS = Object.keys(KIND);

/**
 * How good three or five cards are: {kind, score, ranks}. A higher score wins
 * and equal scores tie (suits never matter). Three cards can only be high
 * card, a pair or three of a kind. Three- and five-card scores compare with
 * each other, missing cards counting as nothing.
 */
export function evaluate(cards) {
  const counts = new Map();
  for (const c of cards) counts.set(rankOf(c), (counts.get(rankOf(c)) || 0) + 1);
  // Biggest groups first, then highest rank: the order ties are broken in.
  const groups = [...counts].sort((a, b) => b[1] - a[1] || b[0] - a[0]);
  let ranks = groups.map((g) => g[0]);
  const [n1, n2] = [groups[0][1], groups[1]?.[1] || 0];
  let kind = n1 === 4 ? 'quads' : n1 === 3 && n2 === 2 ? 'full' : n1 === 3 ? 'trips' : n1 === 2 && n2 === 2 ? 'twopair' : n1 === 2 ? 'pair' : 'high';
  if (cards.length === 5 && kind === 'high') {
    const flush = cards.every((c) => suitOf(c) === suitOf(cards[0]));
    const wheel = ranks.join() === '14,5,4,3,2'; // A-2-3-4-5 is the lowest straight
    const straight = wheel || ranks[0] - ranks[4] === 4;
    if (wheel) ranks = [5, 4, 3, 2, 1];
    if (flush || straight) kind = flush && straight ? 'sflush' : flush ? 'flush' : 'straight';
  }
  let score = KIND[kind];
  for (let i = 0; i < 5; i++) score = score * 15 + (ranks[i] || 0);
  return { kind, score, ranks };
}
export const kindOfScore = (score) => KINDS[Math.floor(score / 15 ** 5)];

const word = (r) => ({ 11: 'jack', 12: 'queen', 13: 'king', 14: 'ace' }[r] || String(r));
const many = (r) => `${word(r)}s`;
const cap = (t) => t[0].toUpperCase() + t.slice(1);
/** "Pair of aces", "Full house, 8s over 4s"… */
export function describe(cards) {
  const { kind, ranks: [a, b] } = evaluate(cards);
  switch (kind) {
    case 'sflush': return a === 14 ? 'Royal flush' : `Straight flush to the ${word(a)}`;
    case 'quads': return `Four ${many(a)}`;
    case 'full': return `Full house, ${many(a)} over ${many(b)}`;
    case 'flush': return `Flush, ${word(a)} high`;
    case 'straight': return `Straight to the ${word(a)}`;
    case 'trips': return `Three ${many(a)}`;
    case 'twopair': return `Two pair, ${many(a)} and ${many(b)}`;
    case 'pair': return `Pair of ${many(a)}`;
    default: return cap(`${word(a)} high`);
  }
}

export const ROWS = ['front', 'middle', 'back'];
export const SIZE = { front: 3, middle: 5, back: 5 };
export const ROW_NAME = { front: 'Front', middle: 'Middle', back: 'Back' };

/** Why these full rows can't be locked in, or null. */
export function orderProblem(rows) {
  const e = Object.fromEntries(ROWS.map((r) => [r, evaluate(rows[r]).score]));
  const say = (weak, strong) => `Your ${weak} row (${lower(rows[weak])}) has to be at least as strong as your ${strong} row (${lower(rows[strong])}).`;
  if (e.back < e.middle) return say('back', 'middle');
  if (e.middle < e.front) return say('middle', 'front');
  return null;
}
const lower = (cards) => { const t = describe(cards); return t[0].toLowerCase() + t.slice(1); };

/** Extra points for winning a row with something special (the bonus setting). */
export function bonusFor(row, score) {
  const kind = kindOfScore(score);
  if (row === 'front') return kind === 'trips' ? 2 : 0;
  if (kind === 'sflush') return 4;
  if (kind === 'quads') return 3;
  return row === 'middle' && kind === 'full' ? 1 : 0;
}

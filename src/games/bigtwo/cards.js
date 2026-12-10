// Cards are short strings: rank followed by a suit letter.
// Ranks run in Big Two order: 3 is the lowest and 2 the highest, so the
// internal numbers are 3–13 for 3 to K, 14 for A and 15 for 2.
//   "3D" = three of diamonds (the lowest card), "15S" = two of spades (the highest).
// Pure; no DOM.

export const SUITS = ['D', 'C', 'H', 'S']; // low to high: diamonds, clubs, hearts, spades
export const SUIT_SYMBOL = { S: '♠', C: '♣', D: '♦', H: '♥' };
export const SUIT_NAME = { S: 'spades', C: 'clubs', D: 'diamonds', H: 'hearts' };
export const RED = new Set(['D', 'H']);
export const RANKS = [3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15];

export const rankOf = (c) => Number(c.slice(0, -1));
export const suitOf = (c) => c.slice(-1);

export function rankLabel(r) {
  return { 11: 'J', 12: 'Q', 13: 'K', 14: 'A', 15: '2' }[r] || String(r);
}
/** Plural rank name for combo labels: "7s", "Js", "Aces". */
export function rankPlural(r) {
  return { 11: 'Jacks', 12: 'Queens', 13: 'Kings', 14: 'Aces', 15: '2s' }[r] || `${r}s`;
}
export const cardLabel = (c) => `${rankLabel(rankOf(c))}${SUIT_SYMBOL[suitOf(c)]}`;

/** 0 (3♦) to 51 (2♠): rank first, then suit. */
export const power = (c) => (rankOf(c) - 3) * 4 + SUITS.indexOf(suitOf(c));

export function makeDeck() {
  const deck = [];
  for (const r of RANKS) for (const s of SUITS) deck.push(`${r}${s}`);
  return deck;
}

export function shuffle(arr, rng = Math.random) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Low to high in Big Two order (3♦ first, 2♠ last). */
export const sortByRank = (hand) => hand.slice().sort((a, b) => power(a) - power(b));

/** Grouped by suit (♦ ♣ ♥ ♠), low to high within each suit. */
export function sortBySuit(hand) {
  return hand.slice().sort((a, b) => SUITS.indexOf(suitOf(a)) - SUITS.indexOf(suitOf(b)) || rankOf(a) - rankOf(b));
}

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

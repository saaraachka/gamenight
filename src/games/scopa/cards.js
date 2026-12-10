// The 40-card Italian deck. Cards are short strings: value 1–10 followed by a
// suit letter.
//   1–7   Asso (ace) to 7
//   8     Fante (jack)      9  Cavallo (knight / queen)      10  Re (king)
//   D = Denari (coins)  C = Coppe (cups)  S = Spade (swords)  B = Bastoni (clubs)
// "7D" is the settebello, the most valuable card in the game.
// Pure; no DOM.

export const SUITS = ['D', 'C', 'S', 'B'];
export const VALUES = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
export const SUIT_NAME = { D: 'Denari', C: 'Coppe', S: 'Spade', B: 'Bastoni' };
export const SUIT_EN = { D: 'coins', C: 'cups', S: 'swords', B: 'clubs' };
/** French-suited stand-ins (the usual mapping when playing with a 52-card pack). */
export const FRENCH = { D: '♦', C: '♥', S: '♠', B: '♣' };
export const SETTEBELLO = '7D';

export const valueOf = (c) => Number(c.slice(0, -1));
export const suitOf = (c) => c.slice(-1);
export const isCard = (c) => typeof c === 'string' && /^(10|[1-9])[DCSB]$/.test(c);

export const FACE_NAME = { 8: 'Fante', 9: 'Cavallo', 10: 'Re' };

/** Short label for a card in a given deck style: "7 Denari", "Re Coppe", "7♦", "K♥". */
export function cardLabel(c, deck = 'italian') {
  const v = valueOf(c);
  const s = suitOf(c);
  if (deck === 'french') return `${frenchRank(v)}${FRENCH[s]}`;
  return `${FACE_NAME[v] || (v === 1 ? 'Asso' : v)} di ${SUIT_NAME[s]}`;
}
/** Compact label for chips: "7🪙"-style isn't portable, so value + suit initial: "7D" → "7 ⦁". */
export function shortLabel(c, deck = 'italian') {
  const v = valueOf(c);
  if (deck === 'french') return `${frenchRank(v)}${FRENCH[suitOf(c)]}`;
  return `${{ 8: 'F', 9: 'C', 10: 'R' }[v] || (v === 1 ? 'A' : v)}`;
}
export function frenchRank(v) {
  return { 1: 'A', 8: 'J', 9: 'Q', 10: 'K' }[v] || String(v);
}
/** What the corner of an Italian card shows. */
export function italianRank(v) {
  return { 1: 'A', 8: 'F', 9: 'C', 10: 'R' }[v] || String(v);
}

export function makeDeck() {
  const deck = [];
  for (const s of SUITS) for (const v of VALUES) deck.push(`${v}${s}`);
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

export const sortByValue = (cards) => cards.slice().sort((a, b) => valueOf(a) - valueOf(b) || SUITS.indexOf(suitOf(a)) - SUITS.indexOf(suitOf(b)));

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

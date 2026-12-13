// Whiskers cards are short strings. Pure; no DOM.
//
//   colour   P orange · F teal · Y purple · M pink  (W, X: wild, no colour)
//   value    0–9, N nap (skip), Z zoomies (reverse), D swipe (+2)
//   copy     a / b for the two copies of each coloured card (0 has only a),
//            a–d for the four of each wild
//
//   "F7b"  the second teal 7       "YNa"  a purple nap
//   "Wc"   a calico (wild)         "Xa"   a calico +4 (wild, next draws 4)
//
// 108 cards: per colour one 0, two each of 1–9, nap, zoomies and swipe;
// plus four calicos and four calico +4s.

export const COLORS = ['P', 'F', 'Y', 'M'];
export const COLOR_NAME = { P: 'orange', F: 'teal', Y: 'purple', M: 'pink' };
export const VALUES = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', 'N', 'Z', 'D'];
export const ACTION_NAME = { N: 'nap', Z: 'zoomies', D: 'swipe +2', W: 'calico', X: 'calico +4' };

export function makeDeck() {
  const deck = [];
  for (const c of COLORS) {
    for (const v of VALUES) {
      deck.push(`${c}${v}a`);
      if (v !== '0') deck.push(`${c}${v}b`);
    }
  }
  for (const k of 'abcd') deck.push(`W${k}`, `X${k}`);
  return deck;
}

const ALL = new Set(makeDeck());
export const isCard = (c) => typeof c === 'string' && ALL.has(c);
export const isColor = (c) => COLORS.includes(c);

export const isWild = (c) => c[0] === 'W' || c[0] === 'X';
/** P/F/Y/M, or null for a wild. */
export const colorOf = (c) => (isWild(c) ? null : c[0]);
/** 0–9, N, Z, D for coloured cards; W or X for wilds. */
export const valueOf = (c) => (isWild(c) ? c[0] : c[1]);
export const isNumber = (c) => /^[0-9]$/.test(valueOf(c));
/** How many cards the next player has to take for this card (0 for most). */
export const drawsFor = (c) => ({ D: 2, X: 4 })[valueOf(c)] || 0;

/** Left in your hand when someone goes out: face value, 20 for actions, 50 for wilds. */
export function points(c) {
  const v = valueOf(c);
  if (/[0-9]/.test(v)) return Number(v);
  return v === 'W' || v === 'X' ? 50 : 20;
}
export const handPoints = (hand) => hand.reduce((n, c) => n + points(c), 0);

/** "teal 7", "purple nap", "calico +4". */
export function label(c) {
  const v = valueOf(c);
  if (isWild(c)) return ACTION_NAME[v];
  return `${COLOR_NAME[c[0]]} ${ACTION_NAME[v] || v}`;
}

/** By colour (orange, teal, purple, pink), numbers then actions; wilds last. */
export function sortHand(hand) {
  const rank = (c) => (isWild(c) ? 100 + (c[0] === 'X' ? 1 : 0) : COLORS.indexOf(c[0]) * 20 + VALUES.indexOf(c[1]));
  return hand.slice().sort((a, b) => rank(a) - rank(b) || (a < b ? -1 : 1));
}

export function shuffle(arr, rng = Math.random) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Deterministic RNG for tests, replays and mid-round reshuffles. */
export function seededRng(seed = 1) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13; s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5; s >>>= 0;
    return s / 4294967296;
  };
}

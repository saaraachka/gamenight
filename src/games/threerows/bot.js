// Splits 13 cards into the three rows that should score best. It tries every
// legal split and adds up each row's chance of winning. The bots, a timer that
// runs out and the phone's Suggest button all use it. Pure.

import { evaluate, bonusFor, ROWS, inOrder } from './poker.js';
import { LADDER } from './ladder.js';

/** Share of hands that a row with this score beats, 0 to 1. */
function chance(row, score) {
  const L = LADDER[row];
  let lo = 0;
  let hi = L.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (L[m] < score) lo = m + 1; else hi = m; }
  // The last bit of credit keeps a better hand ahead of a worse one on the same rung.
  return (lo + score / 1e7) / (L.length + 1);
}

function pick(cards, n) {
  const out = [];
  const go = (from, mask, got) => {
    if (got.length === n) { out.push({ mask, cards: got }); return; }
    for (let i = from; i <= cards.length - (n - got.length); i++) go(i + 1, mask | (1 << i), [...got, cards[i]]);
  };
  go(0, 0, []);
  return out;
}

export function bestRows(hand, { bonuses = false } = {}) {
  const rate = (row, c) => {
    const { score } = evaluate(c.cards);
    const p = chance(row, score);
    return { p, v: 2 * p + (bonuses ? 2 * p * bonusFor(row, score) : 0) };
  };
  const fives = pick(hand, 5).map((c) => ({ ...c, score: evaluate(c.cards).score, middle: rate('middle', c), back: rate('back', c) }));
  const fronts = new Map(pick(hand, 3).map((c) => [c.mask, { ...c, score: evaluate(c.cards).score, front: rate('front', c) }]));
  let best = null;
  let top = -Infinity;
  for (const b of fives) for (const m of fives) {
    if (b.mask & m.mask || m.score > b.score) continue;
    const f = fronts.get(8191 & ~(b.mask | m.mask));
    if (f.score > m.score) continue;
    const [x, y, z] = [f.front.p, m.middle.p, b.back.p];
    const v = f.front.v + m.middle.v + b.back.v + 3 * (x * y * z - (1 - x) * (1 - y) * (1 - z)); // and the sweep, either way
    if (v > top) { top = v; best = { front: f.cards, middle: m.cards, back: b.cards }; }
  }
  return Object.fromEntries(ROWS.map((r) => [r, inOrder(best[r])]));
}

export const chooseBotAction = (s, pid) => (s.phase === 'arrange' && !s.sets[pid] ? { type: 'set', ...bestRows(s.hands[pid], s.settings) } : null);

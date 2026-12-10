// A plain-heuristic Scopa bot. Pure. `chooseMove` only looks at what a real
// player can see (their hand and the table), so the phones use it for the
// Hint button too.
//
// It plays like a sensible casual player: grabs the settebello and scope,
// likes coins, sevens and big hauls, and when it has to lay a card down it
// avoids leaving the table at 10 or less (an easy scopa for the next player)
// and avoids throwing away coins and sevens.

import { valueOf, suitOf, SETTEBELLO } from './cards.js';
import { captureOptions, sumOf } from './capture.js';
import { pending } from './engine.js';

/** How much a card is worth to own, roughly, for the four table points. */
function cardWorth(c) {
  let w = 1; // every card counts toward "most cards"
  if (suitOf(c) === 'D') w += 1.4;
  if (c === SETTEBELLO) w += 12;
  const v = valueOf(c);
  if (v === 7) w += 2.5;
  else if (v === 6) w += 1.2;
  else if (v === 1) w += 0.8;
  return w;
}

/** Risk that the next player sweeps a table that adds up to `total`. */
function sweepRisk(tableAfter) {
  if (!tableAfter.length) return 0;
  const total = sumOf(tableAfter);
  if (total > 10) return 0;
  // A single card showing is easiest to match; every total 1–10 is reachable by one card.
  return tableAfter.length === 1 ? 7 : 5.5;
}

/**
 * Every move with a score, best first.
 * @returns {{card, take, score, scopa}[]}
 */
export function rankMoves(hand, table, { finalPlay = false } = {}) {
  const moves = [];
  for (const card of hand) {
    const opts = captureOptions(table, card);
    if (opts.length) {
      for (const take of opts) {
        const after = table.filter((t) => !take.includes(t));
        const scopa = !after.length && !finalPlay;
        let score = 4 + cardWorth(card) + take.reduce((t, c) => t + cardWorth(c), 0);
        if (scopa) score += 14;
        score -= sweepRisk(after);
        moves.push({ card, take, score, scopa });
      }
    } else {
      const after = [...table, card];
      // Laying down costs the card's worth (you might lose it), plus the
      // chance of handing over a scopa.
      let score = -cardWorth(card) * 1.1 - sweepRisk(after);
      // Faces are the safest throwaways: a lone face is hard to build onto.
      if (valueOf(card) >= 8) score += 0.6;
      moves.push({ card, take: [], score, scopa: false });
    }
  }
  return moves.sort((a, b) => b.score - a.score);
}

export function chooseMove(hand, table, opts) {
  return rankMoves(hand, table, opts)[0] || null;
}

/** Engine adapter: the action this bot takes now, or null if it isn't its turn. */
export function chooseBotAction(s, pid) {
  const p = pending(s);
  if (!p || !p.actors.includes(pid)) return null;
  const finalPlay = s.deck.length === 0 && Object.values(s.hands).reduce((n, h) => n + h.length, 0) === 1;
  const m = chooseMove(s.hands[pid], s.table, { finalPlay });
  return m ? { type: 'play', card: m.card, take: m.take } : null;
}

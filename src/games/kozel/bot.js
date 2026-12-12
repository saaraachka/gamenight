// Kozel bot: reads the full state and returns one action. Heuristic, quick.
//
// It wants to get rid of heavy tiles and doubles early (they're expensive to
// be caught holding and hard to place later), keep numbers it holds open on
// the line so it can play next turn, and never get stuck with the 0-0 alone
// when that counts 25.

import { ends, pips, isDouble, other } from './tiles.js';
import { legalPlays, leftEnd, rightEnd } from './engine.js';

/** All legal moves for `hand` on a line with ends L, R, best first. */
export function rankPlays(hand, L, R, plays, { leaderDanger = false, zeroZero25 = true } = {}) {
  const scored = [];
  for (const m of plays) {
    for (const end of m.ends) {
      const rest = hand.filter((t) => t !== m.tile);
      // The ends after this play.
      const nl = end === 'L' ? (L == null ? ends(m.tile)[0] : other(m.tile, L)) : L ?? ends(m.tile)[0];
      const nr = end === 'R' ? (R == null ? ends(m.tile)[1] : other(m.tile, R)) : R ?? ends(m.tile)[1];
      // How many of my tiles still fit after this?
      const follow = rest.filter((t) => ends(t).some((v) => v === nl || v === nr)).length;
      let score = pips(m.tile) * (leaderDanger ? 1.6 : 1) + (isDouble(m.tile) ? 5 : 0) + follow * 2.2;
      // Leaving my own numbers open on both ends is good; a number I don't hold at all is a gift to others.
      if (!rest.some((t) => ends(t).includes(nl)) && !rest.some((t) => ends(t).includes(nr))) score -= 3;
      // The 0-0 left alone in hand counts 25: get rid of it while you can.
      if (zeroZero25 && m.tile === '0-0') score += 14;
      if (zeroZero25 && rest.length === 1 && rest[0] === '0-0') score -= 14;
      scored.push({ tile: m.tile, end, score });
    }
  }
  return scored.sort((a, b) => b.score - a.score);
}

export function chooseBotAction(s, pid) {
  if (s.phase !== 'playing' || s.turn !== pid) return null;
  const plays = legalPlays(s, pid);
  if (!plays.length) return { type: s.bazaar.length ? 'draw' : 'pass' };
  const hand = s.hands[pid];
  // Close to the goat line? Shed pips harder.
  const mine = s.scores?.[s.sides?.[pid] ?? pid] || 0;
  const leaderDanger = mine + hand.reduce((n, t) => n + pips(t), 0) >= s.settings.target - 10;
  const best = rankPlays(hand, s.line.length ? leftEnd(s) : null, s.line.length ? rightEnd(s) : null, plays, { leaderDanger, zeroZero25: s.settings.zeroZero25 })[0];
  return { type: 'play', tile: best.tile, end: best.end };
}

// A plain-heuristic Big Two bot. Pure: reads the full game state and returns
// one action.
//
// It plays like a sensible casual player: leads with its lowest stuff, tries
// to dump five-card hands and pairs early, beats with the cheapest play that
// works, holds on to 2s unless someone is about to go out, and avoids
// breaking up pairs and triples to play a single.

import { rankOf, power } from './cards.js';
import { playableCombos } from './combos.js';
import { pending, nextPlayer } from './engine.js';

export function chooseBotAction(s, pid) {
  const p = pending(s);
  if (!p || !p.actors.includes(pid)) return null;
  const hand = s.hands[pid];
  const toBeat = s.last?.combo ?? null;
  const options = playableCombos(hand, toBeat, s.mustInclude);
  const play = (c) => ({ type: 'play', cards: c.cards });

  // Someone is close to going out: get aggressive.
  const others = s.order.filter((x) => x !== pid);
  const danger = Math.min(...others.map((x) => s.hands[x].length));
  const nextLeft = s.hands[nextPlayer(s, pid)].length;

  // Can we go out right now?
  const finisher = options.find((c) => c.size === hand.length);
  if (finisher) return play(finisher);

  // How many cards does a combo "waste" by splitting a pair or triple?
  const counts = {};
  for (const c of hand) counts[rankOf(c)] = (counts[rankOf(c)] || 0) + 1;
  const breaks = (c) => c.cards.filter((x) => counts[rankOf(x)] > 1 && c.cards.filter((y) => rankOf(y) === rankOf(x)).length < counts[rankOf(x)]).length;
  const uses2 = (c) => c.cards.some((x) => rankOf(x) === 15);
  const high = (c) => Math.max(...c.cards.map(power));

  if (p.kind === 'lead') {
    const pool = options;
    // Leading: get rid of the most cards for the lowest cost.
    const score = (c) => {
      let v = high(c) - c.size * 9 + breaks(c) * 14;
      if (uses2(c)) v += 30;
      // With a single-card threat next, never lead a low single.
      if (nextLeft === 1 && c.size === 1) v += 100 - power(c.cards[0]);
      return v;
    };
    return play(pool.slice().sort((a, b) => score(a) - score(b))[0]);
  }

  // Following: cheapest play that beats it, unless that costs too much.
  if (!options.length) return { type: 'pass' };
  const sorted = options.slice().sort((a, b) => a.tier - b.tier || a.key - b.key || breaks(a) - breaks(b));
  let pick = sorted.find((c) => !breaks(c)) || sorted[0];
  if (nextLeft === 1 && toBeat.size === 1) pick = sorted[sorted.length - 1]; // block with the highest single
  const pricey = uses2(pick) || pick.tier >= 3 || breaks(pick) > 0;
  if (pricey && danger > 3 && hand.length > 4) return { type: 'pass' };
  return play(pick);
}

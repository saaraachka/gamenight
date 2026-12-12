// Whiskers bot: reads the full state and returns one action. Heuristic, quick.
//
// It keeps calicos for when nothing else fits, sticks to the colour it holds
// most of, throws naps and swipes at a neighbour who's close to going out,
// and switches colour away from what a nearly-out player just played. It
// catches anyone who forgets to meow, and now and then forgets itself.

import { colorOf, valueOf, isWild, points, COLORS } from './cards.js';
import { legalPlays, nextPlayer, step } from './engine.js';

/** Most-held colour in a hand (ties: the order of COLORS); a fixed one if none. */
export function bestColor(hand, avoid = null) {
  const n = Object.fromEntries(COLORS.map((c) => [c, 0]));
  for (const c of hand) if (!isWild(c)) n[colorOf(c)] += 1 + points(c) / 40;
  const order = COLORS.slice().sort((a, b) => n[b] - n[a]);
  const pick = order.find((c) => c !== avoid && n[c] > 0) || order.find((c) => c !== avoid) || 'P';
  return pick;
}

/** A small deterministic "dice roll" for this bot at this moment, 0..1. */
function roll(s, pid, salt = 0) {
  let h = 2166136261 ^ (s.seq * 31 + salt);
  for (const ch of pid) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return ((h >>> 0) % 1000) / 1000;
}

/** Score every legal card for `pid`, best first. */
export function rankPlays(s, pid, plays = legalPlays(s, pid)) {
  const hand = s.hands[pid];
  const next = nextPlayer(s, pid);
  const nextCount = s.hands[next]?.length ?? 7;
  const danger = nextCount <= 2; // the next player is about to go out
  const out = [];
  for (const card of plays) {
    const v = valueOf(card);
    const rest = hand.slice();
    rest.splice(rest.indexOf(card), 1);
    const color = isWild(card) ? bestColor(rest) : colorOf(card);
    // How many of my remaining cards will fit after this?
    const follow = rest.filter((c) => isWild(c) || colorOf(c) === color || (!isWild(card) && valueOf(c) === v)).length;
    let score = follow * 2 + points(card) / 10;
    if (isWild(card)) score -= rest.length > 1 ? 9 : 0; // save calicos
    if (v === 'X') score -= rest.length > 1 ? 3 : 0;
    if (danger && (v === 'N' || v === 'D' || v === 'X')) score += 12;
    if (danger && v === 'Z' && s.order.length > 2) score += 6;
    if (!danger && (v === 'D' || v === 'N')) score += 1.5;
    // The last card standing: anything that ends the round now is best.
    if (!rest.length) score += 100;
    out.push({ card, color, score });
  }
  return out.sort((a, b) => b.score - a.score);
}

export function chooseBotAction(s, pid) {
  if (s.phase !== 'playing') return null;
  // Somebody forgot to meow: pounce first (only on our own turn, so the table
  // doesn't turn into a race the bots always win).
  if (s.turn === pid && s.exposed && s.exposed !== pid && roll(s, pid, 1) < 0.8) return { type: 'catch' };
  if (s.turn !== pid) return null;
  const plays = legalPlays(s, pid);
  if (!plays.length) return { type: s.drawn ? 'keep' : 'draw' };
  const best = rankPlays(s, pid, plays)[0];
  const a = { type: 'play', card: best.card };
  if (isWild(best.card)) {
    // Don't hand a nearly-out player back the colour they're likely holding.
    const nx = step(s, pid, 1);
    const avoid = (s.hands[nx]?.length ?? 9) <= 2 && s.lastPlay?.pid === nx ? s.lastPlay.color : null;
    const rest = s.hands[pid].slice();
    rest.splice(rest.indexOf(best.card), 1);
    a.color = bestColor(rest, avoid);
  }
  if (s.hands[pid].length === 2) a.meow = roll(s, pid, 2) >= 0.12; // forgets about one time in eight
  return a;
}

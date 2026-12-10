// A plain-heuristic Mahjong bot. Pure: reads the full game state and returns
// one action.
//
// It plays like a steady casual player: always takes a win, discards the tile
// that leaves its hand closest to complete (counting how many live tiles would
// help), calls pungs and chows only when they bring the hand closer, and
// happily pungs dragons and its own winds because they score.

import { legalMoves, pending, visibleCounts, nextPlayer } from './engine.js';
import { shanten, rankDiscards } from './hand.js';
import { without } from './tiles.js';

export function chooseBotAction(s, pid) {
  const p = pending(s);
  if (!p || !p.actors.includes(pid)) return null;
  const L = legalMoves(s, pid);
  const hand = s.hands[pid];
  const m = s.melds[pid].length;
  const seen = visibleCounts(s);

  if (p.kind === 'claim') {
    const opts = L.claim || [];
    if (opts.some((o) => o.claim === 'win')) return { type: 'claim', claim: 'win' };
    const t = s.claim.tile;
    const now = shanten(hand, m, 1);
    const scoring = t[0] === 'h' || t === `w${s.seatWind[pid]}` || t === `w${s.round}`;
    const after = (remove, melds) => rankDiscards(without(hand, remove), melds, seen)[0]?.shanten ?? 9;
    if (opts.some((o) => o.claim === 'kong') && shanten(without(hand, [t, t, t]), m + 1, 1) <= now) return { type: 'claim', claim: 'kong' };
    if (opts.some((o) => o.claim === 'pung')) {
      const sh = after([t, t], m + 1);
      if (sh < now || (scoring && sh <= now)) return { type: 'claim', claim: 'pung' };
    }
    let bestChow = null;
    for (const o of opts.filter((x) => x.claim === 'chow')) {
      const sh = after(o.tiles, m + 1);
      if (sh < now && (!bestChow || sh < bestChow.sh)) bestChow = { o, sh };
    }
    if (bestChow) return { type: 'claim', claim: 'chow', tiles: bestChow.o.tiles };
    return { type: 'pass' };
  }

  // Our turn.
  if (L.canWin) return { type: 'win' };
  const ranked = rankDiscards(hand, m, seen);
  const now = ranked[0].shanten;
  for (const k of L.kongs) {
    const rest = k.kind === 'concealed' ? without(hand, [k.tile, k.tile, k.tile, k.tile]) : without(hand, [k.tile]);
    const melds = k.kind === 'concealed' ? m + 1 : m;
    if (shanten(rest, melds, 1) <= now) return { type: 'kong', tile: k.tile };
  }
  // Late in the hand, avoid feeding the player after us a tile they just chowed or punged around.
  let pick = ranked[0];
  if (s.wall.length < 20) {
    const next = nextPlayer(s, pid);
    const risky = new Set(s.melds[next].flatMap((x) => x.tiles));
    const safer = ranked.find((r) => r.shanten === now && !risky.has(r.tile));
    if (safer) pick = safer;
  }
  return { type: 'discard', tile: pick.tile };
}

// Crosspatch's bots: everyday words only. An easy one is happy with an
// ordinary play; a sharp one takes one of the best it can see.
import { findMoves, openSpots } from '../../core/words/moves.js';
import { MID, RACK, inside, measure } from './board.js';

export function chooseBotAction(s, pid, rng = Math.random) {
  const rack = s.racks[pid];
  const grid = new Map(Object.entries(s.board).map(([k, t]) => [k, t.l]));
  const anchors = grid.size ? openSpots(grid).filter(([x, y]) => inside(x, y)) : [[MID, MID]];
  const moves = findMoves(grid, rack.map((id) => s.letters[id]), { inside, anchors })
    .map((m) => ({ m, r: measure(s.board, m.put) }))
    .filter((x) => !x.r.error)
    .sort((a, b) => b.r.score - a.r.score);
  if (!moves.length) {
    if (s.bag.length < RACK) return { type: 'pass' };
    return { type: 'swap', ids: rack.slice().sort(() => rng() - 0.5).slice(0, 4) };
  }
  let i = Math.floor(rng() * Math.min(3, moves.length));
  if (s.settings.bots !== 'sharp') {
    // Around 8 to 18 points, unless there's nothing that small.
    const aim = 8 + rng() * 10;
    i = moves.findIndex((x) => x.r.score <= aim);
    if (i < 0) i = moves.length - 1;
  }
  const loose = rack.slice();
  const tiles = moves[i].m.put.map((p) => {
    const want = p.blank ? '?' : p.l;
    const [id] = loose.splice(loose.findIndex((t) => s.letters[t] === want), 1);
    return { id, x: p.x, y: p.y, ...(p.blank ? { as: p.l } : {}) };
  });
  return { type: 'play', tiles };
}

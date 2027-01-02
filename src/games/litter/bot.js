// Letter Litter's bots. They build a real crossword, a word at a time, out of
// everyday words; when they're stuck they start it again another way, or swap
// a tile they can't use. Each call is one step, so you can watch them think.
import { findMoves, openSpots } from '../../core/words/moves.js';
import { inOnePiece, key, runs } from '../../core/words/grid.js';
import { isWord } from '../../core/words/index.js';

const HARD = 'JQXZVKWFYBHGCMPUDLNRSTOIAE';
const worth = (l) => (l === '?' ? 0 : Math.max(0, 9 - HARD.indexOf(l)));

/** A long word that gets rid of awkward letters, with some luck in it. */
function pick(moves, rng) {
  let best = null;
  for (const m of moves) {
    const v = m.put.length * 3 + m.put.reduce((n, p) => n + worth(p.l), 0) * 0.5 + rng() * 6;
    if (!best || v > best.v) best = { m, v };
  }
  return best?.m || null;
}

const sample = (list, n, rng) => (list.length <= n ? list : list.map((x) => [rng(), x]).sort((a, b) => a[0] - b[0]).slice(0, n).map((x) => x[1]));

function addWord(at, loose, tiles, rng, spots = 14) {
  const grid = new Map(Object.entries(at).map(([id, [x, y]]) => [key(x, y), tiles[id]]));
  const m = pick(findMoves(grid, loose.map((id) => tiles[id]), { maxLen: 8, anchors: sample(openSpots(grid), spots, rng) }), rng);
  if (!m) return null;
  const next = { ...at };
  const rest = loose.slice();
  for (const p of m.put) next[rest.splice(rest.findIndex((id) => tiles[id] === p.l), 1)[0]] = [p.x, p.y];
  return { at: next, loose: rest };
}

/** The best whole crossword from a few fresh starts, in `ms` at most (this runs on the host's phone). */
export function solve(hand, tiles, rng, tries = 12, ms = 90) {
  let best = { at: {}, loose: hand.slice() };
  const until = Date.now() + ms;
  for (let i = 0; i < tries && best.loose.length && Date.now() < until; i++) {
    let cur = { at: {}, loose: hand.slice() };
    while (cur.loose.length) {
      const next = addWord(cur.at, cur.loose, tiles, rng, 8) || addWord(cur.at, cur.loose, tiles, rng, cur.loose.length < 6 ? 99 : 16);
      if (!next) break;
      cur = next;
    }
    if (cur.loose.length < best.loose.length) best = cur;
  }
  return best;
}

export function chooseBotAction(s, pid, rng = Math.random) {
  const { tiles } = s;
  const hand = s.hands[pid];
  // A bot that takes over from someone may find nonsense on the table.
  const grid = new Map(Object.entries(s.at[pid]).map(([id, [x, y]]) => [key(x, y), tiles[id]]));
  const sound = inOnePiece(grid) && runs(grid).every((w) => isWord(w.word));
  const at = sound ? s.at[pid] : {};
  const loose = hand.filter((id) => !at[id]);
  if (!loose.length) return { type: 'draw', at, bot: true };
  const next = addWord(at, loose, tiles, rng, 30);
  if (next) return { type: 'layout', at: next.at, bot: true };
  const again = solve(hand, tiles, rng);
  if (again.loose.length < loose.length) return { type: 'layout', at: again.at, bot: true };
  if (s.pile.length >= 3 && rng() < 0.5) return { type: 'swap', at, tile: loose.slice().sort((a, b) => worth(tiles[b]) - worth(tiles[a]))[0], bot: true };
  return { type: 'think' };
}

// Crosspatch's board and tiles. Our own patchwork of bonus squares and our own
// tile counts and points (see PLAN.md, §8). Pure.
import { key } from '../../core/words/grid.js';

export const SIZE = 15;
export const MID = 7;
export const RACK = 7;
export const ALL_SEVEN = 50;

/** Letter -> [how many, points]. 100 tiles, two of them blank. */
export const TILES = {
  A: [9, 1], B: [2, 4], C: [2, 4], D: [4, 2], E: [12, 1], F: [2, 4], G: [3, 3], H: [3, 3], I: [8, 1], J: [1, 10], K: [2, 5], L: [4, 2], M: [2, 4],
  N: [6, 1], O: [8, 1], P: [2, 4], Q: [1, 10], R: [6, 1], S: [5, 1], T: [6, 1], U: [3, 2], V: [1, 5], W: [2, 4], X: [1, 8], Y: [2, 3], Z: [1, 10], '?': [2, 0],
};
export const pointsOf = (l) => TILES[l]?.[1] ?? 0;

export const BONUS = {
  '2L': { letter: 2, word: 1, name: 'Double letter' },
  '3L': { letter: 3, word: 1, name: 'Triple letter' },
  '2W': { letter: 1, word: 2, name: 'Double word' },
  '3W': { letter: 1, word: 3, name: 'Triple word' },
};
// One corner's worth, as steps from the middle; mirrored every way round.
const PATCHES = { '3W': [[7, 4]], '2W': [[0, 0], [4, 2], [7, 0], [6, 6]], '3L': [[2, 2], [5, 5], [6, 3]], '2L': [[3, 0], [4, 4], [6, 1], [7, 7]] };
const SQUARES = new Map();
for (const [b, list] of Object.entries(PATCHES)) {
  for (const [a, c] of list) for (const [x, y] of [[a, c], [c, a]]) for (const sx of [1, -1]) for (const sy of [1, -1]) SQUARES.set(key(MID + x * sx, MID + y * sy), b);
}
export const bonusAt = (x, y) => SQUARES.get(key(x, y)) || null;
export const inside = (x, y) => x >= 0 && y >= 0 && x < SIZE && y < SIZE;

/**
 * Work out a play. `board` is {"x,y": {l, blank}}; `put` is [{x, y, l, blank}].
 * → {error} or {score, words: [{word, score, cells}], all: used all seven}
 * It doesn't look words up: that's the engine's job when you press Play.
 */
export function measure(board, put) {
  if (!put.length) return { error: 'Put some tiles down first.' };
  const mine = new Map(put.map((p) => [key(p.x, p.y), p]));
  if (mine.size !== put.length || put.some((p) => !inside(p.x, p.y) || board[key(p.x, p.y)])) return { error: 'One of those squares is taken.' };
  const letter = (x, y) => mine.get(key(x, y)) || board[key(x, y)] || null;
  const row = put.every((p) => p.y === put[0].y);
  const col = put.every((p) => p.x === put[0].x);
  if (!row && !col) return { error: 'Your tiles have to be in one line.' };
  const first = !Object.keys(board).length;
  if (first && !mine.has(key(MID, MID))) return { error: 'The first word has to cover the middle square.' };
  if (first && put.length < 2) return { error: 'The first word needs at least two letters.' };

  const line = (x, y, dx, dy) => {
    while (letter(x - dx, y - dy)) { x -= dx; y -= dy; }
    const cells = [];
    for (; letter(x, y); x += dx, y += dy) cells.push([x, y]);
    return cells;
  };
  const along = row && (put.length > 1 || line(put[0].x, put[0].y, 1, 0).length > 1) ? [1, 0] : [0, 1];
  const main = line(put[0].x, put[0].y, ...along);
  if (put.some((p) => !main.some(([x, y]) => x === p.x && y === p.y))) return { error: 'There’s a gap in your word.' };
  const lines = [main, ...put.map((p) => line(p.x, p.y, along[1], along[0]))].filter((c) => c.length > 1);
  if (!first && !lines.some((c) => c.some(([x, y]) => board[key(x, y)]))) return { error: 'Your word has to join the ones on the board.' };

  const words = lines.map((cells) => {
    let sum = 0;
    let times = 1;
    let word = '';
    for (const [x, y] of cells) {
      const t = letter(x, y);
      const b = mine.has(key(x, y)) ? BONUS[bonusAt(x, y)] : null; // a bonus only counts once
      sum += (t.blank ? 0 : pointsOf(t.l)) * (b?.letter || 1);
      times *= b?.word || 1;
      word += t.l;
    }
    return { word, score: sum * times, cells };
  });
  const all = put.length === RACK;
  return { score: words.reduce((n, w) => n + w.score, 0) + (all ? ALL_SEVEN : 0), words, all };
}

// Where the bots can put a word on a grid: common words only, and every word
// they make sideways has to be in the list too. Pure.
import { trie, END, isWord } from './index.js';
import { key, at } from './grid.js';

const A = 97;

/**
 * @param {Map<string,string>} grid      "x,y" -> letter
 * @param {string[]} rack                letters, '?' for a blank
 * @param {object} o
 * @param {(x,y) => boolean} [o.inside]  squares that exist
 * @param {number} [o.maxLen]
 * @param {number[][]} [o.anchors]       only words through these empty squares
 * @returns {{word: string, dir: string, put: {x, y, l, blank}[]}[]}
 */
export function findMoves(grid, rack, { inside = () => true, maxLen = 15, anchors = null } = {}) {
  const T = trie();
  if (!T) return [];
  const have = new Array(26).fill(0);
  let blanks = 0;
  for (const l of rack) { if (l === '?') blanks++; else have[l.toLowerCase().charCodeAt(0) - A]++; }
  const spots = anchors || openSpots(grid);
  const out = [];

  for (const [dx, dy] of [[1, 0], [0, 1]]) {
    // Lines with a spot in them, and the spots on each.
    const lines = new Map();
    for (const [x, y] of spots) {
      const line = dx ? y : x;
      if (!lines.has(line)) lines.set(line, new Set());
      lines.get(line).add(dx ? x : y);
    }
    for (const [line, set] of lines) {
      const xy = (i) => (dx ? [i, line] : [line, i]);
      const get = (i) => grid.get(key(...xy(i)));
      const side = new Map(); // square -> letters that work sideways (null: anything)
      const sideways = (i) => {
        if (side.has(i)) return side.get(i);
        const [x, y] = xy(i);
        let before = '';
        let after = '';
        for (let j = 1; grid.has(key(x - dy * j, y - dx * j)); j++) before = grid.get(key(x - dy * j, y - dx * j)) + before;
        for (let j = 1; grid.has(key(x + dy * j, y + dx * j)); j++) after += grid.get(key(x + dy * j, y + dx * j));
        let ok = null;
        if (before || after) {
          ok = 0;
          for (let c = 0; c < 26; c++) if (isWord(before + String.fromCharCode(A + c) + after)) ok |= 1 << c;
        }
        side.set(i, ok);
        return ok;
      };
      const starts = new Set();
      for (const s of set) for (let i = s - Math.min(maxLen, rack.length + 7) + 1; i <= s; i++) starts.add(i);
      for (const start of starts) {
        if (!inside(...xy(start)) || get(start - 1)) continue;
        walk(start, 0, false, [], '');
      }
      function walk(i, node, touched, put, word) {
        const here = get(i);
        if (T[node * 27 + END] && touched && put.length && !here && word.length > 1) {
          out.push({ word, dir: dx ? 'across' : 'down', put: put.map((p) => ({ ...p })) });
        }
        if (word.length >= maxLen || !inside(...xy(i))) return;
        if (here) {
          const next = T[node * 27 + here.toLowerCase().charCodeAt(0) - A];
          if (next) walk(i + 1, next, touched, put, word + here.toUpperCase());
          return;
        }
        if (put.length >= rack.length) return;
        const ok = sideways(i);
        const hit = touched || set.has(i);
        for (let c = 0; c < 26; c++) {
          const next = T[node * 27 + c];
          if (!next || (ok !== null && !(ok & (1 << c)))) continue;
          const blank = !have[c];
          if (blank && !blanks) continue;
          if (blank) blanks--; else have[c]--;
          const [x, y] = xy(i);
          const l = String.fromCharCode(65 + c);
          put.push({ x, y, l, blank });
          walk(i + 1, next, hit, put, word + l);
          put.pop();
          if (blank) blanks++; else have[c]++;
        }
      }
    }
  }
  return out;
}

/** Empty squares next to a letter; the origin on an empty grid. */
export function openSpots(grid) {
  if (!grid.size) return [[0, 0]];
  const out = new Map();
  for (const k of grid.keys()) {
    const [x, y] = at(k);
    for (const [a, b] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) if (!grid.has(key(a, b))) out.set(key(a, b), [a, b]);
  }
  return [...out.values()];
}

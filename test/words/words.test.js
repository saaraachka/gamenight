// The word games' shared parts: dictionary, grids, bot move finder, tapping.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { loadWords, isWord, isCommon, wordsFrom, canSpell } from '../../src/core/words/index.js';
import { runs, inOnePiece, key } from '../../src/core/words/grid.js';
import { findMoves } from '../../src/core/words/moves.js';
import { createPlacer } from '../../src/core/words/placer.js';

before(loadWords);
const grid = (...rows) => new Map(rows.flatMap((r, y) => [...r].map((l, x) => [key(x, y), l]).filter(([, l]) => l !== '.')));

test('dictionary: real words in, non-words out', () => {
  for (const w of ['cat', 'QI', 'za', 'zebra', 'jukebox', 'emoji', 'selfie']) assert.ok(isWord(w), w);
  for (const w of ['zzz', 'tehs', 'q', '', 'catt']) assert.ok(!isWord(w), w);
  assert.ok(isCommon('house') && !isCommon('aalii') && isWord('aalii'));
});
test('wordsFrom uses each letter once', () => {
  const l = wordsFrom([...'PLANET']);
  assert.ok(l.includes('planet') && l.includes('plate') && !l.includes('apple'));
  assert.equal(l[0].length, 6);
  assert.ok(canSpell('noon', [...'NOONER']) && !canSpell('noon', [...'NOTERS']));
});
test('grids: words both ways, and in one piece', () => {
  const g = grid('CAT', '.X.', '.E.');
  assert.deepEqual(runs(g).map((r) => r.word).sort(), ['AXE', 'CAT']);
  assert.ok(inOnePiece(g));
  assert.ok(!inOnePiece(grid('CAT', '...', 'DOG')));
});
test('every move the finder gives makes only real words', () => {
  const g = grid('PLANETS', '...O...', '...T...');
  const moves = findMoves(g, [...'RAINES?'], { inside: (x, y) => x >= -4 && y >= -4 && x < 11 && y < 11 });
  assert.ok(moves.length > 200);
  for (const m of moves) {
    const next = new Map(g);
    for (const p of m.put) { assert.ok(!next.has(key(p.x, p.y))); next.set(key(p.x, p.y), p.l); }
    assert.ok(inOnePiece(next));
    for (const r of runs(next)) assert.ok(isWord(r.word), r.word);
  }
});
test('placing: tile then square, square then tiles, swap, pick up', () => {
  const p = createPlacer({ inside: (x, y) => x >= 0 && y >= 0 && x < 5 && y < 5, fixed: (x, y) => x === 2 && y === 0 });
  assert.equal(p.tapTile('a'), 'pick');
  assert.equal(p.tapSquare(0, 3), 'put');
  assert.equal(p.sel, null);
  p.tapSquare(0, 0);
  for (const id of ['b', 'c', 'd']) assert.equal(p.tapTile(id), 'put'); // skips the fixed square
  assert.deepEqual(['b', 'c', 'd'].map((id) => p.down.get(id).x), [0, 1, 3]);
  p.tapSquare(4, 1);
  p.tapSquare(4, 1);
  assert.equal(p.cursor.dir, 'down');
  p.tapSquare(4, 1);
  assert.equal(p.cursor, null);
  p.tapSquare(0, 0); p.tapSquare(3, 0); // two on the board change places
  assert.deepEqual([p.idAt(0, 0), p.idAt(3, 0)], ['d', 'b']);
  p.tapSquare(0, 0); p.tapTile('e'); // one from the rack takes its place
  assert.equal(p.idAt(0, 0), 'e');
  assert.ok(!p.down.has('d'));
  p.keepOnly(new Set(['e']));
  assert.equal(p.down.size, 1);
  assert.equal(p.tapSquare(2, 0), null);
  assert.equal(p.tapSquare(9, 9), null);
});

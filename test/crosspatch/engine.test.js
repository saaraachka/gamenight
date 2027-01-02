import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { loadWords } from '../../src/core/words/index.js';
import { startGame, act, publicView, timeout } from '../../src/games/crosspatch/engine.js';
import { TILES, measure, bonusAt, SIZE } from '../../src/games/crosspatch/board.js';
import { chooseBotAction } from '../../src/games/crosspatch/bot.js';
import rules from '../../src/games/crosspatch/rules.js';

before(loadWords);
const players = [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }, { id: 'c', name: 'C' }];
const settings = { bots: 'sharp', timer: 0 };
/** A two-player game with these letters in hand. */
function game(rackA, rackB = 'EEEEEEE') {
  const s = startGame({ players: players.slice(0, 2), settings, rng: () => 0.01 }).state;
  const take = (l) => { const i = s.pool.findIndex((id) => s.letters[id] === l); return s.pool.splice(i, 1)[0]; };
  s.pool = s.letters.map((_, i) => i);
  s.racks = { a: [...rackA].map(take), b: [...rackB].map(take) };
  s.bag = s.pool;
  delete s.pool;
  s.turn = 'a';
  return s;
}
const lay = (s, pid, x, y, word, dir = 'across', as = {}) => {
  const rack = s.racks[pid].slice();
  return { type: 'play', tiles: [...word].map((l, i) => ({ l, x: x + (dir === 'across' ? i : 0), y: y + (dir === 'down' ? i : 0) })).filter((t) => t.l !== '.').map((t) => ({ id: rack.splice(rack.findIndex((id) => s.letters[id] === t.l), 1)[0], x: t.x, y: t.y, ...(t.l === '?' ? { as: as[`${t.x},${t.y}`] || 'E' } : {}) })) };
};

test('a hundred tiles, and a board the same every way round', () => {
  assert.equal(Object.values(TILES).reduce((n, [c]) => n + c, 0), 100);
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) { assert.equal(bonusAt(x, y), bonusAt(y, x)); assert.equal(bonusAt(x, y), bonusAt(14 - x, y)); }
});
test('first word: middle square, two letters, real word, doubled', () => {
  const s = game('CATSQZR');
  assert.match(act(s, 'a', lay(s, 'a', 0, 0, 'CAT')).error, /middle/);
  assert.match(act(s, 'a', lay(s, 'a', 7, 7, 'C')).error, /two letters/);
  assert.match(act(s, 'a', lay(s, 'a', 6, 7, 'CTA')).error, /CTA isn’t in/);
  assert.match(act(s, 'b', { type: 'pass' }).error, /not your turn/);
  const r = act(s, 'a', lay(s, 'a', 6, 7, 'CAT'));
  assert.ok(r.ok);
  assert.equal(r.state.scores.a, 12); // (4+1+1) doubled
  assert.equal(r.state.racks.a.length, 7);
  assert.equal(r.state.turn, 'b');
  assert.equal(s.scores.a, 0, 'the old state is untouched');
});
test('joining, gaps, sideways words, bonuses used once', () => {
  let s = act(game('CATSQZR', 'SOEEEEE'), 'a', lay(game('CATSQZR', 'SOEEEEE'), 'a', 6, 7, 'CAT')).state;
  assert.match(act(s, 'b', lay(s, 'b', 0, 0, 'SO')).error, /join/);
  assert.match(act(s, 'b', lay(s, 'b', 9, 7, 'S.O')).error, /gap/);
  const r = act(s, 'b', lay(s, 'b', 9, 7, 'SO', 'down'));
  assert.ok(r.ok, r.error); // CATS and SO; the middle doubles nothing now
  assert.equal(r.state.scores.b, measure(s.board, [{ x: 9, y: 7, l: 'S' }, { x: 9, y: 8, l: 'O' }]).score);
  assert.deepEqual(measure(s.board, [{ x: 9, y: 7, l: 'S' }, { x: 9, y: 8, l: 'O' }]).words.map((w) => w.word).sort(), ['CATS', 'SO']);
});
test('blanks: any letter, no points; all seven is worth 50 more', () => {
  const s = game('?ARDENS');
  assert.match(act(s, 'a', { type: 'play', tiles: [{ id: s.racks.a[0], x: 7, y: 7 }, { id: s.racks.a[1], x: 8, y: 7 }] }).error, /blank/);
  const r = act(s, 'a', lay(s, 'a', 7, 7, '?ARDENS', 'across', { '7,7': 'G' }));
  assert.ok(r.ok, r.error);
  const plain = measure({}, [...'GARDENS'].map((l, i) => ({ x: 7 + i, y: 7, l, blank: i === 0 })));
  assert.equal(r.state.scores.a, plain.score);
  assert.ok(plain.all && plain.score > 50);
  assert.equal(r.state.board['7,7'].l, 'G');
});
test('swap needs seven in the bag and keeps the count; everyone stuck ends it', () => {
  let s = game('CATSQZR');
  const r = act(s, 'a', { type: 'swap', ids: s.racks.a.slice(0, 3) });
  assert.ok(r.ok);
  assert.equal(r.state.bag.length, s.bag.length);
  assert.equal(r.state.racks.a.length, 7);
  assert.match(act({ ...s, bag: s.bag.slice(0, 6) }, 'a', { type: 'swap', ids: [s.racks.a[0]] }).error, /only swap/);
  for (let i = 0; i < 4; i++) { assert.equal(s.phase, 'playing'); s = timeout(s); }
  assert.equal(s.phase, 'over');
  assert.equal(s.ending.out, null);
  assert.ok(s.scores.a < 0);
});
test('nobody sees a rack or the order of the bag', () => {
  const pub = publicView(game('CATSQZR'));
  assert.ok(!('racks' in pub) && !('letters' in pub) && typeof pub.bag === 'number');
});
test('rubbish from the wire is refused', () => {
  for (const a of [null, {}, { type: 'play', tiles: [{ id: 1.5, x: 1, y: 1 }] }, { type: 'play', tiles: [{ id: 1, x: 99, y: 1 }] }, { type: 'play', tiles: [{ id: 1, x: 1, y: 1, as: '<b>' }] }, { type: 'swap', ids: ['x'] }]) assert.equal(rules.sanitize(a), null);
});
test('bots play 30 whole games without an illegal move', () => {
  for (let g = 0; g < 30; g++) {
    let s = startGame({ players: players.slice(0, 2 + (g % 2)), settings: { bots: g % 3 ? 'easy' : 'sharp', timer: 0 } }).state;
    let n = 0;
    while (s.phase !== 'over') {
      const a = chooseBotAction(s, s.turn);
      const r = act(s, s.turn, a);
      assert.ok(r.ok, `${r.error} ${JSON.stringify(a)}`);
      s = r.state;
      assert.ok(++n < 300);
      assert.equal(s.bag.length + Object.values(s.racks).flat().length + Object.keys(s.board).length, 100);
    }
    assert.ok(Object.keys(s.board).length > 50);
  }
});

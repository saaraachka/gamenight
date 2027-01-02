import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { loadWords } from '../../src/core/words/index.js';
import { startGame, act, timeout, gridOf, problem, publicView, pending, SUPPLY } from '../../src/games/litter/engine.js';
import { chooseBotAction } from '../../src/games/litter/bot.js';
import rules from '../../src/games/litter/rules.js';

before(loadWords);
const P = (n) => Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `P${i}`, bot: 'normal' }));
const settings = { hand: 11, more: 5, pace: 'slow', timer: 0 };
/** p0 holds C A T, one more player holds junk, and the pile is what's given. */
function small(pile) {
  const s = startGame({ players: P(2), settings }).state;
  s.tiles = { 0: 'C', 1: 'A', 2: 'T', 3: 'X', 4: 'Q', ...Object.fromEntries([...pile].map((l, i) => [10 + i, l])) };
  s.hands = { p0: [0, 1, 2], p1: [3, 4] };
  s.pile = [...pile].map((_, i) => 10 + i);
  return s;
}
const CAT = { 0: [0, 0], 1: [1, 0], 2: [2, 0] };

test('deal: everyone the same, the rest in the pile', () => {
  assert.equal(Object.values(SUPPLY).reduce((a, b) => a + b, 0), 140);
  const s = startGame({ players: P(8), settings: { ...settings, hand: 21, more: 25 } }).state;
  assert.ok(Object.values(s.hands).every((h) => h.length === 21));
  assert.equal(s.pile.length, 8 * 25);
});
test('draw: only with a finished crossword, and then everyone gets one', () => {
  const s = small('ESOLMN');
  assert.match(act(s, 'p0', { type: 'draw', at: { 0: [0, 0], 1: [1, 0] } }).error, /still have a tile/);
  assert.match(act(s, 'p0', { type: 'draw', at: { 2: [0, 0], 0: [1, 0], 1: [2, 0] } }).error, /TCA isn’t/);
  assert.match(act(s, 'p0', { type: 'draw', at: { 0: [0, 0], 1: [5, 5], 2: [6, 5] } }).error, /join up/);
  const r = act(s, 'p0', { type: 'draw', at: CAT });
  assert.ok(r.ok);
  assert.deepEqual([r.state.hands.p0.length, r.state.hands.p1.length, r.state.pile.length], [4, 3, 4]);
});
test('swap: one back, three out', () => {
  const s = small('ESOLMN');
  const r = act(s, 'p1', { type: 'swap', tile: '4', at: {} });
  assert.ok(r.ok);
  assert.equal(r.state.hands.p1.length, 4);
  assert.equal(r.state.pile.length, 4);
  assert.ok(r.state.pile.includes(4) && !r.state.hands.p1.includes(4));
  assert.match(act(small('ES'), 'p1', { type: 'swap', tile: '4', at: {} }).error, /three tiles/);
});
test('first to finish when the pile can’t go round wins', () => {
  const r = act(small('E'), 'p0', { type: 'draw', at: CAT });
  assert.equal(r.state.phase, 'over');
  assert.deepEqual(r.state.champions, ['p0']);
  assert.deepEqual(rules.places(publicView(r.state)), { p0: 1, p1: 2 });
});
test('time limit: fewest loose tiles', () => {
  let s = act(small('ESOLMN'), 'p0', { type: 'layout', at: { 0: [0, 0], 1: [1, 0] } }).state;
  s = act(s, 'p1', { type: 'layout', at: {} }).state;
  s = timeout(s);
  assert.ok(s.timeUp);
  assert.deepEqual(s.champions, ['p0']);
});
test('a layout can’t hold someone else’s tile or two on a square', () => {
  const s = act(small('E'), 'p0', { type: 'layout', at: { 0: [0, 0], 3: [1, 0], 1: [0, 0] } }).state;
  assert.deepEqual(s.at.p0, { 0: [0, 0] });
  assert.equal(rules.sanitize({ type: 'layout', at: { a: [0, 0] } }), null);
  assert.equal(rules.sanitize({ type: 'layout', at: { 1: [0.5, 0] } }), null);
  assert.equal(rules.sanitize({ type: 'think', at: {} }), null);
});
test('bots finish real crosswords in 12 whole games', () => {
  for (let g = 0; g < 12; g++) {
    let s = startGame({ players: P(1 + (g % 4)), settings: { ...settings, hand: [11, 15, 21][g % 3] } }).state;
    let n = 0;
    while (s.phase === 'play') {
      const pid = pending(s).actors[0];
      const r = act(s, pid, chooseBotAction(s, pid));
      assert.ok(r.ok, r.error);
      s = r.state;
      assert.ok(++n < 3000, 'bots got stuck');
    }
    assert.equal(problem(gridOf(s, s.champions[0]), 0), null);
  }
});

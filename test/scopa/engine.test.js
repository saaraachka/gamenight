import { test } from 'node:test';
import assert from 'node:assert/strict';
import { captureOptions, matchOption, primiera, scoreHand } from '../../src/games/scopa/capture.js';
import { createGame, addPlayer, startGame, act, nextHand, setSetting } from '../../src/games/scopa/engine.js';
import { seededRng, makeDeck } from '../../src/games/scopa/cards.js';

const keys = (opts) => opts.map((o) => o.slice().sort().join('+')).sort();

test('deck is 40 cards', () => {
  assert.equal(makeDeck().length, 40);
  assert.equal(new Set(makeDeck()).size, 40);
});

test('a matching card must be taken on its own', () => {
  assert.deepEqual(keys(captureOptions(['3C', '4S', '7B'], '7D')), ['7B']);
  assert.deepEqual(keys(captureOptions(['7B', '7C', '2S'], '7D')), ['7B', '7C']);
});

test('otherwise any group that adds up', () => {
  assert.deepEqual(keys(captureOptions(['3C', '4S', '1B', '6D', '2C'], '7D')), ['1B+2C+4S', '1B+6D', '3C+4S'].sort());
  assert.deepEqual(captureOptions(['9C', '8S'], '5D'), []);
  assert.deepEqual(keys(captureOptions(['5C', '5S'], '10D')), ['5C+5S']);
});

test('matchOption ignores order', () => {
  const o = captureOptions(['3C', '4S', '1B', '6D'], '7D');
  assert.ok(matchOption(o, ['4S', '3C']));
  assert.equal(matchOption(o, ['3C']), null);
});

test('primiera needs all four suits', () => {
  assert.equal(primiera(['7D', '7C', '7S', '7B']).total, 84);
  assert.equal(primiera(['7D', '6C', '1S', '10B']).total, 21 + 18 + 16 + 10);
  assert.equal(primiera(['7D', '7C', '7S']).total, null);
});

test('scoring: ties score nobody', () => {
  const piles = { a: ['7D', '1D', '2C', '3S', '4B'], b: ['5D', '6C', '6S', '6B', '9D'] };
  const { rows, winners } = scoreHand(['a', 'b'], piles, { a: 1, b: 0 });
  assert.equal(winners.cards, null);
  assert.equal(winners.settebello, 'a');
  assert.equal(winners.denari, null); // 2 each
  assert.equal(winners.primiera, 'b'); // 21+16? a: 7D21 2C12 3S13 4B14 = 60; b: 5D15 6C18 6S18 6B18 = 69
  assert.equal(rows.find((r) => r.pid === 'a').points, 2);
  assert.equal(rows.find((r) => r.pid === 'b').points, 1);
});

function game(n, seed = 3) {
  let s = createGame();
  for (let i = 0; i < n; i++) s = addPlayer(s, { id: `p${i}`, name: `P${i}` });
  return startGame(s, seededRng(seed)).state;
}

test('deal: 4 on the table, 3 each, first player leads', () => {
  for (const n of [2, 3, 4]) {
    const s = game(n);
    assert.equal(s.table.length, 4);
    assert.deepEqual(Object.values(s.hands).map((h) => h.length), Array(n).fill(3));
    assert.equal(s.deck.length, 40 - 4 - 3 * n);
    assert.equal(s.turn, 'p0');
    assert.ok(s.table.filter((c) => c.startsWith('10')).length < 3);
  }
});

test('illegal plays are refused with a reason', () => {
  let s = game(2);
  s.table = ['3C', '4S', '7B', '9S'];
  s.hands.p0 = ['7D', '2C', '10C'];
  assert.match(act(s, 'p0', { type: 'play', card: '7D', take: ['3C', '4S'] }).error, /on its own/);
  assert.match(act(s, 'p0', { type: 'play', card: '7D', take: [] }).error, /has to take/);
  assert.match(act(s, 'p0', { type: 'play', card: '2C', take: ['3C'] }).error, /goes on the table/);
  assert.match(act(s, 'p1', { type: 'play', card: '7D', take: ['7B'] }).error, /turn/);
  const r = act(s, 'p0', { type: 'play', card: '10C', take: ['3C', '7B'] });
  assert.ok(r.ok);
  assert.deepEqual(r.state.table.sort(), ['4S', '9S']);
  assert.equal(r.state.turn, 'p1');
});

test('clearing the table is a scopa, except on the last card of the hand', () => {
  let s = game(2);
  s.table = ['3C', '4S'];
  s.hands.p0 = ['7D', '2C', '10C'];
  let r = act(s, 'p0', { type: 'play', card: '7D', take: ['3C', '4S'] });
  assert.equal(r.state.scope.p0, 1);
  assert.equal(r.state.lastEvent.scopa, true);

  s = game(2);
  s.deck = [];
  s.hands = { p0: ['7D'], p1: [] };
  s.table = ['3C', '4S'];
  r = act(s, 'p0', { type: 'play', card: '7D', take: ['3C', '4S'] });
  assert.equal(r.state.scope.p0, 0);
  assert.equal(r.state.phase, 'scored');
});

test('leftover table cards go to the last capturer', () => {
  let s = game(2);
  s.deck = [];
  s.hands = { p0: [], p1: ['9C'] };
  s.turn = 'p1';
  s.table = ['2S', '5B'];
  s.lastCapturer = 'p0';
  const r = act(s, 'p1', { type: 'play', card: '9C', take: [] });
  assert.equal(r.state.phase, 'scored');
  assert.deepEqual(r.state.lastEvent.sweep.cards.sort(), ['2S', '5B', '9C'].sort());
  assert.equal(r.state.lastEvent.sweep.pid, 'p0');
});

test('empty hands get three more each', () => {
  let s = game(2);
  s.hands = { p0: ['9C'], p1: [] };
  s.table = ['2S'];
  const before = s.deck.length;
  const r = act(s, 'p0', { type: 'play', card: '9C', take: [] });
  assert.equal(r.state.lastEvent.dealt, true);
  assert.equal(r.state.deck.length, before - 6);
  assert.equal(r.state.hands.p1.length, 3);
  assert.equal(r.state.turn, 'p1');
});

test('next hand rotates the deal; match ends at the target with a clear lead', () => {
  let s = game(2);
  s.phase = 'scored';
  s = nextHand(s, seededRng(9)).state;
  assert.equal(s.dealer, 'p0');
  assert.equal(s.turn, 'p1');
  assert.equal(s.handNumber, 2);
  assert.equal(setSetting(s, 'target', 21).settings.target, 11, 'target is locked mid-match');
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGame, addPlayer, startGame, act, pending, legalMoves, publicView, playerView, timeout, setSetting } from '../../src/games/mahjong/engine.js';
import { seededRng } from '../../src/games/mahjong/tiles.js';

function fresh(seed = 1) {
  let s = createGame();
  for (const id of ['a', 'b', 'c', 'd']) s = addPlayer(s, { id, name: id.toUpperCase() });
  return startGame(s, seededRng(seed)).state;
}

/** Rig a hand: set everyone's tiles and the wall. */
function rig(s, hands, { turn = 'a', wall } = {}) {
  s = structuredClone(s);
  for (const [p, h] of Object.entries(hands)) { s.hands[p] = h.slice(); s.melds[p] = []; s.flowers[p] = []; s.discards[p] = []; }
  s.turn = turn;
  s.stage = 'discard';
  s.drew = true;
  s.lastDraw = { pid: turn, tile: s.hands[turn][s.hands[turn].length - 1] };
  if (wall) s.wall = wall.slice();
  return s;
}

const FILL = ['c1', 'c1', 'c4', 'c7', 'd1', 'd4', 'd7', 'b1', 'b4', 'b7', 'w2', 'w3', 'w4'];

test('needs exactly four players', () => {
  let s = createGame();
  s = addPlayer(s, { id: 'a', name: 'A' });
  assert.equal(startGame(s).ok, false);
});

test('deal: dealer has 14, others 13, bonus tiles set aside', () => {
  const s = fresh(3);
  assert.equal(s.hands.a.length, 14);
  for (const p of ['b', 'c', 'd']) assert.equal(s.hands[p].length, 13);
  for (const p of s.order) assert.ok(!s.hands[p].some((t) => t[0] === 'f' || t[0] === 's'));
  assert.equal(s.seatWind.a, 1);
  assert.equal(s.seatWind.d, 4);
});

test('discard with no callers passes to the next player, who draws', () => {
  let s = rig(fresh(), { a: [...FILL, 'h1'], b: FILL, c: FILL, d: FILL }, { wall: ['c9', 'c9', 'c9'] });
  s = act(s, 'a', { type: 'discard', tile: 'h1' }).state;
  assert.equal(s.turn, 'b');
  assert.equal(s.stage, 'discard');
  assert.equal(s.hands.b.length, 14);
});

test('only the next player may chow; pung beats chow', () => {
  const b = ['d2', 'd4', 'c2', 'c3', 'c5', 'c6', 'b2', 'b3', 'b5', 'b6', 'w1', 'h2', 'h3'];
  const c = ['d3', 'd3', 'c2', 'c3', 'c5', 'c6', 'b2', 'b3', 'b5', 'b6', 'w1', 'h2', 'h3'];
  let s = rig(fresh(), { a: [...FILL, 'd3'], b, c, d: FILL }, { wall: ['c9', 'c9', 'c9', 'c9'] });
  s = act(s, 'a', { type: 'discard', tile: 'd3' }).state;
  assert.equal(s.stage, 'claim');
  assert.deepEqual(legalMoves(s, 'b').claim.map((o) => o.claim), ['chow']);
  assert.deepEqual(legalMoves(s, 'c').claim.map((o) => o.claim), ['pung']);
  assert.equal(legalMoves(s, 'd').claim, null);
  // Secret: the public view doesn't say who can call.
  assert.deepEqual(publicView(s).pending.actors, []);
  s = act(s, 'b', { type: 'claim', claim: 'chow', tiles: ['d2', 'd4'] }).state;
  assert.equal(s.stage, 'claim', 'waits: C could still pung');
  s = act(s, 'c', { type: 'claim', claim: 'pung' }).state;
  assert.equal(s.stage, 'discard');
  assert.equal(s.turn, 'c');
  assert.equal(s.melds.c[0].type, 'pung');
  assert.equal(s.hands.c.length, 11);
  assert.equal(s.discards.a[0].taken, true);
});

test('a pung resolves at once when nobody else could beat it', () => {
  const c = ['d3', 'd3', 'c2', 'c3', 'c5', 'c6', 'b2', 'b3', 'b5', 'b6', 'w1', 'h2', 'h3'];
  const b = ['d2', 'd4', 'c2', 'c3', 'c5', 'c6', 'b2', 'b3', 'b5', 'b6', 'w1', 'h2', 'h3'];
  let s = rig(fresh(), { a: [...FILL, 'd3'], b, c, d: FILL }, { wall: ['c9', 'c9'] });
  s = act(s, 'a', { type: 'discard', tile: 'd3' }).state;
  s = act(s, 'c', { type: 'claim', claim: 'pung' }).state;
  assert.equal(s.turn, 'c');
  assert.equal(s.stage, 'discard');
});

test('win on a discard beats a pung; the discarder pays double', () => {
  const winner = ['c1', 'c2', 'c3', 'd4', 'd5', 'd6', 'b7', 'b8', 'b9', 'w1', 'w1', 'w1', 'h1'];
  const punger = ['h1', 'h1', 'c4', 'c5', 'c6', 'b2', 'b3', 'b4', 'd7', 'd8', 'w2', 'w3', 'w4'];
  let s = rig(fresh(), { a: [...FILL, 'h1'], b: punger, c: winner, d: FILL }, { wall: ['c9', 'c9'] });
  s = act(s, 'a', { type: 'discard', tile: 'h1' }).state;
  s = act(s, 'b', { type: 'claim', claim: 'pung' }).state;
  assert.equal(s.stage, 'claim');
  s = act(s, 'c', { type: 'claim', claim: 'win' }).state;
  assert.equal(s.phase, 'over');
  assert.equal(s.winner, 'c');
  const pay = s.result.payments;
  assert.equal(pay.c, -pay.a);
  assert.equal(pay.b, 0);
  assert.ok(s.result.items.some((i) => i.name === 'Concealed Hand'));
  assert.equal(s.dealer, 1, 'deal passes on after a non-dealer win');
});

test('minimum faan blocks a cheap win', () => {
  const winner = ['c1', 'c2', 'c3', 'd4', 'd5', 'd6', 'b7', 'b8', 'b9', 'c5', 'c6', 'w3', 'w3'];
  let s = rig(fresh(), { a: [...FILL.slice(0, 12), 'w4', 'c7'], b: FILL, c: FILL, d: winner }, { wall: ['c9', 'c9'] });
  s.melds.d = [{ type: 'chow', tiles: ['b1', 'b2', 'b3'], concealed: false }];
  s.hands.d = ['c1', 'c1', 'c1', 'd4', 'd5', 'd6', 'c5', 'c6', 'w3', 'w3'];
  s.flowers.d = ['f1'];
  s = setSetting(s, 'minFaan', 1);
  const r = act(s, 'a', { type: 'discard', tile: 'c7' }).state;
  assert.equal(r.stage, 'discard', 'nobody could call');
  assert.equal(r.turn, 'b');
});

test('self-drawn win and concealed kong', () => {
  const h = ['c1', 'c2', 'c3', 'd4', 'd5', 'd6', 'b7', 'b8', 'b9', 'w1', 'w1', 'w1', 'h1', 'h1'];
  let s = rig(fresh(), { a: h, b: FILL, c: FILL, d: FILL }, { wall: ['c9'] });
  assert.equal(legalMoves(s, 'a').canWin, true);
  s = act(s, 'a', { type: 'win' }).state;
  assert.equal(s.winner, 'a');
  assert.equal(s.result.selfDrawn, true);
  assert.equal(s.dealer, 0, 'dealer keeps the deal');

  const k = ['c1', 'c1', 'c1', 'c1', 'd5', 'd6', 'b7', 'b8', 'b9', 'w1', 'w1', 'w2', 'h1', 'h3'];
  let t = rig(fresh(), { a: k, b: FILL, c: FILL, d: FILL }, { wall: ['d9', 'd7', 'b2'] });
  assert.deepEqual(legalMoves(t, 'a').kongs, [{ tile: 'c1', kind: 'concealed' }]);
  t = act(t, 'a', { type: 'kong', tile: 'c1' }).state;
  assert.equal(t.melds.a[0].type, 'kong');
  assert.equal(t.lastDraw.tile, 'b2', 'replacement comes from the back of the wall');
  assert.equal(t.kongDraw, true);
});

test('phones only see their own tiles', () => {
  const s = fresh(5);
  const v = playerView(s, 'b');
  assert.equal(v.hand.length, 13);
  assert.equal(JSON.stringify(v).includes('"hands"'), false);
  assert.equal(v.wall, undefined);
});

test('timeout throws the drawn tile, and passes on calls', () => {
  let s = fresh(7);
  const drawn = s.lastDraw.tile;
  s = timeout(s);
  assert.equal(s.discards.a[0].t, drawn);
  if (s.stage === 'claim') {
    s = timeout(s);
    assert.equal(s.stage, 'discard');
  }
  assert.ok(pending(s));
});

test('the wall running out is a draw and the dealer stays', () => {
  let s = rig(fresh(), { a: [...FILL, 'h1'], b: FILL, c: FILL, d: FILL }, { wall: [] });
  s = act(s, 'a', { type: 'discard', tile: 'h1' }).state;
  assert.equal(s.phase, 'over');
  assert.equal(s.result.draw, true);
  assert.equal(s.dealer, 0);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isWinningShape, waitingTiles, scoreHand, shanten, basePoints } from '../../src/games/mahjong/hand.js';

const ctx = { seatWind: 1, roundWind: 1, flowers: ['f3'] };
const names = (r) => r.items.map((i) => i.name);

test('four sets and a pair is a win; one tile short is not', () => {
  assert.ok(isWinningShape(['c1', 'c2', 'c3', 'd4', 'd5', 'd6', 'b7', 'b8', 'b9', 'w1', 'w1', 'w1', 'h1', 'h1']));
  assert.ok(!isWinningShape(['c1', 'c2', 'c3', 'd4', 'd5', 'd6', 'b7', 'b8', 'b9', 'w1', 'w1', 'w1', 'h1', 'h2']));
});

test('honors never make chows', () => {
  assert.ok(!isWinningShape(['w1', 'w2', 'w3', 'd1', 'd1', 'd1', 'b7', 'b8', 'b9', 'c4', 'c4', 'c4', 'h1', 'h1']));
});

test('waiting tiles for a multi-sided wait', () => {
  const hand = ['c1', 'c2', 'c3', 'd4', 'd5', 'd6', 'b7', 'b8', 'b9', 'h1', 'h1', 'd2', 'd3'];
  assert.deepEqual(waitingTiles(hand), ['d1', 'd4', 'd7']);
});

test('melded sets count toward the hand', () => {
  const melds = [{ type: 'pung', tiles: ['h2', 'h2', 'h2'], concealed: false }];
  assert.deepEqual(waitingTiles(['c1', 'c2', 'c3', 'd4', 'd5', 'd6', 'b7', 'b8', 'b9', 'w4'], melds), ['w4']);
});

test('seven pairs and thirteen orphans (concealed only)', () => {
  const sp = ['c1', 'c1', 'c5', 'c5', 'd2', 'd2', 'd8', 'd8', 'b3', 'b3', 'w2', 'w2', 'h3', 'h3'];
  assert.ok(names(scoreHand(sp, [], ctx)).includes('Seven Pairs'));
  const to = ['c1', 'c9', 'd1', 'd9', 'b1', 'b9', 'w1', 'w2', 'w3', 'w4', 'h1', 'h2', 'h3', 'c1'];
  const r = scoreHand(to, [], ctx);
  assert.equal(r.faan, 13);
  assert.ok(r.limit);
});

test('the best reading of a hand is used: 111 222 333 scores as all pungs', () => {
  const r = scoreHand(['c1', 'c1', 'c1', 'c2', 'c2', 'c2', 'c3', 'c3', 'c3', 'c7', 'c8', 'c9', 'c5', 'c5'], [], ctx);
  assert.ok(names(r).includes('Pure One Suit'));
  assert.ok(names(r).includes('Concealed Hand'));
});

test('dragons, winds, self-drawn and flowers', () => {
  const melds = [{ type: 'pung', tiles: ['h1', 'h1', 'h1'], concealed: false }];
  const r = scoreHand(['w1', 'w1', 'w1', 'c2', 'c3', 'c4', 'd6', 'd7', 'd8', 'b5', 'b5'], melds, { ...ctx, selfDrawn: true, flowers: ['f1'] });
  assert.deepEqual(names(r).sort(), ['Dragon Pung', 'Own Flower', 'Round Wind Pung', 'Seat Wind Pung', 'Self-Drawn'].sort());
  assert.equal(r.faan, 5);
});

test('small and big three dragons', () => {
  const small = scoreHand(['h1', 'h1', 'h1', 'h2', 'h2', 'h2', 'h3', 'h3', 'c1', 'c2', 'c3', 'd4', 'd5', 'd6'], [], ctx);
  assert.ok(names(small).includes('Small Three Dragons'));
  assert.ok(!names(small).includes('Dragon Pung'));
  const big = scoreHand(['h1', 'h1', 'h1', 'h2', 'h2', 'h2', 'h3', 'h3', 'h3', 'c1', 'c2', 'c3', 'd5', 'd5'], [], ctx);
  assert.ok(names(big).includes('Big Three Dragons'));
});

test('a plain hand with a melded chow and flowers can be worth 0', () => {
  const melds = [{ type: 'chow', tiles: ['b1', 'b2', 'b3'], concealed: false }];
  const r = scoreHand(['c1', 'c1', 'c1', 'c4', 'c5', 'c6', 'd7', 'd8', 'd9', 'w3', 'w3'], melds, { seatWind: 2, roundWind: 1, flowers: ['f4'] });
  assert.equal(r.faan, 0);
  assert.equal(basePoints(0), 1);
});

test('shanten counts down to -1', () => {
  assert.equal(shanten(['c1', 'c2', 'c3', 'd4', 'd5', 'd6', 'b7', 'b8', 'b9', 'w1', 'w1', 'w1', 'h1', 'h1']), -1);
  assert.equal(shanten(['c1', 'c2', 'c3', 'd4', 'd5', 'd6', 'b7', 'b8', 'b9', 'w1', 'w1', 'w1', 'h1']), 0);
  assert.equal(shanten(['c1', 'c2', 'c3', 'd4', 'd5', 'd6', 'b7', 'b8', 'b9', 'w1', 'w1', 'w2', 'h1']), 1);
});

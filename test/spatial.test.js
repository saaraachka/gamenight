import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pickNext, pickNearest } from '../src/core/ui/spatial.js';
import { isTvBrowser } from '../src/core/ui/remote.js';
import * as WB from '../src/games/tessera/workboard.js';

const box = (left, top, w = 60, h = 80) => ({ left, top, right: left + w, bottom: top + h });

test('left and right walk an overlapping hand one card at a time, lifted or not', () => {
  const hand = [box(0, 100), box(40, 86), box(80, 100), box(120, 100)]; // the second is lifted
  assert.equal(pickNext(hand[0], hand.slice(1), 'right', { strict: true }), 0);
  assert.equal(pickNext(hand[1], [hand[0], hand[2], hand[3]], 'right', { strict: true }), 1);
  assert.equal(pickNext(hand[0], hand.slice(1), 'left', { strict: true }), -1);
  assert.equal(pickNext(hand[0], [hand[1]], 'up'), -1, 'a lifted neighbour is not above');
});

test('up and down go to the nearest row, and prefer what is in line', () => {
  const cur = box(200, 200);
  const near = box(210, 300);
  const far = box(200, 500);
  assert.equal(pickNext(cur, [far, near], 'down'), 1);
  assert.equal(pickNext(cur, [box(0, 300), box(200, 310)], 'down'), 1);
  assert.equal(pickNext(cur, [near, far], 'up'), -1);
  assert.equal(pickNearest(cur, [far, near]), 1);
});

test('recognises Fire TV, not phones, tablets or computers', () => {
  assert.ok(isTvBrowser('Mozilla/5.0 (Linux; Android 9; AFTKA Build/PS7633) AppleWebKit/537.36 (KHTML, like Gecko) Silk/120.4.1 like Chrome/120.0 Safari/537.36'));
  for (const ua of [
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
    'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Mobile Safari/537.36',
    'Mozilla/5.0 (Linux; Android 11; KFTRWI) AppleWebKit/537.36 (KHTML, like Gecko) Silk/120.4.1 like Chrome/120.0 Safari/537.36',
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36',
  ]) assert.ok(!isTvBrowser(ua), ua);
});

test('Tessera: pressing a set puts the tile where it fits', async () => {
  const { parseTile, makeDeck } = await import('../src/games/tessera/tiles.js');
  const deck = makeDeck();
  const ids = deck.map((t) => (typeof t === 'string' ? t : t.id));
  const joker = ids.find((x) => parseTile(x).joker);
  const color = parseTile(ids.find((x) => !parseTile(x).joker)).color;
  const n = (k) => ids.find((x) => parseTile(x).color === color && parseTile(x).num === k);
  assert.equal(WB.bestIndex([n(4), n(5), n(6)], n(3)), 0);
  assert.equal(WB.bestIndex([n(4), n(5), n(6)], n(7)), 3);
  assert.equal(WB.bestIndex([n(4), n(6), n(7)], n(5)), 1);
  assert.equal(WB.bestIndex([n(5)], n(4)), 0, 'not valid yet: number order');
  assert.equal(WB.bestIndex([n(4), n(6)], joker), 1, 'a wild fills the gap');
  const w = WB.createWork({ board: [{ id: 's', tiles: [n(4), n(6), n(5)] }], rack: [], turnNumber: 1 });
  WB.moveTile(w, n(6), { zone: 'set', set: 0, index: WB.bestIndex(w.sets[0], n(6)) });
  assert.deepEqual(w.sets[0], [n(4), n(5), n(6)], 'reordering inside a set');
});

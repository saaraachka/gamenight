import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classify, beats, whyNot, allCombos } from '../../src/games/bigtwo/combos.js';
import { createGame, addPlayer, startGame, act, penalty } from '../../src/games/bigtwo/engine.js';
import { seededRng, makeDeck, power } from '../../src/games/bigtwo/cards.js';

const C = (s) => s.split(' ').map((x) => x.replace('A', '14').replace('K', '13').replace('Q', '12').replace('J', '11').replace(/^2(?=[SCDH])/, '15'));

test('card order: 3♦ lowest, 2♠ highest', () => {
  assert.equal(power('3D'), 0);
  assert.equal(power('15S'), 51);
  assert.ok(power('3S') > power('3H'));
  assert.ok(power('14D') < power('15D'));
});

test('singles and pairs compare by rank, then suit', () => {
  assert.ok(beats(classify(['15D']), classify(['14S'])));
  assert.ok(beats(classify(['7S']), classify(['7H'])));
  assert.ok(beats(classify(C('9S 9D')), classify(C('9H 9C'))));
  assert.ok(!beats(classify(C('9H 9D')), classify(C('9S 9C'))));
  assert.equal(classify(C('9H 8D')), null);
});

test('five-card ladder', () => {
  const straight = classify(C('3D 4C 5H 6S 7D'));
  const flush = classify(C('3H 8H JH 4H 9H'));
  const full = classify(C('5D 5C 5H 9S 9D'));
  const quads = classify(C('4D 4C 4H 4S 3D'));
  const sf = classify(C('3C 4C 5C 6C 7C'));
  assert.equal(straight.kind, 'straight');
  assert.equal(flush.kind, 'flush');
  assert.equal(full.kind, 'fullhouse');
  assert.equal(quads.kind, 'quads');
  assert.equal(sf.kind, 'straightflush');
  assert.ok(beats(flush, straight) && beats(full, flush) && beats(quads, full) && beats(sf, quads));
  assert.equal(classify(C('JD QC KH AS 2D')), null, 'no 2s in straights');
  assert.equal(classify(C('10D JC QH KS AD')).kind, 'straight');
  assert.ok(beats(classify(C('4D 5C 6H 7S 8S')), classify(C('4C 5D 6S 7H 8H'))), 'straight: top card suit');
  assert.ok(!beats(classify(['5D']), classify(C('3D 3C'))), 'different size never beats');
});

test('whyNot explains', () => {
  assert.match(whyNot(C('3D 3C 3H 3S'), null), /fifth/);
  assert.match(whyNot(['5D'], classify(C('3D 3C'))), /2 cards/);
  assert.equal(whyNot(['5D'], classify(['4S'])), null);
});

test('enumeration finds combos', () => {
  const kinds = new Set(allCombos(C('3D 3C 3H 4S 5D 6C 7H 8H 9H JH 9D')).map((c) => c.kind));
  for (const k of ['single', 'pair', 'triple', 'straight', 'flush', 'fullhouse']) assert.ok(kinds.has(k), k);
});

test('deal sizes', () => {
  for (const [n, sizes] of [[4, [13, 13, 13, 13]], [2, [13, 13]]]) {
    let s = createGame();
    for (let i = 0; i < n; i++) s = addPlayer(s, { id: `p${i}`, name: `P${i}` });
    s = startGame(s, seededRng(5)).state;
    assert.deepEqual(Object.values(s.hands).map((h) => h.length), sizes);
  }
  let s = createGame();
  for (let i = 0; i < 3; i++) s = addPlayer(s, { id: `p${i}`, name: `P${i}` });
  s = startGame(s, seededRng(9)).state;
  assert.deepEqual(Object.values(s.hands).map((h) => h.length).sort(), [17, 17, 18]);
  assert.equal(s.hands[s.turn].length, 18);
  assert.equal(s.mustInclude, '3D');
});

test('first play must include 3♦; passing around wins the trick', () => {
  let s = createGame();
  for (let i = 0; i < 4; i++) s = addPlayer(s, { id: `p${i}`, name: `P${i}` });
  s = startGame(s, seededRng(3)).state;
  const lead = s.turn;
  const other = s.hands[lead].find((c) => c !== '3D');
  assert.equal(act(s, lead, { type: 'play', cards: [other] }).ok, false);
  assert.equal(act(s, lead, { type: 'pass' }).ok, false);
  s = act(s, lead, { type: 'play', cards: ['3D'] }).state;
  for (let k = 0; k < 3; k++) s = act(s, s.turn, { type: 'pass' }).state;
  assert.equal(s.turn, lead);
  assert.equal(s.last, null);
  assert.equal(s.lastEvent.trickWon, lead);
});

test('penalty', () => {
  assert.equal(penalty(3), 3);
  assert.equal(penalty(10), 20);
  assert.equal(penalty(13), 39);
});

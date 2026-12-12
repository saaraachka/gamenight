// Kozel rules: dealing, who leads, laying tiles at both ends, drawing,
// passing, domino and fish scoring, the 0-0 rule and the goat.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeSet, isTile, handValue, seededRng, pips } from '../../src/games/kozel/tiles.js';
import {
  createGame, addPlayer, startGame, nextRound, act, timeout, pending, findLeader, legalPlays, legalMoves,
  publicView, playerView, setSetting, leftEnd, rightEnd,
} from '../../src/games/kozel/engine.js';

function game(n = 3, seed = 1) {
  let s = createGame();
  for (let i = 1; i <= n; i++) s = addPlayer(s, { id: `p${i}`, name: `P${i}` });
  return startGame(s, seededRng(seed)).state;
}

/** A state mid-round with hands, bazaar and line set by hand. */
function rig({ hands, bazaar = [], line = [], turn = 'p1', scores, settings }) {
  let s = game(Object.keys(hands).length);
  s.hands = hands;
  s.bazaar = bazaar;
  s.line = line;
  s.origin = 0;
  s.turn = turn;
  s.passed = [];
  s.drawn = null;
  if (scores) s.scores = scores;
  if (settings) s.settings = { ...s.settings, ...settings };
  if (!line.length) s.lead = findLeader(s);
  return s;
}
const L = (t, a, b, n = 0) => ({ t, a, b, n, pid: 'p1' });

test('28 tiles, all distinct, ids are a-b with a <= b', () => {
  const set = makeSet();
  assert.equal(set.length, 28);
  assert.equal(new Set(set).size, 28);
  assert.ok(set.every(isTile));
  assert.equal(isTile('5-3'), false);
  assert.equal(isTile('7-7'), false);
  assert.equal(set.reduce((n, t) => n + pips(t), 0), 168);
});

test('deal: 7 each, the rest in the bazaar', () => {
  for (const n of [2, 3, 4]) {
    const s = game(n, n);
    for (const p of s.order) assert.equal(s.hands[p].length, 7);
    assert.equal(s.bazaar.length, 28 - 7 * n);
    assert.equal(new Set([...s.bazaar, ...Object.values(s.hands).flat()]).size, 28);
    assert.equal(s.phase, 'playing');
    assert.equal(s.turn, s.lead.pid);
  }
});

test('lead: 1-1, else the lowest double, else the heaviest tile', () => {
  let s = rig({ hands: { p1: ['2-2', '0-5'], p2: ['1-1', '3-4'] } });
  assert.deepEqual(s.lead, { pid: 'p2', tile: '1-1', reason: 'one-one' });
  s = rig({ hands: { p1: ['2-2', '0-5'], p2: ['0-0', '3-4'] } });
  assert.deepEqual(s.lead, { pid: 'p2', tile: '0-0', reason: 'double' });
  s = rig({ hands: { p1: ['4-4', '0-5'], p2: ['2-2', '3-4'] } });
  assert.deepEqual(s.lead, { pid: 'p2', tile: '2-2', reason: 'double' });
  s = rig({ hands: { p1: ['3-6', '0-5'], p2: ['4-5', '1-2'] } });
  assert.deepEqual(s.lead, { pid: 'p1', tile: '3-6', reason: 'highest' }); // 9 pips each: the bigger half wins
  s = rig({ hands: { p1: ['3-6', '0-5'], p2: ['5-6', '1-2'] } });
  assert.equal(s.lead.tile, '5-6');
});

test('the leader has to open with their lead tile', () => {
  let s = rig({ hands: { p1: ['1-1', '1-4', '2-3'], p2: ['0-5', '3-4'] } });
  assert.equal(pending(s).kind, 'lead');
  assert.equal(act(s, 'p1', { type: 'play', tile: '1-4' }).ok, false);
  assert.match(act(s, 'p2', { type: 'play', tile: '0-5' }).error, /turn/);
  assert.deepEqual(legalPlays(s, 'p1'), [{ tile: '1-1', ends: ['R'] }]);
  const r = act(s, 'p1', { type: 'play', tile: '1-1' });
  assert.equal(r.ok, true);
  s = r.state;
  assert.deepEqual([leftEnd(s), rightEnd(s)], [1, 1]);
  assert.equal(s.turn, 'p2');
});

test('tiles go on either end, turned the right way round', () => {
  let s = rig({ hands: { p1: ['3-5', '0-2', '6-6'], p2: ['2-4', '1-5', '0-0'] }, line: [L('2-5', 2, 5)] });
  assert.deepEqual(legalPlays(s, 'p1'), [{ tile: '3-5', ends: ['R'] }, { tile: '0-2', ends: ['L'] }]);
  s = act(s, 'p1', { type: 'play', tile: '3-5' }).state; // 2-5 | 5-3
  assert.deepEqual(s.line.map((p) => [p.a, p.b]), [[2, 5], [5, 3]]);
  s.turn = 'p1';
  s = act(s, 'p1', { type: 'play', tile: '0-2', end: 'L' }).state; // 0-2 | 2-5 | 5-3
  assert.deepEqual(s.line.map((p) => [p.a, p.b]), [[0, 2], [2, 5], [5, 3]]);
  assert.equal(s.origin, 1);
  assert.equal(act(s, 'p2', { type: 'play', tile: '2-4' }).ok, false); // 2 isn't an end any more
  s = act(s, 'p2', { type: 'play', tile: '0-0' }).state; // the double: ends stay 0
  assert.deepEqual([leftEnd(s), rightEnd(s)], [0, 3]);
  assert.equal(s.lastEvent.double, true);
});

test('a tile that fits both (different) ends needs an end picked', () => {
  const s = rig({ hands: { p1: ['3-5', '6-6'], p2: ['0-1'] }, line: [L('3-4', 3, 4), L('4-5', 4, 5, 1)] });
  assert.deepEqual(legalPlays(s, 'p1'), [{ tile: '3-5', ends: ['L', 'R'] }]);
  assert.match(act(s, 'p1', { type: 'play', tile: '3-5' }).error, /pick one/);
  const r = act(s, 'p1', { type: 'play', tile: '3-5', end: 'L' });
  assert.deepEqual(r.state.line[0], { t: '3-5', a: 5, b: 3, n: 2, pid: 'p1' });
  // Same number on both ends: no need to say which.
  const t = rig({ hands: { p1: ['3-5', '6-6'], p2: ['0-1'] }, line: [L('3-4', 3, 4), L('3-4', 4, 3, 1)] });
  assert.equal(act(t, 'p1', { type: 'play', tile: '3-5' }).ok, true);
});

test('no fit: draw one at a time until something fits; empty bazaar: pass', () => {
  let s = rig({ hands: { p1: ['0-1', '1-1'], p2: ['2-2', '6-6'] }, bazaar: ['4-4', '3-6', '0-5'], line: [L('5-6', 5, 6)] });
  assert.equal(act(s, 'p1', { type: 'pass' }).ok, false);
  assert.equal(act(s, 'p1', { type: 'play', tile: '0-1' }).ok, false);
  let m = legalMoves(s, 'p1');
  assert.equal(m.canDraw, true);
  s = act(s, 'p1', { type: 'draw' }).state; // draws 0-5 (from the end)
  assert.equal(s.turn, 'p1');
  assert.deepEqual(playerView(s, 'p1').drewNow, ['0-5']);
  assert.equal('drewNow' in publicView(s), false);
  assert.match(act(s, 'p1', { type: 'draw' }).error, /fits/);
  s = act(s, 'p1', { type: 'play', tile: '0-5' }).state;
  assert.equal(s.lastEvent.drew, 1);
  assert.equal(s.turn, 'p2');
  // p2: 2-2 and 6-6; ends are 0 and 6, so 6-6 fits. Now take p2's 6-6 away.
  s.hands.p2 = ['2-2'];
  s.bazaar = [];
  s.hands.p1.push('6-4'); // somebody can still play, so it's not a fish
  m = legalMoves(s, 'p2');
  assert.equal(m.mustPass, true);
  assert.equal(act(s, 'p2', { type: 'draw' }).ok, false);
  s = act(s, 'p2', { type: 'pass' }).state;
  assert.equal(s.turn, 'p1');
  assert.deepEqual(s.passed, ['p2']);
});

test('domino: everyone else adds their pips', () => {
  let s = rig({ hands: { p1: ['5-6'], p2: ['3-4', '2-2'], p3: ['0-1'] }, line: [L('6-6', 6, 6)], scores: { p1: 10, p2: 0, p3: 5 } });
  s = act(s, 'p1', { type: 'play', tile: '5-6' }).state;
  assert.equal(s.phase, 'scored');
  assert.equal(s.roundResult.kind, 'domino');
  assert.deepEqual(s.roundResult.winners, ['p1']);
  assert.deepEqual(s.scores, { p1: 10, p2: 11, p3: 6 });
  assert.equal(s.lastEvent.roundOver, true);
  const r = nextRound(s, seededRng(3));
  assert.equal(r.ok, true);
  assert.equal(r.state.roundNumber, s.roundNumber + 1);
  assert.deepEqual(r.state.scores, s.scores);
});

test('the 0-0 alone counts 25, when the table plays that rule', () => {
  assert.equal(handValue(['0-0']), 25);
  assert.equal(handValue(['0-0'], false), 0);
  assert.equal(handValue(['0-0', '0-1']), 1);
  let s = rig({ hands: { p1: ['5-6'], p2: ['0-0'] }, line: [L('6-6', 6, 6)] });
  assert.deepEqual(act(s, 'p1', { type: 'play', tile: '5-6' }).state.scores, { p1: 0, p2: 25 });
  s = rig({ hands: { p1: ['5-6'], p2: ['0-0'] }, line: [L('6-6', 6, 6)], settings: { zeroZero25: false } });
  assert.deepEqual(act(s, 'p1', { type: 'play', tile: '5-6' }).state.scores, { p1: 0, p2: 0 });
});

test('fish: nobody can play; fewest pips wins, ties all score nothing', () => {
  // Line 6…6 with six of the seven sixes out; p1 plays the last one, 6-6.
  const line = [L('0-6', 6, 0), L('0-1', 0, 1, 1)];
  line[0] = L('0-6', 6, 0); // left end 6
  line.push(L('1-6', 1, 6, 2)); // right end 6
  let s = rig({ hands: { p1: ['6-6', '0-0'], p2: ['1-1', '2-3'], p3: ['4-5'] }, line, bazaar: [] });
  // 2-6, 3-6, 4-6, 5-6 are nowhere: drop them from the game for this test.
  s = act(s, 'p1', { type: 'play', tile: '6-6', end: 'R' }).state;
  assert.equal(s.phase, 'scored');
  assert.equal(s.roundResult.kind, 'fish');
  assert.equal(s.lastEvent.fish, true);
  // p1 holds 0-0 alone: 25 with the rule. p2: 2+5 = 7. p3: 9. p2 wins.
  assert.deepEqual(s.roundResult.winners, ['p2']);
  assert.deepEqual(s.scores, { p1: 25, p2: 0, p3: 9 });

  s = rig({ hands: { p1: ['6-6', '0-2'], p2: ['1-1'], p3: ['4-5'] }, line: [L('0-6', 6, 0), L('1-6', 0, 6, 1)] });
  s.line = [L('0-6', 6, 0), L('0-1', 0, 1, 1), L('1-6', 1, 6, 2)];
  s = act(s, 'p1', { type: 'play', tile: '6-6', end: 'R' }).state;
  assert.equal(s.roundResult.kind, 'fish');
  assert.deepEqual(s.roundResult.winners, ['p1', 'p2']); // 2 and 2
  assert.deepEqual(s.scores, { p1: 0, p2: 0, p3: 9 });
});

test('a fish is called while the bazaar still has tiles, if none of them fit either', () => {
  let s = rig({ hands: { p1: ['6-6', '2-3'], p2: ['1-2'] }, line: [L('0-6', 6, 0), L('0-1', 0, 1, 1), L('1-6', 1, 6, 2)], bazaar: ['3-4', '0-0'] });
  s = act(s, 'p1', { type: 'play', tile: '6-6', end: 'L' }).state;
  assert.equal(s.roundResult.kind, 'fish');
});

test('goat: first to the target loses; the higher score if two cross together', () => {
  let s = rig({ hands: { p1: ['5-6'], p2: ['6-6', '4-4'], p3: ['0-1'] }, line: [L('6-6', 6, 6)], scores: { p1: 0, p2: 90, p3: 50 } });
  s.line = [L('3-6', 3, 6)];
  s = act(s, 'p1', { type: 'play', tile: '5-6' }).state;
  assert.equal(s.phase, 'over');
  assert.deepEqual(s.goat, ['p2']); // 90 + 20 = 110
  assert.equal(s.goats.p2, 1);
  assert.equal(s.lastEvent.goat[0], 'p2');

  s = rig({ hands: { p1: ['5-6'], p2: ['6-6'], p3: ['4-6'] }, line: [L('3-6', 3, 6)], scores: { p1: 0, p2: 95, p3: 99 } });
  s = act(s, 'p1', { type: 'play', tile: '5-6' }).state;
  assert.deepEqual(s.goat, ['p3']); // 107 vs 109
  s = rig({ hands: { p1: ['5-6'], p2: ['6-6'], p3: ['6-6'] }, line: [L('3-6', 3, 6)], scores: { p1: 0, p2: 90, p3: 90 } });
  s.hands.p3 = ['5-5', '1-1'];
  s = act(s, 'p1', { type: 'play', tile: '5-6' }).state;
  assert.deepEqual(s.goat, ['p2', 'p3']); // 102 and 102: both goats
});

test('target and the 0-0 rule are lobby settings; the timer can change mid-game', () => {
  let s = createGame();
  s = setSetting(s, 'target', 51);
  s = setSetting(s, 'zeroZero25', false);
  assert.deepEqual([s.settings.target, s.settings.zeroZero25], [51, false]);
  assert.equal(setSetting(s, 'target', 77), s);
  const g = game(2);
  assert.equal(setSetting(g, 'target', 151).settings.target, 101);
  assert.equal(setSetting(g, 'timer', 30).settings.timer, 30);
});

test('timeout: draws until something fits and plays the heaviest; else passes', () => {
  let s = rig({ hands: { p1: ['0-1', '0-0'], p2: ['2-2', '3-3'] }, bazaar: ['4-4', '1-6', '2-5'], line: [L('5-6', 5, 6)] });
  s = timeout(s);
  assert.equal(s.lastEvent.type, 'play');
  assert.equal(s.lastEvent.tile, '2-5');
  assert.equal(s.lastEvent.drew, 1);
  assert.equal(s.lastEvent.timedOut, true);
  s = rig({ hands: { p1: ['0-1'], p2: ['3-6', '6-6'] }, bazaar: [], line: [L('5-6', 5, 6)] });
  s = timeout(s);
  assert.equal(s.lastEvent.type, 'pass');
  assert.equal(s.turn, 'p2');
});

test('public view never shows hands or the bazaar during a round', () => {
  const s = game(3, 9);
  const pub = publicView(s);
  const text = JSON.stringify(pub);
  assert.equal('hands' in pub, false);
  assert.equal(typeof pub.bazaar, 'number');
  for (const t of s.hands.p2) assert.equal(text.includes(`"${t}"`) && t !== s.lead.tile, false, t);
  assert.deepEqual(playerView(s, 'p2').hand, s.hands.p2);
});

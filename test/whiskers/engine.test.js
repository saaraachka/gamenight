// Whiskers rules: the deck, dealing and the first card, matching, naps,
// zoomies, swipes and calicos, drawing (and keeping), stacking, meow and
// catching, refilling the pile, and scoring to the target.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeDeck, isCard, points, handPoints, seededRng, isNumber, sortHand, label } from '../../src/games/whiskers/cards.js';
import {
  createGame, addPlayer, startGame, nextRound, act, timeout, pending, legalPlays, legalMoves, publicView, playerView, setSetting, fits,
} from '../../src/games/whiskers/engine.js';

function game(n = 3, seed = 1) {
  let s = createGame();
  for (let i = 1; i <= n; i++) s = addPlayer(s, { id: `p${i}`, name: `P${i}` });
  return startGame(s, seededRng(seed)).state;
}

/** A state mid-round with hands, pile and discard set by hand. */
function rig({ hands, pile = ['P1a', 'P2a', 'P3a', 'P4a', 'P5a', 'P6a'], discard = ['F5a'], color, turn = 'p1', settings, scores }) {
  const s = game(Object.keys(hands).length);
  s.hands = hands;
  s.pile = pile;
  s.discard = discard;
  s.color = color ?? discard.at(-1)[0];
  s.turn = turn;
  s.dir = 1;
  s.stack = 0;
  s.drawn = null;
  s.exposed = null;
  if (settings) s.settings = { ...s.settings, ...settings };
  if (scores) s.scores = scores;
  return s;
}
const ok = (r) => { assert.equal(r.ok, true, r.error); return r.state; };

test('108 cards, all distinct, the right mix', () => {
  const d = makeDeck();
  assert.equal(d.length, 108);
  assert.equal(new Set(d).size, 108);
  assert.ok(d.every(isCard));
  assert.equal(d.filter((c) => c[0] === 'W').length, 4);
  assert.equal(d.filter((c) => c[0] === 'X').length, 4);
  assert.equal(d.filter((c) => c[0] === 'P').length, 25);
  assert.equal(d.filter((c) => c[1] === '0').length, 4);
  assert.equal(isCard('P0b'), false);
  assert.equal(isCard('Q1a'), false);
  assert.equal(points('F7a'), 7);
  assert.equal(points('YNa'), 20);
  assert.equal(points('Xa'), 50);
  assert.equal(handPoints(d), 4 * (2 * 45) + 4 * 6 * 20 + 8 * 50);
  assert.deepEqual(sortHand(['Xa', 'M3a', 'P9b', 'Wb', 'PNa', 'P2a']), ['P2a', 'P9b', 'PNa', 'M3a', 'Wb', 'Xa']);
  assert.equal(label('FDa'), 'teal swipe +2');
  assert.equal(label('Xb'), 'calico +4');
});

test('deal: 7 each, a number turned up, left of the dealer starts', () => {
  for (const n of [2, 3, 5, 8]) {
    for (let seed = 1; seed < 30; seed++) {
      const s = game(n, seed);
      for (const p of s.order) assert.equal(s.hands[p].length, 7);
      assert.equal(s.discard.length, 1);
      assert.ok(isNumber(s.discard[0]));
      assert.equal(s.color, s.discard[0][0]);
      assert.equal(s.pile.length + s.discard.length + 7 * n, 108);
      assert.equal(s.dealer, s.order[0]);
      assert.equal(s.turn, s.order[1 % n]);
    }
  }
  // The deal moves round.
  let s = game(3);
  s.phase = 'scored';
  s = ok(nextRound(s, seededRng(3)));
  assert.equal(s.dealer, 'p2');
  assert.equal(s.turn, 'p3');
});

test('matching: same colour, same number or symbol, or a calico', () => {
  const s = rig({ hands: { p1: ['F2a', 'M5a', 'M6a', 'Wa', 'Xa', 'PNa'], p2: ['P1a'], p3: ['P1b'] }, discard: ['F5a'] });
  assert.deepEqual(legalPlays(s, 'p1').sort(), ['F2a', 'M5a', 'Wa', 'Xa'].sort());
  assert.equal(act(s, 'p1', { type: 'play', card: 'M6a' }).ok, false);
  assert.match(act(s, 'p2', { type: 'play', card: 'P1a' }).error, /turn/);
  assert.match(act(s, 'p1', { type: 'play', card: 'Wa' }).error, /colour/);
  const t = ok(act(s, 'p1', { type: 'play', card: 'M5a' }));
  assert.equal(t.color, 'M');
  assert.equal(t.turn, 'p2');
  // A symbol matches a symbol of another colour.
  const u = rig({ hands: { p1: ['FNa', 'M1a'], p2: ['P1a'] }, discard: ['PNb'] });
  assert.deepEqual(legalPlays(u, 'p1'), ['FNa']);
  // After a calico only the chosen colour (or another calico) fits.
  const w = rig({ hands: { p1: ['F5a', 'Y5a', 'Wb'], p2: ['P1a'] }, discard: ['Wa'], color: 'Y' });
  assert.deepEqual(legalPlays(w, 'p1').sort(), ['Wb', 'Y5a']);
});

test('nap skips, zoomies turns round (a nap with two players)', () => {
  let s = rig({ hands: { p1: ['FNa', 'F1a'], p2: ['P1a', 'P2a'], p3: ['P3a', 'P4a'] }, discard: ['F5a'] });
  s = ok(act(s, 'p1', { type: 'play', card: 'FNa' }));
  assert.equal(s.turn, 'p3');
  assert.equal(s.lastEvent.skipped, 'p2');

  s = rig({ hands: { p1: ['FZa', 'F1a'], p2: ['P1a', 'P2a'], p3: ['F3a', 'P4a'] }, discard: ['F5a'] });
  s = ok(act(s, 'p1', { type: 'play', card: 'FZa' }));
  assert.equal(s.dir, -1);
  assert.equal(s.turn, 'p3');
  s = ok(act(s, 'p3', { type: 'play', card: 'F3a' }));
  assert.equal(s.turn, 'p2');

  s = rig({ hands: { p1: ['FZa', 'F1a'], p2: ['P1a', 'P2a'] }, discard: ['F5a'] });
  s = ok(act(s, 'p1', { type: 'play', card: 'FZa' }));
  assert.equal(s.turn, 'p1');
  assert.equal(s.lastEvent.skipped, 'p2');
});

test('swipe +2 and calico +4: the next player draws and misses the turn', () => {
  let s = rig({ hands: { p1: ['FDa', 'F1a'], p2: ['P1a'], p3: ['P3a'] }, discard: ['F5a'] });
  s = ok(act(s, 'p1', { type: 'play', card: 'FDa' }));
  assert.equal(s.hands.p2.length, 3);
  assert.equal(s.turn, 'p3');
  assert.deepEqual(s.lastEvent.drew, { pid: 'p2', n: 2 });

  s = rig({ hands: { p1: ['Xa', 'F1a'], p2: ['P1a'], p3: ['P3a'] }, discard: ['F5a'] });
  assert.match(act(s, 'p1', { type: 'play', card: 'Xa', color: 'Q' }).error, /colour/);
  s = ok(act(s, 'p1', { type: 'play', card: 'Xa', color: 'M' }));
  assert.equal(s.hands.p2.length, 5);
  assert.equal(s.color, 'M');
  assert.equal(s.turn, 'p3');
});

test('stacking: pass a swipe on, or take the lot', () => {
  const st = { stacking: true };
  let s = rig({ hands: { p1: ['FDa', 'F1a'], p2: ['PDa', 'P1a'], p3: ['Xa', 'M3a', 'M4a'] }, discard: ['F5a'], settings: st });
  s = ok(act(s, 'p1', { type: 'play', card: 'FDa' }));
  assert.equal(s.stack, 2);
  assert.equal(s.turn, 'p2');
  assert.equal(pending(s).kind, 'stack');
  assert.deepEqual(legalPlays(s, 'p2'), ['PDa']); // colour doesn't matter, only another swipe or +4
  s = ok(act(s, 'p2', { type: 'play', card: 'PDa' }));
  assert.equal(s.stack, 4);
  assert.deepEqual(legalPlays(s, 'p3'), ['Xa']);
  s = ok(act(s, 'p3', { type: 'play', card: 'Xa', color: 'M' }));
  assert.equal(s.stack, 8);
  // On a +4 only another +4 stacks; p1 has none and takes 8.
  assert.deepEqual(legalPlays(s, 'p1'), []);
  assert.equal(legalMoves(s, 'p1').take, 8);
  s = ok(act(s, 'p1', { type: 'draw' }));
  assert.equal(s.hands.p1.length, 9);
  assert.equal(s.stack, 0);
  assert.equal(s.turn, 'p2');
  assert.equal(s.lastEvent.type, 'take');
});

test('draw: a card that fits may be played or kept; one that doesn’t ends the turn', () => {
  let s = rig({ hands: { p1: ['M1a', 'M2a'], p2: ['P1a'], p3: ['P3a'] }, discard: ['F5a'], pile: ['Y9a', 'F9a'] });
  s = ok(act(s, 'p1', { type: 'draw' }));
  assert.deepEqual(s.drawn, { pid: 'p1', card: 'F9a' });
  assert.equal(s.turn, 'p1');
  assert.deepEqual(legalPlays(s, 'p1'), ['F9a']);
  assert.match(act(s, 'p1', { type: 'play', card: 'M1a' }).error, /drew/);
  assert.match(act(s, 'p1', { type: 'draw' }).error, /already/);
  assert.equal(playerView(s, 'p1').drewNow, 'F9a');
  assert.equal(publicView(s).deciding, 'p1');
  assert.equal(JSON.stringify(publicView(s)).includes('F9a'), false, 'the drawn card is private');
  const kept = ok(act(s, 'p1', { type: 'keep' }));
  assert.equal(kept.turn, 'p2');
  assert.equal(kept.hands.p1.length, 3);
  const played = ok(act(s, 'p1', { type: 'play', card: 'F9a' }));
  assert.equal(played.turn, 'p2');
  assert.equal(played.color, 'F');

  s = rig({ hands: { p1: ['M1a', 'M2a'], p2: ['P1a'], p3: ['P3a'] }, discard: ['F5a'], pile: ['Y9a'] });
  s = ok(act(s, 'p1', { type: 'draw' }));
  assert.equal(s.drawn, null);
  assert.equal(s.turn, 'p2');
  // You may draw even with a card that fits.
  s = rig({ hands: { p1: ['F1a', 'M2a'], p2: ['P1a'] }, discard: ['F5a'], pile: ['Y9a'] });
  assert.equal(act(s, 'p1', { type: 'draw' }).ok, true);
});

test('meow: call it with your second-to-last card, or get caught for 2', () => {
  let s = rig({ hands: { p1: ['F1a', 'F2a'], p2: ['P1a', 'P2a'], p3: ['P3a', 'P4a'] }, discard: ['F5a'] });
  assert.equal(legalMoves(s, 'p1').meowSoon, true);
  const called = ok(act(s, 'p1', { type: 'play', card: 'F1a', meow: true }));
  assert.equal(called.exposed, null);
  assert.equal(called.lastEvent.meow, true);
  assert.match(act(called, 'p2', { type: 'catch' }).error, /Nobody/);

  s = ok(act(s, 'p1', { type: 'play', card: 'F1a' }));
  assert.equal(s.exposed, 'p1');
  assert.equal(legalMoves(s, 'p3').canCatch, 'p1');
  assert.equal(legalMoves(s, 'p1').canMeow, true);
  assert.match(act(s, 'p1', { type: 'catch' }).error, /yourself/);
  // Anyone may catch, even out of turn.
  const caught = ok(act(s, 'p3', { type: 'catch' }));
  assert.equal(caught.hands.p1.length, 3);
  assert.equal(caught.exposed, null);
  assert.deepEqual([caught.lastEvent.type, caught.lastEvent.pid, caught.lastEvent.by], ['caught', 'p1', 'p3']);
  // A late meow before anyone catches you saves you.
  const late = ok(act(s, 'p1', { type: 'meow' }));
  assert.equal(late.exposed, null);
  assert.equal(late.hands.p1.length, 1);
  // Once the next player moves, it's too late to catch.
  const moved = ok(act(s, 'p2', { type: 'draw' }));
  assert.equal(moved.exposed, null);
});

test('going out ends the round; the winner scores everyone else’s cards', () => {
  let s = rig({ hands: { p1: ['F1a'], p2: ['P1a', 'Wa'], p3: ['YNa', 'M9a'] }, discard: ['F5a'], scores: { p1: 10, p2: 0, p3: 0 } });
  s = ok(act(s, 'p1', { type: 'play', card: 'F1a' }));
  assert.equal(s.phase, 'scored');
  assert.equal(s.roundResult.winner, 'p1');
  assert.equal(s.roundResult.points, 1 + 50 + 20 + 9);
  assert.equal(s.scores.p1, 90);
  assert.equal(s.champion, null);
  // Going out on a swipe: the next player still draws, and those count.
  s = rig({ hands: { p1: ['FDa'], p2: ['P1a'], p3: ['M9a'] }, discard: ['F5a'], pile: ['P2a', 'P3a'] });
  s = ok(act(s, 'p1', { type: 'play', card: 'FDa' }));
  assert.equal(s.roundResult.points, 1 + 2 + 3 + 9);
  // Reaching the target wins the match.
  s = rig({ hands: { p1: ['F1a'], p2: ['Wa'], p3: ['Xa'] }, discard: ['F5a'], scores: { p1: 150, p2: 0, p3: 0 } });
  s = ok(act(s, 'p1', { type: 'play', card: 'F1a' }));
  assert.equal(s.phase, 'over');
  assert.equal(s.champion, 'p1');
  assert.equal(s.wins.p1, 1);
});

test('an empty pile is refilled from the discard, keeping the top card', () => {
  let s = rig({ hands: { p1: ['M1a', 'M2a'], p2: ['P1a'], p3: ['P3a'] }, discard: ['Y1a', 'Y2a', 'Y3a', 'F5a'], pile: [] });
  s = ok(act(s, 'p1', { type: 'draw' }));
  assert.equal(s.discard.length, 1);
  assert.equal(s.discard[0], 'F5a');
  assert.equal(s.pile.length, 2);
  assert.equal(s.hands.p1.length, 3);
  // Nothing anywhere: the draw becomes a pass.
  s = rig({ hands: { p1: ['M1a', 'M2a'], p2: ['P1a'] }, discard: ['F5a'], pile: [] });
  s = ok(act(s, 'p1', { type: 'draw' }));
  assert.equal(s.lastEvent.type, 'pass');
  assert.equal(s.turn, 'p2');
});

test('timeout draws (or takes the stack) and ends the turn', () => {
  let s = rig({ hands: { p1: ['F1a', 'M2a'], p2: ['P1a'], p3: ['P3a'] }, discard: ['F5a'], pile: ['F9a'] });
  s = timeout(s);
  assert.equal(s.hands.p1.length, 3);
  assert.equal(s.turn, 'p2');
  assert.equal(s.lastEvent.timedOut, true);
  s = rig({ hands: { p1: ['F1a'], p2: ['P1a'] }, discard: ['FDa'], settings: { stacking: true } });
  s.stack = 4;
  s = timeout(s);
  assert.equal(s.hands.p1.length, 5);
});

test('settings: target and stacking only in the lobby, the timer any time', () => {
  let s = createGame();
  s = setSetting(s, 'target', 500);
  s = setSetting(s, 'stacking', true);
  s = setSetting(s, 'target', 77);
  assert.deepEqual(s.settings, { target: 500, stacking: true, timer: 0 });
  const g = game(2);
  assert.equal(setSetting(g, 'target', 100).settings.target, 200);
  assert.equal(setSetting(g, 'timer', 30).settings.timer, 30);
  assert.equal(fits(g, 'Wa'), true);
});

test('the public view never shows a hand or the pile', () => {
  const s = game(4, 9);
  const text = JSON.stringify(publicView(s));
  for (const p of s.order) for (const c of s.hands[p]) assert.equal(text.includes(`"${c}"`), false, c);
  assert.equal(text.includes('"pile":['), false);
  const v = playerView(s, 'p2');
  assert.deepEqual(v.hand, s.hands.p2);
});

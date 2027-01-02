// Three Rows: poker hands, the order rule, scoring, the bot and whole games.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { evaluate, describe, orderProblem, makeDeck, shuffle } from '../../src/games/threerows/poker.js';
import { startGame, act, next, timeout, scoreHand, publicView, pending } from '../../src/games/threerows/engine.js';
import { bestRows, chooseBotAction } from '../../src/games/threerows/bot.js';
import rules from '../../src/games/threerows/rules.js';
import { seededRng } from '../../src/games/durak/cards.js';
import { registry } from '../helpers.js';
import { KINDS } from '../../src/core/registry.js';

const C = (s) => s.split(' ').map((c) => c.replace('A', '14').replace('K', '13').replace('Q', '12').replace('J', '11'));
const score = (s) => evaluate(C(s)).score;
const people = (n) => Array.from({ length: n }, (_, i) => ({ id: `p${i + 1}`, name: `P${i + 1}`, bot: null }));
const begin = (n, settings = {}, seed = 1) => startGame({ players: people(n), settings: { hands: 2, bonuses: false, timer: 0, ...settings }, rng: seededRng(seed) }).state;

test('hands rank in poker order', () => {
  const up = ['AH QC 9D 6S 3H', '2S 2H 13D 7C 4S', '3S 3H 2D 2C 4S', '2S 2H 2D 7C 4S', 'AH 2C 3D 4S 5H', '6H 2C 3D 4S 5H', 'AH KC QD JS 10H', '7C 5C 4C 3C 2C', '2S 2H 2D 3C 3S', '2S 2H 2D 2C 3S', 'AH 2H 3H 4H 5H', 'AH KH QH JH 10H'];
  for (let i = 1; i < up.length; i++) assert.ok(score(up[i]) > score(up[i - 1]), `${up[i]} beats ${up[i - 1]}`);
  assert.equal(score('AH KC 9D 6S 3H'), score('AS KD 9C 6H 3C'), 'suits never matter');
  assert.ok(score('9S 9H AD 5C 2S') > score('9C 9D KD QC JS'), 'kickers');
  assert.ok(score('3S 3H 3D AC AS') < score('4S 4H 4D 2C 2S'), 'full house goes by its three');
  assert.equal(evaluate(C('QH KC AD 2S 3H')).kind, 'high', 'no wrapping round');
});

test('three cards are only ever high card, a pair or three of a kind', () => {
  assert.equal(evaluate(C('QH KH AH')).kind, 'high');
  assert.equal(describe(C('AS AD JC')), 'Pair of aces');
  assert.equal(describe(C('KH KS KD 9S 9C')), 'Full house, kings over 9s');
  assert.ok(score('AS AD JC') > score('AS AD 10C 9C 8C') && score('AS AD JC') < score('AS AD JC 2C 3C'));
});

test('each row has to be at least as strong as the one in front', () => {
  const [pair, straight, full] = [C('AS AD JC'), C('8C 7D 6S 5H 4C'), C('KH KS KD 9S 9C')];
  assert.equal(orderProblem({ front: pair, middle: straight, back: full }), null);
  assert.match(orderProblem({ front: pair, middle: full, back: straight }), /back row \(straight to the 8\).*middle row \(full house/);
  assert.match(orderProblem({ front: pair, middle: C('KH 7D 6S 5H 4C'), back: full }), /middle row .*front row/);
});

test('scoring: a point a row, ties nothing, three more for all three; always sums to zero', () => {
  const a = { front: C('AS AD JC'), middle: C('8C 7D 6S 5H 4C'), back: C('KH KS KD 9S 9C') };
  const b = { front: C('QS QD 2C'), middle: C('8D 7S 6C 5C 4D'), back: C('AH JH 8H 3H 2H') };
  const c = { front: C('10S 9D 3S'), middle: C('3C 3D KC 10C 7H'), back: C('JD 10D 6D 5D 2D') };
  const { points, sweeps } = scoreHand({ a, b, c });
  assert.deepEqual(points.a, { front: 2, middle: 1, back: 2, sweep: 3, total: 8 });
  assert.equal(points.b.total, -2 + 6);
  assert.equal(points.c.total, -12);
  assert.deepEqual(sweeps, [{ by: 'a', over: 'c' }, { by: 'b', over: 'c' }]);
});

test('bonuses pay only for rows won, and only when they’re on', () => {
  const a = { front: C('4S 4D 4C'), middle: C('KH KS KD 9S 9C'), back: C('7S 7H 7C 7D 2S') };
  const b = { front: C('QS QD 2C'), middle: C('8D JS 6C 5C 3D'), back: C('10H 9H 8H 7H 6H') };
  assert.equal(scoreHand({ a, b }).points.a.total, 1);
  assert.deepEqual(scoreHand({ a, b }, true).points.a, { front: 3, middle: 2, back: -5, sweep: 0, total: 0 });
});

test('locking in: checked, private, can be changed until everyone is in', () => {
  let s = begin(2);
  const mine = bestRows(s.hands.p1);
  assert.equal(act(s, 'p1', { type: 'set', ...mine, front: mine.middle.slice(0, 3) }).ok, false, 'a card twice');
  assert.equal(act(s, 'p1', { type: 'set', ...bestRows(s.hands.p2) }).ok, false, 'someone else’s cards');
  s = act(s, 'p1', { type: 'set', ...mine }).state;
  assert.deepEqual(pending(s).actors, ['p2']);
  assert.equal(act(s, 'p1', { type: 'set', ...mine }).ok, false);
  const pub = JSON.stringify(publicView(s));
  for (const c of [...s.hands.p1, ...s.hands.p2]) assert.ok(!pub.includes(`"${c}"`), 'no card is public yet');
  s = act(s, 'p1', { type: 'unset' }).state;
  assert.equal(pending(s).actors.length, 2);
  s = act(s, 'p1', { type: 'set', ...mine }).state;
  s = act(s, 'p2', { type: 'set', ...bestRows(s.hands.p2) }).state;
  assert.equal(s.phase, 'reveal');
  assert.equal(act(s, 'p1', { type: 'unset' }).ok, false);
});

test('time running out splits the cards of whoever isn’t done', () => {
  let s = begin(4);
  const mine = bestRows(s.hands.p3);
  s = timeout(act(s, 'p3', { type: 'set', ...mine }).state);
  assert.equal(s.phase, 'reveal');
  assert.deepEqual(s.sets.p3, mine);
});

test('bot games: always legal, zero-sum, and end after the chosen hands', () => {
  for (let g = 0; g < 24; g++) {
    const rng = seededRng(70 + g);
    let s = begin(2 + (g % 3), { hands: 3, bonuses: g % 2 === 0 }, 70 + g);
    while (s.phase !== 'over') {
      if (s.phase === 'reveal') { s = next(s, rng).state; continue; }
      const pid = pending(s).actors[0];
      const r = act(s, pid, rules.sanitize(chooseBotAction(s, pid)));
      assert.ok(r.ok, r.error);
      s = r.state;
    }
    assert.equal(s.handNo, 3);
    assert.equal(Object.values(s.scores).reduce((a, b) => a + b, 0), 0);
    assert.ok(s.champions.length);
    assert.equal(rules.places(publicView(s))[s.champions[0]], 1);
  }
});

test('the bot beats simply stacking the strongest back row', () => {
  const rng = seededRng(5);
  let total = 0;
  for (let g = 0; g < 120; g++) {
    const d = shuffle(makeDeck(), rng);
    const take = (left) => { // strongest five of what's left, by trying them all
      let best = null;
      const go = (i, got) => { if (got.length === 5) { const v = evaluate(got).score; if (!best || v > best.v) best = { v, got }; return; } for (let k = i; k < left.length; k++) go(k + 1, [...got, left[k]]); };
      go(0, []);
      return best.got;
    };
    const h = d.slice(13, 26);
    const back = take(h);
    const middle = take(h.filter((c) => !back.includes(c)));
    const greedy = { back, middle, front: h.filter((c) => !back.includes(c) && !middle.includes(c)) };
    total += scoreHand({ bot: bestRows(d.slice(0, 13)), greedy }).points.bot.total;
  }
  assert.ok(total > 0, `bot is ${total} against greedy`);
});

test('sanitize keeps only well-formed moves', () => {
  const ok = { type: 'set', ...bestRows(begin(2).hands.p1) };
  assert.deepEqual(rules.sanitize({ ...ok, evil: 1 }), ok);
  assert.equal(rules.sanitize({ ...ok, front: ['1S', '14S', '14D'] }), null);
  assert.equal(rules.sanitize({ ...ok, back: 'x' }), null);
  assert.deepEqual(rules.sanitize({ type: 'unset', x: 1 }), { type: 'unset' });
  assert.equal(rules.sanitize(null), null);
});

test('every game is in exactly one section of the game list', () => {
  for (const g of registry.list()) assert.ok(KINDS.some(([k]) => k === g.kind), `${g.id} has no section`);
  const shown = registry.sections().flatMap((s) => s.games.map((g) => g.id));
  assert.deepEqual(shown.slice().sort(), registry.list().map((g) => g.id).sort());
});

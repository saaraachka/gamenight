import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { loadWords, wordsFrom, isCommon, isWord } from '../../src/core/words/index.js';
import { startGame, act, timeout, next, join, publicView, pointsFor, chooseBotAction } from '../../src/games/anagrams/engine.js';
import rules from '../../src/games/anagrams/rules.js';

before(loadWords);
const players = [{ id: 'a', name: 'A' }, { id: 'b', name: 'B', bot: 'normal' }];
const settings = { letters: 6, time: 60, rounds: 3 };

test('letters always spell a long word and plenty of others, and aren’t given away', () => {
  for (const letters of [6, 7]) for (let i = 0; i < 15; i++) {
    const s = startGame({ players, settings: { ...settings, letters } }).state;
    const all = wordsFrom(s.letters);
    assert.equal(s.letters.length, letters);
    assert.ok(all.some((w) => w.length === letters && isCommon(w)));
    assert.ok(all.filter(isCommon).length >= 12);
    assert.ok(!isWord(s.letters.join('')));
  }
});
test('only real words from these letters count, once each', () => {
  let s = { ...startGame({ players, settings }).state, letters: [...'TENPAL'] };
  s = act(s, 'a', { type: 'words', words: ['plate', 'plate', 'apple', 'tenp', 'nap'] }).state;
  s = act(s, 'a', { type: 'words', words: ['plate', 'nap', 'planet'] }).state;
  assert.deepEqual(s.found.a, ['plate', 'nap', 'planet']);
  const pub = publicView(s);
  assert.equal(pub.found, null, 'words stay private until time’s up');
  assert.equal(pub.players[0].score, 700 + 100 + 1500);
  assert.ok(!act(s, 'a', { type: 'words', round: 2, words: ['ant'] }).ok);
});
test('three rounds, then the highest total', () => {
  let s = startGame({ players, settings }).state;
  for (let r = 1; r <= 3; r++) {
    assert.equal(s.roundNo, r);
    const w = wordsFrom(s.letters)[0];
    s = act(s, 'a', { type: 'words', round: r, words: [w] }).state;
    s = timeout(s);
    assert.ok(!s.missed.includes(w));
    assert.equal(s.phase, r < 3 ? 'reveal' : 'over');
    if (r < 3) s = next(s).state;
  }
  assert.deepEqual(s.champions, ['a']);
  assert.equal(s.scores.a, s.scores.a | 0);
  assert.equal(rules.places(publicView(s)).a, 1);
  assert.equal(pointsFor('abcdefgh'), 0);
});
test('someone can join in the middle; bots only find real everyday words', () => {
  let s = join(startGame({ players, settings }).state, { id: 'c', name: 'C' });
  assert.equal(publicView(s).players.length, 3);
  for (let i = 0; i < 40; i++) { const r = act(s, 'b', chooseBotAction(s, 'b')); assert.ok(r.ok); s = r.state; }
  assert.ok(s.found.b.length > 8 && s.found.b.every(isCommon));
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import T from '../../src/games/talltails/rules.js';
import { FACTS } from '../../src/games/talltails/facts.js';
import { norm } from '../../src/games/talltails/engine.js';

const people = (n) => Array.from({ length: n }, (_, i) => ({ id: `p${i + 1}`, name: `P${i + 1}` }));
const begin = (n = 10, settings = {}, prev = null) => T.start({ players: people(n), settings: { questions: 5, newYear: false, timer: 0, ...settings }, prev }).state;
const at = (s) => ({ no: s.no, phase: s.phase });
const go = (s, pid, a) => { const r = T.act(s, pid, T.sanitize({ ...a, ...at(s) })); assert.ok(r.ok, r.error); return r.state; };

test('every fact has one gap and bluffs that differ from the truth', () => {
  for (const f of FACTS) {
    assert.equal(f.q.split('____').length, 2, f.q);
    assert.equal(new Set([f.a, ...f.d].map(norm)).size, 3, f.q);
  }
});

test('16 people play through, nothing leaks early, scores add up', () => {
  let s = begin(16);
  while (s.phase !== 'over') {
    const truth = FACTS[s.fact].a;
    for (const p of s.players) s = go(s, p.id, { type: 'lie', text: `bluff number ${p.id}` });
    assert.equal(s.phase, 'pick');
    const pub = T.publicView(s);
    assert.ok(pub.choices.every((c) => Object.keys(c).join() === 'text'));
    assert.equal(pub.choices.length, 17);
    const right = s.choices.findIndex((c) => c.truth);
    const p2s = s.choices.findIndex((c) => c.by.includes('p2'));
    assert.equal(norm(s.choices[right].text), norm(truth));
    assert.equal(T.act(s, 'p2', { type: 'pick', choice: p2s, ...at(s) }).ok, false, 'not your own');
    for (const p of s.players) s = go(s, p.id, { type: 'pick', choice: p.id === 'p1' ? p2s : right });
    const k = s.no === 5 ? 2 : 1;
    assert.deepEqual([s.gains.p1, s.gains.p2, s.gains.p3], [0, 3 * k, 2 * k]);
    assert.ok(T.interlude.is(T.publicView(s)));
    s = T.interlude.next(s).state;
  }
  assert.deepEqual(s.champions, ['p2']);
  const again = T.start({ players: people(16), settings: s.settings, prev: s }).state;
  assert.equal(again.wins.p2, 1);
  assert.ok(!s.queue.some((q) => again.queue.includes(q)), 'no repeats');
});

test('the real answer is refused, same bluffs merge, house bluffs fill in', () => {
  let s = begin(3);
  assert.match(T.act(s, 'p1', { type: 'lie', text: `the ${FACTS[s.fact].a}!`, ...at(s) }).error, /real answer/);
  for (const p of ['p1', 'p2', 'p3']) s = go(s, p, { type: 'lie', text: p === 'p3' ? 'a  zebra.' : 'Zebras' });
  assert.deepEqual(s.choices.find((c) => c.by.length).by, ['p1', 'p2', 'p3']);
  assert.equal(s.choices.length, 4);
});

test('most of the room can move on; leaving and the clock never stall it', () => {
  let s = begin(10);
  for (let i = 1; i <= 5; i++) s = go(s, `p${i}`, { type: 'lie', text: `thing ${i}` });
  assert.equal(T.act(s, 'p1', { type: 'moveOn', ...at(s) }).ok, false);
  s = go(s, 'p6', { type: 'lie', text: 'thing 6' });
  assert.equal(T.act(s, 'p9', { type: 'moveOn', ...at(s) }).ok, false, 'only if you are done');
  s = go(s, 'p1', { type: 'moveOn' });
  assert.equal(s.phase, 'pick');
  assert.equal(T.timeout(s).phase, 'reveal');
  let t = begin(3);
  for (const p of ['p1', 'p2']) t = go(t, p, { type: 'lie', text: p + ' x' });
  assert.equal(T.leave(t, 'p3').phase, 'pick');
  assert.equal(T.sanitize({ type: 'lie', text: 4, no: 1, phase: 'write' }), null);
});

test('New Year’s questions come first when asked for', () => {
  assert.ok(begin(4, { newYear: true }).queue.every((i) => FACTS[i].ny));
});

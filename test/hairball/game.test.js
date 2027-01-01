import { test } from 'node:test';
import assert from 'node:assert/strict';
import H from '../../src/games/hairball/rules.js';
import { PROMPTS, FINALS } from '../../src/games/hairball/prompts.js';

const people = (n) => Array.from({ length: n }, (_, i) => ({ id: `p${i + 1}`, name: `P${i + 1}` }));
const begin = (n, settings = {}, prev = null) => H.start({ players: people(n), settings: { rounds: 2, timer: 0, ...settings }, prev }).state;
const go = (s, pid, a) => { const r = H.act(s, pid, H.sanitize({ ...a, step: s.step })); assert.ok(r.ok, r.error); return r.state; };
const write = (s, pid, text) => { for (const t of H.privateView(s, pid).todo) s = go(s, pid, { type: 'answer', duel: t.duel, text: text ?? `${pid} on ${t.duel}` }); return s; };
const writeAll = (s, text) => { const { step } = s; for (const p of s.players) if (s.step === step) s = write(s, p.id, text); return s; };

test('prompts are all different', () => {
  const all = [...PROMPTS, ...FINALS].map((p) => p.toLowerCase());
  assert.equal(new Set(all).size, all.length);
});

test('whole games from 3 to 16: fair pairings, nothing leaks, it ends', () => {
  for (let n = 3; n <= 16; n++) {
    let s = begin(n);
    let votes = 0;
    while (s.phase !== 'over') {
      if (s.phase === 'write') {
        const each = s.players.map((p) => H.privateView(s, p.id).todo.length);
        assert.ok(each.every((k) => k === (s.round < 3 && n <= 6 ? 2 : 1)), `${n}: ${each}`);
        assert.ok(s.duels.every((d) => new Set(d.by).size === d.by.length && d.by.length >= 2));
        s = writeAll(s);
      } else if (s.phase === 'vote') {
        const pub = H.publicView(s);
        assert.ok(pub.choices.every((c) => Object.keys(c).join() === 'text'), 'no names before the result');
        const { step } = s;
        for (const p of H.pending(s).actors) s = go(s, p, { type: 'vote', choice: H.privateView(s, p).own === 0 ? 1 : 0 });
        assert.ok(s.step > step && s.phase === 'result');
        votes++;
      } else s = H.interlude.next(s).state;
    }
    assert.equal(votes, (n <= 6 ? n : Math.floor(n / 2)) * 2 + 1);
    assert.ok(s.champions.length);
    const again = H.start({ players: people(n), settings: s.settings, prev: s }).state;
    assert.equal(again.wins[s.champions[0]], 1);
    const seen = s.duels.map((d) => d.prompt);
    assert.ok(again.duels.every((d) => !seen.includes(d.prompt)));
  }
});

test('scoring: votes share the pot, a sweep earns a quarter more', () => {
  let s = writeAll(begin(8));
  const [a, b] = s.duels[s.at].by;
  const voters = H.pending(s).actors;
  assert.equal(voters.length, 6);
  assert.equal(H.act(s, a, { type: 'vote', choice: 1, step: s.step }).ok, false, 'writers sit it out');
  voters.forEach((p, i) => (s = go(s, p, { type: 'vote', choice: i < 3 ? 0 : 1 })));
  assert.deepEqual([s.scores[a], s.scores[b], s.sweep], [50, 50, false]);
  s = H.interlude.next(s).state;
  const [c, d] = s.duels[s.at].by;
  for (const p of H.pending(s).actors) s = go(s, p, { type: 'vote', choice: 0 });
  assert.deepEqual([s.scores[c], s.scores[d], s.sweep], [125, 0, true]);
});

test('a jinx scores nothing, an unopposed answer gets half, silence is skipped', () => {
  const j = writeAll(begin(8), 'Cheese!');
  assert.equal(j.phase, 'result');
  assert.ok(Object.values(j.scores).every((x) => x === 0));
  let s = begin(8);
  const lone = s.duels[2].by[0];
  s = H.timeout(write(s, lone));
  assert.deepEqual([s.phase, s.at, s.scores[lone]], ['result', 2, 50]);
  assert.equal(H.interlude.next(s).state.round, 2);
  let t = begin(4);
  for (let i = 0; i < 3; i++) t = H.timeout(t);
  assert.deepEqual([t.phase, t.champions], ['over', []], 'an empty room still ends');
});

test('late taps, own answers, leaving and moving on', () => {
  let s = begin(3, { rounds: 1 });
  const old = s.step;
  s = writeAll(s);
  assert.match(H.act(s, 'p1', { type: 'moveOn', step: old }).error, /moved on/);
  for (const p of H.pending(s).actors) s = H.leave(s, p);
  assert.equal(s.phase, 'result', 'the only voter left: split');
  let f = begin(5, { rounds: 1 });
  while (f.round < 2) f = f.phase === 'result' ? H.interlude.next(f).state : H.timeout(writeAll(f));
  f = writeAll(f);
  const { own } = H.privateView(f, 'p1');
  assert.match(H.act(f, 'p1', { type: 'vote', choice: own, step: f.step }).error, /yours/);
  let m = begin(7);
  for (const p of ['p1', 'p2', 'p3']) m = write(m, p);
  assert.equal(H.act(m, 'p1', { type: 'moveOn', step: m.step }).ok, false);
  m = write(m, 'p4');
  assert.equal(H.act(m, 'p7', { type: 'moveOn', step: m.step }).ok, false, 'only if you are done');
  assert.notEqual(go(m, 'p1', { type: 'moveOn' }).phase, 'write');
  for (const bad of [null, {}, { type: 'vote', step: 1, choice: -1 }, { type: 'answer', step: 1, duel: 0, text: 5 }]) assert.equal(H.sanitize(bad), null);
});

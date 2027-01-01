import { test } from 'node:test';
import assert from 'node:assert/strict';
import A from '../../src/games/aux/rules.js';
import { PROMPTS } from '../../src/games/aux/prompts.js';

const people = (n) => Array.from({ length: n }, (_, i) => ({ id: `p${i + 1}`, name: `P${i + 1}` }));
const song = (n, title = `Song ${n}`) => ({ id: `a${n}`, title, artist: 'Band', art: 'https://is1-ssl.mzstatic.com/x/100x100bb.jpg', url: `https://audio-ssl.itunes.apple.com/${n}.m4a` });
const begin = (n = 5, settings = {}, prev = null) => A.start({ players: people(n), settings: { rounds: 3, timer: 0, ...settings }, prev }).state;
const at = (s) => ({ no: s.no, phase: s.phase });
const go = (s, pid, a) => { const r = A.act(s, pid, A.sanitize({ ...a, ...at(s) })); assert.ok(r.ok, r.error); return r.state; };
const next = (s) => { const r = A.interlude.next(s); assert.ok(r.ok, r.error); return r.state; };
const listened = (s) => { while (s.phase === 'listen') s = next(s); return s; };
const idx = (s, pid) => s.songs.findIndex((x) => x.by.includes(pid));

test('prompts are all different', () => assert.equal(new Set(PROMPTS).size, PROMPTS.length));

test('16 people play through; owners and unheard songs stay hidden; scores add up', () => {
  let s = begin(16);
  while (s.phase !== 'over') {
    for (const [i, p] of s.players.entries()) s = go(s, p.id, { type: 'pick', song: song(i + 1) });
    assert.equal(s.phase, 'listen');
    assert.equal(A.publicView(s).songs.length, 1);
    assert.equal(A.pending(s), null);
    s = next(s);
    assert.equal(A.publicView(s).songs.length, 2);
    s = listened(s);
    assert.equal(s.phase, 'vote');
    assert.ok(A.publicView(s).songs.every((x) => !('by' in x) && !('votes' in x)));
    assert.equal(A.act(s, 'p2', { type: 'vote', choice: idx(s, 'p2'), ...at(s) }).ok, false, 'not your own');
    for (const p of s.players) s = go(s, p.id, { type: 'vote', choice: idx(s, p.id === 'p2' ? 'p1' : 'p2') });
    const k = s.no === 3 ? 2 : 1;
    assert.deepEqual([s.gains.p1, s.gains.p2, s.gains.p3], [k, 17 * k, 0]);
    s = next(s);
  }
  assert.deepEqual(s.champions, ['p2']);
  assert.equal(A.places(A.publicView(s)).p2, 1);
  const again = A.start({ players: people(16), settings: s.settings, prev: s }).state;
  assert.ok(!s.queue.some((q) => again.queue.includes(q)), 'no repeated prompts');
});

test('a song can be swapped; the same song twice is one entry and both score', () => {
  let s = begin(4);
  s = go(s, 'p1', { type: 'pick', song: song(1) });
  s = go(s, 'p1', { type: 'pick', song: song(9, 'Same one') });
  s = go(s, 'p2', { type: 'pick', song: { ...song(8, 'same ONE!') } });
  s = go(s, 'p3', { type: 'pick', song: song(3) });
  s = go(s, 'p4', { type: 'pick', song: song(4) });
  assert.equal(s.songs.length, 3);
  s = listened(s);
  for (const p of ['p3', 'p4']) s = go(s, p, { type: 'vote', choice: idx(s, 'p1') });
  for (const p of ['p1', 'p2']) s = go(s, p, { type: 'vote', choice: idx(s, 'p3') });
  assert.deepEqual([s.gains.p1, s.gains.p2, s.gains.p3], [4, 4, 4]);
});

test('no songs, one song, or all the same song never get stuck', () => {
  assert.equal(A.timeout(begin(3)).phase, 'reveal');
  let s = go(begin(3), 'p1', { type: 'pick', song: song(1) });
  s = next(A.timeout(s));
  assert.equal(s.phase, 'vote');
  for (const p of ['p2', 'p3']) s = go(s, p, { type: 'vote', choice: 0 });
  assert.equal(s.gains.p1, 4, 'p1 had nothing to vote for and nobody waited');
  let t = begin(3);
  for (const p of t.players) t = go(t, p.id, { type: 'pick', song: song(5) });
  assert.equal(next(t).phase, 'reveal');
  assert.equal(next(next(t)).phase, 'pick');
});

test('leaving, coming back and joining halfway', () => {
  let s = begin(4);
  for (const p of ['p1', 'p2', 'p3']) s = go(s, p, { type: 'pick', song: song(Number(p[1])) });
  const left = A.leave(s, 'p4');
  assert.equal(left.phase, 'listen');
  const back = A.back(left, 'p4');
  assert.deepEqual(back.gone, []);
  s = A.join(back, { id: 'p5', name: 'New' });
  s = listened(s);
  assert.deepEqual(A.pending(s).actors, ['p1', 'p2', 'p3', 'p4', 'p5']);
  for (const p of ['p2', 'p3', 'p4', 'p5']) s = go(s, p, { type: 'vote', choice: idx(s, 'p1') });
  s = go(s, 'p1', { type: 'vote', choice: idx(s, 'p2') });
  assert.equal(s.scores.p1, 6);
  assert.equal(s.scores.p5, 0);
});

test('only songs with links to the music services get through', () => {
  const pick = (x) => A.sanitize({ type: 'pick', no: 1, phase: 'pick', song: x });
  assert.ok(pick(song(1)));
  assert.equal(pick({ ...song(1), url: 'https://evil.example/itunes.apple.com' }), null);
  assert.equal(pick({ ...song(1), url: 'javascript:alert(1)' }), null);
  assert.equal(pick({ ...song(1), art: 'https://notmzstatic.com/a.jpg' }).song.art, '');
  assert.equal(pick({ ...song(1), id: '"><b' }), null);
  assert.deepEqual(Object.keys(pick({ ...song(1), extra: 1 }).song), ['id', 'title', 'artist', 'art', 'url']);
});
